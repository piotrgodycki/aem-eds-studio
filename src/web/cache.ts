import type { CacheClear, CacheSite, ClearedPage } from "./api.js";

const bare = (host: string) => host.toLowerCase().replace(/^www\./, "");

/** The site's own domain, or the addresses Adobe gives it: main--site--owner.aem.live. */
export function isOwnHost(host: string, { site, domain }: CacheSite): boolean {
	if (domain && bare(host) === bare(domain)) return true;
	const [owner, name] = (site ?? "").toLowerCase().split("/");
	const at = `--${name}--${owner}.aem.`;
	return !!name && [`${at}live`, `${at}page`].some((end) => host.toLowerCase().endsWith(end));
}

/**
 * The pages as pasted: one a line, as a link from the browser or a path.
 * Query strings and anchors don't name a cached page, so they are dropped.
 * Links to another site are left out and handed back to be pointed out.
 */
export function pathsIn(text: string, site: CacheSite): { paths: string[]; foreign: string[] } {
	const paths = new Set<string>();
	const foreign = new Set<string>();
	for (const line of text.split(/\s+/).filter(Boolean)) {
		const link = /^https?:\/\/([^/?#]+)(.*)$/i.exec(line);
		if (link && !isOwnHost(link[1], site)) {
			foreign.add(link[1].toLowerCase());
			continue;
		}
		const path = (link ? link[2] : line).replace(/[?#].*$/, "");
		paths.add(path.startsWith("/") ? path : `/${path}`);
	}
	return { paths: [...paths], foreign: [...foreign] };
}

export interface Outcome {
	status: "pass" | "warn" | "fail";
	/** How it ended, in two words. */
	label: string;
	detail: string;
	fix?: string;
}

/** How clearing one page went, and the way out when there is one. */
export function outcome(page: ClearedPage, how: CacheClear, domain: string | null): Outcome {
	if (!page.ok)
		return {
			status: "fail",
			label: "Not cleared",
			detail: `${page.message ?? "It couldn't be cleared"}.`,
			...(how === "hard" && [401, 403].includes(page.status)
				? { fix: "The AEM token is in Project settings, under Content." }
				: {}),
		};
	if (!page.served)
		return { status: "pass", label: "Cleared", detail: "The next visit loads the newest version." };
	if (page.served === "same")
		return {
			status: "pass",
			label: "New version",
			detail:
				how === "all"
					? `${domain} serves the newest home page.`
					: `${domain} serves the newest version.`,
		};
	if (page.served === "unknown")
		return {
			status: "warn",
			label: "Not compared",
			detail: `Cleared, but what ${domain} serves couldn't be compared with the site.`,
			fix: "Open the page to see whether the change is there.",
		};
	return {
		status: "warn",
		label: "Still older",
		detail: `Cleared, but ${domain} still serves another version.`,
		fix:
			how === "hard"
				? "Check push invalidation, which clears the CDN in front of the site. The steps are in Adobe's guide."
				: "Give the CDN a minute, then open the page.",
	};
}

/** One line for all the pages. */
export function summary(pages: Array<{ path: string; outcome: Outcome }>, how: CacheClear): string {
	const [first] = pages;
	if (how === "all") return `${first.outcome.label}: the whole site`;
	if (pages.length === 1) return `${first.outcome.label}: ${first.path}`;
	const good = pages.filter((p) => p.outcome.status === "pass").length;
	return good === pages.length
		? `All ${good} pages are cleared.`
		: `${good} of ${pages.length} pages went well.`;
}

/** Why Soft and Whole site can't be picked, if they can't. */
export function lockedBecause(
	site: CacheSite,
	notLive: boolean,
): { pill: string; text: string; inSettings: boolean } | null {
	if (notLive)
		return {
			pill: "Live only",
			text: "Soft and Whole site work only on the live environment. Hard works here.",
			inSettings: false,
		};
	if (!site.domain)
		return {
			pill: "Needs the domain",
			text: "Soft and Whole site need the site's domain and the purge key of Adobe's CDN. Hard works without them.",
			inSettings: true,
		};
	if (!site.hasKey)
		return {
			pill: "Needs the key",
			text: "Soft and Whole site need the purge key of Adobe's CDN. Hard works without it.",
			inSettings: true,
		};
	return null;
}
