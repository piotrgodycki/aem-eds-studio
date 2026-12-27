import { expect, it } from "vitest";
import { daSite } from "../src/server/content-link.js";
import { newPage } from "../src/server/validate.js";
import { pageAddress } from "../src/web/pageAddress.js";

it("makes a page's address from a folder and a title", () => {
	expect(pageAddress("/campaigns/", "Summer sale: 40% off!")).toBe("/campaigns/summer-sale-40-off");
	expect(pageAddress("PL/Kampanie", "Łódź na żywo")).toBe("/pl/kampanie/lodz-na-zywo");
	expect(pageAddress("/", "About")).toBe("/about");
});

it("takes a new page only with an address of its own and a title", () => {
	expect(newPage({ path: "/a/b-c", title: " Hi \n there " })).toEqual({
		path: "/a/b-c",
		title: "Hi there",
		description: "",
	});
	for (const path of ["/", "/a/", "/A", "/a--b", "/../a", "a"])
		expect(() => newPage({ path, title: "Hi" })).toThrow();
	expect(() => newPage({ path: "/a", title: " " })).toThrow("title");
});

it("reads the DA site from the link to its editor", () => {
	const url = "https://da.live/edit#/acme/site/products";
	expect(daSite({ source: "da", url })).toEqual({ org: "acme", site: "site" });
	expect(daSite(null)).toBeNull();
	expect(daSite({ source: "ue", url })).toBeNull();
});
