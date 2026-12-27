import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeAsDone, setStatusLabel, updateTime } from "../src/server/github.js";
import { NO_TIME, readTime, timeComment } from "../src/server/ticket-time.js";

/** A small GitHub: one issue's labels and comments, and every call made to it. */
describe("a card's status and time on GitHub", () => {
	let labels: string[];
	let comments: Array<{ id: number; body: string }>;
	let calls: string[];

	beforeEach(() => {
		labels = [];
		comments = [];
		calls = [];
		vi.stubEnv("GITHUB_TOKEN", "test");
		vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
			const method = init?.method ?? "GET";
			const path = url.replace("https://api.github.com/repos/acme/site", "");
			const sent = init?.body ? JSON.parse(String(init.body)) : undefined;
			calls.push(`${method} ${path}`);
			if (url.endsWith("/user")) return Response.json({ login: "marta" });
			if (method === "GET" && path === "/issues/7")
				return Response.json({ labels: labels.map((name) => ({ name })) });
			if (method === "DELETE") {
				labels = labels.filter((l) => l !== decodeURIComponent(path.split("/labels/")[1]));
				return Response.json([]);
			}
			if (method === "POST" && path === "/issues/7/labels") {
				labels.push(...sent.labels);
				return Response.json([]);
			}
			if (method === "GET" && path.startsWith("/issues/7/comments")) return Response.json(comments);
			if (method === "POST" && path === "/issues/7/comments") {
				comments.push({ id: comments.length + 1, body: sent.body });
				return Response.json({});
			}
			if (method === "PATCH" && path.startsWith("/issues/comments/")) {
				const id = Number(path.split("/").pop());
				comments = comments.map((c) => (c.id === id ? { id, body: sent.body } : c));
				return Response.json({});
			}
			return Response.json({});
		});
	});
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.unstubAllEnvs();
	});

	it("moves a card by swapping its status label and keeps the other labels", async () => {
		labels = ["bug", "status: to do"];
		await setStatusLabel("acme/site", 7, "qa");
		expect(labels).toEqual(["bug", "status: qa"]);
	});
	it("goes back to automatic by taking the status label off", async () => {
		labels = ["bug", "status: qa"];
		await setStatusLabel("acme/site", 7, null);
		expect(labels).toEqual(["bug"]);
	});
	it("writes nothing when the card already has that status", async () => {
		labels = ["status: qa"];
		await setStatusLabel("acme/site", 7, "qa");
		expect(calls).toEqual(["GET /issues/7"]);
	});
	it("closes an issue as completed for Done", async () => {
		await closeAsDone("acme/site", 7);
		expect(calls).toEqual(["PATCH /issues/7"]);
	});

	it("adds the studio's comment with the first entry, signed by who is signed in", async () => {
		comments = [{ id: 1, body: "LGTM" }];
		const time = await updateTime("acme/site", 7, (t, me) => ({
			...t,
			entries: [{ by: me, at: "2026-06-15T09:00:00Z", minutes: 90, note: "styles" }],
		}));
		expect(time.entries[0]).toMatchObject({ by: "marta", minutes: 90 });
		expect(comments).toHaveLength(2);
		expect(readTime(comments[1].body)).toEqual(time);
	});
	it("changes its own comment afterwards and leaves the others alone", async () => {
		comments = [
			{ id: 1, body: timeComment({ ...NO_TIME, estimate: 240 }) },
			{ id: 2, body: "LGTM" },
		];
		await updateTime("acme/site", 7, (t) => ({ ...t, estimate: 480 }));
		expect(comments).toHaveLength(2);
		expect(readTime(comments[0].body)?.estimate).toBe(480);
		expect(comments[1].body).toBe("LGTM");
	});
});
