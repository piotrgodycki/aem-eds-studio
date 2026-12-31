#!/usr/bin/env node
// A stand-in for the eds CLI: answers like `eds --json …` would, without an agent.
// Every call's arguments are appended to $FAKE_EDS_LOG (one JSON array per line).
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import http from "node:http";

const args = process.argv.slice(2);
if (process.env.FAKE_EDS_FIGMA_LOG)
	appendFileSync(process.env.FAKE_EDS_FIGMA_LOG, `${process.env.FIGMA_OAUTH_TOKEN ?? ""}\n`);
if (process.env.FAKE_EDS_LOG) appendFileSync(process.env.FAKE_EDS_LOG, `${JSON.stringify(args)}\n`);
if (args[0] === "--version") {
	console.log(process.env.FAKE_EDS_VERSION || "0.5.10");
	process.exit(0);
}

const out = (e) => process.stdout.write(`${JSON.stringify({ v: 1, ...e })}\n`);
const rest = args.filter((a) => a !== "--json" && a !== "--no-color");
const [cmd, sub] = rest;
out({ type: "start", command: `${cmd} ${sub}`, cli: "0.5.10" });
process.stderr.write("human output goes to stderr\n");

const drafts = [
	{
		name: "hero",
		status: "open",
		// FAKE_EDS_BRANCH: the branch the draft is accepted on.
		...(process.env.FAKE_EDS_BRANCH
			? { branch: process.env.FAKE_EDS_BRANCH, accepted: { version: 1 } }
			: {}),
		source: { provider: "web", designRef: "https://example.com/" },
		versions: [
			{
				version: 1,
				createdAt: "2026-11-06T10:00:00.000Z",
				ok: true,
				files: ["hero.css", "hero.js"],
			},
		],
	},
];
const end = (ok = true) => {
	out({ type: "result", ok, exitCode: ok ? 0 : 1 });
	process.exit(ok ? 0 : 1);
};

if (cmd === "agents") {
	out({
		type: "agents",
		agents: [
			{
				type: "claude",
				name: "Claude Code",
				installed: true,
				ready: true,
				figmaMcp: false,
				confined: true,
				path: "/usr/bin/claude",
				install: "npm install -g @anthropic-ai/claude-code",
				signIn: "Run `claude` once and sign in.",
			},
			{
				type: "codex",
				name: "Codex",
				installed: false,
				ready: false,
				figmaMcp: false,
				confined: false,
				install: "npm install -g @openai/codex",
				signIn: "Run `codex login`.",
			},
		],
	});
	end();
} else if (cmd === "cdn" && process.env.FAKE_EDS_CDN_FAIL) {
	out({ type: "log", level: "error", message: `eds cdn ${sub} went wrong` });
	end(false);
} else if (cmd === "cdn" && sub === "show") {
	// A folder's own fake-cdn.json says what is in it. Without one there is nothing.
	const file = `${rest[2]}/fake-cdn.json`;
	const found = existsSync(file) ? JSON.parse(readFileSync(file, "utf-8")) : {};
	out({
		type: "cdn-config",
		config: {
			files: [],
			origin: null,
			redirects: [],
			origins: [],
			traffic: [],
			changes: [],
			problems: [],
			setups: [],
			...found,
		},
	});
	end();
} else if (cmd === "cdn" && sub === "setup") {
	const host = rest[rest.indexOf("--host") + 1];
	writeFileSync("fake-cdn.json", JSON.stringify({ setups: [{ type: rest[2], host }] }));
	out({ type: "cdn-setup", cdn: rest[2], host, origin: "main--site--acme.aem.live", files: [] });
	end();
} else if (cmd === "cache") {
	if (process.env.FAKE_EDS_SECRETS_LOG)
		appendFileSync(
			process.env.FAKE_EDS_SECRETS_LOG,
			`${JSON.stringify({ key: process.env.EDS_CDN_PURGE_KEY, token: process.env.EDS_ADMIN_TOKEN })}\n`,
		);
	if (process.env.FAKE_EDS_CACHE_FAIL) {
		out({ type: "log", level: "error", message: "eds cache went wrong" });
		end(false);
	}
	const paths = rest.slice(2, rest.indexOf("--org"));
	const pages = (paths.length ? paths : ["/"]).map((path) =>
		path === process.env.FAKE_EDS_CACHE_REFUSED
			? { path, ok: false, status: 403, message: "Not allowed" }
			: { path, ok: true, status: 200 },
	);
	out({ type: "cache-clear", pages });
	// As eds does: one page that wasn't cleared fails the command.
	end(pages.every((p) => p.ok));
} else if (cmd === "migrate" && sub === "scan") {
	// Only a folder named like an AEM project is one, as a linked repository can be anything.
	if (!rest[2].includes("aem")) {
		out({ type: "log", level: "error", message: `No AEM project in ${rest[2]}` });
		end(false);
	}
	out({
		type: "migration-scan",
		scan: {
			platform: "cloud",
			components: [
				{
					resourceType: "site/components/byline",
					name: "byline",
					title: "Byline",
					path: "ui.apps/src/main/content/jcr_root/apps/site/components/byline",
					builtOn: "core/wcm/components/image/v3/image",
					dialog: "touch",
					htl: 1,
					jsp: 0,
					slingModel: true,
					uses: 7,
					pages: 7,
					kind: "agent",
					becomes: "byline",
					why: "Has 1 HTL file, a Sling Model, its own dialog.",
				},
			],
			pages: 127,
			fragments: 37,
			templates: { editable: 5, static: 0 },
			policies: 60,
			styles: 114,
			stylesheets: 98,
			redirects: 15,
			backend: { slingModels: 5, servlets: 0, osgiConfigs: 9 },
		},
	});
	end();
} else if (cmd === "inspect") {
	out({
		type: "inventory",
		inventory: {
			kind: "document",
			content: { source: "Google Drive", url: "https://drive.google.com/x" },
			blocks: [
				{ name: "hero", js: true, css: true, model: false, preview: false, variants: ["dark"] },
			],
			components: { definitions: 0, models: 0, filters: 0 },
			thirdParties: [{ name: "Google Tag Manager", files: ["scripts/delayed.js"] }],
			analytics: {
				dataLayer: [],
				events: [],
				metadata: [],
				rum: [],
				ids: [{ name: "GTM-ABC1234", files: ["scripts/delayed.js"] }],
			},
			setup: [],
			styles: { tokens: 2, fonts: [] },
			icons: 0,
		},
	});
	end();
} else if (cmd === "content" && sub === "propose") {
	const file = `tmp/eds-cli/content/${rest[2].slice(1) || "index"}-1700000000.html`;
	const change = rest.find((a) => a.startsWith("--change="))?.slice(9);
	out({
		type: "content-proposal",
		path: rest[2],
		file,
		note: `Changed: ${change}`,
		sections: [{ section: 1, before: "Old title", after: "New title" }],
	});
	end();
} else if (cmd === "content" && sub === "list") {
	if (process.env.FAKE_EDS_LIST_ERROR) {
		out({ type: "log", level: "error", message: process.env.FAKE_EDS_LIST_ERROR });
		end(false);
	}
	// FAKE_EDS_LIST_GATE: the list is read, but isn't given until this file is there.
	const gate = process.env.FAKE_EDS_LIST_GATE;
	while (gate && !existsSync(gate)) await new Promise((r) => setTimeout(r, 20));
	const page = (path, state, modified, published) => ({
		at: path,
		path,
		title: null,
		state,
		modified,
		modifiedBy: "Ann",
		published,
		editor: `https://da.live/edit#/acme/site${path}`,
	});
	const [early, late] = ["2026-01-02T00:00:00.000Z", "2026-01-03T00:00:00.000Z"];
	out({
		type: "site-pages",
		source: "da",
		pages: [
			page("/index", "live", early, late),
			page("/quiz", "changed", late, early),
			page("/blog/post", "new", late, null),
		],
		more: false,
	});
	end();
} else if (cmd === "audit" && sub === "site") {
	out({ type: "site-audit-progress", done: 10, found: 42 });
	// FAKE_EDS_AUDIT_GATE: the crawl goes on until this file is there.
	const gate = process.env.FAKE_EDS_AUDIT_GATE;
	while (gate && !existsSync(gate)) await new Promise((r) => setTimeout(r, 20));
	if (process.env.FAKE_EDS_AUDIT_ERROR) {
		out({ type: "log", level: "error", message: process.env.FAKE_EDS_AUDIT_ERROR });
		end(false);
	}
	const domain = rest[rest.indexOf("--domain") + 1];
	out({
		type: "site-audit",
		origin: `https://${domain}`,
		pages: [],
		addresses: [],
		deadRedirects: [],
		sitemap: { missing: ["/products"], parts: ["/nav", "/footer"] },
		more: false,
	});
	end();
} else if (cmd === "sitemap" && process.env.FAKE_EDS_SITEMAP_ERROR) {
	out({ type: "log", level: "error", message: process.env.FAKE_EDS_SITEMAP_ERROR });
	end(false);
} else if (cmd === "sitemap" && sub === "setup") {
	out({
		type: "sitemap-setup",
		from: "none",
		files: ["helix-query.yaml"],
		removed: [],
		leftOut: ["/products"],
	});
	if (!process.env.FAKE_EDS_SITEMAP_SAME)
		out({ type: "pushed", branch: rest[rest.indexOf("--branch") + 1] });
	end();
} else if (cmd === "sitemap" && sub === "apply") {
	out({ type: "sitemap-applied", org: "acme", site: "site" });
	end();
} else if (cmd === "content" && sub === "put") {
	out({
		type: "content-saved",
		path: rest[2],
		preview: `https://main--site--acme.aem.page${rest[2]}`,
	});
	end();
} else if (cmd === "template" && sub === "page") {
	const page = rest.find((a) => a.startsWith("--path=")).slice(7);
	if (page === "/taken") {
		const message = "There is a page at /taken already. Pick another address.";
		out({ type: "log", level: "error", message });
		end(false);
	}
	out({
		type: "page-created",
		path: page,
		editor: `https://da.live/edit#/acme/site${page}`,
		preview: `https://main--site--acme.aem.page${page}`,
	});
	end();
} else if (cmd === "ue" && sub === "open") {
	out({ type: "ue-link", path: rest[2], url: `https://editor.example.com${rest[2]}` });
	end();
} else if (cmd === "preview") {
	const status = Number(process.env.FAKE_EDS_PREVIEW_STATUS || 200);
	if (status !== 200) out({ type: "log", level: "error", message: `Preview answered ${status}` });
	out({ type: "admin", action: "preview", path: sub, ok: status === 200, status, url: null });
	end(status === 200);
} else if (cmd === "publish" || (cmd === "content" && sub === "publish")) {
	out({
		type: "admin",
		action: "live",
		path: rest.find((a) => a.startsWith("/")),
		ok: true,
		status: 200,
		url: null,
	});
	end();
} else if (cmd === "rum" && sub === "--sites") {
	out({
		type: "rum-sites",
		sites: [
			{ host: "www.example.com", from: "the live site's own address" },
			{ host: "main--site--acme.aem.live", from: "the repository on aem.live" },
		],
	});
	end();
} else if (cmd === "repo" && sub === "check") {
	out({
		type: "repo-check",
		repo: "acme/site",
		branch: "main",
		checks: [
			{
				name: "Pull request before merging",
				status: "pass",
				message: "Changes reach the branch through a pull request",
			},
			{ name: "Approval required", status: "pass", message: "1 approving review before merging" },
			{
				name: "Code owner review",
				status: "warn",
				message:
					"Any approval counts, not only a developer's. Turn on Require review from Code Owners",
			},
			{
				name: "CODEOWNERS",
				status: "warn",
				message: "No CODEOWNERS file. Run eds scaffold codeowners",
			},
			{ name: "Required checks", status: "pass", message: "EDS checks" },
			{
				name: "Force push and deletion blocked",
				status: "pass",
				message: "History can't be rewritten and the branch can't be deleted",
			},
		],
	});
	end();
} else if (cmd === "draft" && sub === "list") {
	out({ type: "drafts", drafts });
	end();
} else if (cmd === "block" && sub === "from-design") {
	const name = rest[rest.indexOf("--name") + 1];
	if (name === "signedout") {
		out({ type: "log", level: "info", message: "Running Claude Code - live log:" });
		out({ type: "log", level: "error", message: "Not logged in · Please run /login" });
		out({
			type: "log",
			level: "error",
			message: 'No draft was produced for "signedout": see the log above.',
		});
		end(false);
	}
	if (name === "broken") {
		out({ type: "log", level: "error", message: "The agent didn't write any files." });
		end(false);
	}
	// FAKE_EDS_DELAY: take this long, so tests can watch jobs overlap or queue.
	setTimeout(
		() => {
			out({ type: "agent", tool: "Write", label: `✎ blocks/${name}/${name}.css`, durationMs: 12 });
			out({
				type: "agent-result",
				agent: "claude",
				durationMs: 1500,
				costUsd: 0.021,
				models: ["claude-haiku-4-5"],
				tokens: { input: 1200, output: 3400, cacheRead: 50000, cacheWrite: 800 },
				limits: [
					{
						window: "five_hour",
						usedPercent: 42,
						resetsAt: "2026-11-12T18:00:00.000Z",
						status: "allowed",
					},
				],
			});
			out({
				type: "draft",
				name,
				version: 1,
				ok: true,
				dir: `tmp/eds-cli/drafts/${name}/v1`,
				files: [`${name}.css`],
			});
			end();
		},
		Number(process.env.FAKE_EDS_DELAY || 0),
	);
} else if (cmd === "ask") {
	// FAKE_EDS_ASK_LOG: where to copy the --input JSON, so tests can see what was sent.
	const input = JSON.parse(readFileSync(rest[rest.indexOf("--input") + 1], "utf-8"));
	if (process.env.FAKE_EDS_ASK_LOG)
		appendFileSync(process.env.FAKE_EDS_ASK_LOG, `${JSON.stringify(input)}\n`);
	out({ type: "agent-result", agent: "claude", models: ["claude-sonnet-5-5"] });
	if (input.message.includes("fail")) {
		out({ type: "log", level: "error", message: "Not logged in · Please run /login" });
		end(false);
	}
	// "build" proposes a block, "change" a change to hero; "yes" accepts what waits (input.pending).
	let action = input.message.includes("build")
		? { type: "block", design: "https://www.figma.com/design/abc/File?node-id=1-2", name: "cards" }
		: input.message.includes("change")
			? { type: "refine", name: "hero", feedback: "Bigger headline" }
			: undefined;
	if (input.message.includes("files") && input.actions?.includes("change"))
		action = { type: "change", change: "Add a promo block" };
	const accepts = input.pending && /^(yes|tak|ok)\b/i.test(input.message) ? { accepts: true } : {};
	// FAKE_EDS_ASK_DELAY: take this long to answer, so tests can send while it works.
	setTimeout(
		() => {
			out({
				type: "answer",
				text: `You said: ${input.message}`,
				...(action ? { action } : {}),
				...accepts,
			});
			end();
		},
		Number(process.env.FAKE_EDS_ASK_DELAY || 0),
	);
} else if (cmd === "change" && sub === "accept") {
	const branch = rest.includes("--branch")
		? rest[rest.indexOf("--branch") + 1]
		: `change/${rest[2]}`;
	const title = "feat(blocks): add promo";
	out({
		type: "change-accepted",
		id: rest[2],
		branch,
		commit: "abc1234",
		pushed: false,
		title,
		body: "",
	});
	end();
} else if (cmd === "change" && sub === "discard") {
	out({ type: "discarded", name: rest[2] });
	end();
} else if (cmd === "change") {
	// propose, refine and show all answer with the change. FAKE_EDS_CHANGE_LOG: the --input JSON.
	if (rest.includes("--input") && process.env.FAKE_EDS_CHANGE_LOG)
		appendFileSync(
			process.env.FAKE_EDS_CHANGE_LOG,
			`${JSON.stringify(JSON.parse(readFileSync(rest[rest.indexOf("--input") + 1], "utf-8")))}\n`,
		);
	out({
		type: "change",
		id: sub === "propose" ? "abc-123456" : rest[2],
		status: "open",
		title: "feat(blocks): add promo",
		note: "Added the promo block.",
		files: [{ path: "blocks/promo/promo.js", status: "added", added: 1, removed: 0 }],
		diff: "diff --git a/blocks/promo/promo.js b/blocks/promo/promo.js\nnew file mode 100644\n--- /dev/null\n+++ b/blocks/promo/promo.js\n@@ -0,0 +1 @@\n+export default () => {};",
		skipped: [],
		warnings: [],
	});
	end();
} else if (cmd === "draft" && sub === "refine") {
	const i = rest.indexOf("--");
	out({
		type: "draft",
		name: rest[i + 1],
		version: 2,
		ok: true,
		dir: "x",
		files: [],
		feedback: rest[i + 2],
	});
	end();
} else if (cmd === "draft" && sub === "preview") {
	const port = Number(rest[rest.indexOf("--port") + 1]);
	const version = /^\d+$/.test(rest[3] ?? "") ? Number(rest[3]) : 1;
	const srv = http.createServer((_req, res) => res.end(`preview of ${rest[2]} v${version}`));
	srv.listen(port, "127.0.0.1", () => {
		out({ type: "preview", name: rest[2], url: `http://127.0.0.1:${port}/`, version });
	});
	process.on("SIGTERM", () => {
		srv.close();
		end();
	});
} else if (cmd === "issue" && sub === "tests") {
	out({
		type: "test-cases",
		block: rest[3],
		cases: [
			{ kind: "scenario", text: "The title shows in full" },
			{ kind: "edge", text: "A very long word" },
		],
	});
	end();
} else if (cmd === "draft" && sub === "check") {
	const lint = [{ tool: "stylelint", ok: true, output: "" }];
	out({ type: "draft-check", name: rest[2], version: 1, findings: [], lint });
	end();
} else if (cmd === "draft" && sub === "fidelity") {
	const files = ["design.png", "render.png"];
	for (const f of files) writeFileSync(f, "a picture");
	out({ type: "fidelity", name: rest[2], version: 1, percent: 2, width: 1440, files });
	end();
} else if (sub === "shot") {
	const file = `${process.cwd()}/shot.png`;
	writeFileSync(file, "a picture");
	out({ type: "element-shot", name: rest[2], element: rest[4], file });
	end();
} else if (cmd === "block" && sub === "docs") {
	if (rest[2] === "ghost") {
		out({ type: "log", level: "error", message: 'There is no block "ghost" in blocks/.' });
		end(false);
	}
	// FAKE_EDS_DOCS_SAME: the branch already has the README, so nothing is pushed.
	if (rest.includes("--branch") && !process.env.FAKE_EDS_DOCS_SAME)
		out({ type: "pushed", name: rest[2], version: 0, commit: "abc1234", pushed: true });
	const written = rest.includes("--write") || rest.includes("--branch");
	const about = rest.includes("--about") ? rest[rest.indexOf("--about") + 1] : null;
	out({
		type: "block-docs",
		blocks: [{ name: rest[2], about, readme: written ? "current" : "missing", fields: [] }],
	});
	end();
} else if (cmd === "block" && sub === "preview") {
	const port = Number(rest[rest.indexOf("--port") + 1]);
	const srv = http.createServer((_req, res) => res.end("a block"));
	const hero = { name: "hero", variants: ["dark"], sample: true };
	srv.listen(port, "127.0.0.1", () => {
		out({
			type: "preview",
			name: "gallery",
			url: `http://127.0.0.1:${port}/`,
			blocks: [{ ...hero, frame: "/__eds_frame/hero", page: "/__eds_block/hero" }],
		});
	});
	process.on("SIGTERM", () => {
		srv.close();
		end();
	});
} else if (cmd === "draft" && sub === "accept") {
	const branch = rest.includes("--on-branch")
		? `draft/${rest[2]}`
		: rest.includes("--branch")
			? rest[rest.indexOf("--branch") + 1]
			: undefined;
	out({
		type: "accepted",
		name: rest[2],
		version: 1,
		...(branch ? { commit: "abc1234", branch } : {}),
	});
	end();
} else if (cmd === "draft" && sub === "content") {
	out({
		type: "content",
		name: rest[2],
		version: 2,
		sample: true,
		html: `<table>\n<tr><td colspan="1">Hero</td></tr>\n<tr><td><h1>Hi</h1></td></tr>\n</table>`,
		text: "Hero\nHi",
	});
	end();
} else if (cmd === "draft" && sub === "undo") {
	if (rest[2] === "single") {
		out({ type: "log", level: "error", message: '"single" has no change to undo.' });
		end(false);
	} else {
		out({ type: "undone", name: rest[2], version: 1 });
		end();
	}
} else if (cmd === "draft" && sub === "reopen") {
	out({ type: "reopened", name: rest[2], version: 2 });
	end();
} else if (cmd === "draft" && sub === "update") {
	if (rest[2] === "clash") {
		out({
			type: "log",
			level: "error",
			message: "Updating draft/clash from the default branch conflicts in: blocks/clash/clash.css.",
		});
		end(false);
	}
	out({
		type: "updated",
		name: rest[2],
		branch: `draft/${rest[2]}`,
		commit: "abc",
		merged: 2,
		pushed: true,
	});
	end();
} else if (cmd === "draft" && sub === "discard") {
	out({ type: "discarded", name: rest[2] });
	end();
} else {
	out({ type: "log", level: "error", message: `fake eds: unknown command ${rest.join(" ")}` });
	end(false);
}
