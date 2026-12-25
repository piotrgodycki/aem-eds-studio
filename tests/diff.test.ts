import { describe, expect, it } from "vitest";
import { diffByFile } from "../src/web/diff.js";

describe("diffByFile", () => {
	it("splits a diff into its files, without git's headers", () => {
		const diff = [
			"diff --git a/a.css b/a.css",
			"--- a/a.css",
			"+++ b/a.css",
			"@@ -1,2 +1,2 @@ body {",
			" same",
			"-- a list item",
			"+new",
			"\\ No newline at end of file",
			"diff --git a/i.png b/i.png",
			"Binary files /dev/null and b/i.png differ",
		].join("\n");
		expect(diffByFile(diff)).toEqual([
			[
				{ kind: "hunk", text: "@@ -1,2 +1,2 @@" },
				{ kind: "same", text: " same" },
				{ kind: "del", text: "-- a list item" },
				{ kind: "add", text: "+new" },
			],
			[],
		]);
	});
});
