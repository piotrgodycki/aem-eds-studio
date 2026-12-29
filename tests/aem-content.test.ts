import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type AemConnection, aemConnections } from "../src/server/aem-connection.js";
import { AemSignInNeeded, aemFlags } from "../src/server/aem-content.js";
import type { Project } from "../src/server/projects.js";

vi.mock("../src/server/aem-connection.js", async (original) => ({
	...(await original<typeof import("../src/server/aem-connection.js")>()),
	aemConnections: vi.fn(),
}));

const account = (agent: string, status: AemConnection["status"]) => ({
	agent,
	name: agent,
	status,
});
const editor = {
	source: "ue" as const,
	url: "https://experience.adobe.com/#/aem/editor/canvas/author-p1-e2.adobeaemcloud.com/content/site/index.html",
};

describe("what eds needs to change a page in AEM", () => {
	let project: Project;
	beforeEach(async () => {
		const root = await mkdtemp(path.join(tmpdir(), "aem-content-"));
		await writeFile(path.join(root, "component-models.json"), "[]");
		project = {
			id: "site",
			name: "site",
			path: root,
			source: { type: "local" },
			content: editor,
			addedAt: "",
		};
	});
	afterEach(() => rm(project.path, { recursive: true, force: true }));

	it("takes the author from the editor link and the project's own agent when it is signed in", async () => {
		vi.mocked(aemConnections).mockResolvedValue([
			account("claude", "signed-in"),
			account("codex", "signed-in"),
		]);
		project.model = { agent: "codex", model: "gpt-5" };
		expect(await aemFlags(project)).toEqual({
			author: ["--author", "author-p1-e2.adobeaemcloud.com"],
			agent: ["--connection", "aem-eds-studio", "--agent", "codex"],
			model: ["--model", "gpt-5"],
		});
	});

	it("goes through the agent signed in, without the other agent's model", async () => {
		vi.mocked(aemConnections).mockResolvedValue([
			account("claude", "signed-in"),
			account("codex", "signed-out"),
		]);
		project.model = { agent: "codex", model: "gpt-5" };
		expect(await aemFlags(project)).toMatchObject({
			agent: ["--connection", "aem-eds-studio", "--agent", "claude"],
			model: [],
		});
	});

	it("asks for the sign-in or the editor link when it is missing", async () => {
		vi.mocked(aemConnections).mockResolvedValue([account("claude", "signed-out")]);
		await expect(aemFlags(project)).rejects.toThrow(AemSignInNeeded);
		vi.mocked(aemConnections).mockResolvedValue([]);
		await expect(aemFlags(project)).rejects.toThrow("Universal Editor");
		project.content = undefined;
		await expect(aemFlags(project)).rejects.toThrow("Project settings");
	});

	it("leaves a DA site alone", async () => {
		project.content = { source: "da", url: "https://da.live/edit#/acme/site" };
		expect(await aemFlags(project)).toBeNull();
	});
});
