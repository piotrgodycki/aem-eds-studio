import { spawn } from "node:child_process";
import { once } from "node:events";
import { describe, expect, it } from "vitest";
import { endProcess, treeKill } from "../src/server/end-process.js";

/** A Node process that is ready once it prints, running `code` first. */
async function start(code: string) {
	const child = spawn(process.execPath, [
		"-e",
		`${code};console.log("ready");setInterval(() => {}, 1000)`,
	]);
	await once(child.stdout, "data");
	return child;
}

describe("ending a process", () => {
	it("ends the whole tree on Windows", () => {
		expect(treeKill(42, "C:\\Windows")).toEqual({
			file: "C:\\Windows\\System32\\taskkill.exe",
			args: ["/pid", "42", "/T", "/F"],
		});
	});

	it.skipIf(process.platform === "win32")("lets it clean up first", async () => {
		const child = await start('process.on("SIGTERM", () => process.exit(7))');
		endProcess(child);
		expect(await once(child, "exit")).toEqual([7, null]);
	});

	it.skipIf(process.platform === "win32")("ends one that ignores the stop", async () => {
		const child = await start('process.on("SIGTERM", () => {})');
		endProcess(child, 100);
		expect(await once(child, "exit")).toEqual([null, "SIGKILL"]);
	});
});
