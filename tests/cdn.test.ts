import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/server/app.js";
import { type CdnConfig, cdnPlaces, pickCdn } from "../src/server/cdn.js";
import { resetEds } from "../src/server/eds.js";
import { stopAll } from "../src/server/jobs.js";
import type { Project } from "../src/server/projects.js";
import type { CdnSource } from "../src/web/api.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const app = createApp({ key: null, webDir: undefined });
let tmp: string;
let site: string;
let id: string;

type Answer = Project & { error?: string; source?: CdnSource | null };

async function req(method: string, url: string, body?: unknown) {
	const res = await app.request(`http://127.0.0.1:4600${url}`, {
		method,
		headers: { host: "127.0.0.1:4600", "content-type": "application/json" },
		body: body === undefined ? undefined : JSON.stringify(body),
	});
	return { status: res.status, json: (await res.json()) as Answer };
}

/** Links a repository whose CDN settings are `config` (what the fake eds answers for it). */
async function link(name: string, config?: object) {
	const dir = path.join(tmp, name);
	await mkdir(dir);
	execFileSync("git", ["init", "-q"], { cwd: dir });
	if (config) await writeFile(path.join(dir, "fake-cdn.json"), JSON.stringify(config));
	expect((await req("POST", `/api/projects/${id}/linked`, { path: dir })).status).toBe(201);
}

function onGithub() {
	execFileSync("git", ["init", "-q"], { cwd: site });
	execFileSync("git", ["remote", "add", "origin", "https://github.com/acme/site.git"], {
		cwd: site,
	});
}

const source = async () => (await req("GET", `/api/projects/${id}/cdn`)).json.source;
const calls = async () =>
	(await readFile(path.join(tmp, "calls"), "utf-8"))
		.split("\n")
		.filter(Boolean)
		.map((l) => JSON.parse(l) as string[]);

beforeEach(async () => {
	tmp = await mkdtemp(path.join(os.tmpdir(), "studio-cdn-"));
	site = path.join(tmp, "site");
	await mkdir(site);
	await writeFile(path.join(site, "head.html"), "");
	await writeFile(path.join(tmp, "calls"), "");
	vi.stubEnv("AEM_EDS_STUDIO_HOME", path.join(tmp, "home"));
	vi.stubEnv("EDS_BIN", path.join(here, "fixtures", "fake-eds.mjs"));
	vi.stubEnv("FAKE_EDS_LOG", path.join(tmp, "calls"));
	vi.stubEnv("GITHUB_TOKEN", "");
	vi.stubEnv("GH_TOKEN", "");
	resetEds();
	id = (await req("POST", "/api/projects", { path: site })).json.id;
});
afterEach(async () => {
	stopAll();
	vi.unstubAllEnvs();
	await rm(tmp, { recursive: true, force: true, maxRetries: 5 });
});

describe("the CDN screen", () => {
	it("says there are no settings when neither the project nor a linked repository has them", async () => {
		await link("blocks");
		expect(await source()).toBeNull();
	});

	it("reads the rules from the linked repository that has them", async () => {
		await link("blocks");
		await link("cloud", { files: ["config/cdn.yaml"], origin: "main--site--acme.aem.live" });
		expect(await source()).toMatchObject({
			linked: "cloud",
			config: { files: ["config/cdn.yaml"], origin: "main--site--acme.aem.live" },
		});
	});

	it("takes the project's own rules first, and rules anywhere before a setup folder", async () => {
		await writeFile(
			path.join(site, "fake-cdn.json"),
			JSON.stringify({ setups: [{ type: "fastly", host: "www.acme.com" }] }),
		);
		await link("cloud", { files: ["config/cdn.yaml"] });
		expect((await source())?.linked).toBe("cloud");

		await writeFile(path.join(site, "fake-cdn.json"), JSON.stringify({ files: ["cdn.yaml"] }));
		const own = await source();
		expect(own?.config.files).toEqual(["cdn.yaml"]);
		expect(own?.linked).toBeUndefined();
	});

	it("shows a file it can't read rather than nothing", async () => {
		await link("cloud", { problems: [{ file: "cdn.yaml", message: "Not valid YAML, line 3." }] });
		expect((await source())?.config.problems).toHaveLength(1);
	});

	it("writes the first settings for the site's domain, into the project", async () => {
		const early = await req("POST", `/api/projects/${id}/cdn`, { type: "fastly" });
		expect(early.status).toBe(400);
		expect(early.json.error).toContain("domain");

		await req("PATCH", `/api/projects/${id}`, { rumDomain: "www.acme.com" });
		const homeless = await req("POST", `/api/projects/${id}/cdn`, { type: "fastly" });
		expect(homeless.status).toBe(400);
		expect(homeless.json.error).toContain("no GitHub repository");

		onGithub();
		expect((await req("POST", `/api/projects/${id}/cdn`, { type: "fastly" })).status).toBe(201);
		expect(
			(await calls()).find((a) => a.includes("setup"))?.filter((a) => !a.startsWith("--no")),
		).toEqual(expect.arrayContaining(["cdn", "setup", "fastly", "--host", "www.acme.com"]));
		expect((await source())?.config.setups).toEqual([{ type: "fastly", host: "www.acme.com" }]);
	});

	it("refuses a CDN it doesn't know, before running anything", async () => {
		onGithub();
		await req("PATCH", `/api/projects/${id}`, { rumDomain: "www.acme.com" });
		const r = await req("POST", `/api/projects/${id}/cdn`, { type: "--help" });
		expect(r.status).toBe(400);
		expect(r.json.error).toBe("Pick the CDN.");
		expect((await calls()).some((a) => a.includes("setup"))).toBe(false);
	});

	it("passes on why eds failed", async () => {
		onGithub();
		await req("PATCH", `/api/projects/${id}`, { rumDomain: "www.acme.com" });
		vi.stubEnv("FAKE_EDS_CDN_FAIL", "1");
		const show = await req("GET", `/api/projects/${id}/cdn`);
		expect(show.status).toBe(500);
		expect(show.json.error).toContain("eds cdn show went wrong");
		const setup = await req("POST", `/api/projects/${id}/cdn`, { type: "fastly" });
		expect(setup.status).toBe(500);
		expect(setup.json.error).toContain("eds cdn setup went wrong");
	});

	it("names a linked GitHub repository, for the links to it", () => {
		const linked = [{ name: "acme/cloud", repo: "acme/cloud", path: "/linked/acme/cloud" }];
		expect(cdnPlaces({ path: "/site" } as Project, linked)).toEqual([
			{ path: "/site" },
			{ linked: "acme/cloud", repo: "acme/cloud", path: "/linked/acme/cloud" },
		]);
	});

	it("doesn't let a file it can't read hide settings elsewhere", () => {
		const of = (part: Partial<CdnConfig>) => ({
			config: { files: [], setups: [], problems: [], ...part },
		});
		const [broken, setup, rules] = [
			of({ problems: [{}] }),
			of({ setups: [{}] }),
			of({ files: ["cdn.yaml"] }),
		];
		expect(pickCdn([broken, setup, rules])).toBe(rules);
		expect(pickCdn([broken, setup])).toBe(setup);
		expect(pickCdn([broken])).toBe(broken);
	});
});
