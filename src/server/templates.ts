import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, stat, utimes, writeFile } from "node:fs/promises";
import path from "node:path";
import type { TemplateSpec } from "./validate.js";

/**
 * The template builder's specs, kept in the project's tmp/eds-cli/templates/ (not
 * committed), where `eds template preview` reads them. The team's own are copied
 * there from the repository (team-templates.ts).
 */

export const templatesDir = (projectPath: string) =>
	path.join(projectPath, "tmp", "eds-cli", "templates");

export const specFile = (projectPath: string, name: string) =>
	path.join(templatesDir(projectPath), `${name}.json`);

/** A spec as it is written, here and in the repository. */
export const specText = (spec: TemplateSpec) => `${JSON.stringify(spec, null, 2)}\n`;

export async function listTemplates(projectPath: string): Promise<TemplateSpec[]> {
	if (!existsSync(templatesDir(projectPath))) return [];
	const files = (await readdir(templatesDir(projectPath)))
		.filter((f) => f.endsWith(".json"))
		.sort();
	const specs: TemplateSpec[] = [];
	for (const f of files) {
		try {
			specs.push(JSON.parse(await readFile(path.join(templatesDir(projectPath), f), "utf-8")));
		} catch {
			// a spec that doesn't read is left out of the list
		}
	}
	return specs;
}

export async function saveTemplate(projectPath: string, spec: TemplateSpec): Promise<void> {
	await mkdir(templatesDir(projectPath), { recursive: true });
	await writeFile(specFile(projectPath, spec.name), specText(spec));
}

/** Removes a template's spec and its picture. False when there was no such template. */
export async function deleteTemplate(projectPath: string, name: string): Promise<boolean> {
	if (!existsSync(specFile(projectPath, name))) return false;
	await rm(specFile(projectPath, name));
	await rm(pictureFile(projectPath, name), { force: true });
	return true;
}

const pictureFile = (projectPath: string, name: string) =>
	path.join(templatesDir(projectPath), `${name}.png`);

const changedAt = (file: string) =>
	stat(file).then(
		(s) => s.mtimeMs,
		() => 0,
	);

/**
 * The picture of a template's page. `take` runs `eds template shot`, which saves
 * it next to the spec, only when the spec or one of its blocks changed since the
 * last one. Null when there is no such template or it has no blocks yet.
 */
export async function templatePicture(
	projectPath: string,
	name: string,
	take: (spec: string) => Promise<void>,
): Promise<Buffer | null> {
	const spec = (await listTemplates(projectPath)).find((t) => t.name === name);
	const blocks = [...new Set(spec?.sections.flatMap((s) => s.blocks.map((b) => b.name)))];
	if (!blocks.length) return null;
	const picture = pictureFile(projectPath, name);
	const sources = [
		specFile(projectPath, name),
		...blocks.flatMap((b) => [
			path.join(projectPath, "blocks", b, `${b}.js`),
			path.join(projectPath, "blocks", b, `${b}.css`),
		]),
	];
	const newest = Math.max(...(await Promise.all(sources.map(changedAt))));
	if ((await changedAt(picture)) < newest) {
		const started = new Date();
		await take(specFile(projectPath, name));
		// Dated from the start, so a change made while it was taken makes it old.
		await utimes(picture, started, started);
	}
	return readFile(picture);
}

/** A block's fields from its UE model, in order, for the builder's starting content. */
export async function blockFields(
	projectPath: string,
	block: string,
): Promise<Array<{ name: string; label: string }>> {
	const file = path.join(projectPath, "blocks", block, `_${block}.json`);
	if (!existsSync(file)) return [];
	try {
		const parsed = JSON.parse(await readFile(file, "utf-8"));
		const model = (parsed.models ?? []).find((m: { id: string }) => m.id === block);
		return (model?.fields ?? [])
			.filter((f: { component: string }) => f.component !== "tab" && f.component !== "container")
			.map((f: { name: string; label?: string }) => ({ name: f.name, label: f.label ?? f.name }));
	} catch {
		return [];
	}
}
