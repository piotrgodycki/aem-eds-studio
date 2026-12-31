import { describe, expect, it } from "vitest";
import { ROLE_CHAT } from "../src/web/chatRoles.js";
import { href, parseRoute } from "../src/web/router.js";
import { HOME_LEAD, SECTION_GROUPS, SECTIONS } from "../src/web/sections.js";
import { ROLES } from "../src/web/workRole.js";

describe("roles", () => {
	it("opens a project on its chat, with the role's Home next to it", () => {
		expect(parseRoute(href.project("abc"))).toEqual({ page: "project", id: "abc", tab: "chat" });
		expect(parseRoute(href.home("abc"))).toEqual({ page: "project", id: "abc", tab: "home" });
	});

	it("says what Home holds for every role", () => {
		for (const [role] of ROLES) expect(HOME_LEAD[role]).toMatch(/\.$/);
	});

	it("shapes the chat's welcome for each role, every starter leading somewhere", () => {
		for (const [role] of ROLES) {
			const chat = ROLE_CHAT[role];
			expect(chat.heading("site")).toContain("site");
			expect(chat.starters).toHaveLength(4);
			for (const s of chat.starters)
				expect(
					"text" in s || "blocks" in s || ("tab" in s && SECTIONS.some((x) => x.tab === s.tab)),
				).toBe(true);
		}
	});
});

describe("the project's screens", () => {
	it("starts with the chat and Home, then Work, Site, Checks and Studio", () => {
		expect(SECTION_GROUPS.map((g) => g.label)).toEqual([
			undefined,
			"Work",
			"Site",
			"Checks",
			"Studio",
		]);
		expect(SECTIONS.slice(0, 2).map((s) => s.tab)).toEqual(["chat", "home"]);
	});

	it("routes to every screen, each listed once", () => {
		expect(new Set(SECTIONS.map((s) => s.tab)).size).toBe(SECTIONS.length);
		for (const s of SECTIONS)
			expect(parseRoute(s.link("abc"))).toEqual({ page: "project", id: "abc", tab: s.tab });
	});

	it("says what every screen is for, the chat and Home apart", () => {
		for (const s of SECTIONS.filter((x) => x.tab !== "chat" && x.tab !== "home"))
			expect(s.lead.length).toBeGreaterThan(20);
	});
});
