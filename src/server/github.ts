import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { promisify } from "node:util";
import { canSaveToken, canSignIn, installUrl, saveToken, storedToken } from "./github-auth.js";
import { log } from "./log.js";
import { isOn } from "./settings.js";
import {
	type ManualStatus,
	NO_TIME,
	PAUSED_LABEL,
	readTime,
	STATUS_LABELS,
	type TicketTime,
	timeComment,
} from "./ticket-time.js";
import { InputError } from "./validate.js";

const run = promisify(execFile);

/**
 * The GitHub token stays on this machine and is never sent to the browser.
 * The desktop app uses only what the user gave it (Connect GitHub, or a token
 * pasted in Settings), never a token another tool left in the shell. The
 * browser mode has no keychain, so there the developer sets GITHUB_TOKEN.
 */
type TokenSource = "signin" | "pasted" | "env";

async function findToken(): Promise<{ token: string; source: TokenSource } | null> {
	if (!(await isOn("github"))) return null; // turned off in Settings: nothing goes to GitHub
	const given = await storedToken();
	if (given) return { token: given.token, source: given.signedIn ? "signin" : "pasted" };
	if (canSaveToken()) return null; // the desktop app: nothing given yet
	const env = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
	return env ? { token: env, source: "env" } : null;
}

export async function githubToken(): Promise<string | null> {
	return (await findToken())?.token ?? null;
}

async function api<T>(
	token: string,
	url: string,
	post?: unknown,
	method?: "PUT" | "PATCH" | "DELETE",
): Promise<T> {
	const verb = method ?? (post === undefined ? "GET" : "POST");
	const res = await fetch(`https://api.github.com${url}`, {
		method: verb,
		headers: {
			authorization: `Bearer ${token}`,
			accept: "application/vnd.github+json",
			"user-agent": "aem-eds-studio",
			...(post === undefined ? {} : { "content-type": "application/json" }),
		},
		...(post === undefined ? {} : { body: JSON.stringify(post) }),
	});
	if (!res.ok) {
		const text = await res.text();
		// GitHub answers in JSON; its message is the part worth reading.
		let message = text;
		try {
			message = (JSON.parse(text) as { message?: string }).message ?? text;
		} catch {}
		const error = `GitHub ${res.status}: ${message.slice(0, 200)}`;
		log.warn(`${verb} ${url}: ${error}`);
		throw new Error(error);
	}
	return (await res.json()) as T;
}

/** GitHub isn't connected, so the page offers to connect it. */
export class NotConnected extends Error {}

/** One GraphQL query about a repository; the query takes $owner and $name. */
export async function repoQuery<T>(repo: string, query: string): Promise<T> {
	const token = await githubToken();
	if (!token) throw new NotConnected("Connect GitHub in Settings to see the project's work.");
	const [owner, name] = repo.split("/");
	const res = await fetch("https://api.github.com/graphql", {
		method: "POST",
		headers: {
			authorization: `Bearer ${token}`,
			"content-type": "application/json",
			"user-agent": "aem-eds-studio",
		},
		body: JSON.stringify({ query, variables: { owner, name } }),
	});
	const json = (await res.json()) as {
		data?: { repository: T | null };
		errors?: Array<{ message: string }>;
	};
	if (!res.ok || json.errors?.length || !json.data?.repository)
		throw new Error(`GitHub: ${json.errors?.[0]?.message ?? res.statusText}`);
	return json.data.repository;
}

/** How much of a pull request's diff goes into a chat message (the agent can read the files itself). */
const DIFF_LIMIT = 60_000;

/** A pull request as chat context: title, description and diff. */
export async function pullForChat(
	repo: string,
	number: number,
): Promise<{ title: string; text: string }> {
	const token = await githubToken();
	if (!token) throw new Error("Connect GitHub to attach pull requests.");
	const pr = await api<{ title: string; body: string | null; html_url: string }>(
		token,
		`/repos/${repo}/pulls/${number}`,
	);
	const res = await fetch(`https://api.github.com/repos/${repo}/pulls/${number}`, {
		headers: {
			authorization: `Bearer ${token}`,
			accept: "application/vnd.github.diff",
			"user-agent": "aem-eds-studio",
		},
	});
	const diff = res.ok ? await res.text() : "";
	const cut = diff.length > DIFF_LIMIT;
	return {
		title: `PR #${number} ${pr.title}`,
		text: [
			pr.html_url,
			pr.body?.trim() || "(no description)",
			"```diff",
			cut ? `${diff.slice(0, DIFF_LIMIT)}\n… (diff cut at ${DIFF_LIMIT} characters)` : diff,
			"```",
		].join("\n\n"),
	};
}

/** An issue as chat context: its title, link, labels and description. */
export async function issueForChat(
	repo: string,
	number: number,
): Promise<{ title: string; text: string }> {
	const token = await githubToken();
	if (!token) throw new Error("Connect GitHub to attach issues.");
	const issue = await api<{
		title: string;
		body: string | null;
		html_url: string;
		state: string;
		labels: Array<{ name: string }>;
	}>(token, `/repos/${repo}/issues/${number}`);
	const labels = issue.labels.map((l) => l.name).join(", ");
	return {
		title: `Issue #${number} ${issue.title}`,
		text: [
			`${issue.html_url} (${issue.state}${labels ? `; labels: ${labels}` : ""})`,
			issue.body?.trim() || "(no description)",
		].join("\n\n"),
	};
}

/** A pull request the studio opened or found, as the page links it. */
export interface OpenedPull {
	number: number;
	url: string;
	/** It is open, but GitHub refused something about it, e.g. a reviewer. */
	warning?: string;
}

/** The open pull request from a branch of the repository, if there is one. */
export async function pullForBranch(repo: string, branch: string): Promise<OpenedPull | null> {
	const token = await githubToken();
	if (!token) return null;
	const owner = repo.split("/")[0];
	const open = await api<Array<{ number: number; html_url: string; head: { ref: string } }>>(
		token,
		`/repos/${repo}/pulls?state=open&head=${encodeURIComponent(`${owner}:${branch}`)}`,
	);
	// GitHub returns every open pull request when it can't match `head`, so check the branch.
	const mine = open.find((pr) => pr.head.ref === branch);
	return mine ? { number: mine.number, url: mine.html_url } : null;
}

/** The open pull requests from the repository's own branches that start with `prefix`. */
export async function pullsFrom(
	repo: string,
	prefix: string,
): Promise<Array<OpenedPull & { branch: string }>> {
	const token = await githubToken();
	if (!token) return [];
	const open = await api<
		Array<{
			number: number;
			html_url: string;
			head: { ref: string; repo: { full_name: string } | null };
		}>
	>(token, `/repos/${repo}/pulls?state=open&per_page=100`);
	return open
		.filter(
			({ head }) =>
				head.ref.startsWith(prefix) && head.repo?.full_name.toLowerCase() === repo.toLowerCase(),
		)
		.map((pr) => ({ number: pr.number, url: pr.html_url, branch: pr.head.ref }));
}

/** The repository's default branch, e.g. main. */
export async function defaultBranch(repo: string): Promise<string> {
	const token = await githubToken();
	if (!token) throw new Error("Connect GitHub to open the pull request.");
	return (await api<{ default_branch: string }>(token, `/repos/${repo}`)).default_branch;
}

/** Who the studio is signed in to GitHub as. */
export async function viewerLogin(): Promise<string> {
	const token = await githubToken();
	if (!token) throw new Error("Connect GitHub first.");
	return (await api<{ login: string }>(token, "/user")).login;
}

/** The people who can push to the repository, for a pull request's reviewers; and who you are. */
export async function collaborators(
	repo: string,
): Promise<{ me: string; people: Array<{ login: string; avatar: string }> }> {
	const token = await githubToken();
	if (!token) throw new Error("Connect GitHub to pick reviewers.");
	const me = await viewerLogin();
	const all = await api<
		Array<{ login: string; avatar_url: string; permissions?: { push?: boolean } }>
	>(token, `/repos/${repo}/collaborators?per_page=100`);
	return {
		me,
		people: all
			.filter((c) => c.login !== me && c.permissions?.push !== false)
			.map((c) => ({ login: c.login, avatar: c.avatar_url })),
	};
}

/**
 * Open a pull request from a branch into the repository's default branch; an
 * already open one from that branch is returned instead of a second.
 */
export async function openPull(
	repo: string,
	branch: string,
	title: string,
	body: string,
	/** Asked to review it; it is assigned to whoever opens it. */
	reviewers: string[] = [],
): Promise<OpenedPull> {
	const token = await githubToken();
	if (!token) throw new Error("Connect GitHub to open the pull request.");
	const existing = await pullForBranch(repo, branch);
	if (existing) return existing;
	const base = await defaultBranch(repo);
	const pr = await api<{ number: number; html_url: string }>(token, `/repos/${repo}/pulls`, {
		title,
		body,
		head: branch,
		base,
	});
	// It is open from here on, so what GitHub refuses now is a warning, not a failure.
	const refused: string[] = [];
	const attempt = (what: string, ask: Promise<unknown>) =>
		ask.catch((e: Error) => refused.push(`${what}: ${e.message}`));
	await attempt(
		"It isn't assigned to you",
		viewerLogin().then((me) =>
			api(token, `/repos/${repo}/issues/${pr.number}/assignees`, { assignees: [me] }),
		),
	);
	if (reviewers.length)
		await attempt(
			"The reviewers weren't asked",
			api(token, `/repos/${repo}/pulls/${pr.number}/requested_reviewers`, { reviewers }),
		);
	return {
		number: pr.number,
		url: pr.html_url,
		...(refused.length ? { warning: refused.join(". ") } : {}),
	};
}

/** GitHub is still working out a merge that landed a moment ago. */
const TRY_AGAIN = /base branch was modified|not mergeable/i;

/**
 * Merge a pull request, the way the repository allows. `sha` is the commit the
 * person looked at: GitHub refuses when a newer one came in.
 */
export async function mergePull(repo: string, number: number, sha: string): Promise<void> {
	const token = await githubToken();
	if (!token) throw new NotConnected("Connect GitHub first.");
	const allowed = await api<{ allow_merge_commit?: boolean; allow_squash_merge?: boolean }>(
		token,
		`/repos/${repo}`,
	);
	const method =
		allowed.allow_merge_commit !== false
			? "merge"
			: allowed.allow_squash_merge
				? "squash"
				: "rebase";
	for (let attempt = 1; ; attempt++) {
		try {
			await api(
				token,
				`/repos/${repo}/pulls/${number}/merge`,
				{ sha, merge_method: method },
				"PUT",
			);
			return;
		} catch (e) {
			if (attempt === 3 || !TRY_AGAIN.test((e as Error).message)) throw e;
			await new Promise((r) => setTimeout(r, 3000));
		}
	}
}

/** A file's text on the default branch. */
export async function defaultBranchFile(repo: string, file: string): Promise<string> {
	const token = await githubToken();
	if (!token) throw new NotConnected("Connect GitHub first.");
	const at = file.split("/").map(encodeURIComponent).join("/");
	const found = await api<{ content: string }>(token, `/repos/${repo}/contents/${at}`);
	return Buffer.from(found.content, "base64").toString("utf-8");
}

/** Where QA screenshots and new issues' files are kept: a branch of their own, never merged, so main stays clean. */
const QA_BRANCH = "qa-screenshots";

/** Keep a file (a QA screenshot, an issue's attachment) on the qa-screenshots branch; the link an issue shows it with. */
export async function saveQaFile(repo: string, file: string, bytes: Buffer): Promise<string> {
	const token = await githubToken();
	if (!token) throw new Error("Connect GitHub to report to it.");
	try {
		await api(token, `/repos/${repo}/git/ref/heads/${QA_BRANCH}`);
	} catch (e) {
		if (!(e as Error).message.startsWith("GitHub 404")) throw e;
		// The first report starts the branch from the default branch.
		const base = await defaultBranch(repo);
		const head = await api<{ object: { sha: string } }>(
			token,
			`/repos/${repo}/git/ref/heads/${base}`,
		);
		await api(token, `/repos/${repo}/git/refs`, {
			ref: `refs/heads/${QA_BRANCH}`,
			sha: head.object.sha,
		});
	}
	await api(
		token,
		`/repos/${repo}/contents/${file}`,
		{ message: `QA file: ${file}`, content: bytes.toString("base64"), branch: QA_BRANCH },
		"PUT",
	);
	return `https://github.com/${repo}/blob/${QA_BRANCH}/${file}?raw=true`;
}

/** Open an issue on the repository; its number and page. */
export async function openIssue(
	repo: string,
	title: string,
	body: string,
	labels: string[] = [],
): Promise<{ number: number; url: string }> {
	const token = await githubToken();
	if (!token) throw new Error("Connect GitHub to report to it.");
	const issue = await api<{ number: number; html_url: string }>(token, `/repos/${repo}/issues`, {
		title,
		body,
		...(labels.length ? { labels } : {}),
	});
	return { number: issue.number, url: issue.html_url };
}

/** Close an issue with a last comment, e.g. a publish request once the page is live. */
export async function closeIssue(repo: string, number: number, comment: string): Promise<void> {
	const token = await githubToken();
	if (!token) throw new Error("Connect GitHub first.");
	await api(token, `/repos/${repo}/issues/${number}/comments`, { body: comment });
	await api(token, `/repos/${repo}/issues/${number}`, { state: "closed" }, "PATCH");
}

/**
 * Put a card in a column by hand: its status label, in place of any other. Null
 * takes the label off, so the board sorts the card again. Works for pull requests
 * too, which GitHub labels as issues.
 */
export async function setStatusLabel(
	repo: string,
	number: number,
	status: ManualStatus | null,
): Promise<void> {
	const token = await githubToken();
	if (!token) throw new Error("Connect GitHub first.");
	const at = `/repos/${repo}/issues/${number}`;
	const has = (await api<{ labels: Array<{ name: string }> }>(token, at)).labels.map((l) => l.name);
	const all: string[] = Object.values(STATUS_LABELS);
	const wanted = status ? STATUS_LABELS[status] : null;
	for (const name of has.filter((l) => all.includes(l.toLowerCase()) && l !== wanted))
		await api(token, `${at}/labels/${encodeURIComponent(name)}`, undefined, "DELETE");
	// GitHub makes the label the first time it is used.
	if (wanted && !has.includes(wanted)) await api(token, `${at}/labels`, { labels: [wanted] });
}

/** The names of a card's labels, in small letters. */
async function cardLabels(token: string, repo: string, number: number): Promise<string[]> {
	const card = await api<{ labels: Array<{ name: string }> }>(
		token,
		`/repos/${repo}/issues/${number}`,
	);
	return card.labels.map((l) => l.name.toLowerCase());
}

/** Pause a card or resume it: the label the whole team sees. */
export async function setPausedLabel(repo: string, number: number, paused: boolean): Promise<void> {
	const token = await githubToken();
	if (!token) throw new Error("Connect GitHub first.");
	if ((await cardLabels(token, repo, number)).includes(PAUSED_LABEL) === paused) return;
	const at = `/repos/${repo}/issues/${number}/labels`;
	if (paused) await api(token, at, { labels: [PAUSED_LABEL] });
	else await api(token, `${at}/${PAUSED_LABEL}`, undefined, "DELETE");
}

/** The first of these cards that is paused, if any. */
export async function firstPaused(repo: string, numbers: number[]): Promise<number | undefined> {
	const token = await githubToken();
	if (!token) throw new Error("Connect GitHub first.");
	const labels = await Promise.all(numbers.map((n) => cardLabels(token, repo, n)));
	return numbers.find((_, i) => labels[i].includes(PAUSED_LABEL));
}

/** Work on an issue was stopped: one set to In progress by hand goes back to the board's sorting, To do. */
export async function leaveProgress(repo: string, number: number): Promise<void> {
	const token = await githubToken();
	if (!token) throw new Error("Connect GitHub first.");
	if ((await cardLabels(token, repo, number)).includes(STATUS_LABELS.progress))
		await setStatusLabel(repo, number, null);
}

/** Done, set by hand on an issue: it is closed as completed. */
export async function closeAsDone(repo: string, number: number): Promise<void> {
	const token = await githubToken();
	if (!token) throw new Error("Connect GitHub first.");
	await api(
		token,
		`/repos/${repo}/issues/${number}`,
		{ state: "closed", state_reason: "completed" },
		"PATCH",
	);
}

/** The studio looks this far back for its own comment on a card. */
const COMMENT_PAGES = 3;

/**
 * Change a card's estimate or logged time: reads the studio's comment on the
 * issue or pull request, applies the change and writes it back (or adds the
 * comment the first time). `me` is who is signed in, for a new entry.
 */
export async function updateTime(
	repo: string,
	number: number,
	change: (time: TicketTime, me: string) => TicketTime,
): Promise<TicketTime> {
	const token = await githubToken();
	if (!token) throw new Error("Connect GitHub first.");
	let mine: { id: number; time: TicketTime } | null = null;
	for (let page = 1; page <= COMMENT_PAGES; page++) {
		const comments = await api<Array<{ id: number; body: string }>>(
			token,
			`/repos/${repo}/issues/${number}/comments?per_page=100&page=${page}`,
		);
		for (const c of comments) {
			const time = readTime(c.body);
			if (time) mine = { id: c.id, time };
		}
		if (comments.length < 100) break;
	}
	const me = (await api<{ login: string }>(token, "/user")).login;
	const next = change(mine?.time ?? NO_TIME, me);
	const body = timeComment(next);
	if (mine) await api(token, `/repos/${repo}/issues/comments/${mine.id}`, { body }, "PATCH");
	else await api(token, `/repos/${repo}/issues/${number}/comments`, { body });
	return next;
}

export interface Repo {
	fullName: string;
	private: boolean;
	defaultBranch: string;
	pushedAt: string;
	description: string | null;
}

export interface GithubStatus {
	connected: boolean;
	login?: string;
	/** Where the token came from: Connect GitHub, a token pasted in Settings, or GITHUB_TOKEN. */
	source?: TokenSource;
	/** With Connect GitHub: where to pick the repositories the studio may reach. */
	installUrl?: string;
	/** Whether "Connect GitHub" is available in this build. */
	canSignIn: boolean;
	/** Whether a token can be pasted in Settings (the desktop app has a keychain). */
	canSaveToken: boolean;
	/** Turned off in Settings. */
	off?: boolean;
}

export async function githubStatus(): Promise<GithubStatus> {
	const can = { canSignIn: canSignIn(), canSaveToken: canSaveToken() };
	if (!(await isOn("github"))) return { connected: false, off: true, ...can };
	const found = await findToken();
	if (!found) return { connected: false, ...can };
	try {
		const me = await api<{ login: string }>(found.token, "/user");
		return {
			connected: true,
			login: me.login,
			source: found.source,
			...(found.source === "signin" ? { installUrl } : {}),
			...can,
		};
	} catch {
		return { connected: false, ...can };
	}
}

/** Keep a pasted token once GitHub accepts it, so a typo never replaces a working one. */
export async function saveGithubToken(token: string): Promise<GithubStatus> {
	if (!canSaveToken())
		throw new InputError("Saving a token needs the desktop app; here, use gh or GITHUB_TOKEN.");
	try {
		await api(token, "/user");
	} catch {
		throw new InputError("GitHub didn't accept that token. Check it and its access.");
	}
	await saveToken(token);
	return githubStatus();
}

interface RawRepo {
	full_name: string;
	private: boolean;
	default_branch: string;
	pushed_at: string;
	description: string | null;
}

/** With Connect GitHub, only the repositories the user installed the app on. */
async function installedRepos(token: string): Promise<RawRepo[]> {
	const { installations } = await api<{ installations: Array<{ id: number }> }>(
		token,
		"/user/installations?per_page=100",
	);
	const lists = await Promise.all(
		installations.map((i) =>
			api<{ repositories: RawRepo[] }>(
				token,
				`/user/installations/${i.id}/repositories?per_page=100`,
			),
		),
	);
	return lists
		.flatMap((l) => l.repositories)
		.sort((a, b) => b.pushed_at.localeCompare(a.pushed_at));
}

export async function listRepos(): Promise<Repo[]> {
	const found = await findToken();
	if (!found) throw new Error("Not connected to GitHub: connect it in Settings.");
	const raw =
		found.source === "signin"
			? await installedRepos(found.token)
			: await api<RawRepo[]>(
					found.token,
					"/user/repos?per_page=100&sort=pushed&affiliation=owner,collaborator,organization_member",
				);
	return raw.map((r) => ({
		fullName: r.full_name,
		private: r.private,
		defaultBranch: r.default_branch,
		pushedAt: r.pushed_at,
		description: r.description,
	}));
}

export interface PullRequest {
	number: number;
	title: string;
	status: "open" | "draft" | "merged" | "closed";
	url: string;
	author: string;
	updatedAt: string;
}

/**
 * The studio's two roles, from GitHub's access levels: Write and above may
 * accept a draft onto a branch (a developer); Triage and Read create and
 * review (a contributor).
 */
export type Role = "developer" | "contributor";
export function roleFrom(
	p: { admin?: boolean; maintain?: boolean; push?: boolean } | undefined,
): Role {
	return p?.admin || p?.maintain || p?.push ? "developer" : "contributor";
}

/** The signed-in person's role in a repository; null without GitHub access. */
export async function repoRole(repo: string): Promise<Role | null> {
	const token = await githubToken();
	if (!token) return null;
	const r = await api<{ permissions?: { admin?: boolean; maintain?: boolean; push?: boolean } }>(
		token,
		`/repos/${repo}`,
	);
	return roleFrom(r.permissions);
}

/** The repository's latest pull requests, newest first; null when there's no GitHub access. */
export async function listPulls(repo: string): Promise<PullRequest[] | null> {
	const token = await githubToken();
	if (!token) return null;
	const raw = await api<
		Array<{
			number: number;
			title: string;
			state: "open" | "closed";
			draft?: boolean;
			merged_at: string | null;
			html_url: string;
			user: { login: string } | null;
			updated_at: string;
		}>
	>(token, `/repos/${repo}/pulls?state=all&sort=updated&direction=desc&per_page=50`);
	return raw.map((pr) => ({
		number: pr.number,
		title: pr.title,
		status:
			pr.state === "open" ? (pr.draft ? "draft" : "open") : pr.merged_at ? "merged" : "closed",
		url: pr.html_url,
		author: pr.user?.login ?? "",
		updatedAt: pr.updated_at,
	}));
}

/**
 * Environment that lets git authenticate to github.com with the token without
 * putting it on a command line (where other processes could read it) or in
 * the clone's config.
 */
export function gitAuthEnv(token: string): Record<string, string> {
	const basic = Buffer.from(`x-access-token:${token}`).toString("base64");
	return {
		GIT_CONFIG_COUNT: "1",
		GIT_CONFIG_KEY_0: "http.https://github.com/.extraheader",
		GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${basic}`,
		GIT_TERMINAL_PROMPT: "0",
	};
}

/** Run git with the studio's GitHub token, when it has one. */
async function gitOnGithub(args: string[], timeout = 5 * 60_000): Promise<void> {
	const token = await githubToken();
	await run("git", args, {
		env: { ...process.env, ...(token ? gitAuthEnv(token) : { GIT_TERMINAL_PROMPT: "0" }) },
		timeout,
	});
}

const cloneUrl = (fullName: string) => `https://github.com/${fullName}.git`;

export const cloneRepo = (fullName: string, dest: string) =>
	gitOnGithub(["clone", "--quiet", "--", cloneUrl(fullName), dest]);

/**
 * The default branch's latest files in `dest`, a folder only the studio uses:
 * cloned the first time, then fetched and put in place of the older ones. A chat
 * turn waits for the update, so that one gives up early.
 */
export async function copyRepo(fullName: string, dest: string): Promise<void> {
	if (!existsSync(dest))
		return gitOnGithub(["clone", "--quiet", "--depth", "1", "--", cloneUrl(fullName), dest]);
	await gitOnGithub(["-C", dest, "fetch", "--quiet", "--depth", "1", "origin", "HEAD"], 20_000);
	await run("git", ["-C", dest, "reset", "--quiet", "--hard", "FETCH_HEAD"]);
}

/** owner/name from a local clone's origin, if it is on github.com. */
export async function repoFromGit(dir: string): Promise<string | null> {
	try {
		const { stdout } = await run("git", ["-C", dir, "remote", "get-url", "origin"], {
			timeout: 5000,
		});
		const m = stdout.trim().match(/github\.com[/:]([^/]+)\/([^/]+?)(?:\.git)?$/);
		return m ? `${m[1]}/${m[2]}` : null;
	} catch {
		return null;
	}
}
