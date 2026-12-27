import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/server/app.js";
import { resumeFreed, type Thread } from "../src/server/chat.js";
import { resetEds } from "../src/server/eds.js";
import { type Job, listJobs, stopAll } from "../src/server/jobs.js";

const HOST = "127.0.0.1:4600";
const app = createApp({ key: null, webDir: undefined });
let tmp: string;
let id: string;
/** The labels of the small GitHub's issues, by number. */
let labels: Record<number, string[]>;

async function req(method: string, url: string, body?: unknown) {
	const res = await app.request(`http://${HOST}${url}`, {
		method,
		headers: { host: HOST, ...(body ? { "content-type": "application/json" } : {}) },
		body: body ? JSON.stringify(body) : undefined,
	});
	return { status: res.status, json: await res.json() };
}
const board = (path: string) => `/api/projects/${id}/board/${path}`;
const threadOf = async (thread: string): Promise<Thread> =>
	(await req("GET", `/api/projects/${id}/chats/${thread}`)).json;
const send = async (text: string, more: object = {}): Promise<string> =>
	(await req("POST", `/api/projects/${id}/chats`, { text, ...more })).json.thread.id;
const live = (): Job[] => listJobs(id).filter((j) => j.status === "running");
const answered = (thread: string) =>
	vi.waitFor(async () => {
		const t = await threadOf(thread);
		expect(t.messages.some((m) => m.jobId || m.queued)).toBe(false);
		return t;
	}, 5000);

beforeAll(async () => {
	tmp = await mkdtemp(path.join(os.tmpdir(), "studio-pause-"));
	const site = path.join(tmp, "site");
	await mkdir(site);
	await writeFile(path.join(site, "fstab.yaml"), "mountpoints: {}\n");
	execFileSync("git", ["init", "-q"], { cwd: site });
	execFileSync("git", ["remote", "add", "origin", "https://github.com/acme/site.git"], {
		cwd: site,
	});
	vi.stubEnv("AEM_EDS_STUDIO_HOME", path.join(tmp, "home"));
	vi.stubEnv(
		"EDS_BIN",
		path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures", "fake-eds.mjs"),
	);
	vi.stubEnv("GITHUB_TOKEN", "test");
	vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
		const [, number, label] =
			String(url).match(/\/repos\/acme\/site\/issues\/(\d+)(?:\/labels(?:\/(.+))?)?$/) ?? [];
		const n = Number(number);
		if (!n) return Response.json([]);
		if (init?.method === "DELETE")
			labels[n] = labels[n].filter((l) => l !== decodeURIComponent(label));
		if (init?.method === "POST") labels[n].push(...JSON.parse(String(init.body)).labels);
		return Response.json({
			number: n,
			title: `Issue ${n}`,
			body: "",
			state: "open",
			user: { login: "ola" },
			html_url: `https://github.com/acme/site/issues/${n}`,
			labels: labels[n].map((name) => ({ name })),
		});
	});
	resetEds();
	id = (await req("POST", "/api/projects", { path: site })).json.id;
});
afterAll(async () => {
	stopAll();
	vi.unstubAllGlobals();
	vi.unstubAllEnvs();
	resetEds();
	await rm(tmp, { recursive: true, force: true });
});
beforeEach(() => {
	labels = { 7: ["bug"], 8: [] };
	vi.stubEnv("FAKE_EDS_ASK_DELAY", "0");
	vi.stubEnv("FAKE_EDS_DELAY", "0");
});

describe("pausing a card", () => {
	it("ends the answer under way, and resuming asks the same again", async () => {
		vi.stubEnv("FAKE_EDS_ASK_DELAY", "20000");
		const thread = await send("Fix the menu", { issues: [7] });
		expect(live().map((j) => j.cards)).toEqual([[7]]);

		expect((await req("PUT", board("7/paused"), { paused: true })).status).toBe(200);
		expect(labels[7]).toEqual(["bug", "paused"]);
		expect(live()).toEqual([]);
		let t = await threadOf(thread);
		expect(t.held).toBe(7);
		expect(t.messages.map((m) => [m.role, m.queued])).toEqual([["user", true]]);

		// A message sent meanwhile waits too.
		vi.stubEnv("FAKE_EDS_ASK_DELAY", "0");
		await send("And the footer", { thread });
		expect(live()).toEqual([]);

		await req("PUT", board("7/paused"), { paused: false });
		expect(labels[7]).toEqual(["bug"]);
		t = await answered(thread);
		expect(t.held).toBeUndefined();
		expect(t.messages.at(-1)?.text).toBe("You said: Fix the menu\n\nAnd the footer");
	});

	it("ends a change, and resuming makes the same change under the same card", async () => {
		const thread = await send("change the hero", { issues: [7] });
		const at = (await answered(thread)).messages[1].at;
		const run = `/api/projects/${id}/chats/${thread}/run`;
		vi.stubEnv("FAKE_EDS_DELAY", "20000");
		const first = (await req("POST", run, { at })).json.jobId;
		expect(live().map((j) => [j.id, j.cards])).toEqual([[first, [7]]]);

		await req("PUT", board("7/paused"), { paused: true });
		expect(live()).toEqual([]);

		vi.stubEnv("FAKE_EDS_DELAY", "0");
		await req("PUT", board("7/paused"), { paused: false });
		const second = (await threadOf(thread)).messages[1].ran?.jobId;
		expect(second).not.toBe(first);
		const args = (job: unknown) => listJobs(id).find((j) => j.id === job)?.args;
		expect(args(second)).toEqual(args(first));
	});

	it("keeps a proposal from running while the card is paused, also by a teammate", async () => {
		const thread = await send("change the hero", { issues: [7] });
		const at = (await answered(thread)).messages[1].at;
		labels[7].push("paused");
		const r = await req("POST", `/api/projects/${id}/chats/${thread}/run`, { at });
		expect(r.status).toBe(400);
		expect(r.json.error).toBe("#7 is paused. Resume it on the Work board first.");
	});

	it("goes on only when no other card of the thread is paused", async () => {
		labels[7].push("paused");
		labels[8].push("paused");
		const thread = await send("Fix both", { issues: [7, 8] });
		await req("PUT", board("7/paused"), { paused: false });
		expect((await threadOf(thread)).held).toBe(8);
		await req("PUT", board("8/paused"), { paused: false });
		expect((await answered(thread)).messages).toHaveLength(2);
	});
});

describe("a card resumed by a teammate", () => {
	it("goes on once the board shows it, and only once", async () => {
		const thread = await send("change the hero", { issues: [7] });
		const at = (await answered(thread)).messages[1].at;
		vi.stubEnv("FAKE_EDS_DELAY", "20000");
		await req("POST", `/api/projects/${id}/chats/${thread}/run`, { at });
		await req("PUT", board("7/paused"), { paused: true });
		vi.stubEnv("FAKE_EDS_DELAY", "0");
		const before = listJobs(id).length;
		const run = vi.fn(async () => "job-again");
		const cards = (paused: boolean) => [{ number: 7, paused }];
		await resumeFreed(id, tmp, cards(true), run);
		expect(run).not.toHaveBeenCalled();
		labels[7] = ["bug"];
		await Promise.all([
			resumeFreed(id, tmp, cards(false), run),
			resumeFreed(id, tmp, cards(false), run),
		]);
		expect(run).toHaveBeenCalledTimes(1);
		expect(listJobs(id)).toHaveLength(before);
		expect((await threadOf(thread)).messages[1].ran?.jobId).toBe("job-again");
	});
});

describe("stopping a card", () => {
	it("ends the run for good and takes an issue out of In progress", async () => {
		labels[7].push("status: in progress");
		vi.stubEnv("FAKE_EDS_ASK_DELAY", "20000");
		const thread = await send("Fix the menu", { issues: [7] });
		await req("POST", board("7/stop"), { kind: "issue" });
		expect(live()).toEqual([]);
		expect(labels[7]).toEqual(["bug"]);
		expect((await answered(thread)).messages[1].error).toBeTruthy();
	});
	it("leaves a pull request in its column", async () => {
		labels[8].push("status: in progress");
		await req("POST", board("8/stop"), { kind: "pr" });
		expect(labels[8]).toEqual(["status: in progress"]);
	});
});
