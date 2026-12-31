import type { BoardCard, BoardColumn, Job } from "./api.js";
import { timeLine } from "./duration.js";

/** What a card is called: "PR #57", "Issue #61", or a Jira issue's key. */
export const cardName = (card: Pick<BoardCard, "kind" | "number" | "key">) =>
	card.key ?? `${card.kind === "pr" ? "PR" : "Issue"} #${card.number}`;

/**
 * Who a card on the Work board waits for, in the words of its column. An issue
 * nobody took and a pull request nobody reviews say so, since that is what a
 * manager looks for. Elsewhere a card with no one on it says nothing.
 */
export function waitsOn(
	card: Pick<BoardCard, "column" | "next"> & { kind?: BoardCard["kind"] },
): string | null {
	if (card.column === "done") return null;
	const who = card.next.join(", ");
	if (card.column === "review" && card.kind !== "jira")
		return who ? `Reviewer: ${who}` : "No reviewer yet";
	if (who) return `Assigned to ${who}`;
	return card.column === "prepared" || card.kind === "jira" ? "Unassigned" : null;
}

/**
 * The same for a tile, in a word or two: the column says what the person is there for.
 * With no one on it, a pull request in the other columns is its author's.
 */
export function personOn(card: Pick<BoardCard, "kind" | "column" | "next" | "author">): string {
	if (card.column === "done") return card.author;
	if (card.next.length) return card.next.join(", ");
	if (card.kind !== "pr") return "Unassigned";
	return card.column === "review" ? "No reviewer" : card.author;
}

/** The title without the ticket key it starts with ("STUDIO-12: "): a tile has little room. */
export const tileTitle = (title: string) => title.replace(/^[A-Z][A-Z0-9]+-\d+:\s*(?=\S)/, "");

/** A card as text for a chat or a note: what it is, its address, where it stands, and the description. */
export function cardText(card: BoardCard, status: string): string {
	const time = timeLine(card.time);
	const facts = [
		`Status: ${card.status ?? status}`,
		`Author: ${card.author}`,
		waitsOn(card),
		time && `Time: ${time}`,
	].filter(Boolean);
	return [
		`${cardName(card)}: ${card.title}`,
		card.url,
		facts.join(" · "),
		...(card.body ? ["", card.body] : []),
	].join("\n");
}

/** Whether a card is moved here: a finished one stays, and a Jira issue is moved in Jira. */
export const isMovable = (card: Pick<BoardCard, "kind" | "column">) =>
	card.kind !== "jira" && card.column !== "done";

/** Where a card can be dropped: another column, and Done only for an issue, which it closes. */
export function canMove(card: Pick<BoardCard, "kind" | "column">, to: BoardColumn): boolean {
	if (!isMovable(card) || card.column === to) return false;
	return to !== "done" || card.kind === "issue";
}

/**
 * The agents' runs on the board's cards. An issue in To do shows In progress
 * while an agent works on it, and goes back by itself when the run ends.
 */
export function agentsOn(cards: BoardCard[], live: Job[]) {
	// A run knows its cards by their GitHub number, and a Jira key may end in the same one.
	const jobOf = (card: BoardCard) =>
		card.kind === "jira" ? undefined : live.find((j) => j.cards?.includes(card.number));
	return {
		jobOf,
		cards: cards.map((c) =>
			c.column === "prepared" && jobOf(c) ? { ...c, column: "progress" as const } : c,
		),
	};
}
