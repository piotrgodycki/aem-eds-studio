import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addNote, listNotes } from "../src/server/notes.js";
import {
	addLocalProject,
	readProjects,
	removeProject,
	updateProject,
} from "../src/server/projects.js";
import { readSettings, updateSettings } from "../src/server/settings.js";
import { studioVersion } from "../src/server/studio-version.js";

describe("saves at the same moment", () => {
	let home: string;

	beforeEach(async () => {
		home = await mkdtemp(path.join(os.tmpdir(), "studio-saves-"));
		vi.stubEnv("AEM_EDS_STUDIO_HOME", home);
	});
	afterEach(async () => {
		vi.unstubAllEnvs();
		await rm(home, { recursive: true, force: true });
	});

	const site = async (name: string) => {
		const dir = path.join(home, name);
		await mkdir(dir);
		await writeFile(path.join(dir, "fstab.yaml"), "mountpoints: {}\n");
		return dir;
	};

	it("keeps every note", async () => {
		await Promise.all(["a", "b", "c"].map((text) => addNote("p", "hero", text)));
		expect((await listNotes("p", "hero")).map((n) => n.text)).toEqual(["a", "b", "c"]);
	});

	it("keeps every setting", async () => {
		await Promise.all([
			updateSettings({ tutorialDone: true }),
			updateSettings({ sidebarCollapsed: true }),
			updateSettings({ autoUpdates: false }),
			updateSettings({ workRole: "qa" }),
		]);
		expect(await readSettings()).toEqual({
			tutorialDone: true,
			sidebarCollapsed: true,
			autoUpdates: false,
			workRole: "qa",
			seenVersion: await studioVersion(),
		});
	});

	it("keeps every change to the projects, and adds a folder once", async () => {
		const [one, two] = [await site("one"), await site("two")];
		const [a, b, again] = await Promise.all([one, two, one].map(addLocalProject));
		expect(again.id).toBe(a.id);
		await Promise.all([
			updateProject(a.id, { ticketKey: "STUDIO" }),
			updateProject(a.id, { rumDomain: "www.example.com" }),
			removeProject(b.id),
		]);
		expect(await readProjects()).toEqual([
			{ ...a, ticketKey: "STUDIO", rumDomain: "www.example.com" },
		]);
	});

	it("goes on after a save that fails", async () => {
		const p = await addLocalProject(await site("one"));
		const lost = updateProject("gone", { ticketKey: "STUDIO" });
		const kept = updateProject(p.id, { ticketKey: "STUDIO" });
		await expect(lost).rejects.toThrow("No such project.");
		expect((await kept).ticketKey).toBe("STUDIO");
	});
});
