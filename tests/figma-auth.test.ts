import { createHash } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	disconnectFigma,
	figmaAccess,
	figmaStatus,
	saveFigmaApp,
	saveFigmaToken,
	setFigmaStores,
	startFigmaSignIn,
} from "../src/server/figma-auth.js";

const realFetch = globalThis.fetch;
const APP = { id: "client-id-1", secret: "client-secret-1" };
const DAY = 24 * 60 * 60_000;

/** A TokenStore in memory, standing in for the keychain. */
function memoryStore(initial: string | null = null) {
	const store = {
		value: initial,
		read: async () => store.value,
		write: async (t: string) => {
			store.value = t;
		},
		clear: async () => {
			store.value = null;
		},
	};
	return store;
}

/** Figma's OAuth endpoints: gives the answers in order and keeps what was asked. */
function fakeFigma(...answers: Array<{ status?: number; body: Record<string, unknown> } | Error>) {
	const calls: Array<{ url: string; auth: string; params: URLSearchParams }> = [];
	vi.stubGlobal(
		"fetch",
		vi.fn(async (url: string, init: RequestInit) => {
			const headers = init.headers as Record<string, string>;
			calls.push({ url, auth: headers.authorization, params: init.body as URLSearchParams });
			const a = answers.shift();
			if (!a || a instanceof Error) throw a ?? new Error("unexpected call");
			return Response.json(a.body, { status: a.status ?? 200 });
		}),
	);
	return calls;
}

const signedIn = (expiresAt: number) =>
	JSON.stringify({ access: "figu_old", refresh: "figur_1", expiresAt });

/** Figma taking its time: `asked` once the studio called, then `give` the answer. */
function heldFigma() {
	let give: (body: Record<string, unknown>) => void = () => {};
	const body = new Promise<Record<string, unknown>>((resolve) => {
		give = resolve;
	});
	let called = () => {};
	const asked = new Promise<void>((resolve) => {
		called = resolve;
	});
	vi.stubGlobal("fetch", async () => {
		called();
		return Response.json(await body);
	});
	return { asked, give };
}

const waitingState = async () =>
	new URL((await figmaStatus()).waiting ?? "").searchParams.get("state") ?? "";

/** The browser coming back from Figma. */
const comeBack = (query: Record<string, string>) =>
	realFetch(`http://127.0.0.1:41730/figma/callback?${new URLSearchParams(query)}`);

let access: ReturnType<typeof memoryStore>;
let app: ReturnType<typeof memoryStore>;
beforeEach(() => {
	vi.stubEnv("FIGMA_TOKEN", "");
	access = memoryStore();
	app = memoryStore(JSON.stringify(APP));
	setFigmaStores({ access, app });
});
afterEach(async () => {
	await disconnectFigma();
	setFigmaStores(null);
	vi.unstubAllGlobals();
	vi.unstubAllEnvs();
});

describe("Connect Figma", () => {
	it("sends the person to Figma and trades the code for access", async () => {
		const calls = fakeFigma({
			body: { access_token: "figu_new", refresh_token: "figur_1", expires_in: 7_776_000 },
		});
		await startFigmaSignIn();
		const page = new URL((await figmaStatus()).waiting ?? "");
		expect(page.origin + page.pathname).toBe("https://www.figma.com/oauth");
		expect(page.searchParams.get("code_challenge_method")).toBe("S256");
		expect(page.searchParams.get("scope")).toBe("file_content:read");
		expect(page.searchParams.get("redirect_uri")).toBe("http://localhost:41730/figma/callback");
		expect(page.href).not.toContain(APP.secret);

		const back = await comeBack({ code: "c0de", state: page.searchParams.get("state") ?? "" });
		expect(await back.text()).toMatch(/Figma is connected/);
		expect(calls[0].url).toBe("https://api.figma.com/v1/oauth/token");
		expect(calls[0].auth).toBe(`Basic ${btoa(`${APP.id}:${APP.secret}`)}`);
		const verifier = calls[0].params.get("code_verifier") ?? "";
		expect(createHash("sha256").update(verifier).digest("base64url")).toBe(
			page.searchParams.get("code_challenge"),
		);

		expect(await figmaAccess()).toEqual({ token: "figu_new", oauth: true });
		const status = await figmaStatus();
		expect(status).toMatchObject({ account: "sign-in", waiting: undefined });
		expect(JSON.stringify(status)).not.toMatch(/figu|client-secret/);
		await expect(comeBack({ code: "again" })).rejects.toThrow(); // nothing listens any more
	});

	it("ignores a callback that isn't from the waiting sign-in", async () => {
		const calls = fakeFigma();
		await startFigmaSignIn();
		expect((await comeBack({ code: "c0de", state: "forged" })).status).toBe(400);
		expect(calls).toHaveLength(0);
		expect((await figmaStatus()).waiting).toBeTruthy();
	});

	it("starts over when asked twice, and stops when cancelled", async () => {
		await startFigmaSignIn();
		const first = (await figmaStatus()).waiting;
		await startFigmaSignIn();
		expect((await figmaStatus()).waiting).not.toBe(first);
		await disconnectFigma();
		expect((await figmaStatus()).waiting).toBeUndefined();
		await expect(comeBack({})).rejects.toThrow();
	});

	it("says why Figma refused the code", async () => {
		fakeFigma({ status: 400, body: { message: "Invalid client secret" } });
		await startFigmaSignIn();
		await comeBack({ code: "c0de", state: await waitingState() });
		expect(await figmaStatus()).toMatchObject({
			account: null,
			error: expect.stringMatching(/Invalid client secret/),
		});
	});

	it("says so when Figma comes back without a code", async () => {
		await startFigmaSignIn();
		await comeBack({ error: "access_denied", state: await waitingState() });
		expect((await figmaStatus()).error).toMatch(/access_denied/);
	});

	it("still waits while Figma answers, and can be cancelled even then", async () => {
		const answer = heldFigma();
		await startFigmaSignIn();
		const back = comeBack({ code: "c0de", state: await waitingState() });
		await answer.asked;
		expect((await figmaStatus()).waiting).toBeTruthy();
		await disconnectFigma();
		answer.give({ access_token: "figu_late", refresh_token: "figur_1", expires_in: 7_776_000 });
		expect((await back).status).toBe(400);
		expect(await figmaStatus()).toMatchObject({ account: null, waiting: undefined });
	});

	it("doesn't let an earlier sign-in that fails late end the new one", async () => {
		const answer = heldFigma();
		await startFigmaSignIn();
		const back = comeBack({ code: "c0de", state: await waitingState() });
		await answer.asked;
		await startFigmaSignIn();
		answer.give({ message: "expired" });
		await back;
		expect((await figmaStatus()).waiting).toBeTruthy();
		expect((await figmaStatus()).error).toBeUndefined();
	});

	it("keeps the access there was when a waiting sign-in is cancelled", async () => {
		await saveFigmaToken("figd_mine");
		await startFigmaSignIn();
		await disconnectFigma();
		expect(access.value).toBe("figd_mine");
	});

	it("stops waiting when a token or another app is saved", async () => {
		await startFigmaSignIn();
		await saveFigmaToken("figd_mine");
		expect((await figmaStatus()).waiting).toBeUndefined();
		await startFigmaSignIn();
		await saveFigmaApp(APP);
		expect((await figmaStatus()).waiting).toBeUndefined();
	});

	it("starts one sign-in for two clicks", async () => {
		await Promise.all([startFigmaSignIn(), startFigmaSignIn()]);
		expect((await figmaStatus()).waiting).toBeTruthy();
	});

	it("gives up after ten minutes", async () => {
		vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
		try {
			await startFigmaSignIn();
			vi.advanceTimersByTime(10 * 60_000);
		} finally {
			vi.useRealTimers();
		}
		expect(await figmaStatus()).toMatchObject({
			waiting: undefined,
			error: expect.stringMatching(/too long/),
		});
		await startFigmaSignIn();
		expect((await figmaStatus()).error).toBeUndefined();
	});

	it("answers only its own path, and survives a broken request", async () => {
		await startFigmaSignIn();
		expect((await realFetch("http://127.0.0.1:41730/")).status).toBe(404);
		expect((await realFetch("http://127.0.0.1:41730//")).status).toBe(404);
		const state = await waitingState();
		expect((await realFetch(`http://127.0.0.1:41730/other?code=a&state=${state}`)).status).toBe(
			404,
		);
		expect((await figmaStatus()).waiting).toBeTruthy();
	});

	it("says when another program has the port", async () => {
		const other = createServer().listen(41730, "127.0.0.1");
		await once(other, "listening");
		await expect(startFigmaSignIn()).rejects.toThrow(/Another program uses port 41730/);
		other.close();
		await once(other, "close");
	});

	it("needs the team's app and a keychain", async () => {
		app.value = null;
		await expect(startFigmaSignIn()).rejects.toThrow(/team's Figma app/);
		setFigmaStores(null);
		for (const act of [() => saveFigmaApp(APP), () => saveFigmaToken("figd_x"), startFigmaSignIn])
			await expect(act()).rejects.toThrow(/desktop app/);
	});
});

describe("Figma access", () => {
	it("renews once before it ends, for everyone who asks, and keeps the refresh token", async () => {
		access.value = signedIn(Date.now() + DAY / 2);
		const calls = fakeFigma({ body: { access_token: "figu_new", expires_in: 7_776_000 } });
		const both = await Promise.all([figmaAccess(), figmaAccess()]);
		expect(both.map((a) => a?.token)).toEqual(["figu_new", "figu_new"]);
		expect(calls).toHaveLength(1);
		expect(calls[0].url).toBe("https://api.figma.com/v1/oauth/refresh");
		expect(calls[0].auth).toBe(`Basic ${btoa(`${APP.id}:${APP.secret}`)}`);
		expect(calls[0].params.get("refresh_token")).toBe("figur_1");
		expect(JSON.parse(access.value ?? "")).toMatchObject({ refresh: "figur_1" });
	});

	it("keeps the sign-in while offline", async () => {
		access.value = signedIn(Date.now() + DAY / 2);
		fakeFigma(new Error("offline"), new Error("offline"));
		expect((await figmaAccess())?.token).toBe("figu_old");
		access.value = signedIn(Date.now() - 1);
		expect(await figmaAccess()).toBeNull();
		expect(access.value).not.toBeNull();
	});

	it("keeps the sign-in while Figma is down, or refuses with the access still good", async () => {
		access.value = signedIn(Date.now() - 1);
		fakeFigma({ status: 503, body: {} }, { status: 429, body: {} });
		expect(await figmaAccess()).toBeNull();
		expect(await figmaAccess()).toBeNull();
		expect(access.value).not.toBeNull();
		access.value = signedIn(Date.now() + DAY / 2);
		fakeFigma({ status: 400, body: {} });
		expect((await figmaAccess())?.token).toBe("figu_old");
		expect(access.value).not.toBeNull();
	});

	it("doesn't undo a disconnect or a pasted token when a renewal ends late", async () => {
		for (const choose of [disconnectFigma, () => saveFigmaToken("figd_mine")]) {
			access.value = signedIn(Date.now() + DAY / 2);
			const answer = heldFigma();
			const asked = figmaAccess();
			await answer.asked;
			await choose();
			const chosen = access.value;
			answer.give({ access_token: "figu_late", expires_in: 7_776_000 });
			expect((await asked)?.token).toBe(chosen ?? undefined);
			expect(access.value).toBe(chosen);
		}
	});

	it("keeps a pasted token when the renewal before it is refused late", async () => {
		access.value = signedIn(Date.now() - 1);
		const answer = heldFigma();
		const asked = figmaAccess();
		await answer.asked;
		await saveFigmaToken("figd_mine");
		answer.give({ message: "no access" });
		expect((await asked)?.token).toBe("figd_mine");
		expect(await figmaStatus()).toMatchObject({ account: "token", error: undefined });
	});

	it("asks to connect again once Figma ended it", async () => {
		access.value = signedIn(Date.now() - 1);
		fakeFigma({ status: 400, body: { message: "Invalid refresh token" } });
		expect(await figmaStatus()).toMatchObject({
			account: null,
			error: expect.stringMatching(/Connect again/),
		});
	});

	it("takes a personal token, and FIGMA_TOKEN when nothing is saved", async () => {
		vi.stubEnv("FIGMA_TOKEN", "figd_env");
		expect(await figmaAccess()).toEqual({ token: "figd_env", oauth: false });
		await saveFigmaToken("figd_mine");
		expect(await figmaAccess()).toEqual({ token: "figd_mine", oauth: false });
	});

	it("drops a sign-in when the app changes, but not a personal token", async () => {
		access.value = signedIn(Date.now() + 30 * DAY);
		await saveFigmaApp(APP);
		expect(access.value).toBeNull();
		await saveFigmaToken("figd_mine");
		await saveFigmaApp(APP);
		expect(access.value).toBe("figd_mine");
	});
});
