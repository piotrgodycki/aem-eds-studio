import { describe, expect, it } from "vitest";
import type { MigrationComponent, MigrationScan } from "../src/web/api.js";
import { chatRequest, estimate, estimateText, inUse } from "../src/web/migrationEstimate.js";

const component = (name: string, kind: MigrationComponent["kind"], uses: number) => ({
	resourceType: `site/components/${name}`,
	name,
	title: name[0].toUpperCase() + name.slice(1),
	path: `ui.apps/jcr_root/apps/site/components/${name}`,
	uses,
	pages: uses,
	kind,
	becomes: name,
	...(kind === "decision" ? { why: "Loads third party scripts." } : {}),
});

const scan: MigrationScan = {
	platform: "6.5",
	components: [
		component("byline", "agent", 7),
		component("list", "agent", 1),
		component("tabs", "standard", 3),
		component("title", "none", 20),
		component("sharing", "decision", 4),
		component("unused", "agent", 0),
	],
	pages: 12,
	fragments: 2,
	templates: { editable: 1, static: 2 },
	policies: 4,
	styles: 5,
	stylesheets: 6,
	redirects: 7,
	backend: { slingModels: 1, servlets: 0, osgiConfigs: 2 },
};
const hours = { agent: 6, standard: 2 };

describe("the migration estimate", () => {
	it("counts only the components the content uses", () => {
		expect(inUse(scan).agent.map((c) => c.name)).toEqual(["byline", "list"]);
	});

	it("counts a component that one in use includes", () => {
		const cart = { ...component("cart", "agent", 0), includedBy: "header" };
		const withCart = { ...scan, components: [...scan.components, cart] };
		expect(inUse(withCart).agent.map((c) => c.name)).toContain("cart");
		expect(estimateText("acme-aem", withCart, hours)).toContain("included by header");
	});

	it("is the hours of the two kinds that take work", () => {
		expect(estimate(scan, hours)).toBe(2 * 6 + 1 * 2);
		expect(estimate(scan, { agent: 0.5, standard: 0 })).toBe(1);
	});

	it("reads as plain text, with what it leaves out", () => {
		const text = estimateText("acme-aem", scan, hours);
		expect(text).toContain("Migration of acme-aem (AEM 6.5) to Edge Delivery");
		expect(text).toContain("The agent ports it: 2 x 6 h = 12 h");
		expect(text).toContain("- Byline (7 on 7 pages)");
		expect(text).toContain("- List (1 on 1 page)");
		expect(text).toContain("- Sharing (4 on 4 pages): Loads third party scripts.");
		expect(text).toContain("Components: 14 h");
		expect(text).toContain("Not in this estimate: 12 pages of content, 3 templates");
		expect(text).not.toContain("Unused");
	});
});

describe("the chat request for a component", () => {
	it("asks to migrate one the agent ports", () => {
		expect(chatRequest("acme-aem", scan.components[0])).toBe(
			"Migrate the AEM component Byline (ui.apps/jcr_root/apps/site/components/byline in acme-aem) to a block named byline. Read its HTL, dialog and Sling Model first. ",
		);
	});

	it("asks for the options of one that needs a decision", () => {
		expect(chatRequest("acme-aem", scan.components[4])).toContain(
			"has no direct match on Edge Delivery. Loads third party scripts. It is used 4 on 4 pages.",
		);
	});
});
