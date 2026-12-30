import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, freePort, releasePort } from "../src/server/app.js";
import type { Thread } from "../src/server/chat.js";
import { resetEds } from "../src/server/eds.js";
import { setFigmaStores } from "../src/server/figma-auth.js";
import { parseLog, projectHistory } from "../src/server/history.js";
import { jobEnv, stopAll, waitForJob } from "../src/server/jobs.js";
import { studioVersion } from "../src/server/studio-version.js";

const here = path.dirname(fileURLToPath(import.meta.url));
let tmp: string;
let site: string;
let log: string;
const app = createApp({ key: null, webDir: undefined });

const HOST = "127.0.0.1:4600";
async function req(
	method: string,
	url: string,
	body?: unknown,
	headers: Record<string, string> = {},
) {
	const res = await app.request(`http://${HOST}${url}`, {
		method,
		headers: {
			host: HOST,
			...(body === undefined ? {} : { "content-type": "application/json" }),
			...headers,
		},
		body: body === undefined ? undefined : JSON.stringify(body),
	});
	const text = await res.text();
	let json: unknown;
	try {
		json = JSON.parse(text);
	} catch {
		json = text;
	}
	return { status: res.status, json: json as Record<string, unknown> & unknown[] };
}

/** A chat thread once nothing in it runs or waits: the answers are saved after their jobs end. */
async function settled(projectId: string, thread: string): Promise<Thread> {
	for (let i = 0; i < 100; i++) {
		const t = (await req("GET", `/api/projects/${projectId}/chats/${thread}`))
			.json as unknown as Thread;
		if (t.messages.length && !t.messages.some((m) => m.jobId || m.queued)) return t;
		await new Promise((done) => setTimeout(done, 50));
	}
	throw new Error("The chat thread never settled.");
}

/** The `eds` argument lists the fake CLI was called with, minus --version probes. */
async function edsCalls(): Promise<string[][]> {
	const raw = await readFile(log, "utf-8").catch(() => "");
	return raw
		.split("\n")
		.filter(Boolean)
		.map((l) => JSON.parse(l) as string[])
		.filter((a) => a[0] !== "--version");
}

beforeAll(async () => {
	tmp = await mkdtemp(path.join(os.tmpdir(), "studio-"));
	site = path.join(tmp, "site");
	await mkdir(site);
	await writeFile(path.join(site, "fstab.yaml"), "mountpoints: {}\n");
	log = path.join(tmp, "eds.log");
	process.env.AEM_EDS_STUDIO_HOME = path.join(tmp, "home");
	process.env.EDS_BIN = path.join(here, "fixtures", "fake-eds.mjs");
	process.env.FAKE_EDS_LOG = log;
	process.env.GITHUB_TOKEN = "";
	process.env.GH_TOKEN = "";
	resetEds();
});
afterAll(async () => {
	stopAll();
	await rm(tmp, { recursive: true, force: true });
});
beforeEach(async () => {
	await rm(log, { force: true });
});

describe("local-only guard", () => {
	it("rejects another Host (DNS rebinding)", async () => {
		const r = await req("GET", "/api/projects", undefined, { host: "evil.example:4600" });
		expect(r.status).toBe(403);
	});
	it("rejects a write from another origin, and a write that isn't JSON", async () => {
		const cross = await req(
			"POST",
			"/api/projects",
			{ path: site },
			{ origin: "https://evil.example" },
		);
		expect(cross.status).toBe(403);
		const res = await app.request(`http://${HOST}/api/projects`, {
			method: "POST",
			headers: { host: HOST, "content-type": "text/plain" },
			body: "path=/",
		});
		expect(res.status).toBe(415);
	});
});

describe("studio API", () => {
	let id = "";

	it("reports the eds CLI it found", async () => {
		const r = await req("GET", "/api/status");
		expect(r.json).toMatchObject({
			eds: { ok: true, version: "0.4.186" },
			github: { connected: false },
		});
	});

	it("offers Connect GitHub only when the build has a Client ID and a keychain", async () => {
		expect((await req("GET", "/api/status")).json.github).toEqual({
			connected: false,
			canSignIn: false,
			canSaveToken: false,
		});
		const r = await req("POST", "/api/github/connect", {});
		expect(r.status).toBe(400);
		expect(String(r.json.error)).toMatch(/isn't set up/);
		expect((await req("GET", "/api/github/connect")).json).toBeNull();
	});

	it("takes a pasted GitHub token only in the desktop app, and only a well-formed one", async () => {
		expect((await req("PUT", "/api/github/token", { token: "nope" })).status).toBe(400);
		// Well formed, but there's no keychain here: refused before anything is stored.
		const r = await req("PUT", "/api/github/token", { token: `ghp_${"a".repeat(36)}` });
		expect(r.status).toBe(400);
		expect(String(r.json.error)).toMatch(/desktop app/);
	});

	it("remembers app settings and lists the agents through eds --json agents", async () => {
		expect((await req("GET", "/api/settings")).json).toEqual({});
		// The first install's version is kept, so only later ones are told as news.
		const saved = { tutorialDone: true, seenVersion: await studioVersion() };
		const patched = await req("PATCH", "/api/settings", { tutorialDone: true, other: 1 });
		expect(patched.json).toEqual(saved);
		expect((await req("GET", "/api/settings")).json).toEqual(saved);
		const r = await req("GET", "/api/agents");
		expect(r.json).toEqual([
			expect.objectContaining({ type: "claude", ready: true }),
			expect.objectContaining({ type: "codex", installed: false }),
		]);
		expect(await edsCalls()).toEqual([["--json", "--no-color", "agents"]]);
	});

	it("keeps the role, the tours shown and the first steps done, so a new launch doesn't ask again", async () => {
		const kept = { workRole: "qa", toursSeen: ["qa"], firstSteps: ["draft-opened"] };
		expect((await req("PATCH", "/api/settings", kept)).json).toMatchObject(kept);
		// Another change leaves them alone, and what isn't a role or a step is dropped.
		const next = await req("PATCH", "/api/settings", {
			sidebarCollapsed: true,
			workRole: "owner",
			toursSeen: ["qa", "qa", "owner", "manager"],
			firstSteps: ["draft-opened", "Not A Step", 7],
		});
		expect(next.json).toMatchObject({
			...kept,
			sidebarCollapsed: true,
			toursSeen: ["qa", "manager"],
		});
		expect((await req("GET", "/api/settings")).json).toEqual(next.json);
	});

	it("keeps a preview port in settings, and the preview asks for it first", async () => {
		expect((await req("PATCH", "/api/settings", { previewPort: 80 })).status).toBe(400);
		expect((await req("PATCH", "/api/settings", { previewPort: 4655 })).json).toMatchObject({
			previewPort: 4655,
		});
		expect((await req("PATCH", "/api/settings", { previewPort: null })).json).not.toHaveProperty(
			"previewPort",
		);
		const port = await freePort(4655);
		expect(port).toBe(4655);
		// Taken by a preview already running: another one gets a free port instead.
		const other = await freePort(4655);
		expect(other).not.toBe(4655);
		releasePort(port);
		releasePort(other);
	});

	it("keeps the desktop agents palette's corner, and only a known one", async () => {
		expect(
			(await req("PATCH", "/api/settings", { desktopPalette: "top-left" })).json,
		).toMatchObject({ desktopPalette: "top-left" });
		expect((await req("PATCH", "/api/settings", { desktopPalette: "middle" })).json).toMatchObject({
			desktopPalette: "top-left",
		});
	});

	it("keeps its own log, masks tokens, and takes the page's errors", async () => {
		expect((await req("GET", "/api/projects/nope")).status).toBe(400);
		await req("POST", "/api/logs", { message: `boom with ghp_${"a".repeat(36)}` });
		const lines = (await req("GET", "/api/logs?level=warn")).json as Array<{ message: string }>;
		const text = lines.map((l) => l.message).join("\n");
		expect(text).toMatch(/GET \/api\/projects\/nope: No such project/);
		expect(text).toMatch(/page: boom with ghp_…\[masked\]/);
		expect(text).not.toMatch(/a{30}/);
		const file = await readFile(
			path.join(process.env.AEM_EDS_STUDIO_HOME ?? "", "logs", "studio.log"),
			"utf-8",
		);
		expect(file).toMatch(/ERROR page: boom/);
	});

	it("lists what the studio needs in the Setup window", async () => {
		const r = await req("GET", "/api/setup");
		expect(r.json).toMatchObject([
			{ id: "engine", ok: true },
			{ id: "git" },
			{ id: "agent", ok: true },
			{ id: "github", ok: false },
			// No keychain here, so nothing to connect: FIGMA_TOKEN is the way.
			{ id: "figma", detail: expect.stringMatching(/FIGMA_TOKEN/) },
		]);
	});

	it("refuses an eds that is too old", async () => {
		// The release just below the minimum: a far older one would pass whatever the minimum is.
		process.env.FAKE_EDS_VERSION = "0.4.185";
		resetEds();
		try {
			const r = await req("GET", "/api/status");
			expect(r.json.eds).toMatchObject({
				ok: false,
				min: "0.4.186",
				error: expect.stringMatching(
					/0\.4\.185 is too old: the studio needs 0\.4\.186 or newer.*npm i -g edsx-kit$/,
				),
			});
		} finally {
			// A failure here must not leave the old version for the tests that follow.
			process.env.FAKE_EDS_VERSION = "";
			resetEds();
		}
	});

	it("adds a local Edge Delivery folder, and nothing else", async () => {
		expect((await req("POST", "/api/projects", { path: "relative/dir" })).status).toBe(400);
		expect((await req("POST", "/api/projects", { path: tmp })).json.error).toMatch(
			/doesn't look like/,
		);
		const r = await req("POST", "/api/projects", { path: site });
		expect(r.status).toBe(201);
		id = String(r.json.id);
		// Adding it again returns the same project.
		expect((await req("POST", "/api/projects", { path: site })).json.id).toBe(id);
		expect(((await req("GET", "/api/projects")).json as unknown[]).length).toBe(1);
	});

	it("shows the pictures in icons/, an SVG where its scripts can't run", async () => {
		await mkdir(path.join(site, "icons"), { recursive: true });
		await writeFile(path.join(site, "icons", "search.svg"), "<svg/>");
		expect((await req("GET", `/api/projects/${id}/icons`)).json).toEqual(["search.svg"]);
		const res = await app.request(`http://${HOST}/api/projects/${id}/icons/search.svg`, {
			headers: { host: HOST },
		});
		expect(res.headers.get("content-type")).toBe("image/svg+xml");
		expect(res.headers.get("content-security-policy")).toMatch(/^sandbox;/);
		expect((await req("GET", `/api/projects/${id}/icons/fstab.yaml`)).status).toBe(404);
	});

	it("lists drafts through eds --json draft list", async () => {
		const r = await req("GET", `/api/projects/${id}/drafts`);
		expect(r.json).toEqual([expect.objectContaining({ name: "hero", status: "open" })]);
		expect(await edsCalls()).toEqual([["--json", "--no-color", "draft", "list"]]);
	});

	it("numbers agent work and keeps it in jobs.json; housekeeping gets neither", async () => {
		const a = await req("POST", `/api/projects/${id}/drafts`, {
			design: "https://www.figma.com/design/abc/File?node-id=1-2",
			name: "promo",
		});
		const first = await waitForJob(String(a.json.id));
		await req("GET", `/api/projects/${id}/drafts`); // a listing: housekeeping
		const b = await req("POST", `/api/projects/${id}/drafts`, {
			design: "https://www.figma.com/design/abc/File?node-id=1-2",
			name: "other",
		});
		const second = await waitForJob(String(b.json.id));
		expect(first.number).toBeGreaterThan(0);
		expect(second.number).toBe((first.number ?? 0) + 1);
		const history = path.join(process.env.AEM_EDS_STUDIO_HOME ?? "", "jobs.json");
		// The history is written after the end event.
		const kept = await vi.waitFor(async () => {
			const saved = JSON.parse(await readFile(history, "utf-8")) as {
				next: number;
				jobs: Array<{ id: string; kind: string; number?: number }>;
			};
			expect(saved.jobs.map((j) => j.id)).toEqual(expect.arrayContaining([first.id, second.id]));
			return saved;
		});
		expect(kept.next).toBe((second.number ?? 0) + 1);
		expect(kept.jobs.every((j) => j.number && j.kind !== "list")).toBe(true);
	});

	it("hands a Figma sign-in to eds, which then may read through REST", async () => {
		const empty = { read: async () => null, write: async () => {}, clear: async () => {} };
		const signIn = { access: "figu_test", refresh: "figur_1", expiresAt: Date.now() + 1e10 };
		setFigmaStores({ access: { ...empty, read: async () => JSON.stringify(signIn) }, app: empty });
		const figmaLog = path.join(process.env.AEM_EDS_STUDIO_HOME ?? "", "figma.log");
		process.env.FAKE_EDS_FIGMA_LOG = figmaLog;
		try {
			const r = await req("POST", `/api/projects/${id}/drafts`, {
				design: "https://www.figma.com/design/abc/File?node-id=1-2",
				name: "promo",
				source: { read: "rest" },
			});
			expect(r.status).toBe(202);
			await waitForJob(String(r.json.id));
			expect(await readFile(figmaLog, "utf-8")).toContain("figu_test");
		} finally {
			delete process.env.FAKE_EDS_FIGMA_LOG;
			setFigmaStores(null);
		}
	});

	it("starts a draft job with the project's default model and streams its events", async () => {
		await req("PATCH", `/api/projects/${id}`, { model: { agent: "claude", model: "sonnet" } });
		const r = await req("POST", `/api/projects/${id}/drafts`, {
			design: "https://www.figma.com/design/abc/File?node-id=1-2",
			name: "promo",
		});
		expect(r.status).toBe(202);
		const job = await waitForJob(String(r.json.id));
		expect(job.status).toBe("done");
		expect(job.events.map((e) => e.type)).toEqual([
			"start",
			"agent",
			"agent-result",
			"draft",
			"result",
		]);
		expect((await edsCalls())[0]).toEqual([
			"--json",
			"--no-color",
			"block",
			"from-design",
			"https://www.figma.com/design/abc/File?node-id=1-2",
			"--name",
			"promo",
			"--draft",
			"--agent",
			"claude",
			"--model",
			"sonnet",
		]);

		const sse = await app.request(`http://${HOST}/api/jobs/${job.id}/events`, {
			headers: { host: HOST },
		});
		const text = await sse.text();
		expect(text).toContain("event: eds");
		expect(text).toContain('"costUsd":0.021');
		expect(text).toContain("event: end");

		// The run's usage is kept for the Usage window.
		const usage = (await req("GET", "/api/usage")).json;
		expect(usage.limits).toEqual([
			expect.objectContaining({
				agent: "claude",
				limits: [expect.objectContaining({ window: "five_hour", usedPercent: 42 })],
			}),
		]);
		expect(usage.periods).toContainEqual(
			expect.objectContaining({ period: "today", agent: "claude" }),
		);
	});

	it("saves a Figma export in the project and hands eds the file", async () => {
		const r = await req("POST", `/api/projects/${id}/drafts`, {
			design: "https://www.figma.com/design/abc/File?node-id=1-2",
			name: "banner",
			source: { read: "export", screenshot: true },
			export: { name: "Banner.svg", data: Buffer.from("<svg/>").toString("base64") },
		});
		expect(r.status).toBe(202);
		await waitForJob(String(r.json.id));
		const file = path.join(site, "tmp", "eds-cli", "exports", "banner.svg");
		expect(await readFile(file, "utf-8")).toBe("<svg/>");
		const call = (await edsCalls()).find((c) => c.includes("banner"));
		expect(call?.slice(2, 5)).toEqual(["block", "from-design", file]);
		expect(call).not.toContain("--screenshot");
	});

	it("marks a job failed when eds reports an error", async () => {
		const r = await req("POST", `/api/projects/${id}/drafts`, { design: "sample", name: "broken" });
		const job = await waitForJob(String(r.json.id));
		expect(job.status).toBe("failed");
		expect((await edsCalls())[0]).toContain("--sample");
	});

	it("validates what ends up on the eds command line", async () => {
		const bad = [
			{ design: "javascript:alert(1)", name: "hero" },
			{ design: "--agent=evil", name: "hero" },
			{ design: "https://example.com/", name: "--draft" },
			{ design: "https://example.com/", name: "Hero Banner" },
			{ design: "https://example.com/", name: "hero", agent: "rm" },
			{ design: "https://example.com/", name: "hero", model: "--yes" },
		];
		for (const b of bad)
			expect((await req("POST", `/api/projects/${id}/drafts`, b)).status).toBe(400);
		expect(await edsCalls()).toEqual([]);
	});

	it("says what the project already has, through eds inspect", async () => {
		const r = await req("GET", `/api/projects/${id}/inventory`);
		expect(r.json).toMatchObject({
			content: { source: "Google Drive" },
			thirdParties: [{ name: "Google Tag Manager" }],
		});
		expect((await edsCalls()).at(-1)).toContain("inspect");
	});

	it("keeps a project's ticket key, and clears it", async () => {
		expect((await req("PATCH", `/api/projects/${id}`, { ticketKey: "studio" })).json).toMatchObject(
			{
				ticketKey: "STUDIO",
			},
		);
		expect((await req("PATCH", `/api/projects/${id}`, { ticketKey: "C-1" })).status).toBe(400);
		expect((await req("PATCH", `/api/projects/${id}`, { ticketKey: "" })).json).not.toHaveProperty(
			"ticketKey",
		);
	});

	it("adds a block's analytics as a change to its draft", async () => {
		const r = await req("POST", `/api/projects/${id}/blocks/hero/track`, {
			click: "hero_cta",
			submit: null,
			view: null,
			layers: ["dataLayer"],
			dispatch: false,
		});
		expect(r.status).toBe(202);
		await waitForJob(String(r.json.id));
		expect((await edsCalls()).at(-1)?.slice(2)).toEqual([
			"track",
			"block",
			"hero",
			"--click-event",
			"hero_cta",
			"--no-submit",
			"--layer",
			"dataLayer",
			"--draft",
		]);
		expect((await req("POST", `/api/projects/${id}/blocks/hero/track`, {})).status).toBe(400);
	});

	it("starts a page from a template, and says when the address is taken", async () => {
		const page = `/api/projects/${id}/templates/campaign/page`;
		const made = await req("POST", page, { path: "/summer", title: "--Summer" });
		expect(made.json).toMatchObject({
			path: "/summer",
			editor: "https://da.live/edit#/acme/site/summer",
		});
		const [call] = await edsCalls();
		expect(call.slice(2, 4)).toEqual(["template", "page"]);
		expect(call[4]).toMatch(/templates[\\/]campaign\.json$/);
		expect(call.slice(5, 7)).toEqual(["--path=/summer", "--title=--Summer"]);

		const taken = await req("POST", page, { path: "/taken", title: "Taken" });
		expect(taken.status).toBe(500);
		expect(taken.json.error).toContain("already");
		expect((await req("POST", page, { path: "/a/", title: "x" })).status).toBe(400);
	});

	it("changes a page in three steps: the agent's change, then DA, then live", async () => {
		const proposed = await req("POST", `/api/projects/${id}/content/propose`, {
			path: "/products",
			change: "--shorter title",
		});
		expect(proposed.json).toMatchObject({
			file: "tmp/eds-cli/content/products-1700000000.html",
			note: "Changed: --shorter title",
			sections: [{ section: 1, before: "Old title", after: "New title" }],
		});
		expect((await edsCalls())[0].slice(2)).toEqual([
			"content",
			"propose",
			"/products",
			"--change=--shorter title",
		]);
		const saved = await req("POST", `/api/projects/${id}/content/put`, {
			path: "/products",
			file: proposed.json.file,
		});
		expect(saved.json).toMatchObject({ preview: "https://main--site--acme.aem.page/products" });
		// A file outside what eds kept, or a page outside the site, never reaches eds.
		for (const bad of [
			{ path: "/products", file: "../../.ssh/id_rsa" },
			{ path: "https://example.com/", file: proposed.json.file },
		])
			expect((await req("POST", `/api/projects/${id}/content/put`, bad)).status).toBe(400);
		// Publishing needs the GitHub repository, for the site's live address.
		expect(
			(await req("POST", `/api/projects/${id}/content/publish`, { path: "/products" })).status,
		).toBe(400);
	});

	it("keeps no DA or AEM token outside the desktop app", async () => {
		for (const kind of ["da", "aem"]) {
			expect((await req("GET", `/api/projects/${id}/${kind}/token`)).json).toMatchObject({
				saved: false,
				canSave: false,
			});
			const r = await req("PUT", `/api/projects/${id}/${kind}/token`, { token: "x".repeat(40) });
			expect(r.status).toBe(400);
		}
	});

	it("lists the domains the project may have RUM data for", async () => {
		const r = await req("GET", `/api/projects/${id}/rum/sites`);
		expect(r.status).toBe(200);
		expect(r.json).toEqual([
			{ host: "www.example.com", from: "the live site's own address" },
			{ host: "main--site--acme.aem.live", from: "the repository on aem.live" },
		]);
		expect((await edsCalls())[0].slice(-2)).toEqual(["rum", "--sites"]);
	});

	it("asks GitHub who can merge and who may publish only for a GitHub project", async () => {
		expect((await req("GET", `/api/projects/${id}/repo-check`)).status).toBe(400);
		const asked = await req("POST", `/api/projects/${id}/content/publish-request`, {
			path: "/products",
		});
		expect(asked.status).toBe(400);
	});

	it("passes a review comment after --, so it can never be read as a flag", async () => {
		const r = await req("POST", `/api/projects/${id}/drafts/hero/refine`, {
			feedback: "--bigger headline",
			version: 1,
		});
		const job = await waitForJob(String(r.json.id));
		expect(job.status).toBe("done");
		const call = (await edsCalls())[0];
		expect(call.slice(2, 5)).toEqual(["draft", "refine", "--from"]);
		expect(call.slice(-3)).toEqual(["--", "hero", "--bigger headline"]);
	});

	it("collects changes in review and applies all of them at once", async () => {
		const base = `/api/projects/${id}/drafts/hero`;
		expect((await req("POST", `${base}/refine`, { notes: true })).status).toBe(400);
		await req("POST", `${base}/notes`, { text: "Bigger headline" });
		const notes = (await req("POST", `${base}/notes`, { text: "Orange button" })).json as Array<{
			id: string;
		}>;
		expect(notes).toHaveLength(2);
		await req("POST", `${base}/notes`, {
			text: "Drop the subtitle",
			element: { selector: ".hero > p", text: "A subtitle", device: "iPhone SE · 375px" },
		});
		await req("DELETE", `${base}/notes/${notes[1].id}`, {});
		const r = await req("POST", `${base}/refine`, { notes: true });
		expect(r.status).toBe(202);
		await waitForJob(String(r.json.id));
		expect((await edsCalls()).at(-1)?.slice(-2)).toEqual([
			"hero",
			'- Bigger headline\n- In `.hero > p` ("A subtitle"), seen on iPhone SE · 375px: Drop the subtitle',
		]);
		expect((await req("GET", `${base}/notes`)).json).toEqual([]);
	});

	it("keeps comments left in review until someone resolves them or asks for the fix", async () => {
		const base = `/api/projects/${id}/drafts/hero`;
		const element = { selector: ".hero > h2", text: "Welcome", device: "iPhone SE · 375px" };
		const picture = { name: "design.png", data: Buffer.from("png").toString("base64") };
		const add = (b: object) => req("POST", `${base}/comments`, { role: "qa", element, ...b });
		type Row = { id: string; n: number; pictures: string[]; askedAt?: string };

		expect((await add({ text: "x", element: undefined })).status).toBe(400);
		expect((await add({ text: "x", files: [{ ...picture, name: "a.svg" }] })).status).toBe(400);
		await add({ text: "Too small" });
		const [first, second] = (await add({ text: "Like this", files: [picture] }))
			.json as unknown as Row[];
		expect([first.n, second.n]).toEqual([1, 2]);
		const [file] = second.pictures;
		expect((await req("GET", `${base}/comments/files/${file}`)).json).toBe("png");
		expect((await req("GET", `${base}/comments/files/..%2Fdraft.json`)).status).toBe(404);
		// No agent starts and nothing waits for one.
		expect(await edsCalls()).toEqual([]);
		expect((await req("GET", `${base}/notes`)).json).toEqual([]);

		await req("PATCH", `${base}/comments/${first.id}`, { resolved: true });
		expect((await req("POST", `${base}/comments/fix`, { ids: [first.id] })).status).toBe(400);
		const fixed = (await req("POST", `${base}/comments/fix`, { ids: [second.id] })).json;
		expect((fixed.comments as unknown as Row[])[1].askedAt).toBeTruthy();
		const r = await req("POST", `${base}/refine`, { notes: true });
		await waitForJob(String(r.json.id));
		expect((await edsCalls()).at(-1)?.at(-1)).toBe(
			`In \`.hero > h2\` ("Welcome"), seen on iPhone SE · 375px: Like this (pictures to look at: \`tmp/eds-cli/comments/hero/${file}\`)`,
		);

		await req("POST", `${base}/discard`, {});
		expect((await req("GET", `${base}/comments`)).json).toEqual([]);
		expect((await req("GET", `${base}/comments/files/${file}`)).status).toBe(404);
	});

	it("starts a preview for a version and returns its URL", async () => {
		const r = await req("POST", `/api/projects/${id}/drafts/hero/preview`, { version: 1 });
		expect(r.json).toMatchObject({
			url: expect.stringMatching(/^http:\/\/127\.0\.0\.1:\d+\/$/),
			version: 1,
		});
		expect(await (await fetch(String(r.json.url))).text()).toBe("preview of hero v1");
		expect((await edsCalls())[0].slice(2, 6)).toEqual(["draft", "preview", "hero", "1"]);
	});

	it("starts the preview of every block, with their variants", async () => {
		const r = await req("POST", `/api/projects/${id}/blocks/preview`, {});
		expect(r.json).toMatchObject({
			url: expect.stringMatching(/^http:\/\/127\.0\.0\.1:\d+\/$/),
			blocks: [{ name: "hero", variants: ["dark"], frame: "/__eds_frame/hero" }],
		});
		expect((await edsCalls())[0].slice(2, 5)).toEqual(["block", "preview", "--no-open"]);
	});

	it("takes a picture of an element of a draft, or of a block in one of its variants", async () => {
		const shot = (on: string, b: object) =>
			req("POST", `/api/projects/${id}/${on}/hero/element-shot`, { selector: ".hero h1", ...b });
		expect((await shot("drafts", { width: 390 })).json).toBe("a picture");
		expect((await shot("blocks", { width: 390, variant: "dark" })).json).toBe("a picture");
		expect((await shot("blocks", { variant: "--port" })).status).toBe(400);
		const [draft, block] = (await edsCalls()).map((args) => args.slice(2, -2));
		expect(draft).toEqual(["draft", "shot", "hero", "--element", ".hero h1", "--width", "390"]);
		expect(block).toEqual([
			...["block", "shot", "hero", "--element", ".hero h1"],
			...["--variant", "dark", "--width", "390"],
		]);
	});

	it("asks the agent what to test for a problem with an element", async () => {
		const suggest = (on: string, b: object) =>
			req("POST", `/api/projects/${id}/${on}/hero/tests`, {
				selector: ".hero h1",
				device: "iPhone 12 Pro",
				...b,
			});
		expect((await suggest("drafts", { text: "--cut off" })).json).toEqual([
			{ kind: "scenario", text: "The title shows in full" },
			{ kind: "edge", text: "A very long word" },
		]);
		await suggest("blocks", { text: "Cut off", variant: "dark" });
		expect((await suggest("drafts", { text: " " })).status).toBe(400);
		const [draft, block] = (await edsCalls()).map((args) => args.slice(2));
		expect(draft.slice(0, 7)).toEqual([
			...["issue", "tests", "--block", "hero"],
			...["--problem=--cut off", "--element=.hero h1", "--device=iPhone 12 Pro"],
		]);
		expect(block).toContain("--problem=Cut off (variant: dark)");
	});

	it("accepts onto a branch and discards", async () => {
		const a = await req("POST", `/api/projects/${id}/drafts/hero/accept`, {
			branch: "feature/hero",
		});
		expect(a.json).toMatchObject({ commit: "abc1234", branch: "feature/hero", ok: true });
		expect(
			(await req("POST", `/api/projects/${id}/drafts/hero/accept`, { branch: "-x" })).status,
		).toBe(400);
		const d = await req("POST", `/api/projects/${id}/drafts/hero/discard`, {});
		expect(d.json).toEqual({ discarded: "hero" });
	});

	it("in a GitHub project, pushes nothing while a draft is reviewed and accepts on its branch", async () => {
		const { execFileSync } = await import("node:child_process");
		const git = (...args: string[]) => execFileSync("git", ["-C", site, ...args]);
		git("init", "-q");
		git("remote", "add", "origin", "https://github.com/acme/site.git");
		try {
			await writeFile(log, "");
			const made = await req("POST", `/api/projects/${id}/drafts`, {
				design: "sample",
				name: "hero",
			});
			await waitForJob((made.json as unknown as { id: string }).id);
			const refined = await req("POST", `/api/projects/${id}/drafts/hero/refine`, {
				feedback: "Bigger",
			});
			await waitForJob((refined.json as unknown as { id: string }).id);
			const accept = await req("POST", `/api/projects/${id}/drafts/hero/accept`, {
				branch: "feature/ignored",
			});
			const calls = await edsCalls();
			expect(calls.find((c) => c.includes("from-design"))).not.toContain("--push");
			expect(calls.find((c) => c.includes("refine"))).not.toContain("--push");
			const accepting = calls.find((c) => c.includes("accept")) ?? [];
			expect(accepting).toContain("--on-branch");
			expect(accepting).not.toContain("--branch");
			expect(accept.json).toMatchObject({ ok: true, branch: "draft/hero" });
			// Opening the pull request is the next step, for a draft eds lists as accepted.
			expect(
				(
					await req("POST", `/api/projects/${id}/drafts/hero/pull`, {
						reviewers: ["ok-login", "not a login"],
					})
				).status,
			).toBe(400);
			const pull = await req("POST", `/api/projects/${id}/drafts/hero/pull`, {});
			expect(pull.status).toBe(400);
			expect(pull.json.error).toMatch(/Accept the draft "hero" first/);
		} finally {
			await rm(path.join(site, ".git"), { recursive: true, force: true });
		}
	});

	it("gives a draft as a table to paste into a document", async () => {
		const r = await req("GET", `/api/projects/${id}/drafts/hero/content`);
		expect(r.json).toEqual({
			html: expect.stringContaining('<td colspan="1">Hero</td>'),
			text: "Hero\nHi",
			sample: true,
		});
		expect((await edsCalls()).at(-1)).toEqual(["--json", "--no-color", "draft", "content", "hero"]);
	});

	it("takes a draft's last change back, and says when there's none", async () => {
		expect((await req("POST", `/api/projects/${id}/drafts/hero/undo`, {})).json).toMatchObject({
			type: "undone",
			name: "hero",
		});
		const none = await req("POST", `/api/projects/${id}/drafts/single/undo`, {});
		expect(none.status).toBe(409);
		expect(String(none.json.error)).toMatch(/no change to undo/);
	});

	it("reopens an accepted draft and brings its branch up to date", async () => {
		expect((await req("POST", `/api/projects/${id}/drafts/hero/reopen`, {})).json).toMatchObject({
			type: "reopened",
			name: "hero",
		});
		expect((await req("POST", `/api/projects/${id}/drafts/hero/update`, {})).json).toMatchObject({
			merged: 2,
			branch: "draft/hero",
		});
		const clash = await req("POST", `/api/projects/${id}/drafts/clash/update`, {});
		expect(clash.status).toBe(409);
		expect(String(clash.json.error)).toMatch(/conflicts in: blocks\/clash\/clash.css/);
	});

	it("names a project only in the studio, and takes the name back", async () => {
		const url = `/api/projects/${id}`;
		expect((await req("PATCH", url, { name: "  Coffee   Site " })).json).toMatchObject({
			name: "Coffee Site",
			path: site,
		});
		expect((await req("GET", `${url}/export`)).json.name).toBe(path.basename(site));
		expect((await req("PATCH", url, { ticketKey: "STUDIO" })).json.name).toBe("Coffee Site");
		expect((await req("PATCH", url, { name: "x".repeat(61) })).status).toBe(400);
		expect((await req("PATCH", url, { name: "" })).json.name).toBe(path.basename(site));
	});

	it("exports settings without secrets and imports them back", async () => {
		await req("PATCH", `/api/projects/${id}`, { model: { agent: "claude", model: "haiku" } });
		const ex = await req("GET", `/api/projects/${id}/export`);
		expect(ex.json).toMatchObject({
			format: "aem-eds-studio/project",
			version: 1,
			repo: null,
			path: site,
			model: { agent: "claude", model: "haiku" },
		});
		expect(JSON.stringify(ex.json)).not.toMatch(/token/i);

		// Same folder: the project is updated, not duplicated.
		const again = await req("POST", "/api/projects/import", {
			settings: { ...ex.json, model: { agent: "codex" } },
		});
		expect(again.status).toBe(200);
		expect(again.json).toMatchObject({
			created: false,
			project: { id, model: { agent: "codex" } },
		});
		expect(((await req("GET", "/api/projects")).json as unknown[]).length).toBe(1);

		const bad = await req("POST", "/api/projects/import", { settings: { format: "other" } });
		expect(bad.status).toBe(400);
		const elsewhere = await req("POST", "/api/projects/import", {
			settings: { ...ex.json, path: "/nowhere/on/this/machine" },
		});
		expect(elsewhere.json.error).toMatch(/local folder on another machine/);
		// Into this project: what would change first, and nothing is saved until the second call.
		const file = { ...ex.json, ticketKey: "SHOP" };
		const preview = await req("POST", `/api/projects/${id}/import/preview`, { settings: file });
		expect(preview.json.changes).toEqual(["model", "ticketKey"]);
		expect((await req("GET", `/api/projects/${id}`)).json.ticketKey).toBe("STUDIO");
		const into = await req("POST", `/api/projects/${id}/import`, { settings: file });
		expect(into.json).toMatchObject({ ticketKey: "SHOP", model: { agent: "claude" } });
		await req("PATCH", `/api/projects/${id}`, { ticketKey: "STUDIO" });

		const team = await req("GET", `/api/projects/${id}/team-settings`);
		expect(team.json).toMatchObject({ canShare: false, onMain: false, changed: [] });
		const share = await req("POST", `/api/projects/${id}/team-settings/share`, { fields: [] });
		expect(share.status).toBe(400);

		const evil = await req("POST", "/api/projects/import", {
			settings: { ...ex.json, model: { agent: "rm -rf" } },
		});
		expect(evil.status).toBe(400);
	});

	it("needs a GitHub origin and a token for the work board", async () => {
		const r = await req("GET", `/api/projects/${id}/board`);
		expect(r.status).toBe(404); // a local folder with no github.com origin
		expect(String(r.json.error)).toMatch(/no GitHub repository/);
	});

	it("needs a GitHub origin for the releases, and something picked to start one", async () => {
		const list = await req("GET", `/api/projects/${id}/releases`);
		expect(list.status).toBe(404);
		const empty = await req("POST", `/api/projects/${id}/releases`, {
			pulls: [],
			pages: [],
		});
		expect(empty.status).toBe(400);
	});

	it("chats: each message is one eds ask turn with the conversation so far", async () => {
		const askLog = path.join(tmp, "ask.log");
		process.env.FAKE_EDS_ASK_LOG = askLog;
		const first = await req("POST", `/api/projects/${id}/chats`, {
			text: "What blocks are there?",
		});
		expect(first.status).toBe(202);
		const thread = String((first.json.thread as { id: string }).id);
		await settled(id, thread);

		const second = await req("POST", `/api/projects/${id}/chats`, {
			thread,
			text: "Now build cards from the design",
		});
		expect(second.status).toBe(202);
		const t = await settled(id, thread);
		expect(t.title).toBe("What blocks are there?");
		expect(t.messages.map((m: { role: string; text: string }) => [m.role, m.text])).toEqual([
			["user", "What blocks are there?"],
			["agent", "You said: What blocks are there?"],
			["user", "Now build cards from the design"],
			["agent", "You said: Now build cards from the design"],
		]);
		expect(t.messages[3].action).toMatchObject({ type: "block", name: "cards" });

		const sent = (await readFile(askLog, "utf-8"))
			.trim()
			.split("\n")
			.map((l) => JSON.parse(l));
		expect(sent[1].history).toEqual([
			{ role: "user", text: "What blocks are there?" },
			{ role: "agent", text: "You said: What blocks are there?" },
		]);
		const calls = await edsCalls();
		expect(calls.at(-1)?.slice(2, 4)).toEqual(["ask", "--input"]);

		expect((await req("GET", `/api/projects/${id}/chats`)).json).toMatchObject([
			{ id: thread, messages: 4 },
		]);
		await req("DELETE", `/api/projects/${id}/chats/${thread}`, {});
		expect((await req("GET", `/api/projects/${id}/chats`)).json).toEqual([]);
		delete process.env.FAKE_EDS_ASK_LOG;
	});

	it("chats: a change to project files runs on a copy, goes on in the thread, and is accepted once", async () => {
		const askLog = path.join(tmp, "ask-change.log");
		const changeLog = path.join(tmp, "change.log");
		process.env.FAKE_EDS_ASK_LOG = askLog;
		process.env.FAKE_EDS_CHANGE_LOG = changeLog;
		const lines = async (file: string) =>
			(await readFile(file, "utf-8"))
				.trim()
				.split("\n")
				.map((l) => JSON.parse(l));
		const sent = await req("POST", `/api/projects/${id}/chats`, {
			text: "Add files",
			files: [{ name: "add-promo.mjs", data: Buffer.from("// script").toString("base64") }],
		});
		const thread = String((sent.json.thread as { id: string }).id);
		const chat = `/api/projects/${id}/chats/${thread}`;
		const change = (job: string) => `/api/projects/${id}/changes/${job}`;
		let t = await settled(id, thread);
		expect(t.messages[1].action).toEqual({ type: "change", change: "Add a promo block" });

		// The check: the agent works on it with the conversation and the attached file.
		const first = String((await req("POST", `${chat}/run`, { at: t.messages[1].at })).json.jobId);
		await waitForJob(first);
		const [input] = await lines(changeLog);
		expect(input).toMatchObject({
			request: "Add a promo block",
			history: [{ role: "user", text: "Add files" }, { role: "agent" }],
		});
		expect(input.files).toEqual([expect.stringMatching(/^tmp\/eds-cli\/chat\/.+add-promo\.mjs$/)]);
		expect((await req("GET", change(first))).json).toMatchObject({
			state: "open",
			pulls: false,
			change: { files: [{ path: "blocks/promo/promo.js" }] },
		});

		// The agent hears what is open, and the next change goes on from it.
		await req("POST", `/api/projects/${id}/chats`, { thread, text: "Other files too" });
		t = await settled(id, thread);
		const asked = (await lines(askLog)).at(-1);
		expect(asked.attachments.at(-1).text).toContain("blocks/promo/promo.js");
		expect(asked.pending).toBeUndefined();
		await req("POST", `/api/projects/${id}/chats`, { thread, text: "yes" });
		t = await settled(id, thread);
		const second = String(t.messages.at(-1)?.confirmed?.jobId);
		await waitForJob(second);
		expect((await edsCalls()).some((c) => c.join(" ").includes("change refine abc-123456"))).toBe(
			true,
		);
		expect((await req("GET", change(first))).json.state).toBe("continued");
		expect((await req("POST", `${change(first)}/accept`, {})).status).toBe(409);

		expect((await req("POST", `${change(second)}/accept`, {})).json).toMatchObject({
			state: "accepted",
			branch: "change/abc-123456",
		});
		expect((await req("GET", change(second))).json.state).toBe("accepted");
		expect((await req("POST", `${change(second)}/accept`, {})).status).toBe(409);
		expect((await req("POST", `${change(second)}/discard`, {})).status).toBe(409);
	});

	it("chats: a change isn't accepted while GitHub isn't connected, so it can still be changed", async () => {
		const repo = path.join(tmp, "github-site");
		await mkdir(repo);
		await writeFile(path.join(repo, "fstab.yaml"), "mountpoints: {}\n");
		execFileSync("git", ["init", "-q"], { cwd: repo });
		execFileSync("git", ["remote", "add", "origin", "https://github.com/acme/site.git"], {
			cwd: repo,
		});
		const p = String((await req("POST", "/api/projects", { path: repo })).json.id);
		const sent = await req("POST", `/api/projects/${p}/chats`, { text: "Add files" });
		const thread = String((sent.json.thread as { id: string }).id);
		const at = (await settled(p, thread)).messages[1].at;
		const r = await req("POST", `/api/projects/${p}/chats/${thread}/run`, { at });
		await waitForJob(String(r.json.jobId));
		const change = `/api/projects/${p}/changes/${r.json.jobId}`;
		const accepted = await req("POST", `${change}/accept`, {});
		expect(accepted.status).toBe(400);
		expect(accepted.json.error).toMatch(/Connect GitHub/);
		expect((await edsCalls()).some((c) => c.includes("accept"))).toBe(false);
		expect((await req("GET", change)).json.state).toBe("open");
		await req("DELETE", `/api/projects/${p}`, {});
	});

	it("chats: a discarded change is over, and the next one starts afresh", async () => {
		const sent = await req("POST", `/api/projects/${id}/chats`, { text: "Add files" });
		const thread = String((sent.json.thread as { id: string }).id);
		const run = async () => {
			const at = (await settled(id, thread)).messages.at(-1)?.at;
			const r = await req("POST", `/api/projects/${id}/chats/${thread}/run`, { at });
			await waitForJob(String(r.json.jobId));
			return `/api/projects/${id}/changes/${r.json.jobId}`;
		};
		const change = await run();
		expect((await req("POST", `${change}/discard`, {})).json.state).toBe("discarded");
		expect((await req("GET", change)).json.state).toBe("discarded");
		await req("POST", `/api/projects/${id}/chats`, { thread, text: "Again files" });
		await run();
		expect((await edsCalls()).filter((c) => c.includes("propose"))).toHaveLength(2);
	});

	it("chats: the agent can change in the middle of a thread", async () => {
		const first = await req("POST", `/api/projects/${id}/chats`, { text: "one", agent: "claude" });
		const thread = String((first.json.thread as { id: string }).id);
		await settled(id, thread);
		expect((await edsCalls()).at(-1)).toEqual(expect.arrayContaining(["--agent", "claude"]));

		await req("POST", `/api/projects/${id}/chats`, { thread, text: "two", agent: "codex" });
		await settled(id, thread);
		expect((await edsCalls()).at(-1)).toEqual(expect.arrayContaining(["--agent", "codex"]));

		// No agent: the project's default answers.
		await req("POST", `/api/projects/${id}/chats`, { thread, text: "three" });
		const t = await settled(id, thread);
		expect((await edsCalls()).at(-1)).not.toContain("--agent");
		expect(t.agent).toBeUndefined();
	});
	it("chats: a message can quote another thread and bring that thread along", async () => {
		const askLog = path.join(tmp, "ask-refs.log");
		process.env.FAKE_EDS_ASK_LOG = askLog;
		const a = await req("POST", `/api/projects/${id}/chats`, { text: "Plan the hero" });
		const threadA = (a.json.thread as { id: string }).id;
		await settled(id, threadA);

		const b = await req("POST", `/api/projects/${id}/chats`, {
			text: "Do what we agreed",
			quotes: [{ thread: threadA, text: "Plan the hero" }],
			threads: [threadA],
		});
		await waitForJob((b.json.job as { id: string }).id);
		const sent = (await readFile(askLog, "utf-8"))
			.trim()
			.split("\n")
			.map((l) => JSON.parse(l));
		const attached = sent[1].attachments as Array<{ title: string; text: string }>;
		expect(attached[0]).toEqual({
			title: `Quote from “Plan the hero” (${threadA})`,
			text: "Plan the hero",
		});
		expect(attached[1].title).toBe(`Thread “Plan the hero” (${threadA})`);
		expect(attached[1].text).toContain("Agent: You said: Plan the hero");

		expect(
			(
				await req("POST", `/api/projects/${id}/chats`, {
					text: "x",
					quotes: [{ thread: "nope", text: "y" }],
				})
			).status,
		).toBe(400);
		delete process.env.FAKE_EDS_ASK_LOG;
	});

	it("chats: a message can carry code selected on the Code screen", async () => {
		const askLog = path.join(tmp, "ask-code.log");
		process.env.FAKE_EDS_ASK_LOG = askLog;
		const send = (code: unknown) =>
			req("POST", `/api/projects/${id}/chats`, { text: "Why is this here?", code });
		const lines = { path: "blocks/hero/hero.js", start: 3, end: 5, text: "  if (img) {\n  }" };
		const r = await send([lines, { ...lines, end: 3 }]);
		await waitForJob((r.json.job as { id: string }).id);
		const sent = JSON.parse((await readFile(askLog, "utf-8")).trim().split("\n")[0]);
		expect(sent.attachments).toEqual([
			{ title: "Code blocks/hero/hero.js, lines 3-5", text: lines.text },
			{ title: "Code blocks/hero/hero.js, line 3", text: lines.text },
		]);
		for (const bad of [
			"code",
			[{ ...lines, path: "" }],
			[{ ...lines, start: "3" }],
			[{ ...lines, text: "x".repeat(20_001) }],
			Array(6).fill(lines),
		])
			expect((await send(bad)).status).toBe(400);
		delete process.env.FAKE_EDS_ASK_LOG;
	});

	it("chats: the agent hears who it talks to, from the role sent with the message", async () => {
		const askLog = path.join(tmp, "ask-role.log");
		process.env.FAKE_EDS_ASK_LOG = askLog;
		const r = await req("POST", `/api/projects/${id}/chats`, {
			text: "What should I test?",
			role: "qa",
		});
		await waitForJob((r.json.job as { id: string }).id);
		const sent = JSON.parse((await readFile(askLog, "utf-8")).trim().split("\n")[0]);
		expect(sent.attachments[0].title).toBe("Who you are talking to");
		expect(sent.attachments[0].text).toContain("does QA");
		expect(
			(await req("POST", `/api/projects/${id}/chats`, { text: "x", role: "boss" })).status,
		).toBe(400);
		delete process.env.FAKE_EDS_ASK_LOG;
	});

	it("chats: messages sent while the agent works wait, then go to it together", async () => {
		process.env.FAKE_EDS_ASK_DELAY = "300";
		const first = await req("POST", `/api/projects/${id}/chats`, { text: "one" });
		const thread = (first.json.thread as { id: string }).id;
		const two = await req("POST", `/api/projects/${id}/chats`, { thread, text: "two" });
		await req("POST", `/api/projects/${id}/chats`, { thread, text: "three" });
		expect(two.status).toBe(202);
		expect(two.json.job).toBeNull(); // the agent is busy with "one"

		const read = async () =>
			(await req("GET", `/api/projects/${id}/chats/${thread}`)).json as unknown as Thread;
		let t = await read();
		expect(t.messages.filter((m) => m.queued).map((m) => m.text)).toEqual(["two", "three"]);
		// The side menu shows the thread as working until every message is answered.
		const list = async () =>
			(
				(await req("GET", `/api/projects/${id}/chats`)).json as Array<{
					id: string;
					working: boolean;
					answeredAt?: string;
				}>
			).find((x) => x.id === thread);
		expect((await list())?.working).toBe(true);
		for (
			let i = 0;
			i < 50 && (t.messages.some((m) => m.jobId || m.queued) || t.messages.length < 5);
			i++
		) {
			await new Promise((done) => setTimeout(done, 100));
			t = await read();
		}
		expect(t.messages.map((m) => [m.role, m.text])).toEqual([
			["user", "one"],
			["agent", "You said: one"],
			["user", "two"],
			["user", "three"],
			["agent", "You said: two\n\nthree"],
		]);
		expect(await list()).toMatchObject({ working: false, answeredAt: t.messages[4].at });
		delete process.env.FAKE_EDS_ASK_DELAY;
	});

	it("chats: @ points at a draft, a block and earlier agent work", async () => {
		await mkdir(path.join(site, "blocks", "hero"), { recursive: true });
		expect((await req("GET", `/api/projects/${id}/blocks`)).json).toContain("hero");

		const askLog = path.join(tmp, "ask-mentions.log");
		process.env.FAKE_EDS_ASK_LOG = askLog;
		const first = await req("POST", `/api/projects/${id}/chats`, { text: "Look at the hero" });
		const job = (first.json.job as { id: string }).id;
		await waitForJob(job);
		const r = await req("POST", `/api/projects/${id}/chats`, {
			text: "Why did that go wrong?",
			drafts: ["cards"],
			blocks: ["hero"],
			jobs: [job],
		});
		await waitForJob((r.json.job as { id: string }).id);
		const sent = (await readFile(askLog, "utf-8"))
			.trim()
			.split("\n")
			.map((l) => JSON.parse(l));
		const attached = sent[1].attachments as Array<{ title: string; text: string }>;
		expect(attached.map((a) => a.title)).toEqual([
			"Draft cards",
			"Block hero",
			"Agent work: chat (done)",
		]);
		expect(attached[0].text).toContain("tmp/eds-cli/drafts/cards/draft.json");
		expect(attached[1].text).toContain("blocks/hero/");
		expect(attached[2].text).toContain("eds ask");

		expect(
			(await req("POST", `/api/projects/${id}/chats`, { text: "x", blocks: ["../etc"] })).status,
		).toBe(400);
		expect(
			(await req("POST", `/api/projects/${id}/chats`, { text: "x", jobs: ["not-a-job"] })).status,
		).toBe(400);
	});

	it("chats: a yes in words runs the change that waited for it", async () => {
		const askLog = path.join(tmp, "ask-yes.log");
		process.env.FAKE_EDS_ASK_LOG = askLog;
		const first = await req("POST", `/api/projects/${id}/chats`, {
			text: "Please change the hero",
		});
		const thread = (first.json.thread as { id: string }).id;
		await settled(id, thread);
		await writeFile(log, "");
		const yes = await req("POST", `/api/projects/${id}/chats`, { thread, text: "tak" });
		await settled(id, thread);

		const sent = (await readFile(askLog, "utf-8"))
			.trim()
			.split("\n")
			.map((l) => JSON.parse(l));
		expect(sent[0].pending).toBeUndefined();
		expect(sent[1].pending).toEqual({ type: "refine", name: "hero", feedback: "Bigger headline" });
		const t = (await req("GET", `/api/projects/${id}/chats/${thread}`)).json as unknown as Thread;
		const answer = t.messages.at(-1);
		expect(answer?.confirmed?.action).toMatchObject({ type: "refine", name: "hero" });
		expect(answer?.confirmed?.jobId).toEqual(expect.any(String));
		await waitForJob(String(answer?.confirmed?.jobId));
		expect((await edsCalls()).find((c) => c.includes("refine"))?.slice(-2)).toEqual([
			"hero",
			"Bigger headline",
		]);
		expect(yes.status).toBe(202);
	});

	it("chats: a yes sent while a new thread's first answer is written runs the change too", async () => {
		process.env.FAKE_EDS_ASK_DELAY = "300";
		const text = "Please change the hero";
		const first = await req("POST", `/api/projects/${id}/chats`, { text });
		const thread = (first.json.thread as { id: string }).id;
		await req("POST", `/api/projects/${id}/chats`, { thread, text: "tak" });
		const answer = (await settled(id, thread)).messages.at(-1);
		delete process.env.FAKE_EDS_ASK_DELAY;
		expect(answer?.confirmed?.jobId).toEqual(expect.any(String));
		await waitForJob(String(answer?.confirmed?.jobId));
	});

	it("chats: the check runs a proposal once, and the answer remembers it", async () => {
		const first = await req("POST", `/api/projects/${id}/chats`, {
			text: "Please change the hero",
		});
		const thread = (first.json.thread as { id: string }).id;
		await settled(id, thread);
		const t = (await req("GET", `/api/projects/${id}/chats/${thread}`)).json as unknown as Thread;
		const at = String(t.messages.at(-1)?.at);
		await writeFile(log, "");
		const run = await req("POST", `/api/projects/${id}/chats/${thread}/run`, { at });
		const jobId = String(run.json.jobId);
		await waitForJob(jobId);
		// Again (a second click, the page opened anew): the same job, nothing new runs.
		expect((await req("POST", `/api/projects/${id}/chats/${thread}/run`, { at })).json.jobId).toBe(
			jobId,
		);
		expect((await edsCalls()).filter((c) => c.includes("refine"))).toHaveLength(1);
		const after = (await req("GET", `/api/projects/${id}/chats/${thread}`))
			.json as unknown as Thread;
		expect(after.messages.at(-1)?.ran?.jobId).toBe(jobId);
		expect(
			(await req("POST", `/api/projects/${id}/chats/${thread}/run`, { at: "nope" })).status,
		).toBe(400);
	});

	it("chats: two quick checks on a proposal start one job", async () => {
		const first = await req("POST", `/api/projects/${id}/chats`, { text: "change the hero" });
		const thread = (first.json.thread as { id: string }).id;
		const at = String((await settled(id, thread)).messages.at(-1)?.at);
		await writeFile(log, "");
		const run = () => req("POST", `/api/projects/${id}/chats/${thread}/run`, { at });
		const [a, b] = await Promise.all([run(), run()]);
		expect(a.json.jobId).toBe(b.json.jobId);
		await waitForJob(String(a.json.jobId));
		expect((await edsCalls()).filter((c) => c.includes("refine"))).toHaveLength(1);
	});

	it("chats: a turn that can't start says so, and the next message is answered", async () => {
		const bin = process.env.EDS_BIN;
		process.env.EDS_BIN = path.join(tmp, "missing-eds");
		resetEds();
		const first = await req("POST", `/api/projects/${id}/chats`, { text: "one" });
		process.env.EDS_BIN = bin;
		resetEds();
		const thread = (first.json.thread as { id: string }).id;
		expect((await settled(id, thread)).messages.at(-1)?.error).toMatch(/couldn't start/);

		await req("POST", `/api/projects/${id}/chats`, { thread, text: "two" });
		expect((await settled(id, thread)).messages.at(-1)?.text).toBe("You said: two");
	});

	it("chats: a turn the studio was starting when it closed doesn't hold the thread", async () => {
		const first = await req("POST", `/api/projects/${id}/chats`, { text: "one" });
		const thread = (first.json.thread as { id: string }).id;
		await settled(id, thread);
		const file = path.join(process.env.AEM_EDS_STUDIO_HOME as string, "chats", `${id}.json`);
		const saved = JSON.parse(await readFile(file, "utf-8")) as Thread[];
		saved
			.find((t) => t.id === thread)
			?.messages.push({
				role: "agent",
				text: "",
				at: "2026-12-01T10:00:00.000Z",
				jobId: "starting",
			});
		await writeFile(file, JSON.stringify(saved));

		expect((await settled(id, thread)).messages.at(-1)?.error).toMatch(/studio was closed/);
	});

	it("finds the open pull request of a ticket's branch, and doesn't open it again", async () => {
		const { execFileSync } = await import("node:child_process");
		execFileSync("git", ["-C", site, "init", "-q"]);
		execFileSync("git", [
			"-C",
			site,
			"remote",
			"add",
			"origin",
			"https://github.com/acme/site.git",
		]);
		process.env.FAKE_EDS_BRANCH = "feature/STUDIO-1";
		process.env.GITHUB_TOKEN = "test";
		vi.stubGlobal("fetch", async (url: string | URL) => {
			const mine = decodeURIComponent(String(url)).includes("head=acme:feature/STUDIO-1");
			return Response.json(
				mine
					? [
							{
								number: 7,
								html_url: "https://github.com/acme/site/pull/7",
								head: { ref: "feature/STUDIO-1" },
							},
						]
					: [],
			);
		});
		try {
			const found = await req("GET", `/api/projects/${id}/drafts/hero/pull`);
			expect(found.json.pull).toMatchObject({ number: 7 });
			await writeFile(log, "");
			const again = await req("POST", `/api/projects/${id}/drafts/hero/pull`, {});
			expect(again.json.pull).toMatchObject({ number: 7 });
			expect((await edsCalls()).map((c) => c.slice(2, 4))).toEqual([["draft", "list"]]);
		} finally {
			vi.unstubAllGlobals();
			process.env.GITHUB_TOKEN = "";
			delete process.env.FAKE_EDS_BRANCH;
			await rm(path.join(site, ".git"), { recursive: true, force: true });
		}
	});

	it("opens a pull request with the checks and the design next to the block", async () => {
		const { execFileSync } = await import("node:child_process");
		const git = (...args: string[]) => execFileSync("git", ["-C", site, ...args]);
		git("init", "-q");
		git("remote", "add", "origin", "https://github.com/acme/site.git");
		process.env.FAKE_EDS_BRANCH = "feature/STUDIO-1";
		process.env.GITHUB_TOKEN = "test";
		let description = "";
		const saved: string[] = [];
		vi.stubGlobal("fetch", async (url: string | URL, init?: RequestInit) => {
			const at = String(url);
			if (at.includes("/pulls?")) return Response.json([]);
			if (init?.method === "PUT") saved.push(at.split("/contents/")[1]);
			if (at.endsWith("/pulls")) {
				description = JSON.parse(String(init?.body)).body;
				return Response.json({ number: 8, html_url: "https://github.com/acme/site/pull/8" });
			}
			return Response.json({ login: "tom", default_branch: "main", object: { sha: "abc" } });
		});
		try {
			await req("POST", `/api/projects/${id}/drafts/hero/comments`, {
				text: "Too small on a phone",
				role: "qa",
				element: { selector: ".hero > h2", text: "Welcome", device: "iPhone SE · 375px" },
				files: [{ name: "phone.png", data: Buffer.from("png").toString("base64") }],
			});
			const opened = await req("POST", `/api/projects/${id}/drafts/hero/pull`, {});
			expect(opened.json.pull).toMatchObject({ number: 8 });
			expect(description).toContain("- ✅ stylelint: no problems");
			expect(description).toContain("Design: <https://example.com/>");
			expect(description).toContain("- [ ] **1, QA:** Too small on a phone");
			expect(saved).toEqual([
				expect.stringMatching(/^pulls\/hero\/.*-design\.png$/),
				expect.stringMatching(/^pulls\/hero\/.*-block\.png$/),
				expect.stringMatching(/^pulls\/hero\/.*-comment-.*\.png$/),
			]);
			for (const file of saved)
				expect(description).toContain(`/blob/qa-screenshots/${file}?raw=true`);
		} finally {
			vi.unstubAllGlobals();
			process.env.GITHUB_TOKEN = "";
			delete process.env.FAKE_EDS_BRANCH;
			await rm(path.join(site, ".git"), { recursive: true, force: true });
		}
	});

	it("two previews started at once leave one running", async () => {
		const start = () => req("POST", `/api/projects/${id}/drafts/hero/preview`, { version: 1 });
		const started = (await Promise.all([start(), start()])).filter((r) => r.status === 200);
		const up = started.map((r) =>
			fetch(String(r.json.url)).then(
				() => true,
				() => false,
			),
		);
		expect((await Promise.all(up)).filter(Boolean)).toHaveLength(1);
	});

	it("chats: pasted images and files go into the project, where the agent can read them", async () => {
		const askLog = path.join(tmp, "ask-files.log");
		process.env.FAKE_EDS_ASK_LOG = askLog;
		const png = Buffer.from("89504e470d0a1a0a", "hex").toString("base64");
		const r = await req("POST", `/api/projects/${id}/chats`, {
			text: "What is in these?",
			files: [
				{ name: "shot.png", data: png },
				{ name: "notes.md", data: Buffer.from("# Notes\nTwo buttons").toString("base64") },
			],
		});
		const thread = (r.json.thread as { id: string }).id;
		await waitForJob((r.json.job as { id: string }).id);
		const sent = JSON.parse((await readFile(askLog, "utf-8")).trim());
		expect(sent.attachments[0].title).toBe("Image shot.png");
		expect(sent.attachments[0].text).toMatch(/tmp\/eds-cli\/chat\/.+-shot\.png\. Read that file/);
		expect(sent.attachments[1]).toEqual({ title: "File notes.md", text: "# Notes\nTwo buttons" });

		const t = (await req("GET", `/api/projects/${id}/chats/${thread}`)).json as unknown as Thread;
		const image = String(t.messages[0].images?.[0]);
		expect(existsSync(path.join(site, image))).toBe(true);
		const file = image.split("/").pop();
		const res = await app.request(
			`http://${HOST}/api/projects/${id}/chats/${thread}/files/${file}`,
			{
				headers: { host: HOST },
			},
		);
		expect(res.headers.get("content-type")).toBe("image/png");

		expect(
			(
				await req("POST", `/api/projects/${id}/chats`, {
					text: "x",
					files: [{ name: "run.exe", data: png }],
				})
			).status,
		).toBe(400);
		await req("DELETE", `/api/projects/${id}/chats/${thread}`, {});
		expect(existsSync(path.join(site, image))).toBe(false);
		delete process.env.FAKE_EDS_ASK_LOG;
	});

	it("chats: keeps the agent's error when a turn fails, and checks what comes in", async () => {
		const r = await req("POST", `/api/projects/${id}/chats`, { text: "this will fail" });
		const t = await settled(id, (r.json.thread as { id: string }).id);
		expect(t.messages[1].error).toMatch(/Not logged in/);

		expect((await req("POST", `/api/projects/${id}/chats`, { text: "  " })).status).toBe(400);
		expect(
			(await req("POST", `/api/projects/${id}/chats`, { text: "hi", pulls: ["1"] })).status,
		).toBe(400);
		expect(
			(await req("POST", `/api/projects/${id}/chats`, { text: "hi", thread: "../x" })).status,
		).toBe(400);
	});

	it("lists no pull requests for a project without a GitHub repository", async () => {
		expect((await req("GET", `/api/projects/${id}/pulls`)).json).toEqual({
			repo: null,
			pulls: null,
		});
	});

	it("forgets a project without touching its folder", async () => {
		expect((await req("DELETE", `/api/projects/${id}`, {})).json).toEqual({ removed: true });
		expect((await req("GET", `/api/projects/${id}/drafts`)).status).toBe(400);
		await expect(readFile(path.join(site, "fstab.yaml"), "utf-8")).resolves.toContain(
			"mountpoints",
		);
	});
});

describe("job environment", () => {
	it("always asks eds for agents that stay inside the project", () => {
		process.env.EDS_CONFINED_ONLY = "0";
		expect(jobEnv({}).EDS_CONFINED_ONLY).toBe("1");
		delete process.env.EDS_CONFINED_ONLY;
	});
});

describe("settings: switches", () => {
	afterEach(async () => {
		await req("PATCH", "/api/settings", { github: true });
	});

	it("turns GitHub off: shown as off, and the work board gets no token", async () => {
		await req("PATCH", "/api/settings", { github: false });
		const status = (await req("GET", "/api/status")).json.github;
		expect(status).toMatchObject({ connected: false, off: true });
		const setup = (await req("GET", "/api/setup")).json as Array<{
			id: string;
			ok: boolean;
			detail: string;
		}>;
		expect(setup.find((c) => c.id === "github")).toMatchObject({
			ok: true,
			detail: expect.stringMatching(/Turned off/),
		});
	});
});

describe("settings: Figma", () => {
	it("is write-only, and needs the desktop app's keychain to save", async () => {
		expect((await req("GET", "/api/settings/figma")).json).toMatchObject({
			account: null,
			env: false,
			canSave: false,
			app: false,
		});
		const r = await req("PUT", "/api/settings/figma", { token: `figd_${"a".repeat(30)}` });
		expect(r.status).toBe(400);
		expect(String(r.json.error)).toMatch(/desktop app/);
		expect((await req("PUT", "/api/settings/figma", { token: "nope" })).status).toBe(400);
	});

	it("keeps the app and a token without showing them, and disconnects", async () => {
		const kept: Record<string, string | null> = { access: null, app: null };
		const store = (name: string) => ({
			read: async () => kept[name],
			write: async (t: string) => {
				kept[name] = t;
			},
			clear: async () => {
				kept[name] = null;
			},
		});
		setFigmaStores({ access: store("access"), app: store("app") });
		const app = { clientId: "client-id-1", clientSecret: "client-secret-1" };
		const saved = await req("PUT", "/api/settings/figma/app", app);
		expect(saved.json).toMatchObject({ app: true, account: null });
		expect(JSON.stringify(saved.json)).not.toContain(app.clientSecret);
		expect(JSON.parse(kept.app ?? "")).toEqual({ id: app.clientId, secret: app.clientSecret });
		const waiting = await req("POST", "/api/settings/figma/sign-in", {});
		expect(waiting.json.waiting).toMatch(/^https:\/\/www\.figma\.com\/oauth\?/);
		const bad = await req("PUT", "/api/settings/figma/app", { ...app, clientSecret: "a b" });
		expect(bad.status).toBe(400);

		const token = `figd_${"b".repeat(30)}`;
		const connected = await req("PUT", "/api/settings/figma", { token });
		expect(connected.json).toMatchObject({ account: "token", app: true });
		expect(JSON.stringify(connected.json)).not.toContain(token);
		expect((await req("GET", "/api/status")).json.figma).toEqual({ connected: true });
		const setup = (await req("GET", "/api/setup")).json as Array<{ id: string; ok: boolean }>;
		expect(setup.find((c) => c.id === "figma")?.ok).toBe(true);
		await req("DELETE", "/api/settings/figma", {});
		expect(kept.access).toBeNull();
		expect(kept.app).not.toBeNull();
		setFigmaStores(null);
	});
});

describe("project history", () => {
	it("parses git log and marks blocks accepted in the studio", () => {
		const sep = "\x1f";
		expect(
			parseLog(
				`a1b2c3d${sep}Ana${sep}2026-11-12T10:00:00+01:00${sep}feat(blocks): hero from figma\n` +
					`d4e5f6a${sep}Ben${sep}2026-11-11T09:00:00+01:00${sep}Fix footer links\n`,
			),
		).toEqual([
			{
				hash: "a1b2c3d",
				author: "Ana",
				date: "2026-11-12T10:00:00+01:00",
				subject: "feat(blocks): hero from figma",
				accepted: true,
			},
			{
				hash: "d4e5f6a",
				author: "Ben",
				date: "2026-11-11T09:00:00+01:00",
				subject: "Fix footer links",
				accepted: false,
			},
		]);
	});

	it("is empty for a folder that isn't a git repository", async () => {
		expect(await projectHistory(os.tmpdir())).toEqual([]);
	});
});

describe("roles", () => {
	it("calls Write access and above a developer, the rest a contributor", async () => {
		const { roleFrom } = await import("../src/server/github.js");
		expect(roleFrom({ admin: true })).toBe("developer");
		expect(roleFrom({ maintain: true })).toBe("developer");
		expect(roleFrom({ push: true })).toBe("developer");
		expect(roleFrom({ push: false })).toBe("contributor");
		expect(roleFrom(undefined)).toBe("contributor");
	});
});
