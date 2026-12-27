import { describe, expect, it } from "vitest";
import { buildBoard, finished, type RawRepo } from "../src/server/board.js";
import {
	accuracy,
	estimateQuestion,
	manualStatus,
	minutes,
	NO_TIME,
	readSuggestion,
	readTime,
	statusFrom,
	type TicketTime,
	timeComment,
	timeFrom,
	timeNote,
} from "../src/server/ticket-time.js";

const NOW = new Date("2026-06-15T12:00:00Z");
const nodes = <T>(n: T[]) => ({ nodes: n });
const label = (name: string) => ({ name, color: "888888" });

const TIME: TicketTime = {
	estimate: 480,
	suggested: { low: 360, high: 600, why: "A new block and its styles." },
	entries: [
		{ by: "marta", at: "2026-06-14T09:00:00Z", minutes: 180, note: "block and styles" },
		{ by: "tomek", at: "2026-06-15T09:00:00Z", minutes: 150, note: "review | fixes --> <!-- x" },
	],
};

describe("a status set by hand", () => {
	it("is read from the card's status label, whatever its case", () => {
		expect(statusFrom([label("bug"), label("Status: QA")])).toBe("qa");
		expect(statusFrom([label("status: to do")])).toBe("prepared");
		expect(statusFrom([label("bug")])).toBeNull();
	});
	it("takes a column from the page, or null for automatic, and nothing else", () => {
		expect(manualStatus("review")).toBe("review");
		expect(manualStatus(null)).toBeNull();
		expect(() => manualStatus("done")).toThrow();
		expect(() => manualStatus("constructor")).toThrow();
	});
	it("wins over the board's own sorting, for an issue and for a pull request", () => {
		const raw = {
			defaultBranchRef: { name: "main" },
			open: nodes([
				{
					number: 2,
					title: "Hero",
					url: "u",
					updatedAt: "2026-06-14T00:00:00Z",
					author: { login: "marta" },
					labels: nodes([label("status: in progress")]),
					assignees: nodes([]),
					closingIssuesReferences: nodes([]),
					isDraft: false,
					reviewDecision: null,
					mergeable: "MERGEABLE",
					headRefName: "feature/x",
					baseRefName: "main",
					latestOpinionatedReviews: nodes([]),
					reviewRequests: nodes([]),
					commits: nodes([]),
				},
			]),
			merged: nodes([]),
			issues: nodes([
				{
					number: 7,
					title: "Footer",
					url: "u",
					updatedAt: "2026-06-14T00:00:00Z",
					author: { login: "ola" },
					labels: nodes([label("status: qa")]),
				},
				{
					number: 8,
					title: "Header",
					url: "u",
					updatedAt: "2026-06-14T00:00:00Z",
					author: { login: "ola" },
					labels: nodes([]),
				},
			]),
			closed: nodes([]),
		} as unknown as RawRepo;
		const cards = buildBoard("acme/site", raw, NOW).cards;
		const card = (n: number) => cards.find((c) => c.number === n);
		expect(card(2)).toMatchObject({ column: "progress", manual: true });
		expect(card(7)).toMatchObject({ column: "qa", manual: true });
		expect(card(8)).toMatchObject({ column: "prepared", manual: false });
	});
});

describe("the studio's time comment", () => {
	it("comes back as it was written", () => {
		expect(readTime(timeComment(TIME))).toEqual(TIME);
	});
	it("reads as a short table on GitHub", () => {
		const text = timeComment(TIME);
		expect(text).toContain("Logged **5h 30m** of an estimated **8h**.");
		expect(text).toContain("| marta | 2026-06-14 | 3h | block and styles |");
		expect(timeComment({ ...NO_TIME, entries: [TIME.entries[0]] })).toContain(
			"Logged **3h**, no estimate yet.",
		);
	});
	it("keeps its data whole when a note holds table and comment marks", () => {
		const text = timeComment(TIME);
		// The data is the only HTML comment, and nothing in it can close it early.
		expect(text.split("<!--")).toHaveLength(2);
		expect(text.split("-->")).toHaveLength(2);
		expect(text).toContain("review \\| fixes");
		// A backslash before the bar must not undo the bar's own escape.
		const tricky = { ...NO_TIME, entries: [{ ...TIME.entries[0], note: "a\\| b" }] };
		expect(timeComment(tricky)).toContain("| a\\\\\\| b |");
		expect(readTime(timeComment(tricky))).toEqual(tricky);
	});
	it("is the newest of a card's comments, and other comments are not it", () => {
		const older = timeComment({ ...NO_TIME, estimate: 60 });
		expect(timeFrom([{ body: older }, { body: "LGTM" }, { body: timeComment(TIME) }])).toEqual(
			TIME,
		);
		expect(timeFrom([{ body: "LGTM" }])).toEqual(NO_TIME);
		expect(readTime("<!-- studio:time {broken -->")).toBeNull();
		expect(readTime('<!-- studio:time {"estimate":"8h","entries":[]} -->')).toBeNull();
	});
});

describe("what the page may send", () => {
	it("takes whole minutes up to a working week", () => {
		expect(minutes(90)).toBe(90);
		for (const bad of [0, -5, 1.5, 2401, "90", null]) expect(() => minutes(bad)).toThrow();
	});
	it("keeps a note to one short line", () => {
		expect(timeNote("  the price\ncolumn  ")).toBe("the price column");
		expect(timeNote(undefined)).toBe("");
		expect(timeNote("x".repeat(300))).toHaveLength(200);
	});
});

describe("learning from finished cards", () => {
	const history = [
		{ title: "Hero", labels: ["feature"], estimate: 240, logged: 360 },
		{ title: "Footer", labels: [], estimate: 120, logged: 108 },
	];
	it("says how past estimates held", () => {
		expect(accuracy(history)).toEqual({ ratio: 1.3, count: 2 });
		expect(accuracy([])).toBeNull();
	});
	it("counts only done cards with both an estimate and time", () => {
		const card = (column: string, time: TicketTime) =>
			({ column, title: "Hero", labels: [label("feature")], time }) as never;
		expect(
			finished([
				card("done", { ...TIME, estimate: 240 }),
				card("done", { ...TIME, estimate: null }),
				card("done", { ...NO_TIME, estimate: 240 }),
				card("qa", TIME),
			]),
		).toEqual([{ title: "Hero", labels: ["feature"], estimate: 240, logged: 330 }]);
	});
	it("gives the agent the card and the project's own record", () => {
		const q = estimateQuestion(
			{ kind: "issue", number: 61, title: "Newsletter form", body: "A form.", labels: ["feature"] },
			history,
		);
		expect(q).toContain("#61 Newsletter form");
		expect(q).toContain('- "Hero" [feature]: estimated 4h, took 6h');
		expect(q).toContain('"lowHours"');
		expect(
			estimateQuestion({ kind: "pr", number: 2, title: "Hero", body: "", labels: [] }, []),
		).toContain("No finished work with logged time in this project yet.");
	});
	it("reads the range from the agent's answer, whatever surrounds it", () => {
		expect(
			readSuggestion(
				'Here it is:\n```json\n{"lowHours": 6, "highHours": 10, "why": "A new block."}\n```',
			),
		).toEqual({ low: 360, high: 600, why: "A new block." });
		expect(readSuggestion('{"lowHours": 4, "highHours": 2.5}')).toEqual({
			low: 150,
			high: 240,
			why: "",
		});
		expect(readSuggestion("About a day.")).toBeNull();
		expect(readSuggestion('{"lowHours": 0, "highHours": 0}')).toBeNull();
	});
});
