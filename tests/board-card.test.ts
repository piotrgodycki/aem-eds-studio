import { describe, expect, it } from "vitest";
import type { BoardCard, Job } from "../src/web/api.js";
import { agentsOn, canMove, cardText, personOn, tileTitle, waitsOn } from "../src/web/boardCard.js";
import { attachCard, attachmentsKey } from "../src/web/chatAttachments.js";

describe("waitsOn", () => {
	it("names the reviewer of a pull request in review", () => {
		expect(waitsOn({ column: "review", next: ["tomek", "anna"] })).toBe("Reviewer: tomek, anna");
		expect(waitsOn({ column: "review", next: [] })).toBe("No reviewer yet");
	});
	it("says when an open issue is free to take", () => {
		expect(waitsOn({ column: "prepared", next: [] })).toBe("Unassigned");
		expect(waitsOn({ column: "prepared", next: ["ola"] })).toBe("Assigned to ola");
	});
	it("names the assignee in the other columns, and nothing without one", () => {
		expect(waitsOn({ column: "qa", next: ["anna"] })).toBe("Assigned to anna");
		expect(waitsOn({ column: "release", next: [] })).toBeNull();
	});
	it("says assigned, not reviewer, for a Jira issue in review", () => {
		expect(waitsOn({ kind: "jira", column: "review", next: ["Ola"] })).toBe("Assigned to Ola");
		expect(waitsOn({ kind: "jira", column: "review", next: [] })).toBe("Unassigned");
	});
	it("says nothing once the work is done", () => {
		expect(waitsOn({ column: "done", next: ["anna"] })).toBeNull();
	});
});

describe("personOn", () => {
	const on = (
		kind: BoardCard["kind"],
		column: BoardCard["column"],
		next: string[] = [],
		author = "marta",
	) => personOn({ kind, column, next, author });

	it("names who the card waits for, without saying as what", () => {
		expect(on("pr", "review", ["tomek", "anna"])).toBe("tomek, anna");
		expect(on("issue", "prepared", ["ola"])).toBe("ola");
	});
	it("says when a review or an issue has no one", () => {
		expect(on("pr", "review")).toBe("No reviewer");
		expect(on("issue", "prepared")).toBe("Unassigned");
		expect(on("issue", "progress")).toBe("Unassigned");
		expect(on("jira", "review")).toBe("Unassigned");
	});
	it("names the author of a pull request nobody else is on", () => {
		for (const column of ["progress", "qa", "release"] as const)
			expect(on("pr", column)).toBe("marta");
	});
	it("names the author once the work is done, whoever was on it", () => {
		for (const kind of ["issue", "pr", "jira"] as const) {
			expect(on(kind, "done")).toBe("marta");
			expect(on(kind, "done", ["anna"])).toBe("marta");
		}
	});
});

describe("tileTitle", () => {
	it("leaves out the ticket key a title starts with", () => {
		expect(tileTitle("STUDIO-12: Shorter cards")).toBe("Shorter cards");
		expect(tileTitle("AB2-7:Shorter cards")).toBe("Shorter cards");
	});
	it("keeps every other title whole", () => {
		for (const title of [
			"Shorter cards",
			"Fix STUDIO-12: cards",
			"STUDIO-12 cards",
			"Release: 0.4",
			"STUDIO-12: ",
			"STUDIO-: cards",
			"studio-12: cards",
			"A-1: cards",
			"2A-1: cards",
			"STUDIO-12 : cards",
		])
			expect(tileTitle(title)).toBe(title);
	});
});

describe("cardText", () => {
	const card: BoardCard = {
		kind: "issue",
		number: 61,
		title: "Newsletter form",
		url: "https://github.com/acme/site/issues/61",
		column: "prepared",
		author: "ola",
		next: ["tomek"],
		labels: [],
		updatedAt: "2026-01-01T00:00:00Z",
		body: "A form in the footer.",
		manual: false,
		paused: false,
		time: { estimate: null, suggested: null, entries: [] },
	};

	it("says what the card is, where it lives and where it stands, then the description", () => {
		expect(cardText(card, "To do")).toBe(
			[
				"Issue #61: Newsletter form",
				"https://github.com/acme/site/issues/61",
				"Status: To do · Author: ola · Assigned to tomek",
				"",
				"A form in the footer.",
			].join("\n"),
		);
	});
	it("adds the time once the card has an estimate or time logged", () => {
		const time = {
			estimate: 480,
			suggested: null,
			entries: [{ by: "ola", at: "2026-01-02T00:00:00Z", minutes: 330, note: "" }],
		};
		expect(cardText({ ...card, time }, "To do").split("\n")[2]).toBe(
			"Status: To do · Author: ola · Assigned to tomek · Time: 5h 30m / 8h",
		);
	});
	it("ends after the facts when nothing was written", () => {
		const text = cardText({ ...card, next: [], kind: "pr", column: "qa", body: "" }, "QA");
		expect(text.split("\n")).toEqual([
			"PR #61: Newsletter form",
			"https://github.com/acme/site/issues/61",
			"Status: QA · Author: ola",
		]);
	});
});

describe("attachCard", () => {
	const store = () => {
		const kept = new Map<string, string>();
		return {
			getItem: (k: string) => kept.get(k) ?? null,
			setItem: (k: string, v: string) => void kept.set(k, v),
			read: () => JSON.parse(kept.get(attachmentsKey("site")) ?? "[]"),
		};
	};

	it("puts a pull request and an issue into the chat's message box", () => {
		const s = store();
		attachCard("site", { kind: "pr", number: 57, title: "Product cards" }, s);
		attachCard("site", { kind: "issue", number: 61, title: "Newsletter form" }, s);
		expect(s.read()).toEqual([
			{ kind: "pull", number: 57, title: "Product cards" },
			{ kind: "issue", number: 61, title: "Newsletter form" },
		]);
	});
	it("keeps what waits there and adds a card only once", () => {
		const s = store();
		s.setItem(attachmentsKey("site"), JSON.stringify([{ kind: "block", name: "hero" }]));
		attachCard("site", { kind: "pr", number: 57, title: "Product cards" }, s);
		attachCard("site", { kind: "pr", number: 57, title: "Product cards" }, s);
		expect(s.read()).toHaveLength(2);
	});
});

describe("canMove", () => {
	const issue = { kind: "issue", column: "prepared" } as const;
	it("takes a card to another column, not to its own", () => {
		expect(canMove(issue, "qa")).toBe(true);
		expect(canMove(issue, "prepared")).toBe(false);
	});
	it("takes an issue to Done, but not a pull request, which gets there by merging", () => {
		expect(canMove(issue, "done")).toBe(true);
		expect(canMove({ kind: "pr", column: "qa" }, "done")).toBe(false);
	});
	it("leaves Jira's issues to Jira", () => {
		expect(canMove({ kind: "jira", column: "prepared" }, "qa")).toBe(false);
	});
	it("leaves finished cards where they are", () => {
		expect(canMove({ kind: "issue", column: "done" }, "prepared")).toBe(false);
	});
});

describe("agentsOn", () => {
	const job = { id: "j1", cards: [61, 57] } as Job;
	const cards = [
		{ kind: "issue", number: 61, column: "prepared" },
		{ kind: "issue", number: 64, column: "prepared" },
		{ kind: "pr", number: 57, column: "review" },
	] as BoardCard[];
	it("shows an issue in progress while an agent works on it, and leaves a pull request in review", () => {
		const board = agentsOn(cards, [job]);
		expect(board.cards.map((c) => c.column)).toEqual(["progress", "prepared", "review"]);
		expect(board.cards.map((c) => board.jobOf(c)?.id)).toEqual(["j1", undefined, "j1"]);
	});
	it("doesn't take a Jira issue for the GitHub one of the same number", () => {
		const jira = { kind: "jira", number: 61, column: "prepared" } as BoardCard;
		expect(agentsOn([jira], [job]).cards).toEqual([jira]);
	});
});
