import { describe, expect, it } from "vitest";
import type { CheckedAddress, CheckedMeta, SeoProblem, SiteAudit } from "../src/web/api.js";
import {
	addressesCsv,
	bugReport,
	inGroup,
	inMetaGroup,
	linkedFrom,
	metaCsv,
	metaRequest,
	redirectRow,
	sortAddresses,
	sortMeta,
	whatHappens,
	wrongCanonicalHost,
} from "../src/web/siteChecks.js";

const address = (path: string, status: number | null, more: Partial<CheckedAddress> = {}) => ({
	path,
	status,
	leadsTo: [],
	linkedFrom: [],
	links: 0,
	inRedirects: false,
	inSitemap: false,
	old: false,
	...more,
});
const page = (path: string, ...problems: SeoProblem[]): CheckedMeta => ({
	path,
	title: "Coffee",
	description: "",
	problems,
});
const problem = (tag: SeoProblem["tag"], level: SeoProblem["level"], detail = "Missing") => ({
	tag,
	level,
	detail,
});
const chain = address("/a", 301, { leadsTo: ["/b", "/c"], problem: "chain" });

describe("the Redirects screen", () => {
	it("counts each address by its first answer, and no answer with the failures", () => {
		const groups = ["500", "404", "302", "301", "200"] as const;
		const group = (status: number | null) => groups.filter((g) => inGroup(address("/", status), g));
		expect([null, 503, 403, 404, 307, 302, 308, 301, 200].map(group)).toEqual(
			["500", "500", "404", "404", "302", "302", "301", "301", "200"].map((g) => [g]),
		);
	});

	it("asks to look at what fails, is temporary or takes more than one step", () => {
		const look = (a: CheckedAddress) => inGroup(a, "look");
		expect([address("/", 200), address("/x", 301, { leadsTo: ["/"] })].some(look)).toBe(false);
		expect([address("/", 302), address("/", null), address("/", 404), chain].every(look)).toBe(
			true,
		);
	});

	it("puts failures first, then the links on most pages", () => {
		const list = [
			address("/ok", 200),
			address("/few", 404, { links: 1 }),
			address("/0", 301, { leadsTo: ["/ok"], links: 9 }),
			chain,
			address("/many", 404, { links: 7 }),
			address("/down", null),
		];
		expect(sortAddresses(list).map((a) => a.path)).toEqual([
			"/down",
			"/many",
			"/few",
			"/a",
			"/0",
			"/ok",
		]);
	});

	it("says what a visitor gets", () => {
		expect(whatHappens(chain)).toBe("→ /b → /c, 2 steps");
		expect(whatHappens(address("/x", 302, { leadsTo: ["/y"] }))).toBe("→ /y, temporary");
		expect(whatHappens(address("/x", 301, { leadsTo: ["/y"], problem: "broken" }))).toContain(
			"doesn't open",
		);
		expect(whatHappens(address("/x", 404))).toBe("No page here");
		expect(whatHappens(address("/x", 401))).toBe("Visitors aren't allowed in");
	});

	it("says who leads there", () => {
		expect(linkedFrom(address("/x", 404, { linkedFrom: ["/", "/b"], links: 7 }))).toBe(
			"/ and 6 more",
		);
		expect(linkedFrom(address("/x", 404, { old: true }))).toBe("old address");
		expect(linkedFrom(address("/x", 301, { inRedirects: true, inSitemap: true }))).toBe(
			"redirects",
		);
		expect(linkedFrom(address("/x", 200, { inSitemap: true }))).toBe("sitemap");
	});

	it("copies a row for the redirects sheet, a chain in one step", () => {
		expect(redirectRow(chain)).toBe("/a\t/c");
		expect(redirectRow(address("/old", 404))).toBe("/old\t");
	});

	it("reports a failing address with the pages that link to it", () => {
		const { title, body } = bugReport(
			address("/pay", 500, { linkedFrom: ["/cart"], links: 1 }),
			"https://www.example.com",
		);
		expect(title).toBe("/pay answers 500");
		expect(body).toContain("- https://www.example.com/cart");
	});

	it("gives a CSV a spreadsheet opens without running it", () => {
		const csv = addressesCsv([address("/a,b", 404, { linkedFrom: ["=1+1"], links: 1 })]);
		expect(csv.split("\r\n")[1]).toBe(`404,"/a,b",No page here,'=1+1,1,`);
		const titles = ["+1", "-1", "@a", "\tb", 'say "hi"', "a\nb"];
		const rows = metaCsv(titles.map((title) => ({ ...page("/p"), title })));
		for (const cell of ["'+1", "'-1", "'@a", "'\tb", '"say ""hi"""', '"a\nb"'])
			expect(rows).toContain(`/p,${cell},,`);
		expect(addressesCsv([address("/old", 404, { old: true })])).toMatch(/,yes$/);
	});
});

describe("the Meta screen", () => {
	const bad = page("/bad", problem("title", "warn", "On 2 pages"), problem("description", "fail"));
	const hidden = page("/hidden", problem("robots", "warn", "noindex"));

	it("filters by what is wrong", () => {
		const paths = (group: Parameters<typeof inMetaGroup>[1]) =>
			[page("/ok"), bad, hidden].filter((p) => inMetaGroup(p, group)).map((p) => p.path);
		expect(paths("all")).toHaveLength(3);
		expect(paths("fix")).toEqual(["/bad", "/hidden"]);
		expect(paths("noindex")).toEqual(["/hidden"]);
		expect(paths("title")).toEqual(["/bad"]);
		expect(paths("image")).toEqual([]);
	});

	it("puts the page with the worst problems first", () => {
		const warned = page("/a", problem("title", "warn"), problem("image", "warn"));
		const missing = page("/z", problem("image", "fail"));
		expect(sortMeta([page("/ok"), warned, missing]).map((p) => p.path)).toEqual([
			"/z",
			"/a",
			"/ok",
		]);
	});

	it("asks the agent only for what is wrong", () => {
		const text = metaRequest(bad);
		expect(text).toContain("/bad");
		expect(text).toContain("a title of up to 60");
		expect(text).toContain("a description");
		expect(text).not.toContain("share image");
	});

	it("gives each tag a column in the CSV", () => {
		expect(metaCsv([bad]).split("\r\n")[1]).toBe("/bad,Coffee,,On 2 pages,Missing,OK,OK,OK");
	});

	it("sees one wrong setting behind canonicals on another host, and not one odd page", () => {
		const to = (path: string, url: string) =>
			page(path, problem("canonical", "fail", `Points to ${url}`));
		const audit = (pages: CheckedMeta[]) =>
			({ origin: "https://www.example.com", pages }) as SiteAudit;
		const other = "https://main--site--acme.aem.live";
		expect(wrongCanonicalHost(audit([to("/a", `${other}/a`), to("/b", `${other}/b`)]))).toBe(
			"main--site--acme.aem.live",
		);
		expect(wrongCanonicalHost(audit([to("/a", `${other}/a`), page("/b"), page("/c")]))).toBeNull();
		expect(wrongCanonicalHost(audit([to("/a", `${other}/a`)]))).toBeNull();
		const same = ["/a", "/b"].map((p) => to(p, "https://www.example.com/"));
		expect(wrongCanonicalHost(audit(same))).toBeNull();
	});
});
