import type { AddressInfo } from "node:net";
import { type ServerType, serve } from "@hono/node-server";
import { createApp } from "./app.js";
import { networkPort } from "./devices.js";
import { loadHistory, stopAll } from "./jobs.js";
import { createLocalKey, type LocalKey } from "./local-key.js";
import { log } from "./log.js";
import { readSettings } from "./settings.js";

export interface RunningStudio {
	url: string;
	port: number;
	/** What a page has to have to use the API. */
	key: LocalKey;
	/** Stop running jobs and the server. */
	close: () => Promise<void>;
}

function closeServer(server: ServerType): Promise<void> {
	return new Promise<void>((done) => {
		server.close(() => done());
		// The page polls over keep-alive, so its connection never goes idle;
		// without this, close() waits for it forever.
		if ("closeAllConnections" in server) server.closeAllConnections();
	});
}

/**
 * Start the studio server on 127.0.0.1 (port 0 = any free port). Shared by the
 * CLI and the desktop app. With Network access on, the same app also listens
 * on every interface at networkPort(), for paired devices only.
 */
export function startStudio(opts: {
	port: number;
	/** A fixed key, for development only. */
	key?: string;
}): Promise<RunningStudio> {
	let network: ServerType | null = null;
	const key = createLocalKey(opts.key);
	const app = createApp({
		key,
		onNetworkAccess: async (on) => {
			if (on && !network) network = await listenOnNetwork();
			if (!on && network) {
				await closeServer(network);
				network = null;
			}
		},
	});
	const listenOnNetwork = () =>
		new Promise<ServerType>((resolve, reject) => {
			const server = serve(
				{
					fetch: (req, env) => app.fetch(req, { ...env, remote: true }),
					hostname: "0.0.0.0",
					port: networkPort(),
				},
				() => resolve(server),
			);
			server.once("error", reject);
		});

	// The agents' history comes first, so a new run's number follows the last one kept.
	return loadHistory().then(
		() =>
			new Promise((resolve, reject) => {
				const server = serve(
					{ fetch: app.fetch, hostname: "127.0.0.1", port: opts.port },
					(info) => {
						const port = (info as AddressInfo).port;
						log.info(
							`Studio started on http://127.0.0.1:${port}/ (Node ${process.versions.node}, ${process.platform})`,
						);
						resolve({
							url: `http://127.0.0.1:${port}/`,
							port,
							key,
							close: async () => {
								log.info("Studio stopping");
								stopAll();
								await Promise.all([closeServer(server), network && closeServer(network)]);
							},
						});
						void readSettings().then(async (s) => {
							if (!s.networkAccess) return;
							try {
								network = await listenOnNetwork();
							} catch (e) {
								log.error(
									`Network access: couldn't listen on port ${networkPort()}: ${(e as Error).message}`,
								);
							}
						});
					},
				);
				server.once("error", reject);
			}),
	);
}
