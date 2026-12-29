import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { log, recentLog } from "../src/server/log.js";

// The log is written to the studio's home, and a test's lines don't belong in the real one.
let home: string;
beforeEach(() => {
	home = mkdtempSync(path.join(os.tmpdir(), "studio-log-"));
	vi.stubEnv("AEM_EDS_STUDIO_HOME", home);
});
afterEach(() => {
	vi.unstubAllEnvs();
	rmSync(home, { recursive: true, force: true });
});

it("masks Figma's tokens, a personal one and both of a sign-in", () => {
	for (const kind of ["figd", "figu", "figur"]) {
		log.info(`got ${kind}_${"a".repeat(30)}`);
		expect(recentLog("info").at(-1)?.message).toMatch(/masked/);
		expect(recentLog("info").at(-1)?.message).not.toContain("aaaa");
	}
});
