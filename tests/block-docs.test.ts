import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/server/app.js";
import { resetEds } from "../src/server/eds.js";
import { stopAll } from "../src/server/jobs.js";
import { blockAbout, docsBranch } from "../src/server/validate.js";

const HOST = "127.0.0.1:4600";
const app = createApp({ key: null, webDir: undefined });
let tmp = "";
let site = "";
let log = "";
let id = "";

async function req(method: string, url: string, body?: unknown) {
	const res = await app.request(`http://${HOST}${url}`, {
		method,
		headers: { host: HOST, "content-type": "application/json" },
		body: body === undefined ? undefined : JSON.stringify(body),
	});
	return { status: res.status, json: (await res.json()) as Record<string, unknown> };
}
const save = (body: unknown, block = "hero") =>
	req("PUT", `/api/projects/${id}/blocks/${block}/docs`, body);

/** What `eds block docs` was called with, after the block's name. */
async function docsCalls(): Promise<string[][]> {
	const lines = (await readFile(log, "utf-8")).split("\n").filter(Boolean);
	return lines
		.map((l) => (JSON.parse(l) as string[]).filter((a) => !["--json", "--no-color"].includes(a)))
		.filter((a) => a[0] === "block" && a[1] === "docs")
		.map((a) => a.slice(2));
}

beforeAll(async () => {
	tmp = await mkdtemp(path.join(os.tmpdir(), "studio-docs-"));
	site = path.join(tmp, "site");
	await mkdir(site);
	await writeFile(path.join(site, "fstab.yaml"), "mountpoints: {}\n");
	log = path.join(tmp, "eds.log");
	process.env.AEM_EDS_STUDIO_HOME = path.join(tmp, "home");
	process.env.EDS_BIN = path.join(import.meta.dirname, "fixtures", "fake-eds.mjs");
	process.env.FAKE_EDS_LOG = log;
	process.env.GITHUB_TOKEN = "";
	process.env.GH_TOKEN = "";
	resetEds();
	id = (await req("POST", "/api/projects", { path: site })).json.id as string;
});
beforeEach(() => writeFile(log, ""));
afterAll(async () => {
	stopAll();
	await rm(tmp, { recursive: true, force: true });
});

describe("a block's docs", () => {
	it("are read without writing anything", async () => {
		const r = await req("GET", `/api/projects/${id}/blocks/hero/docs`);
		expect(r.json).toMatchObject({ name: "hero", readme: "missing" });
		expect(await docsCalls()).toEqual([["hero"]]);
	});

	it("give eds's own message for a block that isn't there", async () => {
		const r = await req("GET", `/api/projects/${id}/blocks/ghost/docs`);
		expect(r.json.error).toContain('There is no block "ghost"');
	});

	it("are refused for a block name that is a path", async () => {
		expect((await req("GET", `/api/projects/${id}/blocks/..%2Fscripts/docs`)).status).toBe(400);
		expect(await docsCalls()).toEqual([]);
	});

	it("are written in the folder of a project without GitHub", async () => {
		const r = await save({ about: "  The top\nof a page. " });
		expect(r.json).toEqual({
			docs: { name: "hero", about: "The top of a page.", readme: "current", fields: [] },
		});
		await save({});
		expect(await docsCalls()).toEqual([
			["hero", "--write", "--about", "The top of a page."],
			["hero", "--write"],
		]);
	});

	it("refuse an empty or a very long text and a block name that is a path", async () => {
		expect((await save({ about: "  " })).status).toBe(400);
		expect((await save({ about: "x".repeat(501) })).status).toBe(400);
		expect((await save({}, "..%2Fscripts")).status).toBe(400);
		expect(await docsCalls()).toEqual([]);
	});
});

describe("a block's docs in a GitHub project", () => {
	let opened: Array<{ head: string; title: string; body: string }> = [];
	let refuse = false;
	/** The branches with an open pull request. */
	let open: string[] = [];
	const git = (...args: string[]) => execFileSync("git", ["-C", site, ...args]);
	const commit = (text: string) => {
		const who = ["-c", "user.name=Test", "-c", "user.email=test@example.com"];
		git(...who, "commit", "-qm", text, "--allow-empty");
	};
	/** Stands in for the repository on GitHub: the studio reads owner/name from the end of origin's address. */
	const github = () => path.join(tmp, "github.com", "acme", "site.git");
	/** Puts a branch with one commit on GitHub. */
	const onGithub = (branch: string) => {
		commit("on GitHub");
		git("push", "-q", github(), `HEAD:refs/heads/${branch}`);
	};

	beforeEach(() => {
		open = [];
		opened = [];
		refuse = false;
		git("init", "-q");
		execFileSync("git", ["init", "-q", "--bare", github()]);
		git("remote", "add", "origin", github());
		process.env.GITHUB_TOKEN = "test";
		vi.stubGlobal("fetch", async (url: string | URL, init?: RequestInit) => {
			const at = String(url);
			if (at.includes("/pulls?"))
				return Response.json(
					open.map((ref, i) => ({
						number: i + 1,
						html_url: `https://github.com/acme/site/pull/${i + 1}`,
						head: { ref, repo: { full_name: "acme/site" } },
					})),
				);
			if (at.endsWith("/pulls") && init?.method === "POST") {
				if (refuse) return Response.json({ message: "Server Error" }, { status: 500 });
				opened.push(JSON.parse(String(init.body)));
				return Response.json({ number: 9, html_url: "https://github.com/acme/site/pull/9" });
			}
			return Response.json({ login: "tom", default_branch: "main" });
		});
	});
	afterEach(async () => {
		vi.unstubAllGlobals();
		process.env.GITHUB_TOKEN = "";
		delete process.env.FAKE_EDS_DOCS_SAME;
		await req("PATCH", `/api/projects/${id}`, { ticketKey: "" });
		await rm(path.join(site, ".git"), { recursive: true, force: true });
		await rm(github(), { recursive: true, force: true });
	});

	it("go on their own branch with a pull request, and the next save adds to it", async () => {
		const first = await save({ about: "The top of a page." });
		const branch = String(first.json.branch);
		expect(branch).toMatch(/^docs\/hero-[a-z0-9]+$/);
		expect(first.json.pull).toMatchObject({ number: 9 });
		expect(opened).toMatchObject([{ head: branch, title: "docs(blocks): hero" }]);
		expect(opened[0].body).toContain("blocks/hero/README.md");

		onGithub(branch);
		const second = await save({ branch });
		expect(second.json.branch).toBe(branch);
		expect(await docsCalls()).toEqual([
			["hero", "--branch", branch, "--about", "The top of a page."],
			["hero", "--branch", branch],
		]);
	});

	it("go on the ticket's branch when the project uses tickets, and ask for it otherwise", async () => {
		await req("PATCH", `/api/projects/${id}`, { ticketKey: "STUDIO" });
		expect((await save({})).json).toMatchObject({ ticket: true });
		expect(await docsCalls()).toEqual([]);
		const r = await save({ ticket: { type: "feature", number: "7" } });
		expect(r.json.branch).toBe("feature/STUDIO-7");
		expect(opened).toMatchObject([{ head: "feature/STUDIO-7" }]);
	});

	it("add to the block's open pull request, not to another block's", async () => {
		open = ["docs/hero-large-abc", "docs/hero-abc"];
		onGithub("docs/hero-abc");
		const r = await save({});
		expect(r.json).toMatchObject({ branch: "docs/hero-abc", pull: { number: 2 } });
		expect(opened).toEqual([]);
	});

	it("start a new branch when the earlier one is gone, or can't take a commit", async () => {
		expect((await save({ branch: "docs/hero-gone" })).json.branch).not.toBe("docs/hero-gone");
		open = ["docs/hero-abc"];
		onGithub("docs/hero-abc");
		git("switch", "-q", "--orphan", "other");
		commit("another history");
		git("branch", "docs/hero-abc");
		const r = await save({});
		expect(r.json.branch).toMatch(/^docs\/hero-/);
		expect(r.json.branch).not.toBe("docs/hero-abc");
	});

	it("open no pull request when the repository already says the same", async () => {
		process.env.FAKE_EDS_DOCS_SAME = "1";
		const r = await save({});
		expect(r.json).toMatchObject({ note: expect.stringContaining("already says this") });
		expect(r.json).not.toHaveProperty("branch");
		expect(opened).toEqual([]);
	});

	it("open the pull request a pushed branch still lacks", async () => {
		process.env.FAKE_EDS_DOCS_SAME = "1";
		onGithub("docs/hero-abc");
		const r = await save({ branch: "docs/hero-abc" });
		expect(r.json).toMatchObject({ branch: "docs/hero-abc", pull: { number: 9 } });
	});

	it("are written in the folder when you are on the branch yourself", async () => {
		await req("PATCH", `/api/projects/${id}`, { ticketKey: "STUDIO" });
		git("symbolic-ref", "HEAD", "refs/heads/bug/STUDIO-7");
		const r = await save({ ticket: { type: "bug", number: "7" } });
		expect(r.json.note).toContain("bug/STUDIO-7");
		expect(await docsCalls()).toEqual([["hero", "--write"]]);
		expect(opened).toEqual([]);
	});

	it("stay on their own branch when you are on it, or when its last push failed", async () => {
		open = ["docs/hero-abc"];
		commit("first");
		onGithub("docs/hero-abc");
		git("switch", "-qc", "docs/hero-abc", "HEAD~1");
		expect((await save({})).json.note).toContain("docs/hero-abc");
		git("pull", "-q", "origin", "docs/hero-abc");
		commit("not pushed");
		git("switch", "-qc", "other");
		expect((await save({})).json.branch).toBe("docs/hero-abc");
	});

	it("open no pull request when eds fails", async () => {
		const r = await save({}, "ghost");
		expect(r.status).toBe(500);
		expect(r.json.error).toContain('There is no block "ghost"');
		expect(opened).toEqual([]);
	});

	it("keep the branch when the pull request can't be opened", async () => {
		refuse = true;
		const r = await save({});
		expect(r.status).toBe(200);
		expect(r.json).toMatchObject({ docs: { readme: "current" }, error: expect.any(String) });
		expect(r.json.branch).toMatch(/^docs\/hero-/);
		expect(r.json).not.toHaveProperty("pull");
	});

	it("never go on a branch that isn't this block's", async () => {
		for (const branch of [
			"main",
			"docs/cards-1",
			"docs/hero",
			"docs/hero-large-abc",
			"docs/hero-1 --force",
		])
			expect((await save({ branch })).status).toBe(400);
		expect(await docsCalls()).toEqual([]);
	});
});

describe("what comes in", () => {
	it("is one line of text, up to 500 characters", () => {
		expect(blockAbout("a\n\n b")).toBe("a b");
		expect(blockAbout("x".repeat(500))).toHaveLength(500);
		expect(() => blockAbout(7)).toThrow("Say what the block is for.");
	});
	it("names this block's documentation branch or none", () => {
		expect(docsBranch(undefined, "hero")).toBeUndefined();
		expect(docsBranch("docs/hero-abc", "hero")).toBe("docs/hero-abc");
		expect(() => docsBranch("docs/hero-abc", "cards")).toThrow();
	});
});
