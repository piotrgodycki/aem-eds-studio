import {
	existsSync,
	linkSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readJson, writeJson } from "../src/server/json-file.js";

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(path.join(os.tmpdir(), "studio-json-"));
	vi.stubEnv("AEM_EDS_STUDIO_HOME", dir);
});
afterEach(() => {
	vi.unstubAllEnvs();
	rmSync(dir, { recursive: true, force: true });
});

const setAside = () => readdirSync(dir).filter((f) => f.includes(".unreadable-"));

describe("readJson", () => {
	it("answers the empty value when there is no file", async () => {
		expect(await readJson(path.join(dir, "none.json"), { a: 1 })).toEqual({ a: 1 });
	});

	it("reads what writeJson wrote", async () => {
		const file = path.join(dir, "deep", "er", "notes.json");
		await writeJson(file, { hero: ["one", "two"] });
		expect(await readJson(file, {})).toEqual({ hero: ["one", "two"] });
	});

	it("moves a file it can't read aside, so the next save doesn't write over it", async () => {
		const file = path.join(dir, "chats.json");
		writeFileSync(file, '[{"title": "half a fi');
		expect(await readJson(file, [])).toEqual([]);
		expect(existsSync(file)).toBe(false);
		expect(setAside()).toHaveLength(1);
		const aside = path.join(dir, setAside()[0]);
		expect(readFileSync(aside, "utf-8")).toBe('[{"title": "half a fi');

		await writeJson(file, [{ title: "new" }]);
		expect(readFileSync(aside, "utf-8")).toBe('[{"title": "half a fi');
		expect(await readJson(file, [])).toEqual([{ title: "new" }]);
	});

	it("keeps each unreadable file, not only the last", async () => {
		const file = path.join(dir, "chats.json");
		writeFileSync(file, "{one");
		await readJson(file, []);
		await new Promise((done) => setTimeout(done, 5));
		writeFileSync(file, "{two");
		await readJson(file, []);
		expect(setAside()).toHaveLength(2);
	});

	it.each([
		["null", []],
		["{}", []],
		["[]", {}],
		['"text"', {}],
	])("treats %s as unreadable where %j is expected", async (text, empty) => {
		const file = path.join(dir, "jobs.json");
		writeFileSync(file, text);
		expect(await readJson(file, empty)).toEqual(empty);
		expect(setAside()).toHaveLength(1);
	});

	it("leaves a good file alone", async () => {
		const file = path.join(dir, "notes.json");
		writeFileSync(file, '{"a":1}');
		expect(await readJson(file, {})).toEqual({ a: 1 });
		expect(readdirSync(dir).filter((f) => f !== "logs")).toEqual(["notes.json"]);
	});
});

describe("writeJson", () => {
	it("leaves only the file behind", async () => {
		const file = path.join(dir, "settings.json");
		await writeJson(file, { a: 1 });
		await writeJson(file, { a: 2 });
		expect(readdirSync(dir).filter((f) => f !== "logs")).toEqual(["settings.json"]);
		expect(readFileSync(file, "utf-8")).toBe('{\n  "a": 2\n}\n');
	});

	it.skipIf(process.platform === "win32")("keeps a protected file to its owner", async () => {
		const file = path.join(dir, "devices.json");
		await writeJson(file, [], { mode: 0o600 });
		expect(statSync(file).mode & 0o777).toBe(0o600);
	});

	it("replaces the file, never writes into it", async () => {
		const file = path.join(dir, "settings.json");
		await writeJson(file, { a: 1 });
		linkSync(file, path.join(dir, "before"));
		await writeJson(file, { a: 2 });
		expect(JSON.parse(readFileSync(path.join(dir, "before"), "utf-8"))).toEqual({ a: 1 });
	});

	it.skipIf(process.platform === "win32")("narrows a file that was open to others", async () => {
		const file = path.join(dir, "devices.json");
		writeFileSync(file, "[]", { mode: 0o644 });
		await writeJson(file, [], { mode: 0o600 });
		expect(statSync(file).mode & 0o777).toBe(0o600);
	});

	it("writes one line when asked", async () => {
		const file = path.join(dir, "jobs.json");
		await writeJson(file, { next: 2, jobs: [] }, { compact: true });
		expect(readFileSync(file, "utf-8")).toBe('{"next":2,"jobs":[]}');
	});
});
