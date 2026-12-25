import { describe, expect, it } from "vitest";
import type { Draft } from "../src/web/api.js";
import { daysAgo, draftLine } from "../src/web/drafts.js";

const NOW = Date.parse("2026-12-25T12:00:00.000Z");
const draft = (dates: string[]): Draft =>
	({
		name: "hero",
		status: "open",
		versions: dates.map((createdAt, i) => ({ version: i + 1, createdAt, ok: true, files: [] })),
	}) as unknown as Draft;

describe("a draft in one line", () => {
	it("says the version, how long ago and that nothing was asked yet", () => {
		expect(draftLine(draft(["2026-11-06T12:00:00.000Z"]), NOW)).toBe(
			"v1 · 49 days ago · no changes asked yet",
		);
	});
	it("counts the changes after the first version, from the newest version's date", () => {
		const d = draft([
			"2026-12-01T12:00:00.000Z",
			"2026-12-20T12:00:00.000Z",
			"2026-12-24T12:00:00.000Z",
		]);
		expect(draftLine(d, NOW)).toBe("v3 · yesterday · 2 changes");
	});
	it("names today and yesterday", () => {
		expect(daysAgo("2026-12-25T09:00:00.000Z", NOW)).toBe("today");
		expect(daysAgo("2026-12-24T12:00:00.000Z", NOW)).toBe("yesterday");
	});
});
