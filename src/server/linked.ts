import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { copyRepo } from "./github.js";
import { log } from "./log.js";
import { linkedDir } from "./paths.js";
import { InputError } from "./validate.js";

/**
 * Another repository a project works with, e.g. a shared block library. The
 * chat's agent may read it (`eds ask`, `linked`) and never changes it.
 */
export interface LinkedRepo {
	name: string;
	/** The folder the agent reads: the user's own, or the studio's copy of `repo`. */
	path: string;
	/** owner/name, when the studio keeps a copy from GitHub. */
	repo?: string;
	/** What it is for, so the agent knows when to look there. */
	note?: string;
}

const NOTE_LIMIT = 300;
/** `eds` refuses these in a linked path: they have a meaning in Claude Code's permission rules. */
const RULE_SYNTAX = /[(){}[\]*?!,]/;
/** A copy from GitHub is brought up to date before a chat turn, at most this often. */
const FRESH_MS = 5 * 60_000;
const freshAt = new Map<string, number>();

/** A link to a GitHub repository. Its copy is made when it is first read (refreshLinked). */
export const githubLink = (fullName: string): LinkedRepo => ({
	name: fullName,
	path: path.join(linkedDir(), ...fullName.split("/")),
	repo: fullName,
});

const copying = new Map<string, Promise<void>>();
/** Makes or updates a copy. Whoever asks meanwhile waits for the same one, so none reads half of it. */
function copy(repo: string, dir: string): Promise<void> {
	const under = copying.get(dir);
	if (under) return under;
	const work = mkdir(path.dirname(dir), { recursive: true })
		.then(() => copyRepo(repo, dir))
		.finally(() => copying.delete(dir));
	copying.set(dir, work);
	return work;
}

/** The studio's own copy of a GitHub repository, apart from the projects' working folders. */
export async function linkGithub(fullName: string): Promise<LinkedRepo> {
	const link = githubLink(fullName);
	await copy(fullName, link.path);
	freshAt.set(link.path, Date.now());
	return link;
}

/** A repository already on this computer, read where it is. */
export function linkFolder(dir: unknown, projectPath: string): LinkedRepo {
	if (typeof dir !== "string" || !path.isAbsolute(dir))
		throw new InputError("Give the repository's full folder path.");
	const abs = path.resolve(dir);
	if (!existsSync(path.join(abs, ".git")))
		throw new InputError(`There's no git repository at ${abs}.`);
	if (abs === path.resolve(projectPath)) throw new InputError("That is this project itself.");
	if (RULE_SYNTAX.test(abs))
		throw new InputError("The folder's path can't have brackets, commas or * ? ! in it.");
	return { name: path.basename(abs), path: abs };
}

/** The list the page sends back: links it left out go, and only the notes of the others can change. */
export function editLinked(current: LinkedRepo[], raw: unknown): LinkedRepo[] {
	if (!Array.isArray(raw)) throw new InputError("Send the list of linked repositories.");
	const notes = new Map(raw.map((l) => [l?.path, l?.note]));
	return current
		.filter((l) => notes.has(l.path))
		.map(({ note: _, ...l }) => {
			const note = String(notes.get(l.path) ?? "").trim();
			return note ? { ...l, note: note.slice(0, NOTE_LIMIT) } : l;
		});
}

/**
 * Brings the copies from GitHub up to date and answers the repositories that can be
 * read. One that can't be reached is read as it is, or left out when it has no copy yet.
 */
export async function refreshLinked(linked: LinkedRepo[]): Promise<LinkedRepo[]> {
	await Promise.all(
		linked.map(async ({ repo, path: dir }) => {
			const fresh = Date.now() - (freshAt.get(dir) ?? 0) < FRESH_MS;
			if (!repo || (fresh && !copying.has(dir) && existsSync(dir))) return;
			freshAt.set(dir, Date.now());
			await copy(repo, dir).catch((e: Error) =>
				log.warn(`Couldn't update the linked repository ${repo}: ${e.message}`),
			);
		}),
	);
	return linked.filter((l) => existsSync(l.path));
}
