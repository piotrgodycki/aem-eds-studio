import { describe, expect, it } from "vitest";
import { pathFromTitle, publishBody, publishTitle } from "../src/server/publish-request.js";

describe("a publish request", () => {
	it("reads the page back from its title", () => {
		expect(pathFromTitle(publishTitle("/en/products"))).toBe("/en/products");
		expect(pathFromTitle("Publish the products page")).toBeNull();
	});

	it("tells the developer the page, its preview, the change and who asked", () => {
		const body = publishBody({
			path: "/products",
			preview: "https://main--site--acme.aem.page/products",
			change: "A shorter\\ntitle",
			by: "anna",
		});
		expect(body).toContain("`/products`");
		expect(body).toContain("**Preview:** https://main--site--acme.aem.page/products");
		expect(body).toContain("**Asked by:** @anna");
		expect(body).not.toContain("**Asked by:** @null");
	});
});
