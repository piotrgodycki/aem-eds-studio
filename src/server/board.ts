import { repoQuery } from "./github.js";
import { PUBLISH_LABEL, pathFromTitle } from "./publish-request.js";
import {
	accuracy,
	type Finished,
	logged,
	PAUSED_LABEL,
	statusFrom,
	type TicketTime,
	timeFrom,
} from "./ticket-time.js";

/**
 * The work board: the project's GitHub issues and pull requests sorted by who
 * acts next. Built from one GraphQL query; the sorting is a pure function so it
 * can be tested without GitHub.
 */

export type Column = "prepared" | "progress" | "review" | "qa" | "release" | "done";

export interface Card {
	/** GitHub's issue or pull request, or an issue in the project's Jira (jira-board.ts). */
	kind: "issue" | "pr" | "jira";
	number: number;
	title: string;
	url: string;
	column: Column;
	author: string;
	/** Who acts next: reviewers for dev review, assignees otherwise. */
	next: string[];
	labels: Array<{ name: string; color: string }>;
	updatedAt: string;
	/** Jira only: its key (STUDIO-12) and its status in the team's own words. */
	key?: string;
	status?: string;
	/** PRs only. */
	branch?: string;
	/** The Jira issues a pull request names in its branch or title. */
	tickets?: Array<{ key: string; url: string }>;
	ci?: "success" | "failure" | "pending" | null;
	changesRequested?: boolean;
	qaPassed?: boolean;
	/** EDS preview of the PR's branch: https://<branch>--<repo>--<owner>.aem.page/ */
	preview?: string;
	/** The first image in the PR description (QA needs one). */
	screenshot?: string | null;
	/** Issues this PR closes. */
	closes?: number[];
	/** The description as written on GitHub, for the card's details. */
	body: string;
	/** The column was set by hand (a status label), not sorted by the board. */
	manual: boolean;
	/** Agents leave it until it is resumed. */
	paused: boolean;
	/** The estimate and the time logged, from the studio's comment. */
	time: TicketTime;
}

export interface Board {
	/** Null for a project with its issues in Jira and no GitHub repository. */
	repo: string | null;
	cards: Card[];
	/** How the estimates of finished cards held, once some have both an estimate and time. */
	accuracy: { ratio: number; count: number } | null;
	fetchedAt: string;
	/** The Jira project the board reads too. */
	jira?: string;
	/** What couldn't be read, when the rest of the board still shows. */
	problems?: Array<{ from: "github" | "jira"; message: string; connect?: boolean }>;
}

const QUERY = `query($owner: String!, $name: String!) {
  repository(owner: $owner, name: $name) {
    defaultBranchRef { name }
    open: pullRequests(first: 50, states: [OPEN], orderBy: {field: UPDATED_AT, direction: DESC}) {
      nodes { ...pr isDraft reviewDecision mergeable baseRefName
        latestOpinionatedReviews(first: 10) { nodes { state } }
        reviewRequests(first: 5) { nodes { requestedReviewer { ... on User { login } ... on Team { name } } } }
        commits(last: 1) { nodes { commit { statusCheckRollup { state } } } } }
    }
    merged: pullRequests(first: 30, states: [MERGED], orderBy: {field: UPDATED_AT, direction: DESC}) {
      nodes { ...pr mergedAt }
    }
    issues(first: 50, states: [OPEN], orderBy: {field: UPDATED_AT, direction: DESC}) {
      nodes { number title body url updatedAt author { login } labels(first: 10) { nodes { name color } } assignees(first: 5) { nodes { login } } comments(last: 30) { nodes { body } } }
    }
    closed: issues(first: 30, states: [CLOSED], orderBy: {field: UPDATED_AT, direction: DESC}) {
      nodes { number title body url updatedAt closedAt stateReason author { login } labels(first: 10) { nodes { name color } } comments(last: 30) { nodes { body } } }
    }
  }
}
fragment pr on PullRequest {
  number title body url updatedAt headRefName author { login }
  labels(first: 10) { nodes { name color } }
  assignees(first: 5) { nodes { login } }
  closingIssuesReferences(first: 5) { nodes { number } }
  comments(last: 30) { nodes { body } }
}`;

interface Nodes<T> {
	nodes: T[];
}
interface RawLabel {
	name: string;
	color: string;
}
/** What GitHub says about merging an open pull request. */
export interface Mergeability {
	reviewDecision: "APPROVED" | "CHANGES_REQUESTED" | "REVIEW_REQUIRED" | null;
	mergeable: "MERGEABLE" | "CONFLICTING" | "UNKNOWN";
	baseRefName: string;
	labels: Nodes<{ name: string }>;
	latestOpinionatedReviews: Nodes<{ state: string }> | null;
}
interface RawPr {
	number: number;
	title: string;
	body?: string;
	comments?: Nodes<{ body: string }>;
	url: string;
	updatedAt: string;
	author: { login: string } | null;
	labels: Nodes<RawLabel>;
	assignees: Nodes<{ login: string }>;
	closingIssuesReferences: Nodes<{ number: number }>;
	headRefName: string;
	mergedAt?: string;
}
interface RawOpenPr extends Omit<RawPr, "labels">, Mergeability {
	labels: Nodes<RawLabel>;
	isDraft: boolean;
	reviewRequests: Nodes<{ requestedReviewer: { login?: string; name?: string } | null }>;
	commits: Nodes<{ commit: { statusCheckRollup: { state: string } | null } }>;
}
interface RawIssue {
	number: number;
	title: string;
	body?: string;
	comments?: Nodes<{ body: string }>;
	url: string;
	updatedAt: string;
	closedAt?: string;
	stateReason?: string | null;
	author: { login: string } | null;
	labels: Nodes<RawLabel>;
	assignees?: Nodes<{ login: string }>;
}
export interface RawRepo {
	defaultBranchRef: { name: string } | null;
	open: Nodes<RawOpenPr>;
	merged: Nodes<RawPr>;
	issues: Nodes<RawIssue>;
	closed: Nodes<RawIssue>;
}

export const DONE_DAYS = 14;
export const QA_LABELS = ["qa", "ready-for-qa", "needs-qa"];
export const QA_PASSED = ["qa-passed", "qa-ok"];

export const has = (labels: Array<{ name: string }>, names: string[]) =>
	labels.some((l) => names.includes(l.name.toLowerCase()));

/** The first image in a PR description: Markdown ![…](url) or <img src="…">. */
export function firstImage(body: string | undefined): string | null {
	if (!body) return null;
	const md = body.match(/!\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/);
	const html = body.match(/<img[^>]+src="(https?:\/\/[^"]+)"/i);
	const at = (m: RegExpMatchArray | null) => m?.index ?? Number.POSITIVE_INFINITY;
	const pick = at(md) <= at(html) ? md : html;
	return pick?.[1] ?? null;
}

const BODY_LIMIT = 6000;

/**
 * A description for the card's details: without the comments GitHub hides
 * (templates leave them), and cut where a long one would weigh the board down.
 */
export function cardBody(body: string | undefined): string {
	let text = body ?? "";
	// Taking one comment out can join the halves of another, so go on until none is left.
	for (let before = ""; before !== text; ) {
		before = text;
		// A comment nobody closed hides the rest, as on GitHub.
		text = text.replace(/<!--[\s\S]*?(-->|$)/g, "");
	}
	text = text.trim();
	return text.length > BODY_LIMIT ? `${text.slice(0, BODY_LIMIT).trimEnd()}…` : text;
}

/** EDS preview host for a branch (non-alphanumerics become "-", as aem.live does). */
export function previewUrl(repo: string, branch: string): string {
	const [owner, name] = repo.toLowerCase().split("/");
	const b = branch
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");
	return `https://${b}--${name}--${owner}.aem.page/`;
}

/** How the checks of a pull request's last commit ended, from GitHub's one word for them. */
export const ciState = (s: string | undefined): Card["ci"] => {
	if (!s) return null;
	if (s === "SUCCESS") return "success";
	if (s === "FAILURE" || s === "ERROR") return "failure";
	return "pending";
};

/**
 * GitHub decides only where the repository's rules ask for a review. Elsewhere the
 * decision is empty, so the reviews themselves say whether someone asked for changes.
 */
function changesRequested(pr: Mergeability): boolean {
	if (pr.reviewDecision) return pr.reviewDecision === "CHANGES_REQUESTED";
	return !!pr.latestOpinionatedReviews?.nodes.some((r) => r.state === "CHANGES_REQUESTED");
}

/** The first thing that holds a pull request back, or null when it can be released. */
export function waitsFor(pr: Mergeability, ci: Card["ci"], qaPassed: boolean): string | null {
	if (changesRequested(pr)) return "Changes requested";
	if (pr.mergeable === "CONFLICTING") return `Conflicts with ${pr.baseRefName}`;
	if (ci === "failure") return "Checks failed";
	if (ci === "pending") return "Checks running";
	if (pr.reviewDecision === "REVIEW_REQUIRED") return "Waits for approval";
	if (has(pr.labels.nodes, QA_LABELS) && !qaPassed) return "Waits for QA";
	return null;
}

/** The page an issue asks a developer to publish, when it is a publish request. */
export function publishRequest(title: string, labels: Array<{ name: string }>): string | undefined {
	return labels.some((l) => l.name === PUBLISH_LABEL)
		? (pathFromTitle(title) ?? undefined)
		: undefined;
}

/** The finished cards that had both an estimate and time logged, newest first as the cards are. */
export function finished(cards: Card[]): Finished[] {
	return cards.flatMap((c) =>
		c.column === "done" && c.time.estimate && logged(c.time)
			? [
					{
						title: c.title,
						labels: c.labels.map((l) => l.name),
						estimate: c.time.estimate,
						logged: logged(c.time),
					},
				]
			: [],
	);
}

/** Sort the repository's work into the board's columns. */
export function buildBoard(repo: string, raw: RawRepo, now = new Date()): Board {
	const cards: Card[] = [];
	const recent = (iso?: string) =>
		!!iso && now.getTime() - new Date(iso).getTime() <= DONE_DAYS * 86_400_000;
	const linked = new Set<number>();
	const defaultBranch = raw.defaultBranchRef?.name ?? "main";

	for (const pr of raw.open.nodes) {
		const labels = pr.labels.nodes;
		for (const i of pr.closingIssuesReferences.nodes) linked.add(i.number);
		const qaPassed = has(labels, QA_PASSED);
		const forQa = qaPassed || has(labels, QA_LABELS) || pr.reviewDecision === "APPROVED";
		const ci = ciState(pr.commits.nodes[0]?.commit.statusCheckRollup?.state);
		const canGoOut =
			qaPassed && pr.baseRefName === defaultBranch && waitsFor(pr, ci, qaPassed) === null;
		const sorted: Column = pr.isDraft ? "progress" : canGoOut ? "release" : forQa ? "qa" : "review";
		const byHand = statusFrom(labels);
		const column = byHand ?? sorted;
		const reviewers = pr.reviewRequests.nodes
			.map((r) => r.requestedReviewer?.login ?? r.requestedReviewer?.name)
			.filter((x): x is string => !!x);
		const assignees = pr.assignees.nodes.map((a) => a.login);
		cards.push({
			kind: "pr",
			number: pr.number,
			title: pr.title,
			url: pr.url,
			column,
			author: pr.author?.login ?? "ghost",
			next: column === "review" ? (reviewers.length ? reviewers : assignees) : assignees,
			labels,
			updatedAt: pr.updatedAt,
			branch: pr.headRefName,
			ci,
			changesRequested: changesRequested(pr),
			qaPassed,
			preview: previewUrl(repo, pr.headRefName),
			screenshot: firstImage(pr.body),
			closes: pr.closingIssuesReferences.nodes.map((i) => i.number),
			body: cardBody(pr.body),
			manual: byHand !== null,
			paused: has(labels, [PAUSED_LABEL]),
			time: timeFrom(pr.comments?.nodes ?? []),
		});
	}

	for (const pr of raw.merged.nodes) {
		for (const i of pr.closingIssuesReferences.nodes) linked.add(i.number);
		if (!recent(pr.mergedAt)) continue;
		cards.push({
			kind: "pr",
			number: pr.number,
			title: pr.title,
			url: pr.url,
			column: "done",
			author: pr.author?.login ?? "ghost",
			next: [],
			labels: pr.labels.nodes,
			updatedAt: pr.mergedAt ?? pr.updatedAt,
			branch: pr.headRefName,
			closes: pr.closingIssuesReferences.nodes.map((i) => i.number),
			body: cardBody(pr.body),
			manual: false,
			paused: false,
			time: timeFrom(pr.comments?.nodes ?? []),
		});
	}

	for (const is of raw.issues.nodes) {
		if (linked.has(is.number)) continue; // shown through its PR
		const toPublish = publishRequest(is.title, is.labels.nodes) !== undefined;
		const byHand = statusFrom(is.labels.nodes);
		cards.push({
			kind: "issue",
			number: is.number,
			title: is.title,
			url: is.url,
			column: byHand ?? (toPublish ? "release" : "prepared"),
			author: is.author?.login ?? "ghost",
			next: (is.assignees?.nodes ?? []).map((a) => a.login),
			labels: is.labels.nodes,
			updatedAt: is.updatedAt,
			body: cardBody(is.body),
			manual: byHand !== null,
			paused: has(is.labels.nodes, [PAUSED_LABEL]),
			time: timeFrom(is.comments?.nodes ?? []),
		});
	}

	for (const is of raw.closed.nodes) {
		if (linked.has(is.number) || !recent(is.closedAt) || is.stateReason === "NOT_PLANNED") continue;
		cards.push({
			kind: "issue",
			number: is.number,
			title: is.title,
			url: is.url,
			column: "done",
			author: is.author?.login ?? "ghost",
			next: [],
			labels: is.labels.nodes,
			updatedAt: is.closedAt ?? is.updatedAt,
			body: cardBody(is.body),
			manual: false,
			paused: false,
			time: timeFrom(is.comments?.nodes ?? []),
		});
	}

	cards.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
	return { repo, cards, accuracy: accuracy(finished(cards)), fetchedAt: now.toISOString() };
}

export async function fetchBoard(repo: string): Promise<Board> {
	return buildBoard(repo, await repoQuery<RawRepo>(repo, QUERY));
}
