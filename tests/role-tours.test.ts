import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { FIRST_STEPS } from "../src/web/firstSteps.js";
import { ROLE_TOURS } from "../src/web/roleTours.js";
import { SECTIONS } from "../src/web/sections.js";
import { ROLES } from "../src/web/workRole.js";

const web = path.join(import.meta.dirname, "../src/web");
const source = readdirSync(web)
	.filter((f) => f.endsWith(".tsx"))
	.map((f) => readFileSync(path.join(web, f), "utf-8"))
	.join("\n");

describe("the roles' tours", () => {
	it("gives every role a short tour", () => {
		for (const [role] of ROLES) {
			expect(ROLE_TOURS[role].length).toBeGreaterThanOrEqual(3);
			expect(ROLE_TOURS[role].length).toBeLessThanOrEqual(5);
		}
	});

	it("points every note at a part that is on the screen", () => {
		for (const [role] of ROLES)
			for (const step of ROLE_TOURS[role]) {
				const tab = /^nav-(.+)$/.exec(step.target)?.[1];
				const found = tab
					? SECTIONS.some((s) => s.tab === tab)
					: source.includes(`data-tour="${step.target}"`);
				expect(found, `${role}: ${step.target}`).toBe(true);
			}
	});
});

describe("getting started", () => {
	it("gives every role three first steps, each leading somewhere", () => {
		for (const [role] of ROLES) {
			expect(FIRST_STEPS[role]).toHaveLength(3);
			for (const step of FIRST_STEPS[role]) expect(step.link("abc")).toMatch(/^#\/p\/abc/);
		}
	});

	it("ticks every step somewhere in the studio", () => {
		for (const [role] of ROLES)
			for (const step of FIRST_STEPS[role])
				expect(source, `${role}: ${step.id}`).toContain(`markStep("${step.id}")`);
	});
});
