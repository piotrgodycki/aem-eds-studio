import { chmod, mkdtemp, readFile, writeFile } from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Network access (STUDIO-141): paired devices reach the studio on a second
// listener, and may do only what DEVICE_ROUTES allows.

let home: string;
let app: ReturnType<typeof import("../src/server/app.js").createApp>;

const LOCAL = "127.0.0.1:4600";
const PHONE = "192.168.1.20:4610";

async function call(
	where: "local" | "network",
	method: string,
	url: string,
	opts: {
		body?: unknown;
		cookie?: string;
		origin?: string;
		host?: string;
		/** The peer's address and the proxy's headers, for a request through `tailscale serve`. */
		peer?: string;
		forwarded?: { host: string; proto: string };
	} = {},
) {
	const host = opts.host ?? (where === "local" ? LOCAL : PHONE);
	const res = await app.fetch(
		new Request(`http://${host}${url}`, {
			method,
			headers: {
				host,
				...(opts.body === undefined ? {} : { "content-type": "application/json" }),
				...(opts.cookie ? { cookie: opts.cookie } : {}),
				...(opts.origin ? { origin: opts.origin } : {}),
				...(opts.forwarded
					? { "x-forwarded-host": opts.forwarded.host, "x-forwarded-proto": opts.forwarded.proto }
					: {}),
			},
			body:
				opts.body === undefined || method === "GET" || method === "HEAD"
					? undefined
					: JSON.stringify(opts.body),
		}),
		where === "network"
			? { remote: true, incoming: { socket: { remoteAddress: opts.peer ?? "192.168.1.20" } } }
			: {},
	);
	const text = await res.text();
	let json: Record<string, unknown> = {};
	try {
		json = JSON.parse(text);
	} catch {}
	return { status: res.status, json, headers: res.headers };
}

/** Pair a device the way a phone does: a code from the computer, traded on the network listener. */
async function pair(name = "Piotr's phone") {
	const { json } = await call("local", "POST", "/api/network/pair-code", { body: {} });
	const paired = await call("network", "POST", "/api/pair", { body: { code: json.code, name } });
	const setCookie = paired.headers.get("set-cookie") ?? "";
	return { ...paired, setCookie, cookie: setCookie.split(";")[0], code: String(json.code) };
}

beforeAll(async () => {
	home = await mkdtemp(path.join(os.tmpdir(), "studio-network-"));
	process.env.AEM_EDS_STUDIO_HOME = home;
	process.env.EDS_BIN = path.join(import.meta.dirname, "fixtures", "fake-eds.mjs");
	app = (await import("../src/server/app.js")).createApp({ key: null, webDir: undefined });
});

/** Read, chat, and start or change a draft. Adding a route here lets every paired phone call it. */
const DEVICE_MAY_CALL = [
	"DELETE /api/projects/:id/chats/:thread",
	"DELETE /api/projects/:id/drafts/:name/notes/:note",
	"GET /api/agents",
	"GET /api/device",
	"GET /api/jobs",
	"GET /api/jobs/:id",
	"GET /api/jobs/:id/events",
	"GET /api/projects",
	"GET /api/projects/:id",
	"GET /api/projects/:id/blocks",
	"GET /api/projects/:id/blocks/:name/docs",
	"GET /api/projects/:id/board",
	"GET /api/projects/:id/cdn",
	"GET /api/projects/:id/cdn-check",
	"GET /api/projects/:id/changes/:job",
	"GET /api/projects/:id/chats",
	"GET /api/projects/:id/chats/:thread",
	"GET /api/projects/:id/chats/:thread/files/:file",
	"GET /api/projects/:id/checks",
	"GET /api/projects/:id/content",
	"GET /api/projects/:id/drafts",
	"GET /api/projects/:id/drafts/:name/comments",
	"GET /api/projects/:id/drafts/:name/comments/files/:file",
	"GET /api/projects/:id/drafts/:name/content",
	"GET /api/projects/:id/drafts/:name/notes",
	"GET /api/projects/:id/drafts/:name/pull",
	"GET /api/projects/:id/history",
	"GET /api/projects/:id/inventory",
	"GET /api/projects/:id/jobs",
	"GET /api/projects/:id/migration",
	"GET /api/projects/:id/pages",
	"GET /api/projects/:id/pages/preview",
	"GET /api/projects/:id/pulls",
	"GET /api/projects/:id/releases",
	"GET /api/projects/:id/role",
	"GET /api/settings",
	"GET /api/setup",
	"GET /api/status",
	"GET /api/usage",
	"PATCH /api/projects/:id/drafts/:name/comments/:comment",
	"POST /api/jobs/:id/stop",
	"POST /api/pair",
	"POST /api/projects/:id/blocks/:name/track",
	"POST /api/projects/:id/:kind{drafts|blocks}/:name/element-shot",
	"POST /api/projects/:id/:kind{drafts|blocks}/:name/report",
	"POST /api/projects/:id/chats",
	"POST /api/projects/:id/chats/:thread/run",
	"POST /api/projects/:id/checks",
	"POST /api/projects/:id/drafts",
	"POST /api/projects/:id/drafts/:name/comments",
	"POST /api/projects/:id/drafts/:name/comments/fix",
	"POST /api/projects/:id/drafts/:name/notes",
	"POST /api/projects/:id/drafts/:name/preview",
	"POST /api/projects/:id/drafts/:name/refine",
	"POST /api/projects/:id/drafts/:name/undo",
];

describe("network access", () => {
	it("pairs a device with a one-time code and keeps only the token's hash", async () => {
		const p = await pair();
		expect(p.status).toBe(200);
		expect(p.json.device).toMatchObject({ name: "Piotr's phone" });
		expect(p.setCookie).toMatch(/^studio_device=[\w-]{40,};/);
		expect(p.setCookie).toContain("HttpOnly");
		expect(p.setCookie).toContain("SameSite=Strict");

		// The code works once.
		const again = await call("network", "POST", "/api/pair", { body: { code: p.code } });
		expect(again.status).toBe(403);
		expect((await call("network", "POST", "/api/pair", { body: { code: "guess" } })).status).toBe(
			403,
		);

		const stored = await readFile(path.join(home, "devices.json"), "utf-8");
		expect(stored).not.toContain(p.cookie.split("=")[1]);
		expect(stored).toMatch(/"tokenHash": "[0-9a-f]{64}"/);
	});

	it("lets a paired device read and chat, and nothing more", async () => {
		const { cookie } = await pair();
		const as = (method: string, url: string, body?: unknown) =>
			call("network", method, url, { cookie, body, origin: `http://${PHONE}` });

		const stranger = await call("network", "GET", "/api/projects");
		expect(stranger.status).toBe(401);
		// What the page shows the pairing screen for.
		expect(stranger.json.unpaired).toBe(true);
		expect((await as("GET", "/api/projects")).status).toBe(200);
		expect((await as("GET", "/api/settings")).status).toBe(200);
		expect((await as("GET", "/api/device")).json.device).toMatchObject({ name: "Piotr's phone" });
		expect((await call("local", "GET", "/api/device")).json).toEqual({ device: null });

		for (const [method, url] of [
			["PATCH", "/api/settings"],
			["PUT", "/api/settings/figma"],
			["PUT", "/api/github/token"],
			["POST", "/api/github/connect"],
			["POST", "/api/agents/claude/login"],
			["POST", "/api/projects"],
			["DELETE", "/api/projects/p1"],
			["GET", "/api/projects/p1/export"],
			["POST", "/api/projects/p1/drafts/hero/accept"],
			["POST", "/api/projects/p1/drafts/hero/discard"],
			["GET", "/api/network"],
			["POST", "/api/network/pair-code"],
			["DELETE", "/api/network/devices/x"],
		])
			expect([method, url, (await as(method, url, {})).status]).toEqual([method, url, 403]);
	});

	it("answers a paired device on these routes and no other", async () => {
		const { cookie } = await pair();
		const allowed: string[] = [];
		const seen = new Set<string>();
		for (const { method, path: route } of app.routes) {
			if (method === "ALL" || !route.startsWith("/api/") || seen.has(`${method} ${route}`))
				continue;
			seen.add(`${method} ${route}`);
			// A project, a job or a chat that isn't there: an allowed route starts nothing.
			const r = await call(
				"network",
				method,
				route.replace(":kind{drafts|blocks}", "drafts").replace(/:\w+/g, "x"),
				{
					cookie,
					body: {},
					origin: `http://${PHONE}`,
				},
			);
			expect(r.status).not.toBe(401);
			if (r.json.error !== "This works only on the computer running the studio.")
				allowed.push(`${method} ${route}`);
		}
		expect(seen.size).toBeGreaterThan(100);
		expect(allowed.sort()).toEqual([...DEVICE_MAY_CALL].sort());
	});

	it("takes nothing after an allowed route, and no other method, for it", async () => {
		const { cookie } = await pair();
		const as = (method: string, url: string) =>
			call("network", method, url, { cookie, body: {}, origin: `http://${PHONE}` });
		for (const [method, url] of [
			["GET", "/api/jobs/x/events/more"],
			["GET", "/api/projects/x/chats/y/files/z/more"],
			["DELETE", "/api/projects/x/chats/y/files"],
			["DELETE", "/api/projects/x/chats"],
			["POST", "/api/projects/x/drafts/hero/refine/more"],
			["HEAD", "/api/logs"],
			["HEAD", "/api/projects/x/drafts/hero/refine"],
			["HEAD", "/api/projects/x/export"],
		])
			expect([method, url, (await as(method, url)).status]).toEqual([method, url, 403]);
		expect((await call("network", "GET", "/api/pair/x")).status).toBe(401);
	});

	it("refuses another site's page, even with the device's cookie", async () => {
		const { cookie } = await pair();
		const r = await call("network", "POST", "/api/projects/p1/chats", {
			cookie,
			body: { text: "hi" },
			origin: "https://evil.example",
		});
		expect(r.status).toBe(403);
	});

	it("keeps the computer's own server local-only", async () => {
		expect((await call("local", "GET", "/api/projects", { host: PHONE })).status).toBe(403);
	});

	it("shuts a revoked device out", async () => {
		const p = await pair("Old tablet");
		const id = (p.json.device as { id: string }).id;
		const list = await call("local", "GET", "/api/network");
		expect(list.json).toMatchObject({ on: false, port: 4610 });
		expect((list.json.devices as Array<{ id: string }>).map((d) => d.id)).toContain(id);
		expect(JSON.stringify(list.json)).not.toContain("tokenHash");

		expect(
			(await call("local", "DELETE", `/api/network/devices/${id}`, { body: {} })).json,
		).toEqual({
			revoked: true,
		});
		expect((await call("network", "GET", "/api/projects", { cookie: p.cookie })).status).toBe(401);
	});
});

describe("the network listener", () => {
	let studio: Awaited<ReturnType<typeof import("../src/server/start.js").startStudio>>;
	let port: number;

	beforeAll(async () => {
		port = await new Promise<number>((resolve) => {
			const s = net.createServer().listen(0, "127.0.0.1", () => {
				const p = (s.address() as net.AddressInfo).port;
				s.close(() => resolve(p));
			});
		});
		process.env.STUDIO_NETWORK_PORT = String(port);
		const { startStudio } = await import("../src/server/start.js");
		studio = await startStudio({ port: 0 });
	});
	afterAll(() => studio.close());

	const settings = (networkAccess: boolean) =>
		fetch(`${studio.url}api/settings`, {
			method: "PATCH",
			headers: {
				"content-type": "application/json",
				cookie: `studio_key=${studio.key.value}`,
			},
			body: JSON.stringify({ networkAccess }),
		});

	it("starts with Network access and stops without it", async () => {
		const network = `http://127.0.0.1:${port}/api/projects`;
		await expect(fetch(network)).rejects.toThrow();
		expect((await settings(true)).status).toBe(200);
		expect((await fetch(network)).status).toBe(401);
		expect((await settings(false)).status).toBe(200);
		await expect(fetch(network)).rejects.toThrow();
	});

	it("doesn't take the computer's key instead of a paired device", async () => {
		await settings(true);
		const cookie = `studio_key=${studio.key.value}`;
		const answer = await fetch(`http://127.0.0.1:${port}/api/projects`, { headers: { cookie } });
		expect(answer.status).toBe(401);
		await settings(false);
	});
});

describe("through Tailscale", () => {
	const TS = "studio.tail1234.ts.net";
	let log: string;

	beforeAll(async () => {
		// A stand-in for Tailscale's CLI on PATH: it reports a tailnet with HTTPS
		// and keeps whether `serve` is on in a file.
		const bin = await mkdtemp(path.join(os.tmpdir(), "fake-tailscale-"));
		log = path.join(bin, "calls.log");
		const on = path.join(bin, "serving");
		await writeFile(
			path.join(bin, "tailscale"),
			`#!/bin/sh
echo "$@" >> "${log}"
case "$*" in
  "status --json") echo '{"BackendState":"Running","CertDomains":["${TS}"]}' ;;
  "serve status --json") if [ -f "${on}" ]; then echo '{"Web":{"${TS}:443":{"Handlers":{"/":{"Proxy":"http://127.0.0.1:4610"}}}}}'; else echo '{}'; fi ;;
  *"--https=443 off") rm -f "${on}" ;;
  *"--https=443 http"*) touch "${on}" ;;
esac
`,
		);
		await chmod(path.join(bin, "tailscale"), 0o755);
		process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;
		delete process.env.STUDIO_NETWORK_PORT; // the listener test above moved it
	});

	it("turns on HTTPS through tailscale serve and pairs over it first", async () => {
		const before = await call("local", "GET", "/api/network");
		expect(before.json.tailscale).toEqual({ running: true, httpsName: TS, serving: false });

		const on = await call("local", "POST", "/api/network/tailscale", { body: { on: true } });
		expect(on.json).toEqual({ running: true, httpsName: TS, serving: true });
		expect(await readFile(log, "utf-8")).toContain("serve --bg --https=443 http://127.0.0.1:4610");

		const { json } = await call("local", "POST", "/api/network/pair-code", { body: {} });
		expect((json.links as string[])[0]).toBe(`https://${TS}/#/pair/${json.code}`);

		// A device can't switch it: that stays on the computer.
		const { cookie } = await pair();
		const r = await call("network", "POST", "/api/network/tailscale", {
			cookie,
			body: { on: false },
		});
		expect(r.status).toBe(403);

		await call("local", "POST", "/api/network/tailscale", { body: { on: false } });
		expect((await call("local", "GET", "/api/network")).json.tailscale).toMatchObject({
			serving: false,
		});
	});

	it("believes the proxy's headers only from this computer", async () => {
		const { json } = await call("local", "POST", "/api/network/pair-code", { body: {} });
		const viaProxy = await call("network", "POST", "/api/pair", {
			host: "127.0.0.1:4610",
			peer: "127.0.0.1",
			origin: `https://${TS}`,
			forwarded: { host: TS, proto: "https" },
			body: { code: json.code, name: "Phone over Tailscale" },
		});
		expect(viaProxy.status).toBe(200);
		expect(viaProxy.headers.get("set-cookie")).toContain("Secure");

		// The same headers from another machine on the network are ignored.
		const second = await call("local", "POST", "/api/network/pair-code", { body: {} });
		const spoofed = await call("network", "POST", "/api/pair", {
			peer: "192.168.1.20",
			origin: `https://${TS}`,
			forwarded: { host: TS, proto: "https" },
			body: { code: second.json.code },
		});
		expect(spoofed.status).toBe(403);
	});
});
