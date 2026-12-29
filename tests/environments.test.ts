import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/server/app.js";
import { resetEds } from "../src/server/eds.js";
import { type Environment, environments } from "../src/server/environments.js";
import { stopAll } from "../src/server/jobs.js";
import {
	currentEnvironment,
	firstEnvironments,
	pickEnvironment,
	withoutEnvironment,
} from "../src/web/environments.js";

vi.mock("../src/server/aem-connection.js", async (original) => ({
	...(await original<typeof import("../src/server/aem-connection.js")>()),
	aemConnections: async () => [{ agent: "claude", name: "Claude Code", status: "signed-in" }],
}));

const link = (author: string) => ({
	source: "ue" as const,
	url: `https://experience.adobe.com/#/@acme/aem/editor/canvas/${author}.adobeaemcloud.com/content/site/index.html`,
});
const prod: Environment = {
	name: "Production",
	content: link("author-p1-e2"),
	site: "site-prod",
	live: true,
};
const stage: Environment = {
	name: "Stage",
	content: link("author-p1-e1"),
	site: "site",
	live: false,
};

describe("a list of environments", () => {
	it("is kept as given, trimmed and in lower case where addresses are", () => {
		expect(environments([prod, { ...stage, name: " Stage ", site: "Site" }])).toEqual([
			prod,
			stage,
		]);
		expect(environments([])).toBeUndefined();
		expect(environments(null)).toBeUndefined();
	});

	it.each([
		["no name", [prod, { ...stage, name: " " }], /Name each/],
		["the same name", [prod, { ...stage, name: "production" }], /same name/],
		["the same author", [prod, { ...stage, content: prod.content }], /same AEM author/],
		["the same site", [prod, { ...stage, site: "site-prod" }], /same Edge Delivery site/],
		["no link", [prod, { ...stage, content: { source: "ue", url: "" } }], /link of Stage/],
		[
			"a link without an author",
			[prod, { ...stage, content: { source: "ue", url: "https://experience.adobe.com/#/x" } }],
			/no AEM author/,
		],
		["a site that is an address", [prod, { ...stage, site: "stage.example.com" }], /site of Stage/],
		["two live ones", [prod, { ...stage, live: true }], /one environment visitors see/],
		["no live one", [{ ...prod, live: false }, stage], /one environment visitors see/],
		["something else than a list", "Stage", /list/],
	])("is refused with %s", (_, list, why) => {
		expect(() => environments(list)).toThrow(why);
	});
});

describe("the environment on show", () => {
	it("is one visitors don't see until another is picked, in that project only", () => {
		const project = { id: "one", environments: [prod, stage] };
		expect(currentEnvironment(project)).toBe(stage);
		pickEnvironment("one", "Production");
		expect(currentEnvironment(project)).toBe(prod);
		expect(currentEnvironment({ ...project, id: "two" })).toBe(stage);
		// Renamed in Project settings meanwhile.
		expect(currentEnvironment({ id: "one", environments: [stage] })).toBe(stage);
		expect(currentEnvironment({ id: "one" })).toBeUndefined();
	});

	it("starts from the project's one link as the live environment, and always keeps one live", () => {
		const github = { type: "github" as const, repo: "acme/Site" };
		const project = { id: "one", name: "site", path: "/site", source: github };
		const list = firstEnvironments(project, prod.content);
		expect(list.map((e) => [e.name, e.site, e.live])).toEqual([
			["Stage", "", false],
			["Production", "site", true],
		]);
		expect(withoutEnvironment([stage, prod], 1)).toEqual([{ ...stage, live: true }]);
		expect(withoutEnvironment([stage, prod], 0)).toEqual([prod]);
	});
});

describe("a page change in a project with environments", () => {
	const here = path.dirname(fileURLToPath(import.meta.url));
	const app = createApp({ key: null, webDir: undefined });
	let tmp: string;
	let log: string;
	let url: string;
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
			.map((l) => (JSON.parse(l) as string[]).filter((a) => !a.startsWith("--no-color")))
			.filter((a) => a.join(" ").includes(command));
	const flag = (call: string[], name: string) => call[call.indexOf(name) + 1];

	beforeAll(async () => {
		tmp = await mkdtemp(path.join(os.tmpdir(), "studio-env-"));
		log = path.join(tmp, "eds.log");
		const site = path.join(tmp, "site");
		await mkdir(site);
		await writeFile(path.join(site, "component-models.json"), "[]");
		await writeFile(path.join(site, "head.html"), "");
		// The repository names another author: what the environment says comes first.
		await writeFile(
			path.join(site, "fstab.yaml"),
			"mountpoints:\n  /: https://author-p1-e9.adobeaemcloud.com/bin/franklin.delivery/acme/site/main\n",
		);
		execFileSync("git", ["init", "-q"], { cwd: site });
		execFileSync("git", ["remote", "add", "origin", "https://github.com/acme/site.git"], {
			cwd: site,
		});
		vi.stubEnv("AEM_EDS_STUDIO_HOME", path.join(tmp, "home"));
		vi.stubEnv("EDS_BIN", path.join(here, "fixtures", "fake-eds.mjs"));
		vi.stubEnv("FAKE_EDS_LOG", log);
		vi.stubEnv("GITHUB_TOKEN", "");
		vi.stubEnv("GH_TOKEN", "");
		resetEds();
		const { json } = await req("POST", "/api/projects", { path: site });
		url = `/api/projects/${json.id}`;
	});
	afterAll(async () => {
		stopAll();
		vi.unstubAllEnvs();
		resetEds();
		await rm(tmp, { recursive: true, force: true });
	});
	beforeEach(async () => {
		await rm(log, { force: true });
		expect((await req("PATCH", url, { environments: [prod, stage] })).status).toBe(200);
	});

	it.each([
		["Stage", "author-p1-e1.adobeaemcloud.com"],
		["Production", "author-p1-e2.adobeaemcloud.com"],
	])("is made on the AEM author of %s", async (environment, author) => {
		const made = await req("POST", `${url}/content/propose`, {
			path: "/quiz",
			change: "Shorter",
			environment,
		});
		expect(made.status).toBe(200);
		expect(flag((await calls("content propose"))[0], "--author")).toBe(author);
		expect(flag((await calls("ue open"))[0], "--author")).toBe(author);
	});

	it("is saved and published on the author and the site of the environment it names", async () => {
		const file = "tmp/eds-cli/content/quiz-1700000000.html";
		await req("POST", `${url}/content/put`, { path: "/quiz", file, environment: "Production" });
		const [put] = await calls("content put");
		expect(flag(put, "--author")).toBe("author-p1-e2.adobeaemcloud.com");
		expect(flag(put, "--site")).toBe("site-prod");

		const live = await req("POST", `${url}/content/publish`, {
			path: "/quiz",
			environment: "Production",
		});
		expect(live.json.live).toBe("https://main--site-prod--acme.aem.live/quiz");
		expect(flag((await calls("content publish"))[0], "--author")).toBe(
			"author-p1-e2.adobeaemcloud.com",
		);
	});

	it("runs nothing when the environment isn't named, or is gone", async () => {
		const file = "tmp/eds-cli/content/quiz-1700000000.html";
		for (const environment of [undefined, "Preprod"])
			for (const [step, body] of [
				["propose", { change: "Shorter" }],
				["put", { file }],
				["publish", {}],
				["publish-request", {}],
			] as const) {
				const r = await req("POST", `${url}/content/${step}`, {
					path: "/quiz",
					environment,
					...body,
				});
				expect([step, r.status]).toEqual([step, 400]);
			}
		expect(await calls("content")).toEqual([]);
	});

	it("asks a developer to publish only on the live environment", async () => {
		const r = await req("POST", `${url}/content/publish-request`, {
			path: "/quiz",
			environment: "Stage",
		});
		expect(r.status).toBe(400);
		expect(r.json.error).toContain("Stage");
	});

	it("is refused once its environment is gone, also when none is left", async () => {
		const change = { path: "/quiz", environment: "Stage" };
		for (const left of [[prod], []]) {
			await req("PATCH", url, { environments: left });
			const { status, json } = await req("POST", `${url}/content/publish`, change);
			expect(status).toBe(400);
			expect(json.error).toMatch(/no environment called Stage any more/);
		}
		expect(await calls("content publish")).toEqual([]);
	});

	it("is released on the live environment only", async () => {
		// Stage first, so "the first one" is never right by luck.
		await req("PATCH", url, { environments: [stage, prod] });
		vi.stubEnv("GITHUB_TOKEN", "test-token");
		const asked: string[] = [];
		const issue = {
			number: 7,
			title: "Publish /quiz",
			url: "https://github.com/acme/site/issues/7",
			body: "",
			author: { login: "maria" },
			labels: { nodes: [{ name: "publish-request" }] },
		};
		const pull = {
			number: 5,
			title: "Quiz block",
			url: "https://github.com/acme/site/pull/5",
			isDraft: false,
			reviewDecision: "APPROVED",
			mergeable: "MERGEABLE",
			headRefName: "feature/quiz",
			headRefOid: "a".repeat(40),
			baseRefName: "main",
			author: { login: "maria" },
			labels: { nodes: [{ name: "qa-passed" }] },
			latestOpinionatedReviews: { nodes: [] },
			files: { nodes: [{ path: "blocks/quiz/quiz.js", changeType: "ADDED" }] },
			commits: { nodes: [{ commit: { statusCheckRollup: { state: "SUCCESS" } } }] },
		};
		const code = "export default () => {};";
		vi.stubGlobal("fetch", async (at: string) => {
			asked.push(at);
			if (at.endsWith("aem.live/blocks/quiz/quiz.js")) return new Response(code);
			if (at.includes("/contents/"))
				return Response.json({ content: Buffer.from(code).toString("base64") });
			if (at.endsWith("/graphql"))
				return Response.json({
					data: {
						repository: {
							defaultBranchRef: { name: "main" },
							pullRequests: { nodes: [pull] },
							issues: { nodes: [issue] },
						},
					},
				});
			if (at.endsWith("/analytics.json"))
				return Response.json({ data: [{ Key: "gtm-id", Value: "GTM-1" }] });
			return Response.json({ login: "maria" });
		});
		try {
			const { json } = await req("GET", `${url}/releases`);
			expect(json.pages).toMatchObject([
				{ preview: "https://main--site-prod--acme.aem.page/quiz" },
			]);
			expect((await req("GET", `${url}/gtm?sheet=/analytics`)).json).toMatchObject({
				url: "https://main--site-prod--acme.aem.live/analytics.json",
				id: "GTM-1",
			});

			const start = { pulls: [{ number: 5, sha: pull.headRefOid }], pages: [7] };
			expect((await req("POST", `${url}/releases`, start)).status).toBe(201);
			await vi.waitFor(async () => {
				const latest = await req("GET", `${url}/releases/latest`);
				expect(latest.json.status).toBe("done");
			}, 5000);
			expect(flag((await calls("content publish"))[0], "--author")).toBe(
				"author-p1-e2.adobeaemcloud.com",
			);
			for (const check of await calls("audit live"))
				expect(flag(check, "--domain")).toBe("main--site-prod--acme.aem.live");
			expect(await calls("audit live")).toHaveLength(2);
			expect(asked).toContain("https://main--site-prod--acme.aem.live/blocks/quiz/quiz.js");
			expect(asked.filter((a) => a.includes("main--site--acme"))).toEqual([]);
		} finally {
			vi.unstubAllGlobals();
			vi.stubEnv("GITHUB_TOKEN", "");
		}
	});

	it("reads the live site of the live environment", async () => {
		await req("PATCH", url, { environments: [stage, prod] });
		await req("POST", `${url}/page-meta/check`, {});
		expect(flag((await calls("track page-check"))[0], "--base")).toBe(
			"https://main--site-prod--acme.aem.page/",
		);
	});

	it("is a project with one link again once the environments are gone", async () => {
		const saved = await req("GET", url);
		expect(saved.json.content).toEqual(stage.content);
		expect((await req("PATCH", url, { environments: [prod] })).status).toBe(200);
		const back = await req("PATCH", url, { environments: [] });
		expect(back.json).not.toHaveProperty("environments");
		expect(back.json.content).toEqual(prod.content);
		await req("POST", `${url}/content/put`, {
			path: "/quiz",
			file: "tmp/eds-cli/content/quiz-1700000000.html",
		});
		const [put] = await calls("content put");
		expect(flag(put, "--author")).toBe("author-p1-e2.adobeaemcloud.com");
		expect(put).not.toContain("--site");
	});
});
