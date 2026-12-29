import { expect, it } from "vitest";
import { log, recentLog } from "../src/server/log.js";

it("masks Figma's tokens, a personal one and both of a sign-in", () => {
	for (const kind of ["figd", "figu", "figur"]) {
		log.info(`got ${kind}_${"a".repeat(30)}`);
		expect(recentLog("info").at(-1)?.message).toMatch(/masked/);
		expect(recentLog("info").at(-1)?.message).not.toContain("aaaa");
	}
});
