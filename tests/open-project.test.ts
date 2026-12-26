import { expect, it } from "vitest";
import { isElsewhere } from "../src/web/openProject.js";

it("hides a job's name only while another project is open", () => {
	const job = { projectId: "a" };
	expect(isElsewhere(job, "b")).toBe(true);
	expect(isElsewhere(job, "a")).toBe(false);
	expect(isElsewhere(job, undefined)).toBe(false);
});
