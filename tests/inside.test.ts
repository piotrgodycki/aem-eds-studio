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
	const PLACES = ["tmp", "tmp/eds-cli/templates", "blocks", "icons/set/new", "scripts", ".studio"];

	it.each(PLACES)("is refused when it is %s", async (folder) => {
		await link(other, path.join(site, folder));
		await expect(refuseLinksOut(site)).rejects.toThrow("leads outside this project");
	});

	it("is refused when it is a file in the root", async () => {
		await writeFile(path.join(other, "rc.json"), "{}");
		await symlink(path.join(other, "rc.json"), path.join(site, ".edsrc.json"));
		await expect(refuseLinksOut(site)).rejects.toThrow(".edsrc.json is a link");
	});

	it("is refused when another link in the project hides it", async () => {
		await link(other, path.join(site, "lib", "tpl"));
		await link(path.join(site, "lib"), path.join(site, "tmp", "eds-cli", "templates"));
		await expect(refuseLinksOut(site)).rejects.toThrow("leads outside this project");
	});

	it("doesn't matter among packages, secrets and editor settings", async () => {
		for (const name of ["node_modules/shared", ".claude", ".env.local"])
			await link(other, path.join(site, name));
		await refuseLinksOut(site);
		await link(other, path.join(site, "blocks", "x.git"));
		await expect(refuseLinksOut(site)).rejects.toThrow("x.git");
	});

	it("is refused when its name only starts like a skipped one", async () => {
		await link(other, path.join(site, "node_modules-x"));
		await expect(refuseLinksOut(site)).rejects.toThrow("node_modules-x");
	});

	it("is found in a skipped folder that another link opens", async () => {
		await link(path.join(site, ".claude"), path.join(site, ".claude", "x", "circle"));
		await link(path.join(site, ".claude", "x"), path.join(site, "blocks", "banner"));
		await refuseLinksOut(site);
		await link(other, path.join(site, ".claude", "x", "deep"));
		await expect(refuseLinksOut(site)).rejects.toThrow("leads outside this project");
	});

	it("is found in a skipped folder further down", async () => {
		const skipped = path.join(site, "packages", "a", ".claude", "x");
		await link(other, path.join(skipped, "deep"));
		await link(skipped, path.join(site, "blocks", "banner"));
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

describe("a name in an address that is a path", () => {
	const up = encodeURIComponent("../../other/private");

	it("reads and deletes no file outside the studio's folder", async () => {
		const chats = [{ id: "1", title: "PRIVATE", updatedAt: "x", messages: [] }];
		await writeFile(path.join(other, "private.json"), JSON.stringify(chats));
		await mkdir(path.join(base, "home", "chats"), { recursive: true });
		for (const [method, url] of [
			["GET", `/api/projects/${up}/chats`],
			["GET", `/api/projects/${up}/chats/1`],
			["DELETE", `/api/projects/${up}/chats/1`],
			["GET", `/api/projects/${up}`],
			["GET", `/api/projects/x${encodeURIComponent("/../../../other/private")}/chats`],
		])
			expect(await call(method, url, method === "GET" ? undefined : {})).toEqual({
				status: 400,
				json: { error: "No such project." },
			});
		expect(await readdir(other)).toEqual(["private.json"]);
	});

	it("can't be a chat's id, a new issue's files or a picture", async () => {
		const uuid = "01234567-89ab-cdef-0123-456789abcdef";
		expect(v.id(uuid)).toBe(uuid);
		for (const id of ["../../../other", `${"../".repeat(12)}`, `../${uuid.slice(3)}`, `${uuid}/..`])
			expect(() => v.id(id)).toThrow("Unknown conversation");
		expect(v.issueFilesId("1234567890123-abc123")).toBe("1234567890123-abc123");
		for (const id of ["1234567890123-abc123/../../x", "1234567890123", "../1234567890123-abc123"])
			expect(() => v.issueFilesId(id)).toThrow("no longer known");

		const { id } = (await call("POST", "/api/projects", { path: site })).json;
		await writeFile(path.join(site, "private.png"), "png");
		await mkdir(path.join(site, "tmp", "eds-cli", "chat", uuid), { recursive: true });
		const file = encodeURIComponent("../../../../private.png");
		expect((await call("GET", `/api/projects/${id}/chats/${uuid}/files/${file}`)).status).toBe(404);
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
