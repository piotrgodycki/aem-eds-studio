/**
 * The template builder's way back: every change is a step, and Undo and Redo walk
 * them. Changes with the same `merge` key that follow each other closely, like
 * typing in one field, count as one step.
 */
export interface Steps<T> {
	past: T[];
	now: T;
	next: T[];
	/** The last change's merge key and when it was made. */
	last?: { key: string; at: number };
}

const KEPT = 100;
const MERGE_WITHIN_MS = 1500;

export function step<T>(s: Steps<T>, now: T, merge?: string, at = Date.now()): Steps<T> {
	const same = merge !== undefined && s.last?.key === merge && at - s.last.at < MERGE_WITHIN_MS;
	return {
		past: same ? s.past : [...s.past, s.now].slice(-KEPT),
		now,
		next: [],
		last: merge === undefined ? undefined : { key: merge, at },
	};
}

export function undo<T>(s: Steps<T>): Steps<T> {
	if (!s.past.length) return s;
	return { past: s.past.slice(0, -1), now: s.past[s.past.length - 1], next: [s.now, ...s.next] };
}

export function redo<T>(s: Steps<T>): Steps<T> {
	if (!s.next.length) return s;
	return { past: [...s.past, s.now], now: s.next[0], next: s.next.slice(1) };
}

/** Blocks that share a first word, like commerce-cart and commerce-checkout, listed under it. The rest come first, under no name. */
export function grouped(blocks: string[]): Array<{ group: string; blocks: string[] }> {
	const first = (name: string) => name.split("-")[0];
	const count = new Map<string, number>();
	for (const b of blocks) count.set(first(b), (count.get(first(b)) ?? 0) + 1);
	const groups = new Map<string, string[]>([["", []]]);
	for (const b of blocks) {
		const group = b.includes("-") && (count.get(first(b)) ?? 0) >= 3 ? first(b) : "";
		groups.set(group, [...(groups.get(group) ?? []), b]);
	}
	return [...groups]
		.filter(([, list]) => list.length)
		.map(([group, list]) => ({ group, blocks: list }));
}

/**
 * The variants to offer for a block in a template: the block's own, and before them
 * the one the template already has when the block no longer offers it, so it can
 * still be seen and changed.
 */
export function variantChoices(own: string[], picked: string[]): string[] {
	const now = picked.join(" ");
	return now && !own.includes(now) ? [now, ...own] : own;
}
