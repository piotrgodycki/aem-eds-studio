import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fetchCode, git, readGit } from "./code.js";
import { gitAuthEnv, githubToken, type OpenedPull, openPull, pullsFrom } from "./github.js";
import { log } from "./log.js";
import { oneAtATime } from "./one-at-a-time.js";

/**
 * What a team shares in the client's repository (its templates, its settings):
 * files read from the default branch whatever branch is checked out, and changed
 * by pull request, committed without touching the working files.
 */

export type TeamPull = OpenedPull & { branch: string };

const queues = new Map<string, ReturnType<typeof oneAtATime>>();
/** One change to what a project shares at a time: a sync reads what a save writes. */
export function teamQueue<T>(root: string, change: () => Promise<T>): Promise<T> {
	const queue = queues.get(root) ?? oneAtATime();
	queues.set(root, queue);
	return queue(change);
}

/** A file at a commit or branch, or null when it isn't there. */
export const fileAt = (root: string, ref: string, file: string): Promise<string | null> =>
	readGit(root, ["show", `${ref}:./${file}`]).catch(() => null);

const FRESH_MS = 5 * 60_000;
const fetchedAt = new Map<string, number>();
/** Brings origin up to date now and then. Offline, the last copy will do. */
export async function freshTeam(root: string): Promise<void> {
	if (Date.now() - (fetchedAt.get(root) ?? 0) < FRESH_MS) return;
	fetchedAt.set(root, Date.now());
	const fetched = fetchCode(root).catch((e: Error) =>
		log.warn(`The team's files weren't brought up to date: ${e.message}`),
	);
	await Promise.race([fetched, new Promise((done) => setTimeout(done, 5_000))]);
}

const PULLS_MS = 60_000;
const pullsRead = new Map<string, { at: number; pulls: Promise<TeamPull[]> }>();
/** The open pull requests from branches that start with `prefix`. Kept for a minute: every save asks. */
export function teamPulls(repo: string | null, prefix: string): Promise<TeamPull[]> {
	if (!repo) return Promise.resolve([]);
	const key = `${repo} ${prefix}`;
	const kept = pullsRead.get(key);
	if (kept && Date.now() - kept.at < PULLS_MS) return kept.pulls;
	const pulls = pullsFrom(repo, prefix).catch(() => []);
	pullsRead.set(key, { at: Date.now(), pulls });
	return pulls;
}
/** The next question about the repository's pull requests goes to GitHub. */
export function forgetPulls(repo: string) {
	for (const key of pullsRead.keys()) if (key.startsWith(`${repo} `)) pullsRead.delete(key);
}

/** Commits one file on top of `parent` through an index of its own; null removes the file. */
async function commitFile(
	root: string,
	parent: string,
	file: string,
	text: string | null,
	message: string,
): Promise<string> {
	const dir = await mkdtemp(path.join(tmpdir(), "studio-team-"));
	const env = { GIT_INDEX_FILE: path.join(dir, "index") };
	const run = async (args: string[], input?: string) =>
		(await git(root, args, { env, input })).toString().trim();
	try {
		const prefix = await run(["rev-parse", "--show-prefix"]);
		await run(["read-tree", parent]);
		const entry =
			text === null
				? `0 ${"0".repeat(40)}`
				: `100644 ${await run(["hash-object", "-w", "--stdin"], text)}`;
		await run(["update-index", "--index-info"], `${entry}\t${prefix}${file}\n`);
		const tree = await run(["write-tree"]);
		return await run(["commit-tree", tree, "-p", parent], message);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}

/** A numbered branch origin doesn't have, so a merged one is never pushed over. */
export async function freeBranch(root: string, prefix: string): Promise<string> {
	const refs = await readGit(root, [
		"for-each-ref",
		"--format=%(refname)",
		`refs/remotes/origin/${prefix}`,
	]);
	const taken = refs.split("\n").map((r) => Number(r.split("/").at(-1)) || 0);
	return `${prefix}${Math.max(0, ...taken) + 1}`;
}

/** Commits a file, or its removal, on top of `parent` and pushes it to `branch`. */
export async function pushFile(
	root: string,
	o: { parent: string; branch: string; file: string; text: string | null; message: string },
): Promise<void> {
	const commit = await commitFile(root, o.parent, o.file, o.text, o.message);
	const token = await githubToken();
	await git(root, ["push", "origin", `${commit}:refs/heads/${o.branch}`], {
		env: token ? gitAuthEnv(token) : {},
		timeout: 5 * 60_000,
	});
	// A clone that follows only the main branch doesn't record the push by itself.
	await git(root, ["update-ref", `refs/remotes/origin/${o.branch}`, commit]);
}

/** The branch's pull request, opened or already open. */
export async function openTeamPull(repo: string, branch: string, title: string, body: string) {
	const pull = await openPull(repo, branch, title, body);
	forgetPulls(repo);
	return pull;
}
