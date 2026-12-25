import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aemConnections, connectAem, disconnectAem } from "../src/server/aem-connection.js";
import { cancelAuth } from "../src/server/agent-auth.js";

const bin = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures", "bin");
const signIn = async (agent: string) => (await aemConnections()).find((c) => c.agent === agent);

// Claude Code's sign-in runs in the terminal `script` makes, which Windows doesn't have.
describe.skipIf(process.platform === "win32")("the AEM sign-in", () => {
	let dir: string;
	beforeEach(async () => {
		dir = await mkdtemp(path.join(tmpdir(), "aem-"));
		vi.stubEnv("PATH", `${bin}${path.delimiter}${process.env.PATH}`);
		vi.stubEnv("FAKE_AGENTS", dir);
	});
	afterEach(async () => {
		cancelAuth("aem-claude");
		cancelAuth("aem-codex");
		vi.unstubAllEnvs();
		await rm(dir, { recursive: true, force: true });
	});

	it.each(["claude", "codex"])("signs %s in and out, each on its own", async (agent) => {
		expect((await signIn(agent))?.status).toBe("signed-out");
		await connectAem(agent);
		await vi.waitFor(async () =>
			expect(await signIn(agent)).toMatchObject({
				status: "waiting",
				url: "https://ims.example.com/authorize?a=1",
			}),
		);
		await vi.waitFor(async () => expect((await signIn(agent))?.status).toBe("signed-in"), 5000);
		const other = agent === "claude" ? "codex" : "claude";
		expect((await signIn(other))?.status).toBe("signed-out");
		await disconnectAem(agent);
		expect((await signIn(agent))?.status).toBe("signed-out");
		// The connection stays, so signing in again is the login alone.
		await connectAem(agent);
		await vi.waitFor(async () => expect((await signIn(agent))?.status).toBe("signed-in"), 5000);
	});

	it("cancels a sign-in that waits", async () => {
		await connectAem("claude");
		await disconnectAem("claude");
		expect((await signIn("claude"))?.status).toBe("signed-out");
	});

	it("lists no agent when none can sign in, and knows only its own", async () => {
		expect(await aemConnections("win32")).toEqual([]);
		vi.stubEnv("PATH", dir);
		expect(await aemConnections()).toEqual([]);
		await expect(connectAem("ollama")).rejects.toThrow("Unknown agent.");
	});
});
