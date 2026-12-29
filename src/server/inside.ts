import { readdir, realpath } from "node:fs/promises";
import path from "node:path";
import { InputError } from "./validate.js";

/** Whether `file` is `dir` or under it, by their names (a sibling such as `web-other/` is not). */
export function insideDir(dir: string, file: string): boolean {
	const rel = path.relative(path.resolve(dir), path.resolve(file));
	return rel !== ".." && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
}

/** What eds leaves alone too: packages, git's own files, secrets, settings of editors and agents. */
const NOT_OURS =
	/^(node_modules|\.git|\.env.*|\.agents|\.claude|\.codex|\.cursor|\.idea|\.vscode)$/;

/** The links in a folder of the project and below it. They are listed, not followed. */
async function linksIn(folder: string): Promise<string[]> {
	const entries = await readdir(folder, { withFileTypes: true }).catch(() => []);
	const found = entries
		.filter((e) => !NOT_OURS.test(e.name))
		.map((e) => {
			const file = path.join(folder, e.name);
			if (e.isSymbolicLink()) return [file];
			return e.isDirectory() ? linksIn(file) : [];
		});
	return (await Promise.all(found)).flat();
}

/**
 * Refuse a project that holds a link that leads out of it: reading or writing
 * there would reach files the person never chose. `eds` refuses the same links.
 */
export async function refuseLinksOut(root: string): Promise<void> {
	const links = await linksIn(root);
	if (!links.length) return;
	const realRoot = await realpath(root);
	const walked = new Set<string>();
	for (const link of links) {
		// A link to nowhere counts: a write would make its target.
		const target = await realpath(link).catch(() => null);
		if (!target || !insideDir(realRoot, target))
			throw new InputError(
				`${path.relative(root, link)} is a link that leads outside this project. The studio works only inside it: put the files there instead of the link.`,
			);
		// A skipped folder that a link opens is in use after all, so its links count too.
		const names = path.relative(realRoot, target).split(path.sep);
		if (names.some((name) => NOT_OURS.test(name)) && !walked.has(target)) {
			walked.add(target);
			links.push(...(await linksIn(target)));
		}
	}
}
