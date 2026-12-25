import { existsSync } from "node:fs";
import { mkdir, mkdtemp, utimes, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { expect, it, vi } from "vitest";
import {
	deleteTemplate,
	listTemplates,
	saveTemplate,
	templatePicture,
} from "../src/server/templates.js";

const block = { name: "hero", variant: [], fields: {} };
const at = (file: string, ms: number) => utimes(file, new Date(ms), new Date(ms));

async function projectWith(blocks: Array<typeof block>) {
	const root = await mkdtemp(path.join(os.tmpdir(), "templates-"));
	await mkdir(path.join(root, "blocks", "hero"), { recursive: true });
	await saveTemplate(root, {
		name: "landing",
		title: "Landing",
		sections: [{ style: [], blocks }],
	});
	const take = vi.fn(async (spec: string) => {
		await writeFile(spec.replace(/json$/, "png"), "png");
	});
	return { root, take };
}

it("takes a template's picture once, and again after a block changes", async () => {
	const { root, take } = await projectWith([block]);
	await at(path.join(root, "tmp", "eds-cli", "templates", "landing.json"), 1_000);
	expect(String(await templatePicture(root, "landing", take))).toBe("png");
	await templatePicture(root, "landing", take);
	expect(take).toHaveBeenCalledTimes(1);

	const css = path.join(root, "blocks", "hero", "hero.css");
	await writeFile(css, ".hero {}");
	await at(css, Date.now() + 5_000);
	await templatePicture(root, "landing", take);
	expect(take).toHaveBeenCalledTimes(2);
});

it("has no picture for a template without blocks, or one that isn't there", async () => {
	const { root, take } = await projectWith([]);
	expect(await templatePicture(root, "landing", take)).toBeNull();
	expect(await templatePicture(root, "missing", take)).toBeNull();
	expect(take).not.toHaveBeenCalled();
});

it("deletes a template with its picture", async () => {
	const { root, take } = await projectWith([block]);
	await templatePicture(root, "landing", take);
	expect(await deleteTemplate(root, "landing")).toBe(true);
	expect(await listTemplates(root)).toEqual([]);
	expect(existsSync(path.join(root, "tmp", "eds-cli", "templates", "landing.png"))).toBe(false);
	expect(await deleteTemplate(root, "landing")).toBe(false);
});
