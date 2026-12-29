import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { lstat, mkdir, readdir, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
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
	/** Folders with nothing in them: git doesn't know them, so they are read from disk. */
	emptyFolders: string[];
	/** What the next commit takes, as in git's index: whoever staged it. */
	staged: CodeChange[];
	/** What is on disk but not staged; a file staged and then edited again is in both lists. */
	changes: CodeChange[];
}

export interface CodeFile {
	path: string;
	/** On disk; null when it isn't there. */
	text: string | null;
	/** In the last commit; null when it isn't there. */
	head: string | null;
	/** In git's index: as in the last commit until something is staged; null when it isn't there. */
	staged: string | null;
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
export function git(cwd: string, args: string[], o: GitOptions = {}): Promise<Buffer> {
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
export const readGit = async (cwd: string, args: string[]) =>
	(await git(cwd, args, { env: { GIT_OPTIONAL_LOCKS: "0" } })).toString();

const lines = (out: string) => out.split("\0").filter(Boolean);

export async function currentBranch(root: string): Promise<string | null> {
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

/** Origin's copy of the branch pull requests go into, or null when it isn't known here. */
export async function defaultRef(root: string): Promise<string | null> {
	const named = await readGit(root, ["symbolic-ref", "--quiet", "refs/remotes/origin/HEAD"]).catch(
		() => "",
	);
	for (const ref of [named.trim(), "refs/remotes/origin/main", "refs/remotes/origin/master"]) {
		const known =
			ref && (await readGit(root, ["rev-parse", "--verify", "--quiet", ref]).catch(() => ""));
		if (known) return ref;
	}
	return null;
}

/** The last commit, or git's empty tree before the first one. */
const headTree = (root: string) =>
	readGit(root, ["rev-parse", "--verify", "--quiet", "HEAD"]).then(
		(h) => h.trim(),
		() => "4b825dc642cb6eb9a060e54bf8d69288fbee4904",
	);

/** What `git diff` lists between two of: the last commit, the index and the files on disk. */
async function diffNames(root: string, ...between: string[]): Promise<CodeChange[]> {
	const fields = lines(
		await readGit(root, ["diff", "--name-status", "--no-renames", "--relative", "-z", ...between]),
	);
	const status = { A: "added", D: "deleted" } as Record<string, CodeChange["status"]>;
	// By path: a file with a merge conflict is listed twice.
	const byPath = new Map<string, CodeChange>();
	for (let i = 0; i + 1 < fields.length; i += 2)
		byPath.set(fields[i + 1], { path: fields[i + 1], status: status[fields[i]] ?? "changed" });
	return [...byPath.values()];
}

/**
 * The studio's and the CLI's own working files (drafts, design copies, prompts,
 * templates). A project that doesn't ignore tmp/ would list them as new files,
 * and a commit of everything would take them.
 */
const isWorkFile = (file: string) => file.startsWith("tmp/eds-cli/");

const byName = (a: CodeChange, b: CodeChange) => a.path.localeCompare(b.path);

/** The folders below this one that hold nothing at all. */
async function emptyBelow(root: string, folder: string): Promise<string[]> {
	const entries = await readdir(path.join(root, folder), { withFileTypes: true }).catch(() => null);
	if (!entries) return [];
	if (!entries.length) return [folder];
	const inside = entries.filter(
		(e) => e.isDirectory() && e.name !== ".git" && e.name !== "node_modules",
	);
	return (await Promise.all(inside.map((e) => emptyBelow(root, `${folder}/${e.name}`)))).flat();
}

/** Empty folders git doesn't ignore. git names each untracked folder once, so what is in it is walked. */
async function emptyFolders(root: string): Promise<string[]> {
	const untracked = lines(
		await readGit(root, ["ls-files", "-z", "--others", "--exclude-standard", "--directory"]),
	).filter((entry) => entry.endsWith("/") && !isWorkFile(entry));
	const found = await Promise.all(untracked.map((f) => emptyBelow(root, f.slice(0, -1))));
	const kept = await Promise.all(
		found
			.flat()
			.map(async (f) => (isWorkFile(`${f}/`) || (await isIgnored(root, `${f}/`)) ? [] : [f])),
	);
	return kept.flat().sort();
}

/** The project's files, its branch and what isn't committed yet. */
export async function codeState(root: string): Promise<CodeState> {
	await readGit(root, ["rev-parse", "--is-inside-work-tree"]).catch(() => {
		throw new InputError("This project's folder isn't a git repository yet. Run git init in it.");
	});
	const [tracked, untracked, branch, staged, unstaged, empty] = await Promise.all([
		readGit(root, ["ls-files", "-z"]).then(lines),
		readGit(root, ["ls-files", "-z", "--others", "--exclude-standard"]).then((out) =>
			lines(out).filter((file) => !isWorkFile(file)),
		),
		currentBranch(root),
		// Without the files a merge left in conflict: they can't be committed until they are staged.
		headTree(root).then((head) => diffNames(root, "--cached", "--diff-filter=u", head)),
		diffNames(root),
		emptyFolders(root),
	]);
	const changes = [
		...unstaged,
		...untracked.map((file): CodeChange => ({ path: file, status: "added" })),
	].sort(byName);
	const deleted = new Set(changes.filter((c) => c.status === "deleted").map((c) => c.path));
	// An unmerged file is in git's index once per side.
	const files = [...new Set([...tracked, ...untracked])].filter((f) => !deleted.has(f)).sort();
	return {
		branch,
		onDefault: !!branch && (await isDefaultBranch(root, branch)),
		files,
		emptyFolders: empty,
		staged: staged.sort(byName),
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

type Kind = "file" | "folder" | null;

/**
 * A path's place on disk, if the page may work with it: inside the project,
 * not through a link, not git's own and not ignored by git. `kind` is what is there now.
 */
async function projectPath(
	root: string,
	file: unknown,
): Promise<{ rel: string; abs: string; kind: Kind }> {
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
	if (there && !there.isFile() && !there.isDirectory()) throw refuse();
	if (await isIgnored(root, file))
		throw new InputError(`Git ignores ${file}, so it can't be edited here.`);
	return { rel: file, abs, kind: there && (there.isFile() ? "file" : "folder") };
}

async function projectFile(root: string, file: unknown): Promise<{ rel: string; abs: string }> {
	const { kind, ...place } = await projectPath(root, file);
	if (kind === "folder") throw new InputError("That file can't be edited here.");
	return place;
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
	const show = (object: string) => git(root, ["show", object]).catch(() => null);
	const [disk, head, index] = await Promise.all([
		readFile(abs).catch(() => null),
		show(`HEAD:./${rel}`),
		// In a merge conflict the index has no single version: our side stands in for it.
		show(`:./${rel}`).then((found) => found ?? show(`:2:./${rel}`)),
	]);
	const version = disk && versionOf(disk);
	const text = disk && asText(disk);
	const before = head && asText(head);
	const staged = index && asText(index);
	return text === undefined || before === undefined || staged === undefined
		? { path: rel, text: null, head: null, staged: null, version, unreadable: true }
		: { path: rel, text, head: before, staged, version };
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

/** A folder .gitignore names with a trailing slash is only matched when asked with one. */
async function refuseIgnoredFolder(root: string, folder: string) {
	if (await isIgnored(root, `${folder}/`))
		throw new InputError(`Git ignores ${folder}, so it can't be used here.`);
}

/** Make an empty folder, with the ones above it. */
export async function makeFolder(root: string, folder: unknown): Promise<void> {
	const { rel, abs, kind } = await projectPath(root, folder);
	if (kind) throw new InputError(`${rel} is there already.`);
	await refuseIgnoredFolder(root, rel);
	await mkdir(abs, { recursive: true });
}

/**
 * Move or rename a file or a folder with all that is in it. It never lands on
 * something that is there already. Git isn't told: it sees the move once it is staged.
 */
export async function moveCode(root: string, b: { from?: unknown; to?: unknown }): Promise<void> {
	const [from, to] = await Promise.all([projectPath(root, b.from), projectPath(root, b.to)]);
	if (!from.kind) throw new InputError(`${from.rel} isn't there any more.`);
	if (to.rel.startsWith(`${from.rel}/`))
		throw new InputError("A folder can't be moved into itself.");
	// On macOS and Windows a name that differs only in case is the same file, which may be renamed.
	const sameFile = async () => {
		const [a, z] = await Promise.all([lstat(from.abs), lstat(to.abs)]);
		return a.ino === z.ino && from.rel.toLowerCase() === to.rel.toLowerCase();
	};
	if (to.kind && !(await sameFile())) throw new InputError(`${to.rel} is there already.`);
	if (from.kind === "folder") await refuseIgnoredFolder(root, to.rel);
	await mkdir(path.dirname(to.abs), { recursive: true });
	await rename(from.abs, to.abs);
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

/**
 * Stage or unstage files, or discard what isn't staged: the file goes back to its
 * staged text, and a file git doesn't know yet is deleted.
 */
export async function changeStaged(root: string, b: Record<string, unknown>): Promise<void> {
	const { staged, changes } = await codeState(root);
	const from = b.action === "unstage" ? staged : changes;
	const paths = Array.isArray(b.paths) ? b.paths : [];
	const picked = from.filter((c) => paths.includes(c.path));
	if (!picked.length) throw new InputError("Those files have no such changes any more.");
	// The paths go in on stdin: a long list doesn't fit on a command line.
	const onPaths = async (args: string[], files: CodeChange[]) => {
		if (!files.length) return;
		await git(root, [...args, "--pathspec-from-file=-", "--pathspec-file-nul"], {
			input: files.map((c) => c.path).join("\0"),
		});
	};
	if (b.action === "stage") return onPaths(["add", "--all"], picked);
	if (b.action === "unstage") return onPaths(["reset", "--quiet"], picked);
	if (b.action !== "discard") throw new InputError("Stage, unstage or discard.");
	await onPaths(
		["restore", "--worktree"],
		picked.filter((c) => c.status !== "added"),
	);
	for (const c of picked) if (c.status === "added") await rm(path.join(root, c.path));
}

export interface CommitRequest {
	message: string;
	/** The staged files, all changes, or nothing: only the branch, to push what is committed. */
	take: "staged" | "all" | "nothing";
	/** A new branch to commit on, made from where the project is now. */
	branch?: string;
}

/** A project in a folder of a larger repository shares its index: the page doesn't show the rest. */
async function stagedOutside(root: string): Promise<boolean> {
	const prefix = (await readGit(root, ["rev-parse", "--show-prefix"])).trim();
	const staged = await readGit(root, ["diff", "--cached", "--name-only", "--no-renames", "-z"]);
	return lines(staged).some((file) => !file.startsWith(prefix));
}

/** What the page sent for a commit, checked. */
export function commitRequest(b: Record<string, unknown>): CommitRequest {
	const { take } = b;
	if (take !== "staged" && take !== "all" && take !== "nothing")
		throw new InputError("Commit the staged files, all changes or nothing.");
	const message = typeof b.message === "string" ? b.message.trim() : "";
	if (!message) throw new InputError("Say what the change does.");
	if (message.length > 5000) throw new InputError("Keep the message under 5,000 characters.");
	return { message, take, ...(b.branch ? { branch: branchName(b.branch) } : {}) };
}

/**
 * Commit what is staged, or all changes; what isn't staged stays as it is. The
 * project's own git hooks run, as they do from a terminal.
 */
export async function commitCode(root: string, o: CommitRequest): Promise<string> {
	const state = await codeState(root);
	if (o.take === "staged" && !state.staged.length) throw new InputError("Nothing is staged.");
	if (o.take !== "nothing" && (await stagedOutside(root)))
		throw new InputError(
			"Files outside this project's folder are staged too. Commit or unstage them first.",
		);
	const branch = o.branch ?? state.branch;
	if (!branch) throw new InputError("No branch is checked out. Name one for the commit.");
	if (branch === state.branch ? state.onDefault : await isDefaultBranch(root, branch))
		throw new InputError(`Name a branch of its own: ${branch} takes changes by pull request.`);
	// Staging a file is how git is told its conflict is resolved, so it isn't done for all of them.
	if (o.take === "all" && (await readGit(root, ["ls-files", "--unmerged"])))
		throw new InputError("A merge left conflicts. Resolve them, then stage those files.");
	if (branch !== state.branch) await git(root, ["switch", "--create", branch]);
	// The listed changes, by name: they already leave the studio's working files out.
	if (o.take === "all" && state.changes.length)
		await git(root, ["add", "--all", "--pathspec-from-file=-", "--pathspec-file-nul"], {
			input: state.changes.map((c) => c.path).join("\0"),
		});
	if (o.take !== "nothing")
		await git(root, ["commit", "--file=-"], { input: o.message, timeout: 5 * 60_000 });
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

export interface CodeBranch {
	name: string;
	/** Only on GitHub so far: switching to it makes a local branch that follows it. */
	remote?: true;
	/** The last commit on it, as an ISO date. */
	at: string;
}

export interface CodeBranches {
	branches: CodeBranch[];
	/** The branch pull requests go into. */
	base: string | null;
}

/** The branches here and on origin as of the last fetch, the latest work first. */
export async function codeBranches(root: string): Promise<CodeBranches> {
	const refs = await readGit(root, [
		"for-each-ref",
		"--sort=-committerdate",
		"--format=%(refname)%09%(committerdate:iso-strict)",
		"refs/heads",
		"refs/remotes/origin",
	]);
	const branches = new Map<string, CodeBranch>();
	const remote: CodeBranch[] = [];
	for (const line of refs.split("\n").filter(Boolean)) {
		const [ref, at] = line.split("\t");
		const name = ref.replace(/^refs\/(heads|remotes\/origin)\//, "");
		if (ref.startsWith("refs/heads/")) branches.set(name, { name, at });
		else if (name !== "HEAD") remote.push({ name, at, remote: true });
	}
	for (const b of remote) if (!branches.has(b.name)) branches.set(b.name, b);
	const all = [...branches.values()];
	let base: string | null = null;
	for (const b of all) if (await isDefaultBranch(root, b.name)) base = b.name;
	return { branches: all, base };
}

/** Bring origin's branches up to date, with the studio's GitHub sign-in when it has one. */
export async function fetchCode(root: string): Promise<void> {
	const token = await githubToken();
	await git(root, ["fetch", "--quiet", "origin"], { env: token ? gitAuthEnv(token) : {} });
}

/**
 * Brings a local branch up to origin's. False when a commit on it couldn't be
 * pushed: origin has no such branch, or the two went separate ways.
 */
export async function catchUpBranch(root: string, branch: string): Promise<boolean> {
	// Git doesn't fetch into the branch you are on, and it is yours to update.
	if ((await currentBranch(root)) === branch) return true;
	const token = await githubToken();
	const [here, there] = [`refs/heads/${branch}`, `refs/remotes/origin/${branch}`];
	const env = token ? gitAuthEnv(token) : {};
	try {
		await git(root, ["fetch", "--quiet", "origin", `+${here}:${there}`], { env });
		const isAhead = await git(root, ["merge-base", "--is-ancestor", there, here]).then(
			() => true,
			() => false,
		);
		if (!isAhead) await git(root, ["fetch", "--quiet", ".", `${there}:${here}`]);
		return true;
	} catch {
		return false;
	}
}

/** Where a new branch starts: on origin's copy when the local one is only behind it. */
async function startOf(root: string, name: string): Promise<string> {
	const known = (await codeBranches(root)).branches.find((b) => b.name === name);
	if (!known) throw new InputError(`There is no branch ${name}.`);
	const [here, there] = [`refs/heads/${name}`, `refs/remotes/origin/${name}`];
	if (known.remote) return there;
	return git(root, ["merge-base", "--is-ancestor", here, there]).then(
		() => there,
		() => here,
	);
}

export interface BranchRequest {
	branch: string;
	/** Start it as a new branch, from `from` or from where the project is now. */
	create?: boolean;
	from?: string;
}

/**
 * Check out a branch. What isn't committed comes along, as with git switch. When
 * a file would be overwritten, git changes nothing and the error names it.
 */
export async function switchBranch(root: string, o: BranchRequest): Promise<void> {
	let args = [o.branch];
	if (o.create) {
		if ((await codeBranches(root)).branches.some((b) => b.name === o.branch))
			throw new InputError(`There is a branch ${o.branch} already.`);
		args = ["--no-track", "--create", o.branch];
		if (o.from) args.push(await startOf(root, o.from));
	}
	await git(root, ["switch", ...args]).catch((e: Error) => {
		// git lists the files it would overwrite, each on a line that starts with a tab.
		const files = [...e.message.matchAll(/^\t(.+)$/gm)].map((m) => m[1]);
		if (!files.length) throw new InputError(e.message.replace(/^(fatal|error): /, ""));
		throw new InputError(
			`${files.join(", ")} would be overwritten. Commit or discard ${files.length === 1 ? "it" : "them"} first. You are still on the same branch.`,
		);
	});
}
