import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/server/app.js";
import { createLocalKey } from "../src/server/local-key.js";

const HOST = "127.0.0.1:4600";

describe("the local API's key", () => {
	const key = createLocalKey();
	const app = createApp({ key, webDir: undefined });
	let home: string;

	beforeAll(async () => {
		home = await mkdtemp(path.join(os.tmpdir(), "studio-key-"));
		vi.stubEnv("AEM_EDS_STUDIO_HOME", home);
	});
	afterAll(async () => {
		vi.unstubAllEnvs();
		await rm(home, { recursive: true, force: true });
	});

	const call = (method: string, url: string, cookie?: string, env = {}) =>
		app.request(
			`http://${HOST}${url}`,
			{
				method,
				headers: {
					host: HOST,
					"content-type": "application/json",
					...(cookie ? { cookie } : {}),
				},
				body: method === "GET" ? undefined : "{}",
			},
			env,
		);

	it("keeps a program without the key out of reads and writes", async () => {
		for (const [method, url] of [
			["GET", "/api/projects"],
			["PATCH", "/api/settings"],
			["POST", "/api/network/pair-code"],
			["PUT", "/api/projects/p1/code/file"],
			["POST", "/api/projects/p1/releases"],
		]) {
			const none = await call(method, url);
			expect([method, url, none.status]).toEqual([method, url, 401]);
			expect(await none.json()).toMatchObject({ locked: true });
			expect((await call(method, url, "studio_key=guess")).status).toBe(401);
		}
		expect((await call("GET", "/api/projects", `studio_key=${key.value}`)).status).toBe(200);
	});

	it("gives a browser the key for a link that works once", async () => {
		const link = key.openLink();
		const first = await call("GET", link);
		expect(first.headers.get("location")).toBe("/");
		const cookie = first.headers.get("set-cookie") ?? "";
		expect(cookie).toContain("HttpOnly; SameSite=Strict");
		expect((await call("GET", "/api/projects", cookie.split(";")[0])).status).toBe(200);

		expect((await call("GET", link)).headers.get("set-cookie")).toBeNull();
		expect((await call("GET", "/open/guess")).headers.get("set-cookie")).toBeNull();
	});

	it("never gives the key to a device on the network", async () => {
		const answer = await call("GET", key.openLink(), undefined, { remote: true });
		expect(answer.headers.get("set-cookie")).toBeNull();
	});

	it("is new on every start", () => {
		expect(createLocalKey().value).not.toBe(key.value);
	});
});
