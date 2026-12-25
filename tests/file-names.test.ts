import { readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("source file names", () => {
	// macOS and Windows take Steps.tsx and steps.ts for the same module, so the app builds only on Linux.
	it("never differ only in case", () => {
		const modules = readdirSync("src", { recursive: true, encoding: "utf-8" })
			.filter((f) => /\.tsx?$/.test(f))
			.map((f) => path.join(path.dirname(f), path.parse(f).name).toLowerCase());
		expect(modules.filter((m, i) => modules.indexOf(m) !== i)).toEqual([]);
	});
});
