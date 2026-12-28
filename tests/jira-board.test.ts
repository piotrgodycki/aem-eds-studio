import { afterEach, describe, expect, it, vi } from "vitest";
import type { Board, Card } from "../src/server/board.js";
import {
	fetchJiraBoard,
	jiraColumn,
	jiraLine,
	jiraMarkdown,
	type RawJiraIssue,
	withJira,
} from "../src/server/jira-board.js";
import { NO_TIME } from "../src/server/ticket-time.js";

const jira = { kind: "jira" as const, site: "https://acme.atlassian.net", email: "qa@acme.com" };
const status = (name: string, group = "indeterminate") => ({
	name,
	statusCategory: { key: group },
});
const issue = (n: number, extra: Partial<RawJiraIssue["fields"]> = {}): RawJiraIssue => ({
	key: `STUDIO-${n}`,
	fields: {
		summary: `Issue ${n}`,
		description: null,
		status: status("To Do", "new"),
		issuetype: { name: "Story" },
		labels: [],
		assignee: null,
		reporter: { displayName: "Marta" },
		updated: "2026-11-05T10:00:00.000+0100",
		...extra,
	},
});
const pull = (extra: Partial<Card>): Card => ({
	kind: "pr",
	number: 57,
	title: "Hero",
	url: "https://github.com/acme/site/pull/57",
	column: "review",
	author: "dev",
	next: [],
	labels: [],
	updatedAt: "2026-11-05T12:00:00Z",
	body: "",
	manual: false,
	paused: false,
	time: NO_TIME,
	...extra,
});
const board = (cards: Card[]): Board => ({
	repo: "acme/site",
	cards,
	accuracy: null,
	fetchedAt: "2026-11-06T12:00:00Z",
});
const names = (b: Board) => b.cards.map((c) => c.key ?? `#${c.number}`);

describe("a Jira issue's column", () => {
	it("follows Jira's group, and the status name within in progress", () => {
		expect(jiraColumn(status("Ready for QA", "new"))).toBe("prepared");
		expect(jiraColumn(status("In Progress"))).toBe("progress");
		expect(jiraColumn(status("Code Review"))).toBe("review");
		expect(jiraColumn(status("In QA"))).toBe("qa");
		expect(jiraColumn(status("Ready to release"))).toBe("release");
		expect(jiraColumn(status("Released", "done"))).toBe("done");
		expect(jiraColumn(status("Latest preview"))).toBe("progress");
	});
});

describe("Jira's issues on the board", () => {
	it("makes a card of each, latest change first", () => {
		const b = withJira(board([pull({})]), jira, "STUDIO", [
			issue(12, { assignee: { displayName: "Ola" }, labels: ["web"] }),
		]);
		expect(names(b)).toEqual(["#57", "STUDIO-12"]);
		expect(b.cards[1]).toMatchObject({
			kind: "jira",
			number: 12,
			url: "https://acme.atlassian.net/browse/STUDIO-12",
			column: "prepared",
			status: "To Do",
			author: "Marta",
			next: ["Ola"],
			updatedAt: "2026-11-05T09:00:00.000Z",
		});
		expect(b.cards[1].labels.map((l) => l.name)).toEqual(["Story", "web"]);
	});

	it("shows an issue through its open pull request, named in the branch or the title", () => {
		const b = withJira(
			board([
				pull({ branch: "feature/STUDIO-12" }),
				pull({ number: 58, title: "studio-13: footer", branch: "footer" }),
				pull({ number: 59, title: "MYSTUDIO-14 and STUDIO-15b", branch: "x" }),
			]),
			jira,
			"STUDIO",
			[issue(12), issue(13), issue(14), issue(15), issue(1)],
		);
		expect(names(b)).toEqual(["#57", "#58", "#59", "STUDIO-14", "STUDIO-15", "STUDIO-1"]);
		expect(b.cards[0].tickets).toEqual([
			{ key: "STUDIO-12", url: "https://acme.atlassian.net/browse/STUDIO-12" },
		]);
		expect(b.cards[2].tickets).toBeUndefined();
	});

	it("keeps an issue still open in Jira after its pull request is merged", () => {
		const merged = pull({ branch: "feature/STUDIO-12", column: "done" });
		const inQa = withJira(board([merged]), jira, "STUDIO", [issue(12, { status: status("QA") })]);
		expect(names(inQa)).toEqual(["#57", "STUDIO-12"]);
		const done = withJira(board([merged]), jira, "STUDIO", [
			issue(12, { status: status("Done", "done") }),
		]);
		expect(names(done)).toEqual(["#57"]);
	});
});

describe("a pull request's link to Jira", () => {
	it("leads to the issue its branch or title names", () => {
		expect(jiraLine(jira, "STUDIO", { branch: "feature/STUDIO-12", title: "Hero" })).toBe(
			"Jira: [STUDIO-12](https://acme.atlassian.net/browse/STUDIO-12)",
		);
		expect(jiraLine(jira, "STUDIO", { branch: "hero", title: "STUDIO-12: hero" })).toContain(
			"STUDIO-12",
		);
	});
	it("is left out without a key in either, or without Jira", () => {
		const pull = { branch: "feature/STUDIO-12", title: "Hero" };
		expect(jiraLine(jira, "STUDIO", { branch: "draft/hero", title: "Hero" })).toBeNull();
		expect(jiraLine(undefined, "STUDIO", pull)).toBeNull();
		expect(jiraLine(jira, undefined, pull)).toBeNull();
	});
});

describe("jiraMarkdown", () => {
	it("turns Jira's markup into the Markdown the page shows", () => {
		expect(
			jiraMarkdown(
				[
					"h2. Goal",
					"A *bold* word, {{code}} and [the page|https://acme.com/a].",
					"* one",
					"** two",
					"# first",
					"* (/) checked",
					"* (x) open",
					"!hero.png|width=600!",
					"{code:js}",
					"* a * b *",
					"{code}",
				].join("\n"),
			),
		).toBe(
			[
				"## Goal",
				"A **bold** word, `code` and [the page](https://acme.com/a).",
				"- one",
				"- two",
				"1. first",
				"- ☑ checked",
				"- ☐ open",
				"",
				"```",
				"* a * b *",
				"```",
			].join("\n"),
		);
	});
});

describe("reading the board", () => {
	afterEach(() => vi.unstubAllEnvs());

	it("asks Jira for the ticket key's project, signed in as the token's account", async () => {
		const calls: Array<{ url: URL; init: RequestInit }> = [];
		const f = (async (url: string, init: RequestInit) => {
			calls.push({ url: new URL(url), init });
			return Response.json({ issues: [issue(12)] });
		}) as unknown as typeof fetch;
		const b = await fetchJiraBoard(jira, "STUDIO", "token123", null, f);
		expect(names(b)).toEqual(["STUDIO-12"]);
		expect(b).toMatchObject({ repo: null, jira: "STUDIO", problems: [] });
		expect(calls[0].url.origin + calls[0].url.pathname).toBe(
			"https://acme.atlassian.net/rest/api/2/search/jql",
		);
		expect(calls[0].url.searchParams.get("jql")).toContain('project = "STUDIO"');
		expect((calls[0].init.headers as Record<string, string>).authorization).toBe(
			`Basic ${Buffer.from("qa@acme.com:token123").toString("base64")}`,
		);
	});

	it("says what is missing instead of failing", async () => {
		const refused = (async () => new Response("no", { status: 401 })) as unknown as typeof fetch;
		const said = async (key?: string, token?: string) =>
			(await fetchJiraBoard(jira, key, token, null, refused)).problems?.[0].message;
		expect(await said(undefined, "token123")).toContain("ticket key");
		expect(await said("STUDIO")).toContain("token");
		expect(await said("STUDIO", "token123")).toContain("401");
	});
});
