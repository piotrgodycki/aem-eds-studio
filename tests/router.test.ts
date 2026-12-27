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

describe("Analytics and Site setup", () => {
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
