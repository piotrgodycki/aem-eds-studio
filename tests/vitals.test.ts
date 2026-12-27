import { describe, expect, it } from "vitest";
import type { RumResult } from "../src/web/api.js";
import { explorerLink, findings, type Phases, rating, verdict } from "../src/web/vitals.js";

const vital = (p75: number | null) => ({ p75, good: 0.8, ni: 0.15, poor: 0.05 });
const rum = (lcp: number | null, inp: number | null, cls: number | null): RumResult => ({
	domain: "www.example.com",
	days: 7,
	device: "mobile",
	pageViews: 1000,
	lcp: vital(lcp),
	inp: vital(inp),
	cls: vital(cls),
	pages: [
		{ path: "/", views: 600, lcp: 2000, inp: 150, cls: 0.3 },
		{ path: "/slow", views: 400, lcp: 4300, inp: 180, cls: 0.02 },
	],
});

const phases: Phases = {
	eager: [
		{ name: "decorateMain", file: "scripts.js", path: "scripts/scripts.js", line: 30 },
		{
			name: "loadConsent",
			file: "consent.js",
			path: "scripts/consent.js",
			line: 1,
			warn: "A third party here slows LCP: move it to Delayed.",
		},
	],
	lazy: [],
	delayed: [],
};

describe("the Performance tab's verdict", () => {
	it("rates a value against Google's thresholds", () => {
		expect(rating("lcp", 2500)).toBe("good");
		expect(rating("lcp", 2501)).toBe("ni");
		expect(rating("cls", 0.3)).toBe("poor");
		expect(rating("inp", null)).toBe("muted");
	});
	it("lets the worst vital decide", () => {
		expect(verdict(rum(2000, 150, 0.05))).toEqual({
			tone: "good",
			title: "Passes Core Web Vitals",
		});
		expect(verdict(rum(2900, 150, 0.05))).toEqual({ tone: "ni", title: "LCP needs work" });
		expect(verdict(rum(2900, 600, 0.05))).toEqual({ tone: "poor", title: "INP is poor" });
		expect(verdict(rum(null, null, null)).title).toBe("Not enough data yet");
	});
});

describe("what to fix", () => {
	const given = { projectId: "site", site: "www.example.com", codeLinks: true };

	it("starts with the site's vital, then the third party, then single pages", () => {
		const list = findings({ ...given, rum: rum(2900, 150, 0.05), phases });
		expect(list.map((f) => f.title)).toEqual([
			"LCP is 2.9 s on mobile",
			"loadConsent runs in Eager",
			"/ has CLS 0.30",
		]);
		expect(list[0]).toMatchObject({
			tone: "ni",
			detail: "Good is up to 2.5 s. The slowest page is /slow at 4.3 s.",
			action: { href: "https://www.example.com/slow", external: true },
		});
	});
	it("opens the third party's function in Code at its line", () => {
		const [fix] = findings({ ...given, rum: null, phases });
		expect(fix.action).toEqual({
			label: "Open in Code",
			href: "#/p/site/code/scripts%2Fconsent.js/1",
		});
	});
	it("has no link to Code away from the studio's computer, or without the function's place", () => {
		expect(findings({ ...given, codeLinks: false, rum: null, phases })[0].action).toBeUndefined();
		const old: Phases = { ...phases, eager: [{ name: "loadGTM", file: "gtm.js", warn: "Slow." }] };
		expect(findings({ ...given, rum: null, phases: old })[0].action).toBeUndefined();
	});
	it("is empty for a site that passes", () => {
		const fine = { ...rum(2000, 150, 0.05), pages: [] };
		expect(findings({ ...given, rum: fine, phases: { ...phases, eager: [] } })).toEqual([]);
	});
});

describe("the link to Adobe's RUM Explorer", () => {
	it("opens the domain's month, and never carries a key", () => {
		const link = explorerLink("www.example.com");
		expect(link).toBe(
			"https://www.aem.live/tools/oversight/explorer.html?domain=www.example.com&view=month",
		);
		expect(link).not.toContain("domainkey");
	});
	it("opens the dashboard alone before a domain is picked", () => {
		expect(explorerLink("")).toBe("https://www.aem.live/tools/oversight/explorer.html");
	});
});
