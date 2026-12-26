import { ciState, has, previewUrl, publishRequest, QA_LABELS, QA_PASSED } from "./board.js";
import { repoQuery } from "./github.js";

/**
 * What a release can hold: the open pull requests into the default branch and the
 * requests to publish a page. The sorting is a pure function, so it can be tested
 * without GitHub.
 */

export interface ReleasePull {
	number: number;
	title: string;
	url: string;
	branch: string;
	author: string;
	/** The commit on show, so a release never merges a newer one unseen. */
	sha: string;
	preview: string;
	approvedBy: string[];
	ci: "success" | "failure" | "pending" | null;
	qaPassed: boolean;
	/** The blocks it changes, to say which pages need it and to check them after. */
	blocks: string[];
	/** Its scripts and styles, to see when the live site has them. */
	code: string[];
	/** Why it can't go out yet, or null when it can. */
	waitsFor: string | null;
}

export interface ReleasePage {
	path: string;
	/** The publish request, closed once the page is live. */
	issue: number;
	url: string;
	askedBy: string;
	change: string | null;
	preview: string;
	/** The open pull requests that change a block on the page. */
	uses: Array<{ pull: number; block: string }>;
}

export interface Releasable {
	repo: string;
	branch: string;
	pulls: ReleasePull[];
	pages: ReleasePage[];
}

const QUERY = `query($owner: String!, $name: String!) {
  repository(owner: $owner, name: $name) {
    defaultBranchRef { name }
    pullRequests(first: 50, states: [OPEN], orderBy: {field: CREATED_AT, direction: ASC}) {
      nodes { number title url isDraft reviewDecision mergeable headRefName headRefOid baseRefName
        author { login }
        labels(first: 20) { nodes { name } }
        latestOpinionatedReviews(first: 10) { nodes { state author { login } } }
        files(first: 100) { nodes { path changeType } }
        commits(last: 1) { nodes { commit { statusCheckRollup { state } } } } }
    }
    issues(first: 50, states: [OPEN], labels: ["publish-request"], orderBy: {field: CREATED_AT, direction: ASC}) {
      nodes { number title url body author { login } labels(first: 20) { nodes { name } } }
    }
  }
}`;

interface Nodes<T> {
	nodes: T[];
}
type Login = { login: string } | null;
export interface RawReleasable {
	defaultBranchRef: { name: string } | null;
	pullRequests: Nodes<{
		number: number;
		title: string;
		url: string;
		isDraft: boolean;
		reviewDecision: "APPROVED" | "CHANGES_REQUESTED" | "REVIEW_REQUIRED" | null;
		mergeable: "MERGEABLE" | "CONFLICTING" | "UNKNOWN";
		headRefName: string;
		headRefOid: string;
		baseRefName: string;
		author: Login;
		labels: Nodes<{ name: string }>;
		latestOpinionatedReviews: Nodes<{ state: string; author: Login }> | null;
		files: Nodes<{ path: string; changeType: string }> | null;
		commits: Nodes<{ commit: { statusCheckRollup: { state: string } | null } }>;
	}>;
	issues: Nodes<{
		number: number;
		title: string;
		url: string;
		body: string;
		author: Login;
		labels: Nodes<{ name: string }>;
	}>;
}

type RawPull = RawReleasable["pullRequests"]["nodes"][number];

/**
 * GitHub decides only where the repository's rules ask for a review. Elsewhere the
 * decision is empty, so the reviews themselves say whether someone asked for changes.
 */
function changesRequested(pr: RawPull): boolean {
	if (pr.reviewDecision) return pr.reviewDecision === "CHANGES_REQUESTED";
	return !!pr.latestOpinionatedReviews?.nodes.some((r) => r.state === "CHANGES_REQUESTED");
}

/** The first thing that holds a pull request back, or null when it can be released. */
function waitsFor(pr: RawPull, ci: ReleasePull["ci"], qaPassed: boolean): string | null {
	if (changesRequested(pr)) return "Changes requested";
	if (pr.mergeable === "CONFLICTING") return `Conflicts with ${pr.baseRefName}`;
	if (ci === "failure") return "Checks failed";
	if (ci === "pending") return "Checks running";
	if (pr.reviewDecision === "REVIEW_REQUIRED") return "Waits for approval";
	if (has(pr.labels.nodes, QA_LABELS) && !qaPassed) return "Waits for QA";
	return null;
}

const unique = (xs: string[]) => [...new Set(xs)];

export function sortReleasable(repo: string, raw: RawReleasable): Releasable {
	const branch = raw.defaultBranchRef?.name ?? "main";
	const pulls = raw.pullRequests.nodes
		.filter((pr) => !pr.isDraft && pr.baseRefName === branch)
		.map((pr): ReleasePull => {
			const files = pr.files?.nodes ?? [];
			const ci = ciState(pr.commits.nodes[0]?.commit.statusCheckRollup?.state) ?? null;
			const qaPassed = has(pr.labels.nodes, QA_PASSED);
			return {
				number: pr.number,
				title: pr.title,
				url: pr.url,
				branch: pr.headRefName,
				author: pr.author?.login ?? "ghost",
				sha: pr.headRefOid,
				preview: previewUrl(repo, pr.headRefName),
				approvedBy: (pr.latestOpinionatedReviews?.nodes ?? [])
					.filter((r) => r.state === "APPROVED")
					.map((r) => r.author?.login ?? "ghost"),
				ci,
				qaPassed,
				blocks: unique(files.flatMap((f) => /^blocks\/([a-z0-9-]+)\//.exec(f.path)?.[1] ?? [])),
				code: files
					.filter((f) => f.changeType !== "DELETED")
					.map((f) => f.path)
					.filter((f) => /^(blocks|scripts|styles)\/.+\.(js|css)$/.test(f)),
				waitsFor: waitsFor(pr, ci, qaPassed),
			};
		});
	const pages = raw.issues.nodes.flatMap((issue): ReleasePage[] => {
		const path = publishRequest(issue.title, issue.labels.nodes);
		if (!path) return [];
		const change = /^\*\*The change:\*\* (.+)$/m.exec(issue.body)?.[1] ?? null;
		return [
			{
				path,
				issue: issue.number,
				url: issue.url,
				askedBy: issue.author?.login ?? "ghost",
				change,
				preview: `${previewUrl(repo, "main").replace(/\/$/, "")}${path}`,
				uses: [],
			},
		];
	});
	return { repo, branch, pulls, pages };
}

/** The open pull requests that change a block the page has, from the page's own HTML. */
export function pullsBehindPage(html: string, pulls: ReleasePull[]): ReleasePage["uses"] {
	const onPage = new Set([...html.matchAll(/<div class="([a-z0-9-]+)[\s"]/g)].map((m) => m[1]));
	return pulls.flatMap((pr) =>
		pr.blocks.filter((b) => onPage.has(b)).map((block) => ({ pull: pr.number, block })),
	);
}

/** The previewed page as plain HTML, or nothing when it can't be read (a site behind a sign-in). */
async function plainHtml(preview: string): Promise<string> {
	const url = preview.endsWith("/") ? `${preview}index.plain.html` : `${preview}.plain.html`;
	try {
		const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
		return res.ok ? await res.text() : "";
	} catch {
		return "";
	}
}

export async function fetchReleasable(repo: string): Promise<Releasable> {
	const found = sortReleasable(repo, await repoQuery<RawReleasable>(repo, QUERY));
	const pages = await Promise.all(
		found.pages.map(async (page) => ({
			...page,
			uses: pullsBehindPage(await plainHtml(page.preview), found.pulls),
		})),
	);
	return { ...found, pages };
}
