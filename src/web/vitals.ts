import type { Inventory, RumResult } from "./api.js";
import { href } from "./router.js";

/** Google's thresholds: good up to the first number, poor above the second. */
export const LIMITS = { lcp: [2500, 4000], inp: [200, 500], cls: [0.1, 0.25] } as const;
export type Metric = keyof typeof LIMITS;
export const METRICS = ["lcp", "inp", "cls"] as const;

export type Tone = "good" | "ni" | "poor" | "muted";

export const SHOW: Record<Metric, (v: number | null) => string> = {
	lcp: (v) => (v === null ? "–" : `${(v / 1000).toFixed(1)} s`),
	inp: (v) => (v === null ? "–" : `${Math.round(v)} ms`),
	cls: (v) => (v === null ? "–" : v.toFixed(2)),
};

export const FULL_NAME: Record<Metric, string> = {
	lcp: "Largest Contentful Paint",
	inp: "Interaction to Next Paint",
	cls: "Cumulative Layout Shift",
};

export const TONE_LABEL: Record<Tone, string> = {
	good: "Good",
	ni: "Needs work",
	poor: "Poor",
	muted: "No data",
};

export function rating(m: Metric, v: number | null): Tone {
	if (v === null) return "muted";
	return v <= LIMITS[m][0] ? "good" : v <= LIMITS[m][1] ? "ni" : "poor";
}

/** The site as a whole: its worst vital decides, as in Google's own assessment. */
export function verdict(rum: RumResult): { tone: Tone; title: string } {
	const named = (tone: Tone) =>
		METRICS.filter((m) => rating(m, rum[m].p75) === tone)
			.map((m) => m.toUpperCase())
			.join(" and ");
	if (METRICS.every((m) => rum[m].p75 === null))
		return { tone: "muted", title: "Not enough data yet" };
	if (named("poor")) return { tone: "poor", title: `${named("poor")} is poor` };
	if (named("ni")) return { tone: "ni", title: `${named("ni")} needs work` };
	return { tone: "good", title: "Passes Core Web Vitals" };
}

export const PHASES = [
	["eager", "Eager", "before the first paint, decides LCP"],
	["lazy", "Lazy", "right after, the rest of the page"],
	["delayed", "Delayed", "about 3 s after load: martech, tag managers, chat"],
] as const;

export type Phases = NonNullable<Inventory["phases"]>;
export type Step = Phases["eager"][number];

/** The link that opens a step's function on the Code screen, when its place is known. */
export function stepLink(projectId: string, step: Step): string | undefined {
	return step.path ? href.code(projectId, step.path, step.line) : undefined;
}

/** One thing to fix, with the way to it: a page on the live site or a function in Code. */
export interface Finding {
	tone: Tone;
	title: string;
	detail: string;
	/** The title is a function's name, shown as code. */
	code?: true;
	action?: { label: string; href: string; external?: true };
}

/** How many single pages are named after the site's own vitals and the third parties. */
const PAGES_NAMED = 3;

/**
 * What to fix, the biggest win first: the site's vitals that aren't good, third
 * parties that run before Delayed, then single pages that fall out of a good vital.
 */
export function findings(given: {
	rum: RumResult | null;
	phases?: Phases | null;
	projectId: string;
	/** The live site's domain, for the links to its pages. */
	site?: string;
	/** Functions open in Code only on the studio's computer. */
	codeLinks: boolean;
}): Finding[] {
	const { rum, site } = given;
	const page = (path: string): Finding["action"] =>
		site ? { label: "Open the page", href: `https://${site}${path}`, external: true } : undefined;
	const out: Finding[] = [];
	for (const m of rum ? METRICS : []) {
		const tone = rating(m, rum?.[m].p75 ?? null);
		if (!rum || tone === "good" || tone === "muted") continue;
		const worst = [...rum.pages].sort((a, b) => (b[m] ?? 0) - (a[m] ?? 0))[0];
		const slowest = worst ? ` The slowest page is ${worst.path} at ${SHOW[m](worst[m])}.` : "";
		out.push({
			tone,
			title: `${m.toUpperCase()} is ${SHOW[m](rum[m].p75)} on ${rum.device}`,
			detail: `Good is up to ${SHOW[m](LIMITS[m][0])}.${slowest}`,
			action: worst && page(worst.path),
		});
	}
	for (const [key, title] of PHASES)
		for (const step of given.phases?.[key] ?? []) {
			if (!step.warn) continue;
			const link = given.codeLinks ? stepLink(given.projectId, step) : undefined;
			out.push({
				tone: key === "eager" ? "poor" : "ni",
				title: `${step.name} runs in ${title}`,
				detail: step.warn,
				code: true,
				action: link ? { label: "Open in Code", href: link } : undefined,
			});
		}
	const single: Finding[] = [];
	for (const p of rum?.pages ?? [])
		for (const m of METRICS) {
			const tone = rating(m, p[m]);
			if (tone === "good" || tone === "muted" || rating(m, rum?.[m].p75 ?? null) !== "good")
				continue;
			single.push({
				tone,
				title: `${p.path} has ${m.toUpperCase()} ${SHOW[m](p[m])}`,
				detail: `The site as a whole is good here. Good is up to ${SHOW[m](LIMITS[m][0])}.`,
				action: page(p.path),
			});
		}
	return [...out, ...single.slice(0, PAGES_NAMED)];
}

/**
 * Adobe's own dashboard of the RUM data, opened for a domain. The domain key is never
 * part of the address, where the browser's history would keep it: the dashboard asks.
 */
export function explorerLink(domain: string): string {
	const explorer = "https://www.aem.live/tools/oversight/explorer.html";
	return domain ? `${explorer}?domain=${encodeURIComponent(domain)}&view=month` : explorer;
}
