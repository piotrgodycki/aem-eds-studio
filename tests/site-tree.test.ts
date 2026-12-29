import { describe, expect, it } from "vitest";
import type { SitePage } from "../src/web/api.js";
import {
	foldersOf,
	homePage,
	pageName,
	pageUrl,
	siteTree,
	type TreeNode,
} from "../src/web/siteTree.js";

const page = (at: string, more: Partial<SitePage> = {}): SitePage => ({
	at,
	path: at,
	title: null,
	state: "live",
	modified: null,
	modifiedBy: null,
	published: null,
	editor: "",
	...more,
});
/** The tree as nested addresses, a folder that isn't a page in brackets. */
const shape = (nodes: TreeNode[]): unknown[] =>
	nodes.map((n) => {
		const name = n.page ? n.at : `(${n.at})`;
		return n.children.length ? [name, ...shape(n.children)] : name;
	});

describe("the site's tree", () => {
	it("puts each page under its folder, whichever comes first in the list", () => {
		const tree = siteTree([page("/en/blog/post"), page("/en"), page("/en/quiz"), page("/en/blog")]);
		expect(shape(tree)).toEqual([["/en", ["/en/blog", "/en/blog/post"], "/en/quiz"]]);
	});

	it("shows a folder that isn't a page, and counts only the pages in it", () => {
		const [blog] = siteTree([page("/blog/2026/a"), page("/blog/2026/b")]);
		expect(shape([blog])).toEqual([["(/blog)", ["(/blog/2026)", "/blog/2026/a", "/blog/2026/b"]]]);
		expect(blog.inside).toBe(2);
		expect(blog.children[0].inside).toBe(2);
	});

	it("keeps the list's order, with the site's own parts last", () => {
		const tree = siteTree([page("/nav"), page("/tea"), page("/footer"), page("/coffee")]);
		expect(shape(tree)).toEqual(["/tea", "/coffee", "/nav", "/footer"]);
	});

	it("knows the folders a page is in, and the home page of AEM and of DA", () => {
		expect(foldersOf("/en/blog/post")).toEqual(["/en", "/en/blog"]);
		expect(foldersOf("/quiz")).toEqual([]);
		expect(foldersOf("")).toEqual([]);
		const inAem = page("/en/home", { path: "/" });
		expect(homePage([page("/index"), inAem])).toBe(inAem);
		expect(homePage([page("/quiz"), page("/index")])?.at).toBe("/index");
		expect(homePage([page("/quiz")])).toBeUndefined();
	});

	it("names a page by its title, else by its address, and opens an index at its folder", () => {
		expect(pageName(page("/en/quiz", { title: "Coffee Quiz" }))).toBe("Coffee Quiz");
		expect(pageName(page("/en/quiz"))).toBe("quiz");
		expect(pageUrl("https://x.aem.page", "/index")).toBe("https://x.aem.page/");
		expect(pageUrl("https://x.aem.page", "/es/index")).toBe("https://x.aem.page/es/");
		expect(pageUrl("https://x.aem.page", "/site-index")).toBe("https://x.aem.page/site-index");
		expect(pageUrl("https://x.aem.page", "/indexes/tea")).toBe("https://x.aem.page/indexes/tea");
	});
});
