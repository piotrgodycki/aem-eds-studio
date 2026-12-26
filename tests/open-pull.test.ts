import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openPull } from "../src/server/github.js";

describe("opening a pull request", () => {
	/** The GitHub paths that answer 403. */
	let refused: RegExp;

	beforeEach(() => {
		vi.stubEnv("GITHUB_TOKEN", "test");
		vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
			if (refused.test(url)) return Response.json({ message: "Not allowed" }, { status: 403 });
			if (url.includes("/pulls?")) return Response.json([]);
			if (url.endsWith("/pulls") && init?.method === "POST")
				return Response.json({ number: 5, html_url: "https://github.com/acme/site/pull/5" });
			return Response.json({ login: "tom", default_branch: "main" });
		});
	});
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.unstubAllEnvs();
	});
	const open = () => openPull("acme/site", "feature/STUDIO-1", "Hero", "", ["anna"]);

	it("answers the pull request alone when GitHub took everything", async () => {
		refused = /^$/;
		expect(await open()).toEqual({ number: 5, url: "https://github.com/acme/site/pull/5" });
	});

	it("answers the open pull request with what GitHub refused after it", async () => {
		refused = /assignees|requested_reviewers/;
		const pull = await open();
		expect(pull.number).toBe(5);
		expect(pull.warning).toContain("It isn't assigned to you");
		expect(pull.warning).toContain("The reviewers weren't asked");
	});

	it("fails when the pull request itself can't be opened", async () => {
		refused = /\/pulls$/;
		await expect(open()).rejects.toThrow();
	});
});
