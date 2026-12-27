import type { CardTime } from "./api.js";

/**
 * Time as people type and read it on a card: "1h 30m", "1.5h", "90m", or a bare
 * number for hours. Kept in minutes.
 */
const PARTS = /^(?:(\d+(?:[.,]\d+)?)\s*h)?\s*(?:(\d+)\s*m(?:in)?)?$/i;

/** Minutes in what was typed, or null when it isn't a time. */
export function parseDuration(text: string): number | null {
	const t = text.trim();
	if (!t) return null;
	const bare = /^\d+(?:[.,]\d+)?$/.test(t);
	const m = bare ? [t, t, undefined] : t.match(PARTS);
	if (!m || (m[1] === undefined && m[2] === undefined)) return null;
	const total = Math.round(Number((m[1] ?? "0").replace(",", ".")) * 60) + Number(m[2] ?? 0);
	return total > 0 ? total : null;
}

/** "5h 30m", "45m", "8h". */
export function formatDuration(total: number): string {
	const h = Math.floor(total / 60);
	const m = total % 60;
	return [h ? `${h}h` : "", m || !h ? `${m}m` : ""].filter(Boolean).join(" ");
}

export const loggedMinutes = (time: CardTime) =>
	time.entries.reduce((sum, e) => sum + e.minutes, 0);

/** A card's time in a few words for a tile or a row: "5h 30m / 8h", "est. 8h", "2h logged". Null with neither. */
export function timeLine(time: CardTime): string | null {
	const spent = loggedMinutes(time);
	if (time.estimate !== null)
		return spent
			? `${formatDuration(spent)} / ${formatDuration(time.estimate)}`
			: `est. ${formatDuration(time.estimate)}`;
	return spent ? `${formatDuration(spent)} logged` : null;
}

/** How far the logged time is into the estimate, for the bar: a share up to 100, and whether it went over. */
export function progress(time: CardTime): { percent: number; over: boolean } | null {
	if (!time.estimate) return null;
	const share = loggedMinutes(time) / time.estimate;
	return { percent: Math.min(100, Math.round(share * 100)), over: share > 1 };
}
