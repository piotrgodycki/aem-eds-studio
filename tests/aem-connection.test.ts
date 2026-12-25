import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aemConnection, connectAem, disconnectAem } from "../src/server/aem-connection.js";
import { cancelAuth } from "../src/server/agent-auth.js";

const bin = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures", "bin");

// The sign-in runs in the terminal `script` makes, which Windows doesn't have.
describe.skipIf(process.platform === "win32")("the AEM sign-in", () => {
	let dir: string;
	beforeEach(async () => {
		dir = await mkdtemp(path.join(tmpdir(), "aem-"));
		vi.stubEnv("PATH", `${bin}${path.delimiter}${process.env.PATH}`);
		vi.stubEnv("FAKE_CLAUDE", path.join(dir, "state"));
	});
	afterEach(async () => {
		cancelAuth("aem");
		vi.unstubAllEnvs();
		await rm(dir, { recursive: true, force: true });
	});

	it("adds the connection, signs in without a terminal of the person's, and signs out", async () => {
		expect((await aemConnection()).status).toBe("signed-out");
		expect((await connectAem()).status).toBe("waiting");
		await vi.waitFor(async () =>
			expect((await aemConnection()).url).toBe("https://ims.example.com/authorize?a=1"),
		);
		await vi.waitFor(async () => expect((await aemConnection()).status).toBe("signed-in"), 5000);
		expect((await disconnectAem()).status).toBe("signed-out");
	});

	it("cancels a sign-in that waits", async () => {
		await connectAem();
		expect(await disconnectAem()).toEqual({ status: "signed-out" });
	});

	it("says what is missing when it can't run", async () => {
		expect((await aemConnection("win32")).status).toBe("unavailable");
		vi.stubEnv("PATH", dir);
		expect((await aemConnection()).reason).toMatch(/Claude Code/);
	});
});
