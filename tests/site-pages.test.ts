import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/server/app.js";
import { resetEds } from "../src/server/eds.js";
import { stopAll } from "../src/server/jobs.js";
import type { SitePages } from "../src/web/api.js";

vi.mock("../src/server/aem-connection.js", async (original) => ({
	...(await original<typeof import("../src/server/aem-connection.js")>()),
	aemConnections: async () => [{ agent: "claude", name: "Claude Code", status: "signed-in" }],
}));

const here = path.dirname(fileURLToPath(import.meta.url));
const app = createApp({ key: null, webDir: undefined });
let tmp: string;
let log: string;
let count = 0;

const req = async (method: string, at: string, body?: unknown) => {
	const res = await app.request(`http://127.0.0.1:4600${at}`, {
		method,
		headers: { host: "127.0.0.1:4600", "content-type": "application/json" },
		body: body === undefined ? undefined : JSON.stringify(body),
	});
	return { status: res.status, json: (await res.json()) as Record<string, unknown> };
};
/** The arguments of each eds call, without the ones every call has. */
const calls = async () =>
	(await readFile(log, "utf-8").catch(() => ""))
		.split("\n")
		.filter(Boolean)
		.map((l) => (JSON.parse(l) as string[]).filter((a) => a !== "--json" && a !== "--no-color"))
		.filter((a) => a[0] !== "--version");
const lists = async () => (await calls()).filter((a) => a.join(" ").startsWith("content list"));
const flag = (call: string[], name: string) => call[call.indexOf(name) + 1];

/** A project of its own for each test, so no list is kept from another. */
async function newProject(files: Record<string, string>): Promise<string> {
	const site = path.join(tmp, `site-${++count}`);
	await mkdir(site);
	for (const [name, text] of Object.entries({ "head.html": "", ...files }))
		await writeFile(path.join(site, name), text);
	execFileSync("git", ["init", "-q"], { cwd: site });
	execFileSync("git", ["remote", "add", "origin", "https://github.com/acme/site.git"], {
		cwd: site,
	});
	const { json } = await req("POST", "/api/projects", { path: site });
	return `/api/projects/${json.id}`;
}
const pages = async (url: string, query = "") =>
	(await req("GET", `${url}/pages${query}`)).json as unknown as SitePages;
const stateOf = (list: SitePages, at: string) => list.pages.find((p) => p.at === at)?.state;

beforeAll(async () => {
	tmp = await mkdtemp(path.join(os.tmpdir(), "studio-pages-"));
	log = path.join(tmp, "eds.log");
	vi.stubEnv("AEM_EDS_STUDIO_HOME", path.join(tmp, "home"));
	vi.stubEnv("EDS_BIN", path.join(here, "fixtures", "fake-eds.mjs"));
	vi.stubEnv("FAKE_EDS_LOG", log);
	vi.stubEnv("GITHUB_TOKEN", "");
	vi.stubEnv("GH_TOKEN", "");
	resetEds();
});
afterAll(async () => {
	stopAll();
	vi.unstubAllEnvs();
	resetEds();
	await rm(tmp, { recursive: true, force: true });
});
beforeEach(() => rm(log, { force: true }));
afterEach(() => {
	vi.unstubAllGlobals();
	vi.stubEnv("FAKE_EDS_LIST_ERROR", "");
	vi.stubEnv("FAKE_EDS_LIST_GATE", "");
	vi.stubEnv("FAKE_EDS_PREVIEW_STATUS", "");
});

describe("the pages of a site in DA", () => {
	const da = () =>
		newProject({ "fstab.yaml": "mountpoints:\n  /: https://content.da.live/acme/site/\n" });

	it("are read once and kept, and read again only when asked", async () => {
		const url = await da();
		const first = await pages(url);
		expect(first).toMatchObject({
			source: "da",
			more: false,
			preview: "https://main--site--acme.aem.page",
			live: "https://main--site--acme.aem.live",
		});
		expect(first.pages.map((p) => p.at)).toEqual(["/index", "/quiz", "/blog/post"]);
		expect((await pages(url)).readAt).toBe(first.readAt);
		expect(await lists()).toEqual([["content", "list"]]);
		await pages(url, "?fresh=1");
		expect(await lists()).toHaveLength(2);
	});

	it("are read once for two asks at the same time", async () => {
		const url = await da();
		const [a, b] = await Promise.all([pages(url), pages(url)]);
		expect(a.readAt).toBe(b.readAt);
		expect(await lists()).toHaveLength(1);
	});

	it("stay as last read when a new reading fails, which says why", async () => {
		const url = await da();
		const { readAt } = await pages(url);
		vi.stubEnv("FAKE_EDS_LIST_ERROR", "DA refused to list the pages.");
		const failed = await req("GET", `${url}/pages?fresh=1`);
		expect(failed).toEqual({ status: 500, json: { error: "DA refused to list the pages." } });
		expect((await pages(url)).readAt).toBe(readAt);
		vi.stubEnv("FAKE_EDS_LIST_ERROR", "");
		expect((await pages(url, "?fresh=1")).readAt).not.toBe(readAt);
	});

	it("are read from the site the saved link opens", async () => {
		const url = await da();
		const content = { source: "da", url: "https://da.live/edit#/other/pages" };
		await req("PATCH", url, { content });
		await pages(url);
		const [call] = await lists();
		expect([flag(call, "--org"), flag(call, "--site")]).toEqual(["other", "pages"]);
	});

	it("show what the studio did since: a saved page is changed, a published one is live", async () => {
		const url = await da();
		await pages(url);
		const file = "tmp/eds-cli/content/index-1700000000.html";
		for (const at of ["/index", "/blog/post"])
			await req("POST", `${url}/content/put`, { path: at, file });
		await req("POST", `${url}/content/publish`, { path: "/quiz", latest: true });
		const now = await pages(url);
		expect(stateOf(now, "/index")).toBe("changed");
		const home = now.pages.find((p) => p.at === "/index");
		expect(Date.now() - Date.parse(home?.modified ?? "")).toBeLessThan(60_000);
		expect(home?.modifiedBy).toBeNull();
		// Never published, so a save doesn't make it changed.
		expect(stateOf(now, "/blog/post")).toBe("new");
		expect(stateOf(now, "/quiz")).toBe("live");
		const quiz = now.pages.find((p) => p.at === "/quiz");
		expect(Date.now() - Date.parse(quiz?.published ?? "")).toBeLessThan(60_000);
		expect(await lists()).toHaveLength(1);
	});

	it("keep a page published while the list was being read", async () => {
		const url = await da();
		const gate = path.join(tmp, "gate");
		vi.stubEnv("FAKE_EDS_LIST_GATE", gate);
		const reading = pages(url);
		await vi.waitFor(async () => expect(await lists()).toHaveLength(1));
		await req("POST", `${url}/content/publish`, { path: "/quiz" });
		await writeFile(gate, "");
		expect(stateOf(await reading, "/quiz")).toBe("live");
		expect(stateOf(await pages(url), "/quiz")).toBe("live");
		// The next reading is the site's own word again.
		expect(stateOf(await pages(url, "?fresh=1"), "/quiz")).toBe("changed");
	});

	it("are previewed as they are now before one is published from Sites, and only there", async () => {
		const url = await da();
		await req("POST", `${url}/content/publish`, { path: "/quiz", latest: true });
		await req("POST", `${url}/content/publish`, { path: "/quiz" });
		const at = ["/quiz", "--org", "acme", "--site", "site"];
		expect(await calls()).toEqual([
			["preview", ...at],
			["publish", ...at],
			["publish", ...at],
		]);
	});

	it.each([
		[403, 403, true],
		[500, 500, false],
	])("are not published when the preview answers %i", async (answer, status, refused) => {
		const url = await da();
		await pages(url);
		vi.stubEnv("FAKE_EDS_PREVIEW_STATUS", String(answer));
		const r = await req("POST", `${url}/content/publish`, { path: "/quiz", latest: true });
		expect(r).toEqual({ status, json: { error: `Preview answered ${answer}`, refused } });
		expect((await calls()).some((a) => a[0] === "publish")).toBe(false);
		expect(stateOf(await pages(url), "/quiz")).toBe("changed");
	});

	it("say whether the preview has the page, asking only the site's own address", async () => {
		const url = await da();
		const asked: string[] = [];
		vi.stubGlobal("fetch", async (at: string) => {
			asked.push(at);
			return new Response(null, { status: at.endsWith("/quiz") ? 200 : 404 });
		});
		expect((await req("GET", `${url}/pages/preview?path=/quiz`)).json).toEqual({ found: true });
		expect((await req("GET", `${url}/pages/preview?path=/gone`)).json).toEqual({ found: false });
		await req("GET", `${url}/pages/preview?path=/es/index`);
		expect(asked).toEqual([
			"https://main--site--acme.aem.page/quiz",
			"https://main--site--acme.aem.page/gone",
			"https://main--site--acme.aem.page/es/",
		]);
		const outside = await req("GET", `${url}/pages/preview?path=.evil.example/x`);
		expect(outside.status).toBe(400);
		expect(asked).toHaveLength(3);
	});
});

describe("the pages of a site in AEM", () => {
	const link = (author: string) => ({
		source: "ue",
		url: `https://experience.adobe.com/#/@acme/aem/editor/canvas/${author}.adobeaemcloud.com/content/site/index.html`,
	});
	const inAem = async () => {
		const url = await newProject({ "component-models.json": "[]" });
		await req("PATCH", url, {
			environments: [
				{ name: "Production", content: link("author-p1-e2"), site: "site-prod", live: true },
				{ name: "Stage", content: link("author-p1-e1"), site: "site", live: false },
			],
		});
		return url;
	};

	it("are kept for each environment on its own", async () => {
		const url = await inAem();
		const prod = await pages(url, "?environment=Production");
		const stage = await pages(url, "?environment=Stage");
		expect(prod.live).toBe("https://main--site-prod--acme.aem.live");
		expect(stage.live).toBe("https://main--site--acme.aem.live");
		expect((await lists()).map((c) => flag(c, "--author"))).toEqual([
			"author-p1-e2.adobeaemcloud.com",
			"author-p1-e1.adobeaemcloud.com",
		]);
		await req("POST", `${url}/content/publish`, {
			path: "/quiz",
			environment: "Stage",
			latest: true,
		});
		expect(stateOf(await pages(url, "?environment=Stage"), "/quiz")).toBe("live");
		expect(stateOf(await pages(url, "?environment=Production"), "/quiz")).toBe("changed");
		// AEM publishes the page as it is, so nothing is previewed first.
		expect((await calls()).some((a) => a[0] === "preview")).toBe(false);
		expect((await req("GET", `${url}/pages`)).status).toBe(400);
		const asked: string[] = [];
		vi.stubGlobal("fetch", async (at: string) => {
			asked.push(at);
			return new Response(null);
		});
		await req("GET", `${url}/pages/preview?path=/quiz&environment=Production`);
		expect(asked).toEqual(["https://main--site-prod--acme.aem.page/quiz"]);
	});

	it("are listed, saved and published without the agent's model, which only a proposal takes", async () => {
		const url = await inAem();
		await req("PATCH", url, { model: { agent: "claude", model: "opus" } });
		const on = { path: "/quiz", environment: "Stage" };
		await pages(url, "?environment=Stage");
		await req("POST", `${url}/content/put`, {
			...on,
			file: "tmp/eds-cli/content/quiz-1700000000.html",
		});
		await req("POST", `${url}/content/publish`, on);
		await req("POST", `${url}/content/propose`, { ...on, change: "Shorter" });
		const put = (await calls()).find((c) => c[1] === "put") ?? [];
		expect(flag(put, "--site")).toBe("site");
		const withModel = (await calls()).filter((c) => c.includes("--model"));
		expect(withModel.map((c) => c[1])).toEqual(["propose"]);
		expect(await calls()).toHaveLength(5);
	});
});
