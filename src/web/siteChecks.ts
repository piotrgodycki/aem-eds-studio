import type { CheckedAddress, CheckedMeta, SeoTag, SiteAudit } from "./api.js";

/** What Redirects and Meta make of a crawl: groups, words and CSV. No React here, so it is tested on its own. */

export type AddressGroup = "look" | "500" | "404" | "302" | "301" | "200" | "old";

/** The group an address is counted in, by its first answer. */
function statusGroup({ status }: CheckedAddress): AddressGroup {
	if (status === null || status >= 500) return "500";
	if (status >= 400) return "404";
	if (status === 301 || status === 308) return "301";
	return status >= 300 ? "302" : "200";
}

const isTemporary = (a: CheckedAddress) => statusGroup(a) === "302";
const needsALook = (a: CheckedAddress) =>
	!!a.problem || isTemporary(a) || a.status === null || a.status >= 400;

export const inGroup = (a: CheckedAddress, group: AddressGroup) =>
	group === "look" ? needsALook(a) : group === "old" ? a.old : statusGroup(a) === group;

/** What a visitor gets, worst first. */
const ORDER: AddressGroup[] = ["500", "404", "301", "302", "200"];
export const sortAddresses = (list: CheckedAddress[]) =>
	[...list].sort(
		(a, b) =>
			ORDER.indexOf(statusGroup(a)) - ORDER.indexOf(statusGroup(b)) ||
			Number(!!b.problem) - Number(!!a.problem) ||
			b.links - a.links ||
			a.path.localeCompare(b.path),
	);

export function whatHappens(a: CheckedAddress): string {
	const way = a.leadsTo.map((to) => `→ ${to}`).join(" ");
	if (a.problem === "loop") return `${way}, never ends`;
	if (a.problem === "broken") return `${way}, which doesn't open`;
	if (a.problem === "chain") return `${way}, ${a.leadsTo.length} steps`;
	if (way) return isTemporary(a) ? `${way}, temporary` : way;
	if (a.status === null) return "No answer, twice in a row";
	if (a.status >= 500) return "The server failed, twice in a row";
	if (a.status === 401 || a.status === 403) return "Visitors aren't allowed in";
	return a.status >= 400 ? "No page here" : "Opens";
}

/** Who leads visitors there. */
export function linkedFrom(a: CheckedAddress): string {
	if (a.links > 1) return `${a.linkedFrom[0]} and ${a.links - 1} more`;
	if (a.links) return a.linkedFrom[0];
	return a.old ? "old address" : a.inRedirects ? "redirects" : a.inSitemap ? "sitemap" : "";
}

/** A row for the redirects sheet: from this address, straight to where it ends when that is known. */
export const redirectRow = (a: CheckedAddress) =>
	`${a.path}\t${a.problem === "chain" ? a.leadsTo.at(-1) : ""}`;

export const DEAD_REDIRECT = {
	query: "Has a query. Only the path is compared, so this row never matches.",
	wildcard: "Has a wildcard. The sheet takes whole paths, so patterns belong in the CDN.",
	address: "Isn't a path. A source starts with a slash.",
} as const;

export const TAG_NAMES: Record<SeoTag, string> = {
	title: "Title",
	description: "Description",
	image: "Share image",
	canonical: "Canonical",
	robots: "In search",
};
export const TAGS = Object.keys(TAG_NAMES) as SeoTag[];

export type MetaGroup = "fix" | "title" | "description" | "image" | "noindex" | "all";
export function inMetaGroup(page: CheckedMeta, group: MetaGroup): boolean {
	if (group === "all") return true;
	if (group === "fix") return page.problems.length > 0;
	return page.problems.some((p) => p.tag === (group === "noindex" ? "robots" : group));
}

const weight = (page: CheckedMeta) =>
	page.problems.reduce((sum, p) => sum + (p.level === "fail" ? 3 : 1), 0);
export const sortMeta = (pages: CheckedMeta[]) =>
	[...pages].sort((a, b) => weight(b) - weight(a) || a.path.localeCompare(b.path));

/** Every canonical names another host: one setting of the site is behind them all, not the pages. */
export function wrongCanonicalHost({ origin, pages }: SiteAudit): string | null {
	const hosts = pages.flatMap((page) => {
		const to = page.problems
			.find((p) => p.tag === "canonical")
			?.detail.match(/https?:\/\/\S+/)?.[0];
		return to && URL.canParse(to) && new URL(to).host !== new URL(origin).host
			? [new URL(to).host]
			: [];
	});
	return hosts.length > 1 && hosts.length > pages.length / 2 ? hosts[0] : null;
}

/** The request to the agent for one page, for the person to finish and send. */
export function metaRequest(page: CheckedMeta): string {
	const asks: Record<SeoTag, string> = {
		title: "write a title of up to 60 characters that no other page has",
		description: "write a description of up to 160 characters",
		image: "set a share image that fits the page",
		canonical: "make the canonical link lead to the page itself",
		robots: "check whether the page should stay out of search",
	};
	return `On the page ${page.path}, in the metadata: ${page.problems.map((p) => asks[p.tag]).join(", ")}. `;
}

export function bugReport(a: CheckedAddress, origin: string) {
	const from = a.linkedFrom.map((path) => `- ${origin}${path}`).join("\n");
	return {
		title: `${a.path} answers ${a.status ?? "nothing"}`,
		body: [
			`## What happens\n${origin}${a.path}: ${whatHappens(a)}.`,
			from && `## Linked from\n${from}`,
			"## Expected\nThe page opens, or leads to one that does.",
		]
			.filter(Boolean)
			.join("\n\n"),
	};
}

/** A cell a spreadsheet would run as a formula is kept as text. */
function csvCell(value: string | number): string {
	const text = String(value).replace(/^[=+\-@\t]/, "'$&");
	return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
const csv = (rows: Array<Array<string | number>>) =>
	rows.map((row) => row.map(csvCell).join(",")).join("\r\n");

export const addressesCsv = (list: CheckedAddress[]) =>
	csv([
		["Status", "Address", "What happens", "Linked from", "Pages that link there", "Old address"],
		...list.map((a) => [
			a.status ?? "",
			a.path,
			whatHappens(a),
			a.linkedFrom.join(" "),
			a.links,
			a.old ? "yes" : "",
		]),
	]);
export const metaCsv = (pages: CheckedMeta[]) =>
	csv([
		["Page", "Current title", "Current description", ...Object.values(TAG_NAMES)],
		...pages.map((page) => [
			page.path,
			page.title,
			page.description,
			...TAGS.map((tag) => page.problems.find((p) => p.tag === tag)?.detail ?? "OK"),
		]),
	]);
