#!/usr/bin/env node
import { execFile } from "node:child_process";
import { resolveEds } from "./eds.js";
import { startStudio } from "./start.js";

const args = process.argv.slice(2);
const flag = (name: string) => {
	const i = args.indexOf(name);
	return i >= 0 ? args[i + 1] : undefined;
};
const port = Number.parseInt(flag("--port") ?? process.env.PORT ?? "4600", 10);
const open = !args.includes("--no-open");

if (args.includes("--help") || args.includes("-h")) {
	console.log(`aem-eds-studio [--port 4600] [--no-open]

Opens the studio in your browser. Listens on 127.0.0.1 only. The page opens
through the link printed at the start, which works once.
Needs the eds CLI (aem-eds-kit) and, for GitHub projects, GITHUB_TOKEN.`);
	process.exit(0);
}

// Development only: a fixed key, so the page keeps working when the server restarts.
const key = process.env.STUDIO_KEY || undefined;
// The agents the studio starts get its environment, and the key isn't for them.
delete process.env.STUDIO_KEY;
const studio = await startStudio({ port, key });
const link = () => new URL(studio.key.openLink(), studio.url).href;
console.log(`aem-eds-studio → ${link()}`);
resolveEds().then(
	(e) => console.log(`  eds ${e.version}`),
	(err: Error) => console.log(`  ⚠ ${err.message}`),
);
if (open) {
	const cmd =
		process.platform === "darwin" ? "open" : process.platform === "win32" ? "explorer" : "xdg-open";
	execFile(cmd, [link()], () => {});
}

const shutdown = async () => {
	await studio.close();
	process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
