import { readdir, realpath } from "node:fs/promises";
import path from "node:path";
import { InputError } from "./validate.js";

/** Whether `file` is `dir` or under it, by their names (a sibling such as `web-other/` is not). */
export function insideDir(dir: string, file: string): boolean {
	const rel = path.relative(path.resolve(dir), path.resolve(file));
	return rel !== ".." && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
}

/** The folders of a project the studio reads and writes itself, besides the Code screen (code.ts). */
const OWN_FOLDERS = ["tmp", "tmp/eds-cli", "blocks", "icons", "scripts"];

/** Whether the path stays in the project once links are followed; one that isn't there does. */
async function staysInside(root: string, file: string): Promise<boolean> {
	try {
		return insideDir(await realpath(root), await realpath(file));
	} catch {
		// Nothing there is fine, a link to nowhere isn't: a write would make its target.
		const names = await readdir(path.dirname(file)).catch(() => [] as string[]);
		return !names.includes(path.basename(file));
	}
}

/**
 * Refuse a project whose folders the studio uses are, or hold, a link that leads
 * out of it: reading or writing there would reach files the person never chose.
 */
export async function refuseLinksOut(root: string): Promise<void> {
	const links = async (folder: string) => {
		const entries = await readdir(path.join(root, folder), {
			recursive: true,
			withFileTypes: true,
		}).catch(() => []);
		return entries.filter((e) => e.isSymbolicLink()).map((e) => path.join(e.parentPath, e.name));
	};
	const own = OWN_FOLDERS.map((folder) => path.join(root, folder));
	// tmp/ itself is the project's: only what is in the studio's part of it counts.
	const inside = await Promise.all(["tmp/eds-cli", "blocks", "icons", "scripts"].map(links));
	for (const file of [...own, ...inside.flat()])
		if (!(await staysInside(root, file)))
			throw new InputError(
				`${path.relative(root, file)} is a link that leads outside this project. The studio works only inside it: put the files there instead of the link.`,
			);
}
