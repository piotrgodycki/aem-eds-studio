import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { agentEnv, fullPath, parseEnv } from "../src/desktop/env.js";
import { downloadUrl, isSignedBuild, updatesInPlace } from "../src/desktop/release.js";
import { resetEds, resolveEds } from "../src/server/eds.js";

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf-8"));
const fake = path.join(path.dirname(new URL(import.meta.url).pathname), "fixtures", "fake-eds.mjs");

describe("desktop app helpers", () => {
	afterEach(() => {
		Reflect.deleteProperty(process.versions, "electron");
		resetEds();
	});

	it("keeps the current PATH entries and adds no duplicates", () => {
		const sep = path.delimiter;
		const out = fullPath(["/a", "/b", "/a"].join(sep)).split(sep);
		expect(out).toContain("/a");
		expect(out).toContain("/b");
		expect(new Set(out).size).toBe(out.length);
	});

	it("runs a .js eds with this runtime, as Node inside Electron", async () => {
		process.env.EDS_BIN = fake;
		resetEds();
		expect((await resolveEds()).env).toEqual({});
		resetEds();
		Object.defineProperty(process.versions, "electron", { value: "38.0.0", configurable: true });
		const eds = await resolveEds();
		expect(eds.file).toBe(process.execPath);
		expect(eds.env).toEqual({ ELECTRON_RUN_AS_NODE: "1" });
	});
});

describe("the eds the app comes with", () => {
	it("is the edsx-kit it depends on, and it runs", async () => {
		const own = process.env.EDS_BIN;
		delete process.env.EDS_BIN;
		resetEds();
		try {
			const eds = await resolveEds();
			expect(eds.prefix[0]).toContain(path.join("node_modules", "edsx-kit", "dist", "bin"));
			const kit = path.resolve(eds.prefix[0] ?? "", "../../../package.json");
			expect(eds.version).toBe(JSON.parse(readFileSync(kit, "utf-8")).version);
		} finally {
			if (own) process.env.EDS_BIN = own;
			resetEds();
		}
	});
});

describe("app updates", () => {
	it("updates in place everywhere but on an unsigned Mac", () => {
		expect(updatesInPlace("win32", false)).toBe(true);
		expect(updatesInPlace("linux", false)).toBe(true);
		expect(updatesInPlace("darwin", false)).toBe(false);
		expect(updatesInPlace("darwin", true)).toBe(true);
	});
	it("reads the signed flag the Desktop workflow sets", () => {
		expect(isSignedBuild('{"name":"aem-eds-studio","studioSigned":true}')).toBe(true);
		expect(isSignedBuild('{"name":"aem-eds-studio"}')).toBe(false);
		expect(isSignedBuild("not json")).toBe(false);
	});
	it("links the installer for this machine from the latest release", () => {
		const base = "https://github.com/piotrgodycki/edsx-studio/releases/latest/download/";
		expect(downloadUrl("darwin", "arm64")).toBe(`${base}EDSX-Studio-mac-arm64.dmg`);
		expect(downloadUrl("darwin", "x64")).toBe(`${base}EDSX-Studio-mac-x64.dmg`);
		expect(downloadUrl("win32", "x64")).toBe(`${base}EDSX-Studio-win-x64.exe`);
	});
	it("links the file names the build gives the installers", () => {
		const name = (parts: Record<string, string>) =>
			pkg.build.artifactName.replace(/\$\{(\w+)\}/g, (_: string, part: string) => parts[part]);
		expect(path.basename(downloadUrl("darwin", "arm64"))).toBe(
			name({ os: "mac", arch: "arm64", ext: "dmg" }),
		);
		expect(path.basename(downloadUrl("win32", "x64"))).toBe(
			name({ os: "win", arch: "x64", ext: "exe" }),
		);
	});
	it("looks for updates in the repository the installers are linked from", () => {
		const { owner, repo } = [pkg.build.publish].flat()[0];
		expect(downloadUrl("darwin", "arm64")).toContain(
			`https://github.com/${owner}/${repo}/releases/`,
		);
		expect(pkg.repository.url).toContain(`/${owner}/${repo}.git`);
	});
	it("keeps the ids an installed app's data and updates depend on", () => {
		expect(pkg.name).toBe("aem-eds-studio");
		// Electron would name the data folder after it.
		expect(pkg.productName).toBeUndefined();
		expect(pkg.build.appId).toBe("com.piotrgodycki.aemedsstudio");
		const main = readFileSync(new URL("../src/desktop/main.ts", import.meta.url), "utf-8");
		expect(main).toContain('app.setName("AEM EDS Studio")');
	});
});

describe("the login shell's environment", () => {
	it("reads env between the markers and keeps only the agents' settings", () => {
		const out =
			"Welcome!\n__ENV__\nPATH=/opt/homebrew/bin:/usr/bin\nCLAUDE_CONFIG_DIR=/Users/p/.claude-work\nCODEX_HOME=/Users/p/.codex\nAWS_SECRET=nope\n__ENV__\nbye\n";
		const env = parseEnv(out);
		expect(env.PATH).toBe("/opt/homebrew/bin:/usr/bin");
		expect(agentEnv(env)).toEqual({
			CLAUDE_CONFIG_DIR: "/Users/p/.claude-work",
			CODEX_HOME: "/Users/p/.codex",
		});
		expect(parseEnv("no markers")).toEqual({});
	});
	it("puts the login shell's PATH first", () => {
		const out = fullPath("/usr/bin", "/opt/homebrew/bin:/usr/bin").split(path.delimiter);
		expect(out[0]).toBe("/opt/homebrew/bin");
		expect(out.filter((p) => p === "/usr/bin")).toHaveLength(1);
	});
});
