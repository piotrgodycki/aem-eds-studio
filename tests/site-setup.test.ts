import { describe, expect, it } from "vitest";
import { fontNames } from "../src/web/fontNames.js";

describe("the fonts on Site setup", () => {
	it("names each font once and counts the fallback faces", () => {
		expect(
			fontNames([
				"Roboto Mono",
				"roboto",
				"roboto-condensed",
				"roboto-condensed-fallback",
				"roboto-fallback",
			]),
		).toEqual({ shown: ["Roboto Mono", "Roboto", "Roboto Condensed"], fallbacks: 2 });
	});
	it("keeps one name for a font written two ways", () => {
		expect(fontNames(["Roboto Condensed", "roboto-condensed"]).shown).toEqual(["Roboto Condensed"]);
	});
});
