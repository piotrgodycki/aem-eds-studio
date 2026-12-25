import { describe, expect, it } from "vitest";
import { href, parseRoute } from "../src/web/router.js";

describe("the Blocks screen's routes", () => {
	it("opens the list", () => {
		expect(parseRoute(href.blocks("site"))).toEqual({ page: "project", id: "site", tab: "blocks" });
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
