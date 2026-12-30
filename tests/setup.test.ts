import { describe, expect, it } from "vitest";
import { type AgentInfo, agentCheck, figmaCheckFor, githubCheckFor } from "../src/server/setup.js";

const claude: AgentInfo = {
	type: "claude",
	name: "Claude Code",
	installed: true,
	ready: false,
	confined: true,
	install: "npm install -g @anthropic-ai/claude-code",
};
const codex: AgentInfo = { ...claude, type: "codex", name: "Codex", confined: false };

describe("agent check", () => {
	it("is fine when an agent that stays in the project is signed in", () => {
		const check = agentCheck([
			{ ...claude, ready: true },
			{ ...codex, ready: true },
		]);
		expect(check).toMatchObject({ ok: true, detail: "Claude Code is signed in." });
	});

	it("fails when the signed-in agent can't be kept inside the project", () => {
		const check = agentCheck([claude, { ...codex, ready: true }]);
		expect(check).toMatchObject({ ok: false });
		expect(check.fix).toBeUndefined();
		expect(check.detail).toMatch(/Codex can't be kept inside the project/);
		const old = agentCheck([{ ...claude, ready: true, confined: false }]);
		expect(old.detail).toMatch(/too old to be kept inside the project/);
		expect(old.fix).toEqual({ kind: "command", command: "claude update" });
	});

	it("offers sign-in for an installed agent that is signed out", () => {
		expect(agentCheck([claude]).fix).toEqual({ kind: "signin", agent: "claude" });
	});

	it("offers the install command when no agent is installed", () => {
		expect(agentCheck([{ ...claude, installed: false }]).fix).toEqual({
			kind: "command",
			command: claude.install,
		});
	});

	it("fails without a fix when the agents can't be listed", () => {
		const check = agentCheck(null);
		expect(check.ok).toBe(false);
		expect(check.fix).toBeUndefined();
	});
});

describe("GitHub check", () => {
	it("offers Connect GitHub, else a token in Settings, else GITHUB_TOKEN (browser)", () => {
		expect(githubCheckFor({ connected: false, canSignIn: true }).fix).toEqual({ kind: "github" });
		const desktop = githubCheckFor({ connected: false, canSignIn: false, canSaveToken: true });
		expect(desktop.detail).toMatch(/Paste a token in Settings/);
		const browser = githubCheckFor({ connected: false, canSignIn: false, canSaveToken: false });
		expect(browser.detail).toMatch(/GITHUB_TOKEN/);
		expect(githubCheckFor({ connected: true, login: "ana", canSignIn: false })).toMatchObject({
			ok: true,
			detail: "Connected as ana.",
		});
	});
});

describe("Figma check", () => {
	it("offers Connect Figma only where the access can be kept", () => {
		expect(figmaCheckFor(true, true)).toMatchObject({ ok: true });
		expect(figmaCheckFor(true, false)).toMatchObject({ ok: true }); // FIGMA_TOKEN
		expect(figmaCheckFor(true, true).fix).toBeUndefined();
		expect(figmaCheckFor(false, true)).toMatchObject({ ok: false, fix: { kind: "figma" } });
		expect(figmaCheckFor(false, true).detail).toMatch(/through MCP or from an export/);
		const browser = figmaCheckFor(false, false);
		expect(browser.fix).toBeUndefined();
		expect(browser.detail).toMatch(/FIGMA_TOKEN/);
	});
});
