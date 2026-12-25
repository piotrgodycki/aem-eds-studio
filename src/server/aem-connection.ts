import { execFile } from "node:child_process";
import { homedir } from "node:os";
import {
	type AuthState,
	authState,
	cancelAuth,
	type LoginCommand,
	startAuth,
} from "./agent-auth.js";
import { InputError } from "./validate.js";

/**
 * The person's own sign-in to AEM. Adobe's AEM server accepts known agents only,
 * so the person's agent connects to it and keeps the login; the studio adds the
 * connection and starts Adobe's sign-in page. AEM applies that person's rights.
 */
export const SERVER = {
	/** Its own name, so a connection the person added themselves is left alone. */
	name: "aem-eds-studio",
	url: "https://mcp.adobeaemcloud.com/adobe/mcp/aem",
};
const CHECK_TIMEOUT_MS = 30_000;

export interface AemConnection {
	agent: string;
	name: string;
	status: "signed-out" | "waiting" | "signed-in";
	/** Adobe's sign-in page, for when the browser didn't open it. */
	url?: string;
	error?: string;
}

interface Run {
	ok: boolean;
	missing: boolean;
	stdout: string;
	stderr: string;
}

interface AemAgent {
	name: string;
	command: string;
	/** Whether the connection is there, and signed in. Null: the agent isn't installed. */
	state: () => Promise<{ added: boolean; signedIn: boolean } | null>;
	/** Adds the connection. Codex signs in as it adds, so there it is the sign-in itself. */
	add: string[];
	addSignsIn?: boolean;
	login: LoginCommand;
}

/** Runs in the home folder, so a project's own connections don't count. */
function run(command: string, args: string[]): Promise<Run> {
	return new Promise((resolve) => {
		execFile(
			command,
			["mcp", ...args],
			{ cwd: homedir(), timeout: CHECK_TIMEOUT_MS },
			(err, stdout, stderr) =>
				resolve({
					ok: !err,
					missing: (err as NodeJS.ErrnoException | null)?.code === "ENOENT",
					stdout,
					stderr,
				}),
		);
	});
}

/**
 * `claude mcp login` wants a terminal, so it runs in the one `script` makes.
 * Its input is /dev/null: on macOS `script` refuses the socket Node would pass.
 */
function claudeLogin(): LoginCommand {
	const login = ["claude", "mcp", "login", SERVER.name];
	return {
		name: "Claude Code",
		command: "script",
		args:
			process.platform === "darwin"
				? ["-q", "/dev/null", ...login]
				: ["-qec", login.join(" "), "/dev/null"],
		noInput: true,
	};
}

const AGENTS: Record<string, AemAgent> = {
	claude: {
		name: "Claude Code",
		command: "claude",
		state: async () => {
			const r = await run("claude", ["get", SERVER.name]);
			if (r.missing) return null;
			return { added: r.ok, signedIn: r.ok && /Status:.*\bConnected\b/.test(r.stdout) };
		},
		add: ["add", "--scope", "user", "--transport", "http", SERVER.name, SERVER.url],
		login: claudeLogin(),
	},
	codex: {
		name: "Codex",
		command: "codex",
		state: async () => {
			const r = await run("codex", ["list", "--json"]);
			if (r.missing) return null;
			const servers = r.ok
				? (JSON.parse(r.stdout) as Array<{ name: string; auth_status: string }>)
				: [];
			const server = servers.find((s) => s.name === SERVER.name);
			return { added: !!server, signedIn: server?.auth_status === "o_auth" };
		},
		add: ["add", SERVER.name, "--url", SERVER.url],
		addSignsIn: true,
		login: {
			name: "Codex",
			command: "codex",
			args: ["mcp", "login", SERVER.name],
			noInput: true,
		},
	},
};

/** The sign-in's own entry, next to the agent's sign-in with its provider. */
const authId = (agent: string) => `aem-${agent}`;

function known(agent: string): AemAgent {
	if (!Object.hasOwn(AGENTS, agent)) throw new InputError("Unknown agent.");
	return AGENTS[agent];
}

const signInView = (agent: string, s: AuthState): AemConnection => ({
	agent,
	name: AGENTS[agent].name,
	status: s.status === "waiting" ? "waiting" : "signed-out",
	url: s.url,
	error: s.error,
});

async function connection(agent: string): Promise<AemConnection | null> {
	const signIn = authState(authId(agent));
	if (signIn.status === "waiting") return signInView(agent, signIn);
	const state = await AGENTS[agent].state();
	if (!state) return null;
	return state.signedIn
		? { agent, name: AGENTS[agent].name, status: "signed-in" }
		: signInView(agent, signIn);
}

/** The installed agents that can sign in to AEM. None on Windows, where the sign-in can't run yet. */
export async function aemConnections(platform = process.platform): Promise<AemConnection[]> {
	if (platform === "win32") return [];
	const all = await Promise.all(Object.keys(AGENTS).map(connection));
	return all.filter((c) => c !== null);
}

/** Adds the connection when it isn't there yet and opens Adobe's sign-in page. */
export async function connectAem(agent: string): Promise<AemConnection[]> {
	const a = known(agent);
	const state = await a.state();
	if (state && !state.signedIn) {
		let login = a.login;
		if (!state.added && a.addSignsIn) login = { ...a.login, args: ["mcp", ...a.add] };
		else if (!state.added) {
			const added = await run(a.command, a.add);
			if (!added.ok) throw new Error(added.stderr.trim() || "The connection couldn't be added.");
		}
		startAuth(authId(agent), { [authId(agent)]: login });
	}
	return aemConnections();
}

/** Stops a sign-in that waits, or forgets the login on this computer. */
export async function disconnectAem(agent: string): Promise<AemConnection[]> {
	const a = known(agent);
	const waiting = authState(authId(agent)).status === "waiting";
	cancelAuth(authId(agent));
	if (!waiting) await run(a.command, ["logout", SERVER.name]);
	return aemConnections();
}
