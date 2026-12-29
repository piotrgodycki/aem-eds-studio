import { describe, expect, it } from "vitest";
import { href, parseRoute } from "../src/web/router.js";

describe("the Blocks screen's routes", () => {
	it("opens the list", () => {
		expect(parseRoute(href.blocks("site"))).toEqual({ page: "project", id: "site", tab: "blocks" });
	});
	it("opens a block, and a file of it on the Code screen", () => {
		expect(parseRoute(href.block("site", "hero"))).toMatchObject({ tab: "blocks", block: "hero" });
		expect(parseRoute(href.code("site", "blocks/hero/hero.js"))).toEqual({
			page: "project",
			id: "site",
			tab: "code",
			file: "blocks/hero/hero.js",
		});
	});
	it("opens a file on the Code screen at a line", () => {
		expect(href.code("site", "scripts/scripts.js", 30)).toBe(
			"#/p/site/code/scripts%2Fscripts.js/30",
		);
		expect(parseRoute(href.code("site", "scripts/scripts.js", 30))).toMatchObject({
			tab: "code",
			file: "scripts/scripts.js",
			line: 30,
		});
		expect(parseRoute("#/p/site/code/scripts%2Fscripts.js/x")).not.toHaveProperty("line");
	});
	it("opens the list with the New block form", () => {
		expect(parseRoute(href.newBlock("site"))).toEqual({
			page: "project",
			id: "site",
			tab: "blocks",
			newBlock: true,
		});
	});
});

describe("the Sites screen's route", () => {
	it("opens the site's pages", () => {
		expect(parseRoute(href.sites("site"))).toEqual({ page: "project", id: "site", tab: "sites" });
	});
});

describe("the Work board's routes", () => {
	it("opens a card's details by its kind and number", () => {
		expect(parseRoute(href.boardCard("site", { kind: "pr", number: 57 }))).toEqual({
			page: "project",
			id: "site",
			tab: "board",
			card: "pr-57",
		});
		expect(parseRoute(href.boardCard("site", { kind: "issue", number: 61 }))).toMatchObject({
			card: "issue-61",
		});
	});
	it("opens the board for anything else after it", () => {
		expect(parseRoute("#/p/site/board/whatever")).toEqual({
			page: "project",
			id: "site",
			tab: "board",
		});
	});
});

describe("Analytics and Setup", () => {
	it("are two screens", () => {
		expect(parseRoute(href.analytics("site"))).toMatchObject({ tab: "analytics" });
		expect(parseRoute(href.setup("site"))).toMatchObject({ tab: "setup" });
	});
	it("opens Analytics from the address the one screen had", () => {
		expect(parseRoute("#/p/site/overview")).toEqual({
			page: "project",
			id: "site",
			tab: "analytics",
		});
	});
});
