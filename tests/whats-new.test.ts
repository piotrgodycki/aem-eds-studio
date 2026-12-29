import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { writeJson } from "../src/server/json-file.js";
import { updateSettings } from "../src/server/settings.js";
import { studioVersion } from "../src/server/studio-version.js";
import { parseChangelog, releasesSince, whatsNew } from "../src/server/whats-new.js";

const changelog = `# Changelog

## [Unreleased]

### Added
- Not out yet (STUDIO-9)

## [0.4.10] - 2026-12-20

### Security
- A library is patched (STUDIO-8)

### Fixed
- Saving works again. Before, it failed: the file was gone (STUDIO-7, STUDIO-6)

### Added
- **CDN**, a new screen under Site: the rules, each with a link (STUDIO-5)
- A key, e.g. STUDIO-1, links to its issue. It opens in Jira (STUDIO-4)

## [0.4.9] - 2026-12-19

### Changed
- Shorter texts (STUDIO-3)

## [0.4.8] - 2026-12-18

### Added
- The first note (STUDIO-2)

[Unreleased]: https://example.com
`;
const all = parseChangelog(changelog);
const versions = (seen?: string, current = "0.4.10") =>
	releasesSince(all, current, seen).map((r) => r.version);

describe("the CHANGELOG as news", () => {
	it("reads the released versions, what is new first and security after the fixes", () => {
		expect(all.map((r) => r.version)).toEqual(["0.4.10", "0.4.9", "0.4.8"]);
		expect(all[0].groups.map((g) => g.name)).toEqual(["Added", "Fixed", "Security"]);
	});

	it("splits an entry into a title and its details, without the ticket keys", () => {
		const [added, fixed, security] = all[0].groups;
		expect(added.changes).toEqual([
			{ title: "CDN, a new screen under Site", details: "The rules, each with a link" },
			{ title: "A key, e.g. STUDIO-1, links to its issue", details: "It opens in Jira" },
		]);
		expect(fixed.changes).toEqual([
			{ title: "Saving works again", details: "Before, it failed: the file was gone" },
		]);
		expect(security.changes).toEqual([{ title: "A library is patched", details: "" }]);
	});

	it("tells every version since the one seen, and none newer than the running one", () => {
		expect(versions("0.4.8")).toEqual(["0.4.10", "0.4.9"]);
		expect(versions("0.4.9")).toEqual(["0.4.10"]);
		expect(versions("0.4.8", "0.4.9")).toEqual(["0.4.9"]);
		expect(versions("0.4.10")).toEqual([]);
	});

	it("tells only the running version when none was saved", () => {
		expect(versions()).toEqual(["0.4.10"]);
	});
});

describe("news after an update", () => {
	let home: string;
	beforeEach(async () => {
		home = await mkdtemp(path.join(os.tmpdir(), "studio-news-"));
		vi.stubEnv("AEM_EDS_STUDIO_HOME", home);
	});
	afterEach(async () => {
		vi.unstubAllEnvs();
		await rm(home, { recursive: true, force: true });
	});
	const told = async () => (await whatsNew()).releases.map((r) => r.version);

	it("has none on a first install, also once its setup guide is done", async () => {
		expect(await told()).toEqual([]);
		await updateSettings({ tutorialDone: true });
		expect(await told()).toEqual([]);
	});

	it("comes after an update from a version that saved none, until it is read", async () => {
		await writeJson(path.join(home, "settings.json"), { tutorialDone: true });
		const version = await studioVersion();
		expect(await told()).toEqual([version]);
		// Going through the setup guide again doesn't count as reading it.
		await updateSettings({ tutorialDone: true });
		expect(await told()).toEqual([version]);
		await updateSettings({ seenVersion: version });
		expect(await told()).toEqual([]);
	});

	it("keeps the version seen when the page sends something else", async () => {
		await updateSettings({ seenVersion: "0.4.8" });
		expect((await updateSettings({ seenVersion: "../x" })).seenVersion).toBe("0.4.8");
	});
});
