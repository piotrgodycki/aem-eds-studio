import type { BoardCard, BoardColumn, Job } from "./api.js";
import { timeLine } from "./duration.js";

/**
 * Who a card on the Work board waits for, in the words of its column. An issue
 * nobody took and a pull request nobody reviews say so, since that is what a
 * manager looks for. Elsewhere a card with no one on it says nothing.
 */
export function waitsOn(card: Pick<BoardCard, "column" | "next">): string | null {
	if (card.column === "done") return null;
	const who = card.next.join(", ");
	if (card.column === "review") return who ? `Reviewer: ${who}` : "No reviewer yet";
	if (who) return `Assigned to ${who}`;
	return card.column === "prepared" ? "Unassigned" : null;
}

/** A card as text for a chat or a note: what it is, its address, where it stands, and the description. */
export function cardText(card: BoardCard, status: string): string {
	const time = timeLine(card.time);
	const facts = [
		`Status: ${status}`,
		`Author: ${card.author}`,
		waitsOn(card),
		time && `Time: ${time}`,
	].filter(Boolean);
	return [
		`${card.kind === "pr" ? "PR" : "Issue"} #${card.number}: ${card.title}`,
		card.url,
		facts.join(" · "),
		...(card.body ? ["", card.body] : []),
	].join("\n");
}

/** Where a card can be dropped: another column, and Done only for an issue, which it closes. */
export function canMove(card: Pick<BoardCard, "kind" | "column">, to: BoardColumn): boolean {
	if (card.column === "done" || card.column === to) return false;
	return to !== "done" || card.kind === "issue";
}

/**
 * The agents' runs on the board's cards. An issue in To do shows In progress
 * while an agent works on it, and goes back by itself when the run ends.
 */
export function agentsOn(cards: BoardCard[], live: Job[]) {
	const jobOf = (card: BoardCard) => live.find((j) => j.cards?.includes(card.number));
	return {
		jobOf,
		cards: cards.map((c) =>
			c.column === "prepared" && jobOf(c) ? { ...c, column: "progress" as const } : c,
		),
	};
}
