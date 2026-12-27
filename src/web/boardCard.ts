import type { BoardCard } from "./api.js";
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
