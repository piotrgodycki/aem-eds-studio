import { InputError, pagePath } from "./validate.js";

/** One page after its cache was cleared, as `eds cache clear` reports it. */
export interface ClearedPage {
	path: string;
	ok: boolean;
	status: number;
	message?: string;
	/** What the site's domain serves now, next to the live origin. Missing when there is no domain to look at. */
	served?: "same" | "different" | "unknown";
}

export type CacheClear =
	/** Adobe's CDN serves the old copy until it has the new one. */
	| "soft"
	/** The old copy goes at once, on any CDN with push invalidation. */
	| "hard"
	/** Everything on the domain, on Adobe's CDN. */
	| "all";

/** Enough for a menu or a campaign. More than that is the whole site. */
const MOST_PAGES = 20;

export interface CacheRequest {
	how: CacheClear;
	paths: string[];
}

/**
 * What the page asks to clear. `domain` is the one visitors use, if any: Adobe's CDN stands
 * in front of it alone, so without it the soft and whole-site ways have nowhere to go. The
 * whole site is cleared only when the request names that domain, as the person typed it.
 */
export function cacheRequest(b: Record<string, unknown>, domain: string | undefined): CacheRequest {
	const { how } = b;
	if (how !== "soft" && how !== "hard" && how !== "all")
		throw new InputError("Pick how to clear the cache.");
	if (how !== "hard" && !domain)
		throw new InputError("This works only on the live site, with its domain set.");
	if (how === "all") {
		if (b.domain !== domain) throw new InputError(`Type ${domain} to clear the whole site.`);
		return { how, paths: [] };
	}
	if (!Array.isArray(b.paths) || !b.paths.length) throw new InputError("Name the pages to clear.");
	const paths = [...new Set(b.paths.map(pagePath))];
	if (paths.length > MOST_PAGES) throw new InputError(`Clear up to ${MOST_PAGES} pages at a time.`);
	return { how, paths };
}

/** The `eds cache clear` for it. `site` is owner/site, as in the site's addresses. */
export function cacheArgs(
	{ how, paths }: CacheRequest,
	site: string,
	domain: string | undefined,
): string[] {
	const [org, name] = site.split("/");
	return [
		"cache",
		"clear",
		...paths,
		"--org",
		org,
		"--site",
		name,
		...(domain ? ["--domain", domain] : []),
		...(how === "hard" ? [] : [`--${how}`]),
	];
}
