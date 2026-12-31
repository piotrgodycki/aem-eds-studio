import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/server/app.js";
import { resetEds } from "../src/server/eds.js";
import { stopAll } from "../src/server/jobs.js";
import type { CacheSite, ClearedPage } from "../src/web/api.js";
import { isOwnHost, lockedBecause, outcome, pathsIn, summary } from "../src/web/cache.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const app = createApp({ key: null, webDir: undefined });
const KEY = "a-purge-key-of-adobes-cdn";
let tmp: string;
let site: string;
let id: string;

type Answer = CacheSite & { id: string; error?: string; pages?: ClearedPage[] };

async function req(method: string, url: string, body?: unknown, env?: object) {
	const res = await app.request(
		`http://127.0.0.1:4600${url}`,
		{
			method,
			headers: { host: "127.0.0.1:4600", "content-type": "application/json" },
			body: body === undefined ? undefined : JSON.stringify(body),
		},
		env,
	);
	return { status: res.status, json: (await res.json()) as Answer };
}

const clear = (body: object) => req("POST", `/api/projects/${id}/cache`, body);
const cacheSite = async (environment = "") =>
	(await req("GET", `/api/projects/${id}/cache?environment=${environment}`)).json;

function onGithub() {
	execFileSync("git", ["init", "-q"], { cwd: site });
	execFileSync("git", ["remote", "add", "origin", "https://github.com/acme/site.git"], {
		cwd: site,
	});
}

const lines = async (file: string) =>
	(await readFile(path.join(tmp, file), "utf-8").catch(() => "")).split("\n").filter(Boolean);
/** The arguments of every `eds cache clear`, without the studio's own flags. */
const calls = async () =>
	(await lines("calls"))
		.map((l) => (JSON.parse(l) as string[]).filter((a) => a !== "--json" && a !== "--no-color"))
		.filter((a) => a[0] === "cache");
/** The secrets the last `eds cache clear` got. */
const secrets = async () => JSON.parse((await lines("secrets")).at(-1) ?? "null");

const ue = (author: string) => ({
	source: "ue",
	url: `https://experience.adobe.com/#/@acme/aem/editor/canvas/${author}.adobeaemcloud.com/content/site/index.html`,
});
const twoEnvironments = () =>
	req("PATCH", `/api/projects/${id}`, {
		rumDomain: "www.acme.com",
		environments: [
			{ name: "Stage", content: ue("author-p1-e1"), site: "site-stage", live: false },
			{ name: "Production", content: ue("author-p1-e2"), site: "site-prod", live: true },
		],
	});

beforeEach(async () => {
	tmp = await mkdtemp(path.join(os.tmpdir(), "studio-cache-"));
	site = path.join(tmp, "site");
	await mkdir(site);
	await writeFile(path.join(site, "head.html"), "");
	vi.stubEnv("AEM_EDS_STUDIO_HOME", path.join(tmp, "home"));
	vi.stubEnv("EDS_BIN", path.join(here, "fixtures", "fake-eds.mjs"));
	vi.stubEnv("FAKE_EDS_LOG", path.join(tmp, "calls"));
	vi.stubEnv("FAKE_EDS_SECRETS_LOG", path.join(tmp, "secrets"));
	vi.stubEnv("GITHUB_TOKEN", "");
	vi.stubEnv("GH_TOKEN", "");
	vi.stubEnv("EDS_CDN_PURGE_KEY", "");
	vi.stubEnv("EDS_ADMIN_TOKEN", "");
	resetEds();
	id = (await req("POST", "/api/projects", { path: site })).json.id;
});
afterEach(async () => {
	stopAll();
	vi.unstubAllEnvs();
	await rm(tmp, { recursive: true, force: true, maxRetries: 5 });
});

describe("clearing the cache", () => {
	it("clears pages of the repository's site and looks at its domain", async () => {
		onGithub();
		await req("PATCH", `/api/projects/${id}`, { rumDomain: "www.acme.com" });
		vi.stubEnv("EDS_ADMIN_TOKEN", "the-persons-own-token");
		vi.stubEnv("EDS_CDN_PURGE_KEY", KEY);
		const r = await clear({ how: "hard", paths: ["/", "/products/espresso", "/"] });
		expect(r.status).toBe(200);
		expect(r.json.pages?.map((p) => p.path)).toEqual(["/", "/products/espresso"]);
		expect(await calls()).toEqual([
			// biome-ignore format: a command reads better on one line.
			["cache", "clear", "/", "/products/espresso", "--org", "acme", "--site", "site", "--domain", "www.acme.com"],
		]);
		expect((await secrets()).token).toBe("the-persons-own-token");
	});

	it("goes without a domain when the site has none", async () => {
		onGithub();
		expect((await clear({ how: "hard", paths: ["/a"] })).status).toBe(200);
		expect((await calls())[0]).not.toContain("--domain");
	});

	it("answers how each page went when one is refused, though the job fails", async () => {
		onGithub();
		vi.stubEnv("FAKE_EDS_CACHE_REFUSED", "/b");
		const r = await clear({ how: "hard", paths: ["/a", "/b"] });
		expect(r.status).toBe(200);
		expect(r.json.pages).toMatchObject([
			{ path: "/a", ok: true },
			{ path: "/b", ok: false, status: 403 },
		]);
	});

	it("passes on why eds failed when it cleared nothing", async () => {
		onGithub();
		vi.stubEnv("FAKE_EDS_CACHE_FAIL", "1");
		const r = await clear({ how: "hard", paths: ["/a"] });
		expect(r.status).toBe(500);
		expect(r.json.error).toBe("eds cache went wrong");
	});

	it("clears softly with the purge key, which never is an argument", async () => {
		onGithub();
		await req("PATCH", `/api/projects/${id}`, { rumDomain: "www.acme.com" });
		expect((await clear({ how: "soft", paths: ["/a"] })).json.error).toContain("purge key");
		vi.stubEnv("EDS_CDN_PURGE_KEY", KEY);
		expect((await clear({ how: "soft", paths: ["/a"] })).status).toBe(200);
		const [args] = await calls();
		expect(args).toContain("--soft");
		expect(args.join(" ")).not.toContain(KEY);
		expect((await secrets()).key).toBe(KEY);
	});

	it("clears the whole site only when its domain was typed", async () => {
		onGithub();
		await req("PATCH", `/api/projects/${id}`, { rumDomain: "www.acme.com" });
		vi.stubEnv("EDS_CDN_PURGE_KEY", KEY);
		for (const domain of [undefined, "", "www.acme.co"])
			expect((await clear({ how: "all", domain })).status).toBe(400);
		expect(await calls()).toEqual([]);
		// Pages sent along are not what it clears.
		expect((await clear({ how: "all", domain: "www.acme.com", paths: ["/a"] })).status).toBe(200);
		expect(await calls()).toEqual([
			// biome-ignore format: a command reads better on one line.
			["cache", "clear", "--org", "acme", "--site", "site", "--domain", "www.acme.com", "--all"],
		]);
	});

	it("never reaches the live domain from an environment visitors don't see", async () => {
		onGithub();
		vi.stubEnv("EDS_CDN_PURGE_KEY", KEY);
		expect((await twoEnvironments()).status).toBe(200);
		const stage = { environment: "Stage" };
		expect((await clear({ ...stage, how: "soft", paths: ["/a"] })).status).toBe(400);
		expect((await clear({ ...stage, how: "all", domain: "www.acme.com" })).status).toBe(400);
		expect((await clear({ how: "hard", paths: ["/a"] })).status).toBe(400);
		expect(await calls()).toEqual([]);

		expect((await clear({ ...stage, how: "hard", paths: ["/a"] })).status).toBe(200);
		await clear({ environment: "Production", how: "hard", paths: ["/a"] });
		expect(await calls()).toEqual([
			["cache", "clear", "/a", "--org", "acme", "--site", "site-stage"],
			// biome-ignore format: a command reads better on one line.
			["cache", "clear", "/a", "--org", "acme", "--site", "site-prod", "--domain", "www.acme.com"],
		]);
	});

	it.each([
		["no way", { paths: ["/a"] }],
		["an unknown way", { how: "--all", paths: ["/a"] }],
		["no pages", { how: "hard", paths: [] }],
		["pages that aren't a list", { how: "hard", paths: "/a" }],
		["a flag as a page", { how: "hard", paths: ["--all"] }],
		["every page at once", { how: "hard", paths: ["/*"] }],
		["over 20 pages", { how: "hard", paths: Array.from({ length: 21 }, (_, n) => `/p${n}`) }],
	])("refuses %s before running anything", async (_, body) => {
		onGithub();
		expect((await clear(body)).status).toBe(400);
		expect(await calls()).toEqual([]);
	});

	it("takes 20 pages, and needs the repository to know the site", async () => {
		const paths = Array.from({ length: 20 }, (_, n) => `/p${n}`);
		const homeless = await clear({ how: "hard", paths });
		expect(homeless.status).toBe(400);
		expect(homeless.json.error).toContain("no GitHub repository");
		onGithub();
		expect((await clear({ how: "hard", paths })).status).toBe(200);
	});

	it("isn't for a paired device", async () => {
		const r = await req(
			"POST",
			`/api/projects/${id}/cache`,
			{ how: "hard", paths: ["/a"] },
			{ remote: true },
		);
		expect([401, 403]).toContain(r.status);
		expect(await calls()).toEqual([]);
	});
});

describe("the site the cache card clears", () => {
	it("says the site, its domain and whether there is a key, never the key", async () => {
		expect(await cacheSite()).toEqual({ site: null, domain: null, hasKey: false });
		onGithub();
		await req("PATCH", `/api/projects/${id}`, { rumDomain: "www.acme.com" });
		vi.stubEnv("EDS_CDN_PURGE_KEY", KEY);
		expect(await cacheSite()).toEqual({ site: "acme/site", domain: "www.acme.com", hasKey: true });
		const key = (await req("GET", `/api/projects/${id}/cdn/token`)).json;
		expect(key).toMatchObject({ saved: false, env: true });
		expect(JSON.stringify(key)).not.toContain(KEY);
	});

	it("gives an environment its own site, and the domain only to the live one", async () => {
		onGithub();
		await twoEnvironments();
		expect(await cacheSite("Stage")).toMatchObject({ site: "acme/site-stage", domain: null });
		expect(await cacheSite("Production")).toMatchObject({
			site: "acme/site-prod",
			domain: "www.acme.com",
		});
	});
});

const SITE: CacheSite = { site: "Acme/site", domain: "www.acme.com", hasKey: true };

describe("the links pasted into the card", () => {
	it("become paths, without the query, the anchor and what is there twice", () => {
		const text =
			"https://www.acme.com/a?x=1#top\n/a\n  b/c  https://acme.com\nhttps://main--site--acme.aem.live/d";
		expect(pathsIn(text, SITE)).toEqual({ paths: ["/a", "/b/c", "/", "/d"], foreign: [] });
	});

	it("are left out when they are another site's", () => {
		const text = "https://www.other.com/a\nhttps://main--site--other.aem.live/b\n/c";
		expect(pathsIn(text, SITE)).toEqual({
			paths: ["/c"],
			foreign: ["www.other.com", "main--site--other.aem.live"],
		});
	});

	it("know the site's own addresses", () => {
		for (const host of ["ACME.com", "www.acme.com", "main--site--acme.aem.page"])
			expect(isOwnHost(host, SITE)).toBe(true);
		for (const host of ["shop.acme.com", "main--othersite--acme.aem.live", "acme.com.other.com"])
			expect(isOwnHost(host, SITE)).toBe(false);
		// Without a repository no aem.live address is known to be the site's.
		expect(isOwnHost("main--site--acme.aem.live", { ...SITE, site: null })).toBe(false);
	});
});

describe("how a page went", () => {
	const page = (more: Partial<ClearedPage>): ClearedPage => ({
		path: "/a",
		ok: true,
		status: 200,
		...more,
	});
	const of = (more: Partial<ClearedPage>, how: "soft" | "hard" | "all" = "hard") =>
		outcome(page(more), how, "www.acme.com");

	it("is good when the newest version is served, or there is no domain to look at", () => {
		expect(of({ served: "same" })).toMatchObject({ status: "pass", label: "New version" });
		expect(of({ served: "same" }, "all").detail).toContain("home page");
		expect(outcome(page({}), "hard", null)).toMatchObject({ status: "pass", label: "Cleared" });
	});

	it("tells an older version from one that couldn't be compared", () => {
		expect(of({ served: "different" })).toMatchObject({ status: "warn", label: "Still older" });
		expect(of({ served: "unknown" })).toMatchObject({ status: "warn", label: "Not compared" });
	});

	it("points to push invalidation only where it is what clears the CDN", () => {
		expect(of({ served: "different" }).fix).toContain("push invalidation");
		expect(of({ served: "different" }, "soft").fix).not.toContain("push invalidation");
	});

	it("points to the AEM token only when AEM refused it", () => {
		const refused = { ok: false, status: 403, message: "Not allowed" };
		expect(of(refused)).toMatchObject({ status: "fail", detail: "Not allowed." });
		expect(of(refused).fix).toContain("AEM token");
		expect(of(refused, "soft").fix).toBeUndefined();
		expect(of({ ...refused, status: 500 }).fix).toBeUndefined();
	});

	it("is summed up in one line", () => {
		const good = { path: "/a", outcome: of({ served: "same" }) };
		const old = { path: "/b", outcome: of({ served: "different" }) };
		expect(summary([good], "hard")).toBe("New version: /a");
		expect(summary([good, good], "hard")).toBe("All 2 pages are cleared.");
		expect(summary([good, old], "hard")).toBe("1 of 2 pages went well.");
		expect(summary([good], "all")).toBe("New version: the whole site");
	});
});

describe("the ways of Adobe's CDN", () => {
	it("can't be picked away from the live site, without its domain or without the key", () => {
		expect(lockedBecause(SITE, false)).toBeNull();
		expect(lockedBecause(SITE, true)).toMatchObject({ pill: "Live only", inSettings: false });
		expect(lockedBecause({ ...SITE, domain: null }, false)?.pill).toBe("Needs the domain");
		expect(lockedBecause({ ...SITE, hasKey: false }, false)?.pill).toBe("Needs the key");
	});
});
