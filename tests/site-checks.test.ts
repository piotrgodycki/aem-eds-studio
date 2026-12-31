import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/server/app.js";
import { resetEds } from "../src/server/eds.js";
import { stopAll } from "../src/server/jobs.js";
import { oldAddresses } from "../src/server/site-checks.js";
import type { SiteChecks } from "../src/web/api.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const app = createApp({ key: null, webDir: undefined });
const LIVE = "main--site--acme.aem.live";
const PAGE = "main--site--acme.aem.page";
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
const calls = async (command: string) =>
	(await readFile(log, "utf-8").catch(() => ""))
		.split("\n")
		.filter(Boolean)
		.map((l) => (JSON.parse(l) as string[]).filter((a) => a !== "--json" && a !== "--no-color"))
		.filter((a) => a.join(" ").startsWith(command));
/** What the crawl got as a list in a file. */
const given = async (call: string[], option: string) =>
	JSON.parse(await readFile(call[call.indexOf(option) + 1], "utf-8"));

async function newProject(): Promise<string> {
	const site = path.join(tmp, `site-${++count}`);
	await mkdir(site);
	await writeFile(path.join(site, "head.html"), "");
	await writeFile(
		path.join(site, "fstab.yaml"),
		"mountpoints:\n  /: https://content.da.live/acme/site/\n",
	);
	execFileSync("git", ["init", "-q"], { cwd: site });
	execFileSync("git", ["remote", "add", "origin", "https://github.com/acme/site.git"], {
		cwd: site,
	});
	const { json } = await req("POST", "/api/projects", { path: site });
	return `/api/projects/${json.id}`;
}
const checks = async (url: string) =>
	(await req("GET", `${url}/checks`)).json as unknown as SiteChecks;
/** Starts a crawl and answers what the screens get once it has ended. */
async function crawled(url: string, body: object = {}): Promise<SiteChecks> {
	expect((await req("POST", `${url}/checks`, { host: LIVE, ...body })).status).toBe(202);
	return vi.waitFor(async () => {
		const now = await checks(url);
		if (now.running || !(now.check || now.error)) throw new Error("Still crawling.");
		return now;
	});
}

beforeAll(async () => {
	tmp = await mkdtemp(path.join(os.tmpdir(), "studio-checks-"));
	log = path.join(tmp, "eds.log");
	vi.stubEnv("AEM_EDS_STUDIO_HOME", path.join(tmp, "home"));
	vi.stubEnv("EDS_BIN", path.join(here, "fixtures", "fake-eds.mjs"));
	vi.stubEnv("FAKE_EDS_LOG", log);
	vi.stubEnv("GITHUB_TOKEN", "test");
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
	vi.stubEnv("FAKE_EDS_AUDIT_GATE", "");
	vi.stubEnv("FAKE_EDS_AUDIT_ERROR", "");
	vi.stubEnv("FAKE_EDS_SITEMAP_SAME", "");
	vi.stubEnv("FAKE_EDS_SITEMAP_ERROR", "");
});

describe("a crawl", () => {
	it("never starts by itself", async () => {
		const url = await newProject();
		expect(await checks(url)).toEqual({
			check: null,
			running: null,
			error: null,
			hosts: [LIVE, PAGE],
			editors: null,
			old: [],
		});
		expect(await calls("audit")).toEqual([]);
	});

	it("opens the picked address, and gets the pages Sites knows are published", async () => {
		const url = await newProject();
		await req("GET", `${url}/pages`);
		const { check, editors } = await crawled(url);
		expect(check?.audit.origin).toBe(`https://${LIVE}`);
		const [call] = await calls("audit site");
		expect(call.slice(2, 6)).toEqual(["--domain", LIVE, "--alias", PAGE]);
		// /blog/post was never published.
		expect(await given(call, "--pages")).toEqual(["/index", "/quiz"]);
		expect(editors?.["/quiz"]).toBe("https://da.live/edit#/acme/site/quiz");
	});

	it("starts with the domain visitors use", async () => {
		const url = await newProject();
		await req("PATCH", url, { rumDomain: "www.example.com" });
		expect((await checks(url)).hosts).toEqual(["www.example.com", LIVE, PAGE]);
	});

	it("opens only the site's own addresses", async () => {
		const url = await newProject();
		expect((await req("POST", `${url}/checks`, { host: "example.com" })).status).toBe(400);
		expect(await calls("audit")).toEqual([]);
	});

	it("says how far it is, and a second start joins it", async () => {
		const gate = path.join(tmp, "gate");
		vi.stubEnv("FAKE_EDS_AUDIT_GATE", gate);
		const url = await newProject();
		const start = () => req("POST", `${url}/checks`, { host: LIVE, old: "/old" });
		const both = await Promise.all([start(), start()]);
		expect(both.map((r) => r.status)).toEqual([202, 202]);
		await vi.waitFor(async () =>
			expect((await checks(url)).running).toMatchObject({ done: 10, found: 42 }),
		);
		await req("POST", `${url}/checks`, { host: LIVE });
		await writeFile(gate, "");
		await vi.waitFor(async () => expect((await checks(url)).check).not.toBeNull());
		expect(await calls("audit site")).toHaveLength(1);
	});

	it("that failed says why, and leaves what the last one found", async () => {
		const url = await newProject();
		const { check } = await crawled(url);
		vi.stubEnv("FAKE_EDS_AUDIT_ERROR", "The site doesn't answer.");
		await req("POST", `${url}/checks`, { host: LIVE });
		await vi.waitFor(async () =>
			expect((await checks(url)).error).toContain("The site doesn't answer."),
		);
		expect((await checks(url)).check).toEqual(check);
	});

	it("a person stopped is no error", async () => {
		vi.stubEnv("FAKE_EDS_AUDIT_GATE", path.join(tmp, "never"));
		const url = await newProject();
		await req("POST", `${url}/checks`, { host: LIVE });
		const { running } = await checks(url);
		await req("POST", `/api/jobs/${running?.job}/stop`, {});
		await vi.waitFor(async () => expect((await checks(url)).running).toBeNull());
		expect(await checks(url)).toMatchObject({ check: null, error: null });
	});

	it("asks for the old addresses again, also when the first try failed", async () => {
		const url = await newProject();
		vi.stubEnv("FAKE_EDS_AUDIT_ERROR", "No answer.");
		await crawled(url, { old: "/old.html\n/shop?id=1" });
		vi.stubEnv("FAKE_EDS_AUDIT_ERROR", "");
		const asked = async () => {
			const call = (await calls("audit site")).at(-1) ?? [];
			const old = await given(call, "--old");
			expect(call[call.indexOf("--limit") + 1]).toBe(String(2000 + old.length));
			return old;
		};
		expect((await crawled(url)).old).toEqual(["/old.html", "/shop?id=1"]);
		expect(await asked()).toEqual(["/old.html", "/shop?id=1"]);
		expect((await crawled(url, { old: "" })).old).toEqual([]);
		expect(await asked()).toEqual([]);
	});

	it("is kept for each environment, and only the live one has the domain", async () => {
		const url = await newProject();
		const content = (author: string) => ({
			source: "ue",
			url: `https://author-${author}.adobeaemcloud.com/ui`,
		});
		const { json } = await req("PATCH", url, {
			rumDomain: "www.example.com",
			environments: [
				{ name: "Stage", content: content("p1-e1"), site: "stage", live: false },
				{ name: "Production", content: content("p1-e2"), site: "site", live: true },
			],
		});
		expect(json.error).toBeUndefined();
		const of = async (name: string) =>
			(await req("GET", `${url}/checks?environment=${name}`)).json as unknown as SiteChecks;
		const stage = "main--stage--acme.aem.live";
		expect((await of("Stage")).hosts).toEqual([stage, "main--stage--acme.aem.page"]);
		expect((await of("Production")).hosts[0]).toBe("www.example.com");
		for (const [environment, host] of [
			["Stage", stage],
			["Production", "www.example.com"],
		]) {
			await req("POST", `${url}/checks`, { environment, host });
		}
		// Both at once: a crawl of one site is not a crawl of the other.
		for (const name of ["Stage", "Production"])
			await vi.waitFor(async () => expect((await of(name)).check).not.toBeNull());
		expect((await of("Stage")).check?.audit.origin).toBe(`https://${stage}`);
		expect((await of("Production")).check?.audit.origin).toBe("https://www.example.com");
	});
});

describe("old addresses", () => {
	it("are paths or whole addresses, one on a line or first in a CSV", () => {
		const pasted = [
			"Address,Visits",
			"https://www.example.com/a.html?id=2,120",
			'"/b";3',
			'"/list?ids=1,2",7',
			"/b",
			"",
			"//evil.example/c",
			"/café",
		];
		expect(oldAddresses(pasted.join("\r\n"))).toEqual([
			"/a.html?id=2",
			"/b",
			"/list?ids=1,2",
			"/caf%C3%A9",
		]);
	});
	it("are refused when there are none in the text", () => {
		expect(() => oldAddresses("old/page.html")).toThrow("no address");
		expect(oldAddresses(" \n")).toEqual([]);
	});
	it("are at most 5000", () => {
		const many = Array.from({ length: 5001 }, (_, i) => `/p${i}`).join("\n");
		expect(() => oldAddresses(many)).toThrow("5001");
	});
});

describe("a failure reported from a crawl", () => {
	it("says the crawl found it, and not the agent", async () => {
		const sent: string[] = [];
		vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
			if (init?.method !== "POST") return Response.json([]);
			if (String(url).endsWith("/issues")) sent.push(JSON.parse(String(init.body)).body);
			return Response.json({ number: 7, html_url: "https://github.com/acme/site/issues/7" });
		});
		const url = await newProject();
		const issue = { kind: "bug", title: "/pay answers 500", body: "It fails.", to: ["github"] };
		await req("POST", `${url}/issues`, { ...issue, found: true });
		await req("POST", `${url}/issues`, issue);
		expect(sent.map((body) => body.includes("Found by a crawl"))).toEqual([true, false]);
	});
});

describe("the sitemap's settings", () => {
	const github = () =>
		vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
			if (String(url).includes("/pulls?")) return Response.json([]);
			if (String(url).endsWith("/pulls") && init?.method === "POST")
				return Response.json({ number: 5, html_url: "https://github.com/acme/site/pull/5" });
			return Response.json({ login: "tom", default_branch: "main" });
		});
	const pull = { number: 5, url: "https://github.com/acme/site/pull/5" };

	it("need a crawl first", async () => {
		const url = await newProject();
		expect((await req("POST", `${url}/checks/sitemap`, { leaveOut: true })).status).toBe(400);
		expect(await calls("sitemap")).toEqual([]);
	});

	it("get what the person ticked, in a pull request the screen remembers", async () => {
		github();
		const url = await newProject();
		await req("PATCH", url, { rumDomain: "www.example.com" });
		await crawled(url);
		const { json } = await req("POST", `${url}/checks/sitemap`, { leaveOut: true, add: false });
		expect(json).toEqual({ pull, leftOut: ["/products"] });
		const [call] = await calls("sitemap setup");
		expect(call[3]).toMatch(/^sitemap\/\d{12}$/);
		expect(call.slice(4)).toEqual([
			...["--org", "acme", "--site", "site"],
			...["--exclude", "/nav", "/footer"],
			...["--domain", "www.example.com"],
		]);
		expect((await checks(url)).check?.pull).toEqual(pull);
		await req("POST", `${url}/checks/sitemap`, { leaveOut: false, add: true });
		const [, second] = await calls("sitemap setup");
		expect(second).not.toContain("--exclude");
		expect(second[second.indexOf("--include") + 1]).toBe("/products");
	});

	it("open no pull request when nothing changes", async () => {
		vi.stubEnv("FAKE_EDS_SITEMAP_SAME", "1");
		const url = await newProject();
		await crawled(url);
		const { json } = await req("POST", `${url}/checks/sitemap`, { leaveOut: true });
		expect(json.pull).toBeNull();
		expect((await checks(url)).check?.pull).toBeUndefined();
	});

	it("go on the ticket's branch when the project has tickets", async () => {
		github();
		const url = await newProject();
		await req("PATCH", url, { ticketKey: "STUDIO" });
		await crawled(url);
		await req("POST", `${url}/checks/sitemap`, { ticket: { type: "bug", number: "2" } });
		expect((await calls("sitemap setup"))[0][3]).toBe("bug/STUDIO-2");
	});

	it("that can't be written or applied say why", async () => {
		const url = await newProject();
		await crawled(url);
		vi.stubEnv("FAKE_EDS_SITEMAP_ERROR", "The site has settings of its own.");
		for (const at of ["sitemap", "sitemap/apply"]) {
			const { status, json } = await req("POST", `${url}/checks/${at}`, {});
			expect(status).toBe(500);
			expect(json.error).toContain("settings of its own");
		}
	});

	it("keep their pull request through the next crawl", async () => {
		github();
		const url = await newProject();
		await crawled(url);
		await req("POST", `${url}/checks/sitemap`, { leaveOut: true });
		expect((await crawled(url)).check?.pull).toEqual(pull);
	});

	it("open the pull request a first try left out, and none for a branch with nothing new", async () => {
		const url = await newProject();
		await req("PATCH", url, { ticketKey: "STUDIO" });
		await crawled(url);
		vi.stubEnv("FAKE_EDS_SITEMAP_SAME", "1");
		const ask = async () =>
			(await req("POST", `${url}/checks/sitemap`, { ticket: { type: "bug", number: "2" } })).json;
		github();
		expect((await ask()).pull).toEqual(pull);
		const refuse = (status: number, message: string) =>
			vi.stubGlobal("fetch", async (at: string) =>
				String(at).endsWith("/pulls")
					? Response.json({ message }, { status })
					: Response.json(String(at).includes("/pulls?") ? [] : { default_branch: "main" }),
			);
		refuse(422, "Validation Failed");
		expect(await ask()).toMatchObject({ pull: null });
		refuse(403, "Not allowed");
		expect((await ask()).error).toContain("Not allowed");
	});

	it("are applied to the project's own site", async () => {
		const url = await newProject();
		expect((await req("POST", `${url}/checks/sitemap/apply`, {})).json).toEqual({ ok: true });
		expect(await calls("sitemap apply")).toEqual([
			["sitemap", "apply", "--org", "acme", "--site", "site"],
		]);
	});
});
