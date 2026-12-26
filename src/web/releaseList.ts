import type { Release, ReleasePage, ReleasePull, ReleasesData } from "./api.js";

/** The pull requests nothing holds back. */
export const readyPulls = (data: ReleasesData): ReleasePull[] =>
	data.pulls.filter((p) => !p.waitsFor);

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** "2 pull requests and 1 page". */
export function releaseSize(pulls: number, pages: number): string {
	return [pulls && count(pulls, "pull request"), pages && count(pages, "page")]
		.filter(Boolean)
		.join(" and ");
}

/** A first text for the release notes: a line per pull request and page, without ticket keys. */
export function firstNotes(pulls: ReleasePull[], pages: ReleasePage[]): string {
	return [
		...pulls.map((p) => p.title.replace(/^[A-Z][A-Z0-9]*-\d+:\s*/, "")),
		...pages.map((p) => (p.change ? `${p.path}: ${p.change}` : `${p.path} updated`)),
	].join("\n");
}

/**
 * What to know about a page before it goes out: a block on it comes with a pull
 * request. `pickedPulls` is for a page that is picked too, to say if it would go out without it.
 */
export function pageNote(page: ReleasePage, pickedPulls: number[] | null): string | null {
	const left = pickedPulls && page.uses.find((u) => !pickedPulls.includes(u.pull));
	const use = left || page.uses[0];
	if (!use) return null;
	const change = `#${use.pull} changes the ${use.block} block on this page`;
	if (left) return `${change} and isn't in this release`;
	return pickedPulls ? `${change}, so the page goes live after it` : change;
}

/** How a release ended, as a short label. */
export function releaseState(r: Release): { label: string; tone: "ok" | "warn" | "bad" | "" } {
	if (r.status === "running") return { label: "Under way", tone: "" };
	if (r.status === "failed") return { label: "Stopped", tone: "bad" };
	const warnings = r.steps.filter((s) => s.status === "warn").length;
	return warnings
		? { label: `${count(warnings, "thing")} to look at`, tone: "warn" }
		: { label: "Healthy", tone: "ok" };
}
