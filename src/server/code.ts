import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { lstat, mkdir, readFile, realpath, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { gitAuthEnv, githubToken } from "./github.js";
import { branch as branchName, InputError } from "./validate.js";

/**
 * The Code screen: the project's own folder, the same files the developer has
 * open in their editor, with git's view of what isn't committed yet. Files git
 * ignores (tmp/, node_modules/, .env) are neither listed, read nor written.
 */

export interface CodeChange {
	path: string;
	status: "added" | "changed" | "deleted";
}

export interface CodeState {
	/** The branch checked out; null between branches (a detached HEAD). */
	branch: string | null;
	/** It is the branch pull requests go into, so a commit needs a branch of its own. */
	onDefault: boolean;
	files: string[];
	/** Against the last commit, whoever made them: the studio, another editor or an agent. */
	changes: CodeChange[];
}

export interface CodeFile {
	path: string;
	/** On disk; null when it isn't there. */
	text: string | null;
	/** In the last commit; null when it isn't there. */
	head: string | null;
	/** What a save has to name, so it can't write over someone else's newer text. */
	version: string | null;
	/** Not text, or too long to edit by hand. */
	unreadable?: true;
}

/** The file changed on disk after the page read it. */
export class FileChanged extends Error {}

const FILE_LIMIT = 1_000_000;
/** What the editor's completions read: enough for a site, not for a build output someone committed. */
const SOURCES_LIMIT = 4_000_000;

interface GitOptions {
	input?: string;
	env?: Record<string, string>;
	timeout?: number;
}

/** Run git in the project; its output as bytes. Paths are taken as they are, never as patterns. */
function git(cwd: string, args: string[], o: GitOptions = {}): Promise<Buffer> {
	return new Promise((resolve, reject) => {
		const child = spawn("git", args, {
			cwd,
			env: { ...process.env, GIT_LITERAL_PATHSPECS: "1", GIT_TERMINAL_PROMPT: "0", ...o.env },
			timeout: o.timeout ?? 60_000,
		});
		const out: Buffer[] = [];
		const err: Buffer[] = [];
		child.stdout.on("data", (d: Buffer) => out.push(d));
		child.stderr.on("data", (d: Buffer) => err.push(d));
		// git may end before it read everything, e.g. when it refuses the command.
		child.stdin.on("error", () => {});
		child.stdin.end(o.input ?? "");
		child.on("error", reject);
		child.on("close", (code) => {
			if (code === 0) return resolve(Buffer.concat(out));
			const said = Buffer.concat(err).toString().trim() || Buffer.concat(out).toString().trim();
			reject(
				Object.assign(new Error(said.slice(-2000) || `git ${args[0]} failed.`), {
					code: code ?? undefined,
				}),
			);
		});
	});
}

/** A read must not take git's lock: the developer's editor and terminal use the same repository. */
const readGit = async (cwd: string, args: string[]) =>
	(await git(cwd, args, { env: { GIT_OPTIONAL_LOCKS: "0" } })).toString();

const lines = (out: string) => out.split("\0").filter(Boolean);

async function currentBranch(root: string): Promise<string | null> {
	return readGit(root, ["symbolic-ref", "--quiet", "--short", "HEAD"]).then(
		(b) => b.trim(),
		() => null,
	);
}

/** Whether pull requests go into this branch. Without an origin there are none, so any branch will do. */
async function isDefaultBranch(root: string, branch: string): Promise<boolean> {
	if (!/^origin$/m.test(await readGit(root, ["remote"]))) return false;
	const remote = await readGit(root, [
		"symbolic-ref",
		"--quiet",
		"--short",
		"refs/remotes/origin/HEAD",
	]).catch(() => "");
	const known = remote.trim().replace(/^origin\//, "");
	return known ? branch === known : branch === "main" || branch === "master";
}

/** The last commit, or git's empty tree before the first one. */
const headTree = (root: string) =>
	readGit(root, ["rev-parse", "--verify", "--quiet", "HEAD"]).then(
		(h) => h.trim(),
		() => "4b825dc642cb6eb9a060e54bf8d69288fbee4904",
	);

async function changesIn(root: string, untracked: string[]): Promise<CodeChange[]> {
	const fields = lines(
		await readGit(root, [
			"diff",
			"--name-status",
			"--no-renames",
			"--relative",
			"-z",
			await headTree(root),
		]),
	);
	const status = { A: "added", D: "deleted" } as Record<string, CodeChange["status"]>;
	const changes: CodeChange[] = untracked.map((file) => ({ path: file, status: "added" }));
	for (let i = 0; i + 1 < fields.length; i += 2)
		changes.push({ path: fields[i + 1], status: status[fields[i]] ?? "changed" });
	// A file removed from git's index but still on disk comes from both lists.
	const byPath = new Map(changes.map((c) => [c.path, c]));
	for (const file of untracked)
		if (fields.includes(file)) byPath.set(file, { path: file, status: "changed" });
	return [...byPath.values()].sort((a, b) => a.path.localeCompare(b.path));
}

/** The project's files, its branch and what isn't committed yet. */
export async function codeState(root: string): Promise<CodeState> {
	await readGit(root, ["rev-parse", "--is-inside-work-tree"]).catch(() => {
		throw new InputError("This project's folder isn't a git repository yet. Run git init in it.");
	});
	const [tracked, untracked, branch] = await Promise.all([
		readGit(root, ["ls-files", "-z"]).then(lines),
		readGit(root, ["ls-files", "-z", "--others", "--exclude-standard"]).then(lines),
		currentBranch(root),
	]);
	const changes = await changesIn(root, untracked);
	const deleted = new Set(changes.filter((c) => c.status === "deleted").map((c) => c.path));
	// An unmerged file is in git's index once per side.
	const files = [...new Set([...tracked, ...untracked])].filter((f) => !deleted.has(f)).sort();
	return {
		branch,
		onDefault: !!branch && (await isDefaultBranch(root, branch)),
		files,
		changes,
	};
}

/** git answers with exit code 1 for a file it doesn't ignore; anything else is an error, not a no. */
const isIgnored = (root: string, file: string) =>
	// check-ignore refuses literal pathspecs; the ./ keeps a name from being read as a pattern.
	git(root, ["check-ignore", "--quiet", "--", `./${file}`], {
		env: { GIT_LITERAL_PATHSPECS: "0" },
	}).then(
		() => true,
		(e: Error & { code?: number }) => {
			if (e.code === 1) return false;
			throw e;
		},
	);

/**
 * The file's place on disk, if the page may work with it: inside the project,
 * not through a link, not git's own and not ignored by git.
 */
async function projectFile(root: string, file: unknown): Promise<{ rel: string; abs: string }> {
	const refuse = () => new InputError("That file can't be edited here.");
	if (typeof file !== "string" || !file || file.length > 500 || /[\0\r\n\\]/.test(file))
		throw refuse();
	const parts = file.split("/");
	if (parts.some((p) => !p || p === "." || p === ".." || p.toLowerCase() === ".git"))
		throw refuse();
	const abs = path.join(root, ...parts);
	let parent = path.dirname(abs);
	while (!existsSync(parent)) parent = path.dirname(parent);
	const [realRoot, realParent] = await Promise.all([realpath(root), realpath(parent)]);
	if (realParent !== path.join(realRoot, path.relative(root, parent))) throw refuse();
	const there = await lstat(abs).catch(() => null);
	if (there && !there.isFile()) throw refuse();
	if (await isIgnored(root, file))
		throw new InputError(`Git ignores ${file}, so it can't be edited here.`);
	return { rel: file, abs };
}

const versionOf = (bytes: Buffer) => createHash("sha1").update(bytes).digest("hex");

/** The text, or undefined when an editor would damage it: not UTF-8, or too long. */
function asText(bytes: Buffer): string | undefined {
	if (bytes.length > FILE_LIMIT || bytes.includes(0)) return undefined;
	try {
		return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
	} catch {
		return undefined;
	}
}

export async function readCode(root: string, file: unknown): Promise<CodeFile> {
	const { rel, abs } = await projectFile(root, file);
	const [disk, head] = await Promise.all([
		readFile(abs).catch(() => null),
		git(root, ["show", `HEAD:./${rel}`]).catch(() => null),
	]);
	const version = disk && versionOf(disk);
	const text = disk && asText(disk);
	const before = head && asText(head);
	return text === undefined || before === undefined
		? { path: rel, text: null, head: null, version, unreadable: true }
		: { path: rel, text, head: before, version };
}

/**
 * Save a file; a null text deletes it. `version` is what the page read (null for
 * a new file): when the file on disk is another one by now, nothing is written.
 */
export async function writeCode(
	root: string,
	b: { path?: unknown; text?: unknown; version?: unknown },
): Promise<{ version: string | null }> {
	const { rel, abs } = await projectFile(root, b.path);
	if (b.text !== null && typeof b.text !== "string") throw new InputError("Send the file's text.");
	const now = await readFile(abs).catch(() => null);
	if ((now && versionOf(now)) !== (b.version ?? null))
		throw new FileChanged(`${rel} was changed outside the studio.`);
	if (b.text === null) {
		await rm(abs, { force: true });
		return { version: null };
	}
	const bytes = Buffer.from(b.text, "utf-8");
	if (bytes.length > FILE_LIMIT) throw new InputError("Keep the file under 1 MB.");
	await mkdir(path.dirname(abs), { recursive: true });
	// Written in place, so the file keeps its permissions.
	await writeFile(abs, bytes);
	return { version: versionOf(bytes) };
}

/** The project's scripts and styles, for completions across files. */
export async function codeSources(root: string): Promise<Array<{ path: string; text: string }>> {
	const { files } = await codeState(root);
	const sources: Array<{ path: string; text: string }> = [];
	let left = SOURCES_LIMIT;
	for (const file of files) {
		if (!/\.(js|mjs|ts|css)$/.test(file) || /\.min\.\w+$/.test(file)) continue;
		const abs = path.join(root, file);
		const info = await lstat(abs).catch(() => null);
		if (!info?.isFile() || info.size > Math.min(left, FILE_LIMIT)) continue;
		const text = asText(await readFile(abs));
		if (text === undefined) continue;
		left -= info.size;
		sources.push({ path: file, text });
	}
	return sources;
}

export interface CommitRequest {
	message: string;
	/** The changed files that go in; none only pushes what is committed. */
	paths: string[];
	/** A new branch to commit on, made from where the project is now. */
	branch?: string;
}

/** What the page sent for a commit, checked. */
export function commitRequest(b: Record<string, unknown>): CommitRequest {
	const paths = Array.isArray(b.paths) ? b.paths.filter((p) => typeof p === "string") : [];
	const message = typeof b.message === "string" ? b.message.trim() : "";
	if (!message) throw new InputError("Say what the change does.");
	if (message.length > 5000) throw new InputError("Keep the message under 5,000 characters.");
	return { message, paths, ...(b.branch ? { branch: branchName(b.branch) } : {}) };
}

/**
 * Commit the picked files, and only them: what else is changed or staged stays
 * as it is. The project's own git hooks run, as they do from a terminal.
 */
export async function commitCode(root: string, o: CommitRequest): Promise<string> {
	const state = await codeState(root);
	const changed = new Set(state.changes.map((c) => c.path));
	const gone = o.paths.find((p) => !changed.has(p));
	if (gone) throw new InputError(`${gone} has nothing to commit any more.`);
	const branch = o.branch ?? state.branch;
	if (!branch) throw new InputError("No branch is checked out. Name one for the commit.");
	if (branch === state.branch ? state.onDefault : await isDefaultBranch(root, branch))
		throw new InputError(`Name a branch of its own: ${branch} takes changes by pull request.`);
	if (branch !== state.branch) await git(root, ["switch", "--create", branch]);
	if (o.paths.length) {
		await git(root, ["add", "--all", "--", ...o.paths]);
		await git(root, ["commit", "--only", "--file=-", "--", ...o.paths], {
			input: o.message,
			timeout: 5 * 60_000,
		});
	}
	return branch;
}

/** Push the branch to origin, with the studio's GitHub sign-in when it has one. */
export async function pushCode(root: string, branch: string): Promise<void> {
	const token = await githubToken();
	await git(root, ["push", "--set-upstream", "origin", `refs/heads/${branch}`], {
		env: token ? gitAuthEnv(token) : {},
		timeout: 5 * 60_000,
	});
}
