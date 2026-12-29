import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/server/app.js";
import { resetEds } from "../src/server/eds.js";
import { stopAll } from "../src/server/jobs.js";
import { editLinked, githubLink, linkFolder, refreshLinked } from "../src/server/linked.js";
import type { Project } from "../src/server/projects.js";
import type { Migration } from "../src/web/api.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const app = createApp({ key: null, webDir: undefined });
let tmp: string;
let site: string;
let blocks: string;
let id: string;

async function req(method: string, url: string, body?: unknown) {
	const res = await app.request(`http://127.0.0.1:4600${url}`, {
		method,
		headers: { host: "127.0.0.1:4600", "content-type": "application/json" },
		body: body === undefined ? undefined : JSON.stringify(body),
	});
	return { status: res.status, json: (await res.json()) as Project & { error?: string } };
}

const git = (cwd: string, ...args: string[]) =>
	execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd });

beforeAll(async () => {
	tmp = await mkdtemp(path.join(os.tmpdir(), "studio-linked-"));
	site = path.join(tmp, "site");
	blocks = path.join(tmp, "blocks");
	await mkdir(site);
	await mkdir(blocks);
	await writeFile(path.join(site, "head.html"), "");
	await writeFile(path.join(blocks, "hero.js"), "one");
	git(blocks, "init", "-q");
	git(blocks, "add", ".");
	git(blocks, "commit", "-qm", "One");
	process.env.AEM_EDS_STUDIO_HOME = path.join(tmp, "home");
	process.env.EDS_BIN = path.join(here, "fixtures", "fake-eds.mjs");
	process.env.GITHUB_TOKEN = "";
	process.env.GH_TOKEN = "";
	resetEds();
	id = (await req("POST", "/api/projects", { path: site })).json.id;
});
afterAll(async () => {
	stopAll();
	// A job that just ended may still be writing its history.
	await rm(tmp, { recursive: true, force: true, maxRetries: 5 });
});

describe("linked repositories", () => {
	it("links a git folder that isn't an Edge Delivery site, once", async () => {
		const r = await req("POST", `/api/projects/${id}/linked`, { path: blocks });
		expect(r.status).toBe(201);
		expect(r.json.linked).toEqual([{ name: "blocks", path: blocks }]);
		const again = await req("POST", `/api/projects/${id}/linked`, { path: blocks });
		expect(again.json.error).toContain("already linked");
	});

	it("refuses the project itself, a folder without git and a path eds can't pass on", async () => {
		expect(() => linkFolder(tmp, site)).toThrow("no git repository");
		expect(() => linkFolder("blocks", site)).toThrow("full folder path");
		expect(() => linkFolder(blocks, blocks)).toThrow("this project itself");
		const odd = path.join(tmp, "a, b");
		await mkdir(path.join(odd, ".git"), { recursive: true });
		expect(() => linkFolder(odd, site)).toThrow("brackets, commas");
	});

	it("saves a note and never takes a path from the page", async () => {
		const r = await req("PATCH", `/api/projects/${id}`, {
			linked: [
				{ path: blocks, note: " Shared blocks " },
				{ name: "secrets", path: "/etc" },
			],
		});
		expect(r.json.linked).toEqual([{ name: "blocks", path: blocks, note: "Shared blocks" }]);
		expect(editLinked(r.json.linked ?? [], [{ path: blocks, note: "" }])).toEqual([
			{ name: "blocks", path: blocks },
		]);
	});

	it("sends them to the agent with each chat turn", async () => {
		const askLog = path.join(tmp, "ask.log");
		process.env.FAKE_EDS_ASK_LOG = askLog;
		await req("POST", `/api/projects/${id}/chats`, { text: "Where is the hero?" });
		await expect.poll(() => existsSync(askLog), { timeout: 5000 }).toBe(true);
		delete process.env.FAKE_EDS_ASK_LOG;
		expect(JSON.parse(await readFile(askLog, "utf-8")).linked).toEqual([
			{ name: "blocks", path: blocks, note: "Shared blocks" },
		]);
		// The answer is saved after the agent ends. Wait for it, or the clean-up takes its folder away.
		await expect
			.poll(async () => (await req("GET", `/api/projects/${id}/chats`)).json, { timeout: 5000 })
			.toMatchObject([{ working: false, answeredAt: expect.any(String) }]);
	});

	it("makes a copy of a linked GitHub repository when it is first read", async () => {
		// GitHub is a folder here, with one of the two repositories.
		const github = path.join(tmp, "github");
		await mkdir(path.join(github, "acme"), { recursive: true });
		git(tmp, "clone", "-q", "--bare", blocks, path.join(github, "acme/blocks.git"));
		vi.stubEnv("GIT_CONFIG_COUNT", "1");
		vi.stubEnv("GIT_CONFIG_KEY_0", `url.file://${github}/.insteadOf`);
		vi.stubEnv("GIT_CONFIG_VALUE_0", "https://github.com/");
		try {
			const [there, gone] = [githubLink("acme/blocks"), githubLink("acme/gone")];
			expect(existsSync(there.path)).toBe(false);
			// The second turn waits for the copy the first one is making.
			const turns = await Promise.all([refreshLinked([there, gone]), refreshLinked([there])]);
			expect(turns).toEqual([[there], [there]]);
			expect(existsSync(there.path)).toBe(true);
		} finally {
			vi.unstubAllEnvs();
		}
	});

	it("unlinks what the page leaves out", async () => {
		const r = await req("PATCH", `/api/projects/${id}`, { linked: [] });
		expect(r.json.linked).toBeUndefined();
	});

	it("reads the AEM project among the linked repositories, with the team's hours", async () => {
		const aem = path.join(tmp, "aem-site");
		await mkdir(aem);
		git(aem, "init", "-q");
		await req("POST", `/api/projects/${id}/linked`, { path: blocks });
		await req("POST", `/api/projects/${id}/linked`, { path: aem });
		const r = (await req("GET", `/api/projects/${id}/migration`)).json as unknown as Migration;
		expect(r.linked).toBe(2);
		expect(r.sources.map((s) => s.name)).toEqual(["aem-site"]);
		expect(r.sources[0].scan.components[0]).toMatchObject({ name: "byline", kind: "agent" });
		expect(r.hours).toEqual({ agent: 6, standard: 2 });

		const saved = await req("PATCH", `/api/projects/${id}`, {
			migrationHours: { agent: 4.25, standard: 1 },
		});
		expect(saved.status).toBe(200);
		const again = (await req("GET", `/api/projects/${id}/migration`)).json as unknown as Migration;
		expect(again.hours).toEqual({ agent: 4.3, standard: 1 });
		const bad = await req("PATCH", `/api/projects/${id}`, { migrationHours: { agent: -1 } });
		expect(bad.status).toBe(400);
	});

	it("says why when no linked repository is an AEM project", async () => {
		await req("PATCH", `/api/projects/${id}`, { linked: [{ path: blocks }] });
		const r = (await req("GET", `/api/projects/${id}/migration`)).json as unknown as Migration;
		expect(r).toMatchObject({ linked: 1, sources: [] });
		expect(r.error).toContain("No AEM project");
	});
});
