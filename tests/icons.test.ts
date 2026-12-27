import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { listIcons, readIcon } from "../src/server/icons.js";

let root: string;
beforeAll(async () => {
	root = await mkdtemp(path.join(os.tmpdir(), "studio-icons-"));
	await mkdir(path.join(root, "icons", "old"), { recursive: true });
	await writeFile(path.join(root, "secret.svg"), "<svg/>");
	await writeFile(path.join(root, "icons", "search.svg"), "<svg/>");
	await writeFile(path.join(root, "icons", "Logo.PNG"), "png");
	await writeFile(path.join(root, "icons", "notes.txt"), "not a picture");
	await symlink(path.join(root, "secret.svg"), path.join(root, "icons", "link.svg"));
});
afterAll(async () => {
	await rm(root, { recursive: true, force: true });
});

describe("the icons on Setup", () => {
	it("lists the pictures in icons/, without folders, links and other files", async () => {
		expect(await listIcons(root)).toEqual(["Logo.PNG", "search.svg"]);
	});
	it("is an empty list in a project with no icons/", async () => {
		expect(await listIcons(path.join(root, "icons", "old"))).toEqual([]);
	});
	it("reads a picture with its type", async () => {
		expect((await readIcon(root, "search.svg"))?.type).toBe("image/svg+xml");
		expect((await readIcon(root, "Logo.PNG"))?.type).toBe("image/png");
	});
	it("reads nothing outside icons/, and no link or other file", async () => {
		expect(await readIcon(root, "../secret.svg")).toBeNull();
		expect(await readIcon(root, "link.svg")).toBeNull();
		expect(await readIcon(root, "notes.txt")).toBeNull();
		expect(await readIcon(root, "missing.svg")).toBeNull();
	});
});
