import { createHash, randomBytes } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { TokenStore } from "./github-auth.js";
import { log } from "./log.js";
import { InputError } from "./validate.js";

/**
 * The person's access to Figma: a sign-in through their team's own private
 * Figma app, or a personal access token. Figma asks for the app's secret at
 * every exchange, and the studio's code is public, so each team brings its own
 * app and its secret stays in the system keychain, like the access itself.
 * Nothing here is sent to the page. FIGMA_TOKEN from the environment still
 * works, for the browser mode and CI.
 */

/** Figma compares it with the app's settings to the letter, so the port is fixed. */
const CALLBACK_PORT = 41730;
const REDIRECT_URL = `http://localhost:${CALLBACK_PORT}/figma/callback`;
const SCOPE = "file_content:read";
const SIGN_IN_TTL_MS = 10 * 60_000;
/** Access lasts 90 days. The last day leaves room for a renewal that fails while offline. */
const RENEW_BEFORE_MS = 24 * 60 * 60_000;

export interface FigmaApp {
	id: string;
	secret: string;
}

/** What the access store holds after a sign-in, as JSON. A pasted token is kept as it is. */
interface SignIn {
	access: string;
	refresh: string;
	expiresAt: number;
}

export interface FigmaAccess {
	token: string;
	/** From a sign-in: Figma takes it in another header than a personal token. */
	oauth: boolean;
}

export interface FigmaStatus {
	/** How this person is connected; null when only the environment, or nothing, is. */
	account: "sign-in" | "token" | null;
	/** Set through FIGMA_TOKEN. */
	env: boolean;
	/** Settings can keep access (the desktop app has a keychain). */
	canSave: boolean;
	/** The team's Figma app is saved. */
	app: boolean;
	/** What the app needs in Figma. */
	redirectUrl: string;
	scope: string;
	/** Figma's page of a sign-in that waits for the person. */
	waiting?: string;
	error?: string;
}

let accessStore: TokenStore | null = null;
let appStore: TokenStore | null = null;
export function setFigmaStores(stores: { access: TokenStore; app: TokenStore } | null) {
	accessStore = stores?.access ?? null;
	appStore = stores?.app ?? null;
}

/** The sign-in that waits for the person, with the server Figma sends them back to. */
let waiting: { url: string; close: () => void } | null = null;
let problem: string | undefined;
/** Counts what the person chose, so an answer from Figma that comes after a newer choice is dropped. */
let choices = 0;
let renewing: Promise<SignIn | null> | null = null;

const read = async (store: TokenStore | null) => (store ? store.read().catch(() => null) : null);

async function figmaApp(): Promise<FigmaApp | null> {
	const raw = await read(appStore);
	return raw ? (JSON.parse(raw) as FigmaApp) : null;
}

/** Figma said no, as opposed to not being reached. */
class FigmaRefused extends Error {}

interface TokenAnswer {
	access_token?: string;
	refresh_token?: string;
	expires_in?: number;
}

async function askFigma(
	path: "token" | "refresh",
	app: FigmaApp,
	params: Record<string, string>,
): Promise<TokenAnswer & { access_token: string }> {
	const res = await fetch(`https://api.figma.com/v1/oauth/${path}`, {
		method: "POST",
		headers: {
			authorization: `Basic ${Buffer.from(`${app.id}:${app.secret}`).toString("base64")}`,
		},
		body: new URLSearchParams(params),
	});
	if (res.status >= 500 || res.status === 429) throw new Error(`Figma answered ${res.status}.`);
	const answer = (await res.json().catch(() => ({}))) as TokenAnswer & { message?: string };
	if (!res.ok || !answer.access_token)
		throw new FigmaRefused(`Figma ${res.status}: ${answer.message ?? "no access given"}`);
	return { ...answer, access_token: answer.access_token };
}

/**
 * Saves what Figma gave, unless the person chose something else meanwhile.
 * A renewal brings no refresh token: the first one stays good.
 */
async function keep(
	answer: TokenAnswer & { access_token: string },
	refresh: string,
	choice: number,
): Promise<SignIn | null> {
	if (choice !== choices) return null;
	const signIn: SignIn = {
		access: answer.access_token,
		refresh: answer.refresh_token ?? refresh,
		expiresAt: Date.now() + (answer.expires_in ?? 0) * 1000,
	};
	await accessStore?.write(JSON.stringify(signIn));
	return signIn;
}

/** One renewal at a time: each one ends the access given before it. */
function renew(old: SignIn): Promise<SignIn | null> {
	renewing ??= (async () => {
		const choice = choices;
		const stillGood = old.expiresAt > Date.now() ? old : null;
		try {
			const app = await figmaApp();
			if (!app) return stillGood;
			return await keep(
				await askFigma("refresh", app, { refresh_token: old.refresh }),
				old.refresh,
				choice,
			);
		} catch (err) {
			if (choice !== choices) return null;
			log.warn(`Figma: access couldn't be renewed: ${(err as Error).message}`);
			if (err instanceof FigmaRefused && !stillGood) {
				await accessStore?.clear();
				problem = "Figma ended the sign-in. Connect again.";
			}
			return stillGood;
		}
	})().finally(() => {
		renewing = null;
	});
	return renewing;
}

/** What eds reads Figma with: the access from Settings, else FIGMA_TOKEN. */
export async function figmaAccess(): Promise<FigmaAccess | null> {
	const raw = await read(accessStore);
	if (raw && !raw.startsWith("{")) return { token: raw, oauth: false };
	if (raw) {
		let signIn: SignIn | null = JSON.parse(raw) as SignIn;
		if (signIn.expiresAt - Date.now() < RENEW_BEFORE_MS) {
			const choice = choices;
			signIn = await renew(signIn);
			if (choice !== choices) return figmaAccess(); // e.g. a token pasted meanwhile
		}
		if (signIn) return { token: signIn.access, oauth: true };
	}
	return process.env.FIGMA_TOKEN ? { token: process.env.FIGMA_TOKEN, oauth: false } : null;
}

export async function figmaStatus(): Promise<FigmaStatus> {
	await figmaAccess(); // renews, or forgets a sign-in that Figma ended
	// Taken before the store is read: a sign-in that ends in between shows as waiting, never as nothing.
	const shown = { waiting: waiting?.url, error: problem };
	const raw = await read(accessStore);
	return {
		account: raw ? (raw.startsWith("{") ? "sign-in" : "token") : null,
		env: !!process.env.FIGMA_TOKEN,
		canSave: !!accessStore,
		app: !!(await figmaApp()),
		redirectUrl: REDIRECT_URL,
		scope: SCOPE,
		...shown,
	};
}

function needKeychain() {
	if (!accessStore)
		throw new InputError("Connecting Figma needs the desktop app. Here, set FIGMA_TOKEN.");
}

export async function saveFigmaToken(token: string): Promise<void> {
	needKeychain();
	stopWaiting();
	await accessStore?.write(token);
}

/** The team's app. A sign-in made through another one can't be renewed with it, so it goes. */
export async function saveFigmaApp(app: FigmaApp): Promise<void> {
	needKeychain();
	stopWaiting();
	if ((await read(accessStore))?.startsWith("{")) await accessStore?.clear();
	await appStore?.write(JSON.stringify(app));
}

/** Stops a sign-in that waits, else forgets the access. The team's app stays. */
export async function disconnectFigma(): Promise<void> {
	const wasWaiting = !!waiting;
	stopWaiting();
	if (!wasWaiting) await accessStore?.clear();
}

/** The person chose something else: whatever is under way no longer counts. */
function stopWaiting() {
	choices++;
	waiting?.close();
	waiting = null;
	problem = undefined;
}

let starting: Promise<void> | null = null;

/** Opens the way back from Figma, and its page is in the status. Two clicks start one sign-in. */
export function startFigmaSignIn(): Promise<void> {
	starting ??= openSignIn().finally(() => {
		starting = null;
	});
	return starting;
}

async function openSignIn(): Promise<void> {
	needKeychain();
	const app = await figmaApp();
	if (!app) throw new InputError("Save your team's Figma app first.");
	stopWaiting();
	const choice = choices;

	const state = randomBytes(24).toString("base64url");
	const verifier = randomBytes(48).toString("base64url");
	const url = new URL("https://www.figma.com/oauth");
	url.search = new URLSearchParams({
		client_id: app.id,
		redirect_uri: REDIRECT_URL,
		scope: SCOPE,
		state,
		response_type: "code",
		code_challenge: createHash("sha256").update(verifier).digest("base64url"),
		code_challenge_method: "S256",
	}).toString();

	/** Trades the code for access. The sign-in still counts as waiting until Figma answers. */
	const finish = async (query: URLSearchParams) => {
		const code = query.get("code");
		if (!code) throw new Error(query.get("error") ?? "Figma sent no code.");
		const answer = await askFigma("token", app, {
			redirect_uri: REDIRECT_URL,
			code,
			grant_type: "authorization_code",
			code_verifier: verifier,
		});
		if (!(await keep(answer, "", choice))) throw new Error("The sign-in was cancelled.");
	};
	const servers = await listenForCallback(async (query) => {
		if (query.get("state") !== state) return "This link is not from the sign-in that is waiting.";
		close();
		let failed: string | null = null;
		try {
			await finish(query);
		} catch (err) {
			failed = `Figma didn't connect. ${(err as Error).message}`;
			log.warn(failed);
		}
		if (choice === choices) {
			waiting = null;
			problem = failed ?? undefined;
		}
		return failed;
	});
	// Figma doesn't call back when the person says no, so a sign-in can't wait forever.
	const timer = setTimeout(() => {
		stopWaiting();
		problem = "The sign-in took too long. Connect again.";
	}, SIGN_IN_TTL_MS);
	timer.unref();
	const close = () => {
		clearTimeout(timer);
		for (const s of servers) s.close();
	};
	if (choice === choices) waiting = { url: url.href, close };
	else close();
}

type OnCallback = (query: URLSearchParams) => Promise<string | null>;

/** On this computer only, on both addresses a browser may take "localhost" for. */
async function listenForCallback(onCallback: OnCallback): Promise<Server[]> {
	const v4 = await listen("127.0.0.1", onCallback).catch(() => {
		throw new InputError(
			`Another program uses port ${CALLBACK_PORT}, which Figma sends you back to. Close it and try again.`,
		);
	});
	const v6 = await listen("::1", onCallback).catch(() => null); // a computer without IPv6
	return v6 ? [v4, v6] : [v4];
}

function listen(host: string, onCallback: OnCallback): Promise<Server> {
	const server = createServer(async (req, res) => {
		const [path, query] = (req.url ?? "").split("?", 2);
		if (req.method !== "GET" || path !== new URL(REDIRECT_URL).pathname) {
			res.writeHead(404, { connection: "close" }).end();
			return;
		}
		const error = await onCallback(new URLSearchParams(query));
		res
			.writeHead(error ? 400 : 200, {
				"content-type": "text/plain; charset=utf-8",
				"x-content-type-options": "nosniff",
				connection: "close",
			})
			.end(error ?? "Figma is connected. You can close this page and go back to the studio.");
	});
	return new Promise((resolve, reject) => {
		server.once("error", reject);
		server.listen(CALLBACK_PORT, host, () => resolve(server));
	});
}
