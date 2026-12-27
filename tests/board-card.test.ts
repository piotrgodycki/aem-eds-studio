import { describe, expect, it } from "vitest";
import { waitsOn } from "../src/web/boardCard.js";

describe("waitsOn", () => {
	it("names the reviewer of a pull request in review", () => {
		expect(waitsOn({ column: "review", next: ["tomek", "anna"] })).toBe("Reviewer: tomek, anna");
		expect(waitsOn({ column: "review", next: [] })).toBe("No reviewer yet");
	});
	it("says when an open issue is free to take", () => {
		expect(waitsOn({ column: "prepared", next: [] })).toBe("Unassigned");
		expect(waitsOn({ column: "prepared", next: ["ola"] })).toBe("Assigned to ola");
	});
	it("names the assignee in the other columns, and nothing without one", () => {
		expect(waitsOn({ column: "qa", next: ["anna"] })).toBe("Assigned to anna");
		expect(waitsOn({ column: "release", next: [] })).toBeNull();
	});
	it("says nothing once the work is done", () => {
		expect(waitsOn({ column: "done", next: ["anna"] })).toBeNull();
	});
});
