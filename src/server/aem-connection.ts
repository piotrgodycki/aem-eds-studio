import { execFile } from "node:child_process";
import { homedir } from "node:os";
import {
	type AuthState,
	authState,
	cancelAuth,
	type LoginCommand,
	startAuth,
} from "./agent-auth.js";

/**
 * The person's own sign-in to AEM. Adobe's AEM server accepts known agents only,
 * so Claude Code connects to it and keeps the login; the studio adds the
 * connection and starts Adobe's sign-in page. AEM applies that person's rights.
 */
const SERVER = {
	/** Its own name, so a connection the person added themselves is left alone. */
	name: "aem-eds-studio",
	url: "https://mcp.adobeaemcloud.com/adobe/mcp/aem",
};
const CHECK_TIMEOUT_MS = 30_000;

export interface AemConnection {
	/** `unavailable`: the sign-in can't run on this computer, `reason` says why. */
	status: "unavailable" | "signed-out" | "waiting" | "signed-in";
	reason?: string;
	/** Adobe's sign-in page, for when the browser didn't open it. */
	url?: string;
	error?: string;
}

/** Claude Code, run in the home folder so a project's own connections don't count. */
function claude(args: string[]): Promise<{ ok: boolean; missing: boolean; output: string }> {
	return new Promise((resolve) => {
		execFile(
			"claude",
			["mcp", ...args],
			{ cwd: homedir(), timeout: CHECK_TIMEOUT_MS },
			(err, stdout, stderr) =>
				resolve({
					ok: !err,
					missing: (err as NodeJS.ErrnoException | null)?.code === "ENOENT",
					output: `${stdout}${stderr}`,
				}),
		);
	});
}

/**
 * `claude mcp login` wants a terminal, so it runs in the one `script` makes.
 * Its input is /dev/null: on macOS `script` refuses the socket Node would pass.
 */
function loginCommand(platform: NodeJS.Platform): LoginCommand {
	const login = ["claude", "mcp", "login", SERVER.name];
	return {
		name: "AEM",
		command: "script",
		args:
			platform === "darwin"
				? ["-q", "/dev/null", ...login]
				: ["-qec", login.join(" "), "/dev/null"],
		noInput: true,
	};
}

const signInView = (s: AuthState): AemConnection => ({
	status: s.status === "waiting" ? "waiting" : "signed-out",
	url: s.url,
	error: s.error,
});

export async function aemConnection(platform = process.platform): Promise<AemConnection> {
	if (platform === "win32")
		return { status: "unavailable", reason: "Signing in to AEM works on macOS for now." };
	const signIn = authState("aem");
	if (signIn.status === "waiting") return signInView(signIn);
	const server = await claude(["get", SERVER.name]);
	if (server.missing)
		return { status: "unavailable", reason: "Needs Claude Code on this computer. See Setup." };
	if (server.ok && /Status:.*\bConnected\b/.test(server.output)) return { status: "signed-in" };
	return signInView(signIn);
}

/** Adds the connection when it isn't there yet and opens Adobe's sign-in page. */
export async function connectAem(platform = process.platform): Promise<AemConnection> {
	const now = await aemConnection(platform);
	if (now.status !== "signed-out") return now;
	if (!(await claude(["get", SERVER.name])).ok) {
		const added = await claude([
			"add",
			"--scope",
			"user",
			"--transport",
			"http",
			SERVER.name,
			SERVER.url,
		]);
		if (!added.ok) return { status: "signed-out", error: added.output.trim() };
	}
	return signInView(startAuth("aem", { aem: loginCommand(platform) }));
}

/** Stops a sign-in that waits, or forgets the login on this computer. */
export async function disconnectAem(): Promise<AemConnection> {
	const waiting = authState("aem").status === "waiting";
	cancelAuth("aem");
	if (!waiting) await claude(["logout", SERVER.name]);
	return aemConnection();
}
