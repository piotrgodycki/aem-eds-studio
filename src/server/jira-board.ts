/**
 * The project's Jira issues on the work board, beside GitHub's cards. Only read:
 * a card stands where Jira's status puts it, and its status is changed in Jira.
 */

import { type Board, type Card, type Column, cardBody, DONE_DAYS, fetchBoard } from "./board.js";
import { NotConnected } from "./github.js";
import { NO_TIME } from "./ticket-time.js";
import { jiraAuth, ok, type Tracker } from "./tracker.js";

type Jira = Extract<Tracker, { kind: "jira" }>;

/** An issue as Jira's search answers it, with the fields the board asks for. */
export interface RawJiraIssue {
	key: string;
	fields: {
		summary: string;
		/** Jira's wiki markup. */
		description: string | null;
		status: { name: string; statusCategory: { key: string } };
		issuetype: { name: string };
		labels: string[];
		assignee: { displayName: string } | null;
		reporter: { displayName: string } | null;
		updated: string;
	};
}

const FIELDS = "summary,description,status,issuetype,labels,assignee,reporter,updated";
/** One page of Jira's search, the most it answers at once with these fields. */
const MOST = 100;
const TIMEOUT_MS = 15_000;

/** The project's open issues and the ones finished lately, latest change first. */
async function fetchIssues(
	t: Jira,
	key: string,
	token: string,
	f: typeof fetch,
): Promise<RawJiraIssue[]> {
	const jql = `project = "${key}" AND (statusCategory != Done OR statusCategoryChangedDate >= -${DONE_DAYS}d) ORDER BY updated DESC`;
	const query = new URLSearchParams({ jql, fields: FIELDS, maxResults: String(MOST) });
	const res = await f(`${t.site}/rest/api/2/search/jql?${query}`, {
		headers: { authorization: jiraAuth(t, token), accept: "application/json" },
		signal: AbortSignal.timeout(TIMEOUT_MS),
	});
	const found = (await (await ok(res, "Jira: reading the issues")).json()) as {
		issues: RawJiraIssue[];
	};
	return found.issues;
}

/**
 * Every team names its statuses, and Jira itself knows only three groups: to do,
 * in progress and done. Within in progress the name says which column it is.
 */
export function jiraColumn(status: RawJiraIssue["fields"]["status"]): Column {
	const group = status.statusCategory.key;
	if (group === "done") return "done";
	if (group === "new") return "prepared";
	if (/\b(qa|test|tests|testing|uat)\b/i.test(status.name)) return "qa";
	if (/\breview\b/i.test(status.name)) return "review";
	if (/\b(release|deploy|deployment)\b/i.test(status.name)) return "release";
	return "progress";
}

/** Jira's wiki markup as the Markdown the page shows. Its pictures need a sign-in, so they stay in Jira. */
export function jiraMarkdown(wiki: string): string {
	const inline = (s: string) =>
		s
			.replace(/!([^!\s|][^!|]*)(\|[^!]*)?!/g, "")
			.replace(/\{\{([^}]+)\}\}/g, "`$1`")
			.replace(/(^|[\s(])\*(\S(?:[^*]*\S)?)\*(?=$|[\s).,:;!?])/g, "$1**$2**")
			.replace(/\[([^\]|]+)\|(https?:\/\/[^\]|\s]+)(?:\|[^\]]*)?\]/g, "[$1]($2)");
	let code = false;
	return wiki
		.replace(/\r\n/g, "\n")
		.split("\n")
		.map((line) => {
			if (/^\s*\{(code|noformat)(:[^}]*)?\}\s*$/.test(line)) {
				code = !code;
				return "```";
			}
			if (code) return line;
			const heading = /^h([1-6])\.\s+(.*)$/.exec(line);
			if (heading) return `${"#".repeat(Math.min(Number(heading[1]), 4))} ${inline(heading[2])}`;
			const item = /^\s*([*#-]+)\s+(.*)$/.exec(line);
			if (item) {
				const text = item[2].replace(/^\(\/\)\s*/, "☑ ").replace(/^\(x\)\s*/, "☐ ");
				return `${item[1].endsWith("#") ? "1." : "-"} ${inline(text)}`;
			}
			return inline(line);
		})
		.join("\n");
}

function jiraCard(t: Jira, issue: RawJiraIssue): Card {
	const { fields } = issue;
	const column = jiraColumn(fields.status);
	return {
		kind: "jira",
		number: Number(issue.key.split("-").pop()),
		key: issue.key,
		status: fields.status.name,
		title: fields.summary,
		url: issueUrl(t, issue.key),
		column,
		author: fields.reporter?.displayName ?? "Unknown",
		next: column !== "done" && fields.assignee ? [fields.assignee.displayName] : [],
		// Jira's labels have no colour: they take the tag's own.
		labels: [fields.issuetype.name, ...fields.labels].map((name) => ({ name, color: "" })),
		// Jira writes +0100 where the cards sort by UTC.
		updatedAt: new Date(fields.updated).toISOString(),
		body: cardBody(jiraMarkdown(fields.description ?? "")),
		manual: false,
		paused: false,
		time: NO_TIME,
	};
}

const issueUrl = (t: Jira, key: string) => `${t.site}/browse/${encodeURIComponent(key)}`;

/** The project's Jira keys named in a branch or a title: feature/STUDIO-12, "STUDIO-12: hero". */
const keysIn = (text: string, key: string): string[] => [
	...new Set(
		text.match(new RegExp(`(?<![\\w-])${key}-\\d+(?!\\w)`, "gi"))?.map((k) => k.toUpperCase()),
	),
];

/** The line in a pull request's description that leads to its Jira issue, or null when it names none. */
export function jiraLine(
	t: Tracker | undefined,
	key: string | undefined,
	pull: { branch: string; title: string },
): string | null {
	if (t?.kind !== "jira" || !key) return null;
	const keys = keysIn(`${pull.branch} ${pull.title}`, key);
	return keys.length ? `Jira: ${keys.map((k) => `[${k}](${issueUrl(t, k)})`).join(", ")}` : null;
}

/**
 * Put Jira's issues on the board. A pull request names its issue in the branch
 * (feature/STUDIO-12) or the title, and links to it. While it is open the issue
 * is shown through it, as GitHub's own issues are. A merged one leaves the issue
 * where Jira has it, since merging doesn't finish an issue there.
 */
export function withJira(board: Board, t: Jira, key: string, issues: RawJiraIssue[]): Board {
	const inProgress = new Set<string>();
	const merged = new Set<string>();
	const cards = board.cards.map((card) => {
		if (card.kind !== "pr") return card;
		const keys = keysIn(`${card.branch ?? ""} ${card.title}`, key);
		if (!keys.length) return card;
		for (const k of keys) (card.column === "done" ? merged : inProgress).add(k);
		return { ...card, tickets: keys.map((k) => ({ key: k, url: issueUrl(t, k) })) };
	});
	const own = issues
		.map((issue) => jiraCard(t, issue))
		.filter(
			({ key: k = "", column }) => !inProgress.has(k) && !(column === "done" && merged.has(k)),
		);
	return {
		...board,
		cards: [...cards, ...own].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
	};
}

/**
 * The board of a project that keeps its issues in Jira. GitHub and Jira are read
 * side by side, and when one can't be read the other still shows, with why.
 */
export async function fetchJiraBoard(
	t: Jira,
	key: string | undefined,
	token: string | undefined,
	repo: string | null,
	f: typeof fetch = fetch,
): Promise<Board> {
	const problems: Board["problems"] = [];
	const readGithub = async () => {
		if (!repo) return null;
		try {
			return await fetchBoard(repo);
		} catch (e) {
			problems.push({
				from: "github",
				message: (e as Error).message,
				connect: e instanceof NotConnected,
			});
			return null;
		}
	};
	const readJira = async () => {
		try {
			if (!key) throw new Error("Set the ticket key in Project settings to see Jira's issues.");
			if (!token) throw new Error("Add Jira's token in Project settings to see its issues.");
			return await fetchIssues(t, key, token, f);
		} catch (e) {
			problems.push({ from: "jira", message: (e as Error).message });
			return [];
		}
	};
	const [github, issues] = await Promise.all([readGithub(), readJira()]);
	const board = github ?? { repo, cards: [], accuracy: null, fetchedAt: new Date().toISOString() };
	return { ...(key ? withJira(board, t, key, issues) : board), jira: key, problems };
}
