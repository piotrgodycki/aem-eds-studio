import { InputError } from "./validate.js";

/**
 * What the team adds to a card of the work board: a status set by hand, an
 * estimate and the time logged. All of it lives on GitHub, so everyone sees the
 * same: the status as a label, the estimate and the time in one comment the
 * studio keeps on the issue or pull request. Pure functions, tested without GitHub.
 */

/** The columns a card can be moved to by hand. Done is GitHub's own: merged or closed. */
export const STATUS_LABELS = {
	prepared: "status: to do",
	progress: "status: in progress",
	review: "status: code review",
	qa: "status: qa",
	release: "status: to release",
} as const;
export type ManualStatus = keyof typeof STATUS_LABELS;

/** On a card with this label no agent starts, until it is resumed. */
export const PAUSED_LABEL = "paused";

const isStatus = (v: unknown): v is ManualStatus =>
	typeof v === "string" && Object.hasOwn(STATUS_LABELS, v);

/** The column a card's labels put it in by hand, if any. */
export function statusFrom(labels: Array<{ name: string }>): ManualStatus | null {
	const names = labels.map((l) => l.name.toLowerCase());
	const found = Object.entries(STATUS_LABELS).find(([, label]) => names.includes(label));
	return found ? (found[0] as ManualStatus) : null;
}

/** A status from the page: a column, or null for the automatic sorting. */
export function manualStatus(v: unknown): ManualStatus | null {
	if (v === null) return null;
	if (!isStatus(v)) throw new InputError("Pick one of the board's columns.");
	return v;
}

export interface TimeEntry {
	by: string;
	/** The day the work was done, as an ISO time. */
	at: string;
	minutes: number;
	note: string;
}

/** The agent's suggestion, kept next to the estimate the person settled on. */
export interface Suggestion {
	low: number;
	high: number;
	why: string;
}

export interface TicketTime {
	/** Minutes. Null until someone estimates. */
	estimate: number | null;
	suggested: Suggestion | null;
	entries: TimeEntry[];
}

export const NO_TIME: TicketTime = { estimate: null, suggested: null, entries: [] };

export const logged = (t: TicketTime) => t.entries.reduce((sum, e) => sum + e.minutes, 0);

/** A working week is the most one entry or estimate holds: more is a typo. */
const MOST = 40 * 60;

/** Minutes from the page: a whole number from one minute up to a working week. */
export function minutes(v: unknown): number {
	if (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v > MOST)
		throw new InputError("Give the time as hours and minutes, up to 40h.");
	return v;
}

export function timeNote(v: unknown): string {
	if (v === undefined || v === null) return "";
	if (typeof v !== "string") throw new InputError("The note must be text.");
	return oneLine(v, 200);
}

const oneLine = (text: string, most: number) => text.replace(/\s+/g, " ").trim().slice(0, most);

/** "5h 30m", "45m", "8h". The same words the page uses. */
export function formatMinutes(total: number): string {
	const h = Math.floor(total / 60);
	const m = total % 60;
	return [h ? `${h}h` : "", m || !h ? `${m}m` : ""].filter(Boolean).join(" ");
}

const MARK = "<!-- studio:time ";
const HEAD = "**Time** · kept by AEM EDS Studio, edit it there";

function isTime(v: unknown): v is TicketTime {
	const t = v as TicketTime;
	return (
		!!t &&
		(t.estimate === null || Number.isInteger(t.estimate)) &&
		Array.isArray(t.entries) &&
		t.entries.every(
			(e) => typeof e.by === "string" && typeof e.at === "string" && Number.isInteger(e.minutes),
		)
	);
}

/** The time kept in a comment, or null when the comment isn't the studio's. */
export function readTime(comment: string): TicketTime | null {
	const start = comment.lastIndexOf(MARK);
	if (start < 0) return null;
	const end = comment.indexOf(" -->", start);
	if (end < 0) return null;
	try {
		const data: unknown = JSON.parse(comment.slice(start + MARK.length, end));
		if (!isTime(data)) return null;
		return { estimate: data.estimate, suggested: data.suggested ?? null, entries: data.entries };
	} catch {
		return null;
	}
}

/** The newest studio comment among a card's comments, oldest first. */
export function timeFrom(comments: Array<{ body: string }>): TicketTime {
	for (const c of comments.toReversed()) {
		const t = readTime(c.body);
		if (t) return t;
	}
	return NO_TIME;
}

/** A table cell: no column break, and no HTML, so a note can't hide the rest of the comment. */
const cell = (text: string) =>
	text.replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The comment people read on GitHub: a short table, and the same as data for the studio. */
export function timeComment(t: TicketTime): string {
	const lines = [HEAD, ""];
	const spent = logged(t);
	lines.push(
		t.estimate === null
			? `Logged **${formatMinutes(spent)}**, no estimate yet.`
			: `Logged **${formatMinutes(spent)}** of an estimated **${formatMinutes(t.estimate)}**.`,
	);
	if (t.entries.length) {
		lines.push("", "| Who | Day | Time | Note |", "| --- | --- | --- | --- |");
		for (const e of t.entries)
			lines.push(
				`| ${cell(e.by)} | ${e.at.slice(0, 10)} | ${formatMinutes(e.minutes)} | ${cell(e.note)} |`,
			);
	}
	// "--" can't stand inside an HTML comment, and JSON can spell "-" another way.
	const data = JSON.stringify(t).replace(/-/g, "\\u002d");
	lines.push("", `${MARK}${data} -->`);
	return lines.join("\n");
}

/** A finished card that had both an estimate and time logged: what estimates learn from. */
export interface Finished {
	title: string;
	labels: string[];
	estimate: number;
	logged: number;
}

/** How past estimates held: the real time over the estimated, across finished cards. */
export function accuracy(history: Finished[]): { ratio: number; count: number } | null {
	const estimated = history.reduce((sum, h) => sum + h.estimate, 0);
	if (!estimated) return null;
	const real = history.reduce((sum, h) => sum + h.logged, 0);
	return { ratio: Math.round((real / estimated) * 100) / 100, count: history.length };
}

const SHOWN_HISTORY = 20;

/** What the agent is asked: the card, the project's own record, and the shape of the answer. */
export function estimateQuestion(
	card: { kind: "issue" | "pr"; number: number; title: string; body: string; labels: string[] },
	history: Finished[],
): string {
	const past = history
		.slice(0, SHOWN_HISTORY)
		.map(
			(h) =>
				`- "${h.title}"${h.labels.length ? ` [${h.labels.join(", ")}]` : ""}: estimated ${formatMinutes(h.estimate)}, took ${formatMinutes(h.logged)}`,
		);
	return [
		`Estimate the work for this ${card.kind === "pr" ? "pull request" : "issue"} in this project. Read the code it touches before you answer.`,
		"",
		`#${card.number} ${card.title}`,
		card.labels.length ? `Labels: ${card.labels.join(", ")}` : "",
		"",
		card.body || "(no description)",
		"",
		past.length
			? `How finished work in this project went, newest first. Lean on it more than on a general feeling:\n${past.join("\n")}`
			: "No finished work with logged time in this project yet.",
		"",
		"Count development, review fixes and testing by one person. Answer with one JSON object and nothing else:",
		'{"lowHours": number, "highHours": number, "why": "two or three sentences: what takes the time and what could make it longer"}',
	]
		.filter((line, i, all) => line !== "" || all[i - 1] !== "")
		.join("\n");
}

/** The range in the agent's answer, or null when it didn't give one. */
export function readSuggestion(answer: string): Suggestion | null {
	const json = answer.match(/\{[\s\S]*\}/)?.[0];
	if (!json) return null;
	try {
		const a = JSON.parse(json) as { lowHours?: unknown; highHours?: unknown; why?: unknown };
		if (typeof a.lowHours !== "number" || typeof a.highHours !== "number") return null;
		const low = Math.round(Math.min(a.lowHours, a.highHours) * 60);
		const high = Math.round(Math.max(a.lowHours, a.highHours) * 60);
		if (!(low > 0) || !Number.isFinite(high)) return null;
		return { low, high, why: oneLine(typeof a.why === "string" ? a.why : "", 400) };
	} catch {
		return null;
	}
}
