import { mkdir, mkdtemp, readdir, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/server/app.js";
import { refuseLinksOut } from "../src/server/inside.js";
import * as v from "../src/server/validate.js";

let base: string;
let site: string;
let other: string;
const app = createApp({ key: null, webDir: undefined });

const link = async (to: string, from: string) => {
	await mkdir(path.dirname(from), { recursive: true });
	await symlink(to, from, "junction");
};
const call = async (method: string, url: string, body?: unknown) => {
	const res = await app.request(`http://127.0.0.1:4600${url}`, {
		method,
		headers: { host: "127.0.0.1:4600", "content-type": "application/json" },
		body: body === undefined ? undefined : JSON.stringify(body),
	});
	return { status: res.status, json: (await res.json()) as Record<string, string> };
};

/** A project next to a folder that isn't part of it. */
beforeEach(async () => {
	base = await mkdtemp(path.join(os.tmpdir(), "studio-inside-"));
	process.env.AEM_EDS_STUDIO_HOME = path.join(base, "home");
	site = path.join(base, "site");
	other = path.join(base, "other");
	await mkdir(site);
	await mkdir(other);
	await writeFile(path.join(site, "head.html"), "");
});
afterEach(() => rm(base, { recursive: true, force: true, maxRetries: 5 }));

describe("a link that leads out of the project", () => {
	const PLACES = ["tmp", "tmp/eds-cli", "tmp/eds-cli/templates", "blocks/hero", "icons", "scripts"];

	it.each(PLACES)("is refused when it is %s", async (folder) => {
		await link(other, path.join(site, folder));
		await expect(refuseLinksOut(site)).rejects.toThrow("leads outside this project");
	});

	it("is refused when it leads to nowhere", async () => {
		await link(path.join(base, "gone"), path.join(site, "tmp"));
		await expect(refuseLinksOut(site)).rejects.toThrow("leads outside this project");
	});

	it("is fine when it stays inside, and when the project was opened through one", async () => {
		await mkdir(path.join(site, "blocks", "hero"), { recursive: true });
		await link(path.join(site, "blocks", "hero"), path.join(site, "blocks", "banner"));
		await refuseLinksOut(site);
		await link(site, path.join(base, "opened"));
		await refuseLinksOut(path.join(base, "opened"));
	});

	it("keeps such a project from being added", async () => {
		await link(other, path.join(site, "tmp"));
		const r = await call("POST", "/api/projects", { path: site });
		expect(r.status).toBe(400);
		expect(r.json.error).toContain("tmp is a link that leads outside");
	});

	it("stops a project that got one later before anything is written, and it can be removed", async () => {
		const { id } = (await call("POST", "/api/projects", { path: site })).json;
		await link(other, path.join(site, "tmp"));
		const saved = await call("PUT", `/api/projects/${id}/templates/landing`, {
			title: "Landing",
			sections: [{ blocks: [{ name: "hero" }] }],
		});
		expect(saved.status).toBe(400);
		expect(saved.json.error).toContain("leads outside this project");
		expect(await readdir(other)).toEqual([]);
		expect((await call("DELETE", `/api/projects/${id}`, {})).status).toBe(200);
	});
});

describe("a repository's name", () => {
	it.each(["../..", "..", "acme/..", "../site", "./x", "acme/.", "acme/...", "a/b/c"])(
		"can't be the path %s",
		(name) => {
			expect(() => v.repo(name)).toThrow("owner/name");
		},
	);
	it("takes the names GitHub has", () => {
		for (const name of ["acme/site", "acme/.github", "a-b/site.com", "acme/_x"])
			expect(v.repo(name)).toBe(name);
	});
});
