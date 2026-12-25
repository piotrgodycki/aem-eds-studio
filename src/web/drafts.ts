import type { Draft } from "./api.js";

/**
 * How many changes a draft has had. A draft is one working copy: its first
 * version is where it started, every one after it is a change.
 */
const changeCount = (draft: Draft) => Math.max(0, draft.versions.length - 1);

/** "No changes asked yet", "1 change", "4 changes". */
export function changesLabel(draft: Draft): string {
	const n = changeCount(draft);
	return n === 0 ? "No changes asked yet" : `${n} change${n === 1 ? "" : "s"}`;
}

/** How long ago in days, the grain a review moves at: "today", "yesterday", "49 days ago". */
export function daysAgo(iso: string, now = Date.now()): string {
	const d = Math.round((now - new Date(iso).getTime()) / 86_400_000);
	return d <= 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`;
}

/**
 * An open draft in one line, the same on Home, in Drafts in review and on the
 * Work board: "v2 · 3 days ago · 1 change".
 */
export function draftLine(draft: Draft, now = Date.now()): string {
	const last = draft.versions.at(-1);
	return [
		`v${last?.version ?? 1}`,
		last ? daysAgo(last.createdAt, now) : "",
		changesLabel(draft).toLowerCase(),
	]
		.filter(Boolean)
		.join(" · ");
}
