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
	it("opens the list with the New block form", () => {
		expect(parseRoute(href.newBlock("site"))).toEqual({
			page: "project",
			id: "site",
			tab: "blocks",
			newBlock: true,
		});
	});
});
