import { describe, expect, it } from "vitest";
import { formatDuration, parseDuration, progress, timeLine } from "../src/web/duration.js";

const time = (estimate: number | null, ...spent: number[]) => ({
	estimate,
	suggested: null,
	entries: spent.map((minutes) => ({ by: "ola", at: "2026-01-02T00:00:00Z", minutes, note: "" })),
});

describe("parseDuration", () => {
	it("reads hours and minutes as people type them", () => {
		expect(parseDuration("1h 30m")).toBe(90);
		expect(parseDuration("1h30m")).toBe(90);
		expect(parseDuration("45m")).toBe(45);
		expect(parseDuration("45 min")).toBe(45);
		expect(parseDuration("8h")).toBe(480);
		expect(parseDuration("1.5h")).toBe(90);
		expect(parseDuration("1,5 h")).toBe(90);
	});
	it("takes a bare number as hours", () => {
		expect(parseDuration("2")).toBe(120);
		expect(parseDuration("0.5")).toBe(30);
	});
	it("refuses what isn't a time", () => {
		for (const text of ["", "  ", "soon", "h", "0", "0m", "-2h", "2 days"])
			expect(parseDuration(text)).toBeNull();
	});
});

describe("formatDuration", () => {
	it("writes hours and minutes, leaving out the empty part", () => {
		expect(formatDuration(330)).toBe("5h 30m");
		expect(formatDuration(480)).toBe("8h");
		expect(formatDuration(45)).toBe("45m");
		expect(formatDuration(0)).toBe("0m");
	});
});

describe("a card's time in a few words", () => {
	it("shows the logged time against the estimate", () => {
		expect(timeLine(time(480, 180, 150))).toBe("5h 30m / 8h");
	});
	it("shows only what there is", () => {
		expect(timeLine(time(480))).toBe("est. 8h");
		expect(timeLine(time(null, 120))).toBe("2h logged");
		expect(timeLine(time(null))).toBeNull();
	});
	it("fills the bar up to the estimate and says when the work went over", () => {
		expect(progress(time(480, 240))).toEqual({ percent: 50, over: false });
		expect(progress(time(60, 90))).toEqual({ percent: 100, over: true });
		expect(progress(time(null, 90))).toBeNull();
	});
});
