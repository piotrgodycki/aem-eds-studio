import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { type Context, Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { aemConnections, connectAem, disconnectAem } from "./aem-connection.js";
import { AemSignInNeeded, aemFlags } from "./aem-content.js";
import { authState, cancelAuth, sendAuthCode, startAuth } from "./agent-auth.js";
import { type Board, fetchBoard, finished, previewUrl } from "./board.js";
import { cacheArgs, cacheRequest } from "./cache.js";
import { type CdnConfig, cdnPlaces, pickCdn, setupType } from "./cdn.js";
import { changeState, endChange, openChangeOf, startChange } from "./changes.js";
import {
	type ChatAction,
	chatFilesDir,
	deleteThread,
	getThread,
	heldBy,
	listThreads,
	pauseCard,
	resumeCard,
	resumeFreed,
	runProposal,
	sendMessage,
} from "./chat.js";
import {
	catchUpBranch,
	changeStaged,
	codeBranches,
	codeSources,
	codeState,
	commitCode,
	commitRequest,
	currentBranch,
	FileChanged,
	fetchCode,
	makeFolder,
	moveCode,
	pushCode,
	readCode,
	readGit,
	switchBranch,
	writeCode,
} from "./code.js";
import {
	addComment,
	commentFilesDir,
	dropComments,
	listComments,
	markAsked,
	resolveComment,
} from "./comments.js";
import { aemSite, contentInfo, contentLink, daSite } from "./content-link.js";
import {
	createPairCode,
	DEVICE_COOKIE,
	deviceFor,
	listDevices,
	networkAddresses,
	networkPort,
	pairDevice,
	revokeDevice,
} from "./devices.js";
import { type EdsEvent, MIN_EDS_VERSION, resolveEds } from "./eds.js";
import {
	type Environment,
	environments,
	liveEnvironment,
	pickEnvironment,
	siteOf,
} from "./environments.js";
import {
	disconnectFigma,
	figmaAccess,
	figmaStatus,
	saveFigmaApp,
	saveFigmaToken,
	startFigmaSignIn,
} from "./figma-auth.js";
import {
	closeAsDone,
	closeIssue,
	collaborators,
	defaultBranch,
	githubStatus,
	githubToken,
	leaveProgress,
	listPulls,
	listRepos,
	NotConnected,
	openIssue,
	openPull,
	pullForBranch,
	pullsFrom,
	repoFromGit,
	repoRole,
	saveGithubToken,
	saveQaFile,
	setPausedLabel,
	setStatusLabel,
	updateTime,
	viewerLogin,
} from "./github.js";
import { deviceFlowState, signOut, startDeviceFlow } from "./github-auth.js";
import { liveSite, readGtmSheet, sheetPath } from "./gtm-sheet.js";
import { projectHistory } from "./history.js";
import { listIcons, readIcon } from "./icons.js";
import { insideDir, refuseLinksOut } from "./inside.js";
import { fetchJiraBoard, jiraLine } from "./jira-board.js";
import {
	followJob,
	getJob,
	type Job,
	listJobs,
	liveJobsOn,
	projectBusy,
	startJob,
	stopJob,
	waitForEvent,
	waitForJob,
} from "./jobs.js";
import { editLinked, linkFolder, linkGithub, refreshLinked } from "./linked.js";
import { KEY_COOKIE, type LocalKey } from "./local-key.js";
import { log, recentLog } from "./log.js";
import { type DraftLike, projectMetrics } from "./metrics.js";
import { DEFAULT_MIGRATION_HOURS, migrationHours } from "./migration.js";
import {
	acceptedIssue,
	githubBody,
	githubFiles,
	githubLabels,
	isDefaultTemplate,
	issueFilesDir,
	htmlBody as issueHtml,
	jiraBody as issueJira,
	issueNotes,
	issueTargets,
	issueTemplate,
	kindOf,
	postToSlack,
	readIssueFiles,
	saveIssueFiles,
	slackText,
	TICKET_TYPE,
	templateFor,
	templatesFor,
	ticketFiles,
} from "./new-issue.js";
import { addNote, asFeedback, listNotes, removeNotes } from "./notes.js";
import { pageMetaArg, readPageMeta } from "./page-meta.js";
import { aemToken, cdnPurgeKey, daToken, rumKey, slackWebhook } from "./project-secrets.js";
import {
	addGithubProject,
	addLocalProject,
	getProject,
	type Project,
	readProjects,
	removeProject,
	updateProject,
} from "./projects.js";
import { PUBLISH_LABEL, publishBody, publishTitle } from "./publish-request.js";
import { type Design, type DraftCheck, madeBy } from "./pull-evidence.js";
import { pullBody, type Shot } from "./pull-text.js";
import {
	htmlBody,
	issueBody,
	issueTitle,
	jiraBody,
	previewLink,
	type QaReport,
	reportTests,
	reportText,
	reportValues,
} from "./qa-report.js";
import { type CheckedPage, listReleases, releaseUnderWay, startRelease } from "./release-run.js";
import { fetchReleasable } from "./releases.js";
import { isOn, readSettings, updateSettings } from "./settings.js";
import { type AgentInfo, setupChecks } from "./setup.js";
import {
	applySettings,
	exportSettings,
	importPreview,
	importSettings,
	parseExport,
	sharedFields,
} from "./shared-settings.js";
import {
	crawlState,
	hostsOf,
	notePull,
	oldAddresses,
	productionDomain,
	readCheck,
	readOld,
	sitemapArgs,
	startCrawl,
} from "./site-checks.js";
import { keptSitePages, notePage, type SitePages, sitePages } from "./site-pages.js";
import { setTailscaleServe, tailscaleState } from "./tailscale.js";
import { freshTeam, teamQueue } from "./team-files.js";
import { revertSettings, shareSettings, syncSettings } from "./team-settings.js";
import {
	revertTemplate,
	shareOf,
	sharePulls,
	shareTemplate,
	syncTeam,
	unshareTemplate,
} from "./team-templates.js";
import {
	blockFields,
	deleteTemplate,
	listTemplates,
	saveTemplate,
	specFile,
	templatePicture,
} from "./templates.js";
import {
	estimateQuestion,
	manualStatus,
	minutes,
	readSuggestion,
	timeNote,
} from "./ticket-time.js";
import {
	clearTrackerToken,
	openTicket,
	saveTrackerToken,
	tracker,
	trackerToken,
	trackerTokenStatus,
} from "./tracker.js";
import { readUsage, summarize } from "./usage.js";
import * as v from "./validate.js";
import { whatsNew } from "./whats-new.js";

/** Images from the chat and from comments the page may show. SVG is left out: it can carry scripts. */
const IMAGE_TYPES: Record<string, string> = {
	".png": "image/png",
	".jpg": "image/jpeg",
	".jpeg": "image/jpeg",
	".webp": "image/webp",
	".gif": "image/gif",
};

/** A saved image as a response, or null when there is none by that name to show. */
async function savedImage(dir: string, name: string): Promise<Response | null> {
	const type = IMAGE_TYPES[path.extname(name).toLowerCase()];
	if (!type || !/^[\w-][\w.-]*$/.test(name) || !existsSync(path.join(dir, name))) return null;
	return new Response(new Uint8Array(await readFile(path.join(dir, name))), {
		headers: { "content-type": type, "x-content-type-options": "nosniff" },
	});
}

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

/**
 * What a paired device may do over the network: read, chat, and start or
 * change a draft (the yes to a proposal). Settings, tokens, projects, accepting
 * into the repository and managing devices stay on the computer.
 */
const DEVICE_ROUTES: Array<[method: string, path: RegExp]> = [
	["GET", /^\/api\/(status|settings|agents|setup|usage|projects|jobs|device)$/],
	[
		"GET",
		/^\/api\/projects\/[^/]+(\/(board|blocks|cdn|cdn-check|chats|drafts|history|pulls|jobs|role|inventory|migration|releases|pages|checks))?$/,
	],
	["GET", /^\/api\/projects\/[^/]+\/chats\/[^/]+(\/files\/[^/]+)?$/],
	["GET", /^\/api\/projects\/[^/]+\/drafts\/[^/]+\/(pull|notes|comments|content)$/],
	["GET", /^\/api\/projects\/[^/]+\/drafts\/[^/]+\/comments\/files\/[^/]+$/],
	["PATCH", /^\/api\/projects\/[^/]+\/drafts\/[^/]+\/comments\/[^/]+$/],
	["GET", /^\/api\/projects\/[^/]+\/changes\/[^/]+$/],
	["GET", /^\/api\/jobs\/[^/]+(\/events)?$/],
	["POST", /^\/api\/projects\/[^/]+\/(chats|drafts|checks)$/],
	["POST", /^\/api\/projects\/[^/]+\/chats\/[^/]+\/run$/],
	["GET", /^\/api\/projects\/[^/]+\/blocks\/[^/]+\/docs$/],
	["POST", /^\/api\/projects\/[^/]+\/blocks\/[^/]+\/track$/],
	[
		"POST",
		/^\/api\/projects\/[^/]+\/drafts\/[^/]+\/(refine|preview|notes|comments|comments\/fix|undo|element-shot|report)$/,
	],
	["GET", /^\/api\/projects\/[^/]+\/(content|pages\/preview)$/],
	["DELETE", /^\/api\/projects\/[^/]+\/drafts\/[^/]+\/notes\/[^/]+$/],
	["POST", /^\/api\/jobs\/[^/]+\/stop$/],
	["DELETE", /^\/api\/projects\/[^/]+\/chats\/[^/]+$/],
];
const deviceMayCall = (method: string, path: string) =>
	DEVICE_ROUTES.some(
		([m, re]) => (m === method || (m === "GET" && method === "HEAD")) && re.test(path),
	);

/** A request that came in on the network listener (start.ts passes `remote` in its env). */
const fromNetwork = (env: unknown) => (env as { remote?: boolean } | undefined)?.remote === true;

/**
 * The host and scheme the device used. Behind `tailscale serve` (a proxy on
 * this computer) they arrive as X-Forwarded-*; those headers are believed only
 * from a loopback peer, so a device can't claim another origin.
 */
function seenBy(c: { env: unknown; req: { header: (name: string) => string | undefined } }) {
	const peer = (c.env as { incoming?: { socket?: { remoteAddress?: string } } } | undefined)
		?.incoming?.socket?.remoteAddress;
	const proxied =
		fromNetwork(c.env) && ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(peer ?? "");
	return {
		host: (proxied && c.req.header("x-forwarded-host")) || c.req.header("host"),
		https: proxied && c.req.header("x-forwarded-proto") === "https",
	};
}

function cookie(header: string | undefined, name: string): string | undefined {
	for (const part of (header ?? "").split(";")) {
		const [k, ...v] = part.trim().split("=");
		if (k === name) return v.join("=");
	}
	return undefined;
}

const reserved = new Set<number>();

/** A finished job stays in the agents palette this long, so you see it ended. */
const RECENT_MS = 10 * 60_000;
const endedLately = (j: { endedAt?: string }) =>
	!!j.endedAt && Date.now() - new Date(j.endedAt).getTime() < RECENT_MS;

/** Whether `port` can be listened on at 127.0.0.1 right now; 0 asks the system for any free one. */
function tryPort(port: number): Promise<number | null> {
	return new Promise((resolve) => {
		const srv = net.createServer();
		srv.unref();
		srv.on("error", () => resolve(null));
		srv.listen(port, "127.0.0.1", () => {
			const addr = srv.address();
			const got = typeof addr === "object" && addr ? addr.port : null;
			srv.close(() => resolve(got));
		});
	});
}

/**
 * A free TCP port on 127.0.0.1 for a preview server: `preferred` (the port
 * set in Settings) when it is free, else any free one.
 */
export async function freePort(preferred?: number): Promise<number> {
	// Two previews starting at once must not get the same port.
	if (preferred && !reserved.has(preferred) && (await tryPort(preferred))) {
		reserved.add(preferred);
		return preferred;
	}
	for (;;) {
		const port = await tryPort(0);
		if (!port) throw new Error("No free port for the preview.");
		if (reserved.has(port)) continue;
		reserved.add(port);
		return port;
	}
}
/** Give a preview's port back when its job ends. */
export const releasePort = (port: number) => reserved.delete(port);

const blockLock = (projectId: string, name: string) => [`project:${projectId}:block:${name}`];
const projectLock = (projectId: string) => [`project:${projectId}`];

/** Agent and model flags for a job: the request's, else the project's default. */
function modelArgs(project: Project, body: Record<string, unknown>): string[] {
	const agent = v.agent(body.agent) ?? project.model?.agent;
	const model = v.model(body.model) ?? project.model?.model;
	return [...(agent ? ["--agent", agent] : []), ...(model ? ["--model", model] : [])];
}

/** The agents `eds agents` reports; throws the job's error when it fails. */
async function listAgents(): Promise<AgentInfo[]> {
	const job = await startJob({
		projectId: "studio",
		cwd: os.homedir(),
		kind: "agents",
		args: ["agents"],
	});
	const done = await waitForJob(job.id);
	const agents = done.events.find((e) => e.type === "agents")?.agents;
	if (!agents) throw new Error(jobError(done));
	return agents as AgentInfo[];
}

/** A draft as `eds draft list` reports it, as far as the server reads it. */
type ListedDraft = DraftLike & {
	name: string;
	branch?: string;
	source?: { designRef?: string; agent?: string; model?: string };
};

/** The project's drafts (`eds draft list`); throws the job's error when it fails. */
async function listDrafts(p: Project): Promise<ListedDraft[]> {
	const job = await startJob({
		projectId: p.id,
		cwd: p.path,
		kind: "list",
		args: ["draft", "list"],
	});
	const done = await waitForJob(job.id);
	const drafts = done.events.find((e) => e.type === "drafts")?.drafts;
	if (!drafts) throw new Error(jobError(done));
	return drafts as ListedDraft[];
}

export function createApp(opts: {
	/** What the page on this computer has to show; null leaves the API open, for tests. */
	key: LocalKey | null;
	webDir?: string;
	/** Start or stop the network listener when Network access is switched. */
	onNetworkAccess?: (on: boolean) => Promise<void>;
}) {
	const app = new Hono();
	// One preview per project: starting another stops the previous one.
	const previews = new Map<string, string>();
	/** The latest start per project: the next waits for it, so it knows which preview to stop. */
	const previewStarts = new Map<string, Promise<unknown>>();
	const startPreview = async (p: Project, args: string[]) => {
		const start = (previewStarts.get(p.id) ?? Promise.resolve()).then(async () => {
			const prev = previews.get(p.id);
			if (prev) stopJob(prev);
			const port = await freePort((await readSettings()).previewPort);
			try {
				const job = await startJob({
					projectId: p.id,
					cwd: p.path,
					kind: "preview",
					args: [...args, "--port", String(port)],
					timeoutMs: null,
				});
				previews.set(p.id, job.id);
				void waitForJob(job.id).then(() => releasePort(port));
				return job;
			} catch (err) {
				releasePort(port);
				throw err;
			}
		});
		previewStarts.set(
			p.id,
			start.catch(() => {}),
		);
		const job = await start;
		return { job, ev: await waitForEvent(job.id, "preview") };
	};

	// Local-only guard. The server listens on 127.0.0.1, but a web page in the
	// user's browser could still try to reach it (DNS rebinding, cross-site
	// form posts), so only our own host and origin get through, and writes
	// must be JSON. Another program can fake all of that, so the API also asks
	// for the key only the studio's own page has (local-key.ts).
	// On the network listener the host is this computer's address, so the
	// paired device's token is the guard instead: it rides in a SameSite=Strict
	// cookie for that address, which another site's page never gets to send.
	app.use("*", async (c, next) => {
		const remote = fromNetwork(c.env);
		const host = (c.req.header("host") ?? "").replace(/:\d+$/, "");
		if (!remote && !LOCAL_HOSTS.has(host)) return c.text("Forbidden host", 403);
		if (c.req.method !== "GET" && c.req.method !== "HEAD") {
			const origin = c.req.header("origin");
			if (origin) {
				let ok = false;
				try {
					ok = new URL(origin).host === seenBy(c).host;
				} catch {}
				if (!ok) return c.text("Forbidden origin", 403);
			}
			if (!(c.req.header("content-type") ?? "").startsWith("application/json"))
				return c.text("Expected JSON", 415);
		}
		if (
			!remote &&
			c.req.path.startsWith("/api/") &&
			opts.key &&
			!opts.key.matches(cookie(c.req.header("cookie"), KEY_COOKIE))
		)
			return c.json({ error: "Open the studio again from its own link.", locked: true }, 401);
		if (remote && c.req.path.startsWith("/api/") && c.req.path !== "/api/pair") {
			if (!(await deviceFor(cookie(c.req.header("cookie"), DEVICE_COOKIE))))
				return c.json({ error: "Pair this device with the studio first.", unpaired: true }, 401);
			if (!deviceMayCall(c.req.method, c.req.path))
				return c.json({ error: "This works only on the computer running the studio." }, 403);
		}
		await next();
	});

	// The id names files in the studio's folder (chats, comments, releases), so it can't be a path.
	app.use("/api/projects/:id/*", async (c, next) => {
		if (!/^[\w-]+$/.test(c.req.param("id"))) throw new v.InputError("No such project.");
		await next();
	});

	// A browser trades its one-time link for the key. A used link still opens the
	// page, which says where to find a new one.
	app.get("/open/:code", (c) => {
		if (!fromNetwork(c.env) && opts.key?.redeem(c.req.param("code")))
			c.header("set-cookie", `${KEY_COOKIE}=${opts.key.value}; Path=/; HttpOnly; SameSite=Strict`);
		return c.redirect("/");
	});

	app.onError((err, c) => {
		const where = `${c.req.method} ${c.req.path}`;
		if (err instanceof FileChanged) return c.json({ error: err.message }, 409);
		if (err instanceof v.InputError) {
			log.warn(`${where}: ${err.message}`);
			// The page asks for the ticket, or offers the Adobe sign-in, when this is why.
			return c.json(
				{
					error: err.message,
					...(err instanceof v.TicketNeeded ? { ticket: true } : {}),
					...(err instanceof AemSignInNeeded ? { signIn: true } : {}),
				},
				400,
			);
		}
		log.error(`${where}: ${err.stack ?? err.message}`);
		return c.json({ error: err.message }, 500);
	});

	// ── the studio's own log (log.ts), on the computer only ──
	app.get("/api/logs", (c) => {
		const level = c.req.query("level");
		return c.json(recentLog(level === "warn" || level === "error" ? level : "info"));
	});
	// An error in the page: kept with the server's, so one log tells the whole story.
	app.post("/api/logs", async (c) => {
		const b = await body(c);
		log.error(`page: ${String(b.message ?? "").slice(0, 2000)}`);
		return c.json({ ok: true });
	});

	const body = async (c: { req: { json: () => Promise<unknown> } }) => {
		try {
			const b = await c.req.json();
			return b && typeof b === "object" ? (b as Record<string, unknown>) : {};
		} catch {
			return {};
		}
	};

	const project = async (id: string) => {
		const p = await getProject(id);
		if (!p) throw new v.InputError("No such project.");
		await refuseLinksOut(p.path);
		return p;
	};

	app.get("/api/status", async (c) => {
		const [eds, github] = await Promise.all([
			resolveEds().then(
				(e) => ({ ok: true, version: e.version }),
				(err: Error) => ({ ok: false, error: err.message }),
			),
			githubStatus(),
		]);
		return c.json({
			eds: { ...eds, min: MIN_EDS_VERSION },
			github,
			figma: { connected: !!(await figmaAccess()) },
		});
	});

	// ── app settings and the agents eds can drive (first-run tutorial) ──
	app.get("/api/settings", async (c) => c.json(await readSettings()));
	app.get("/api/whats-new", async (c) => c.json(await whatsNew()));
	// Figma's tokens and the app's secret are write-only from the page: never read back.
	app.get("/api/settings/figma", async (c) => c.json(await figmaStatus()));
	app.put("/api/settings/figma", async (c) => {
		await saveFigmaToken(v.figmaToken((await body(c)).token));
		return c.json(await figmaStatus());
	});
	app.put("/api/settings/figma/app", async (c) => {
		await saveFigmaApp(v.figmaApp(await body(c)));
		return c.json(await figmaStatus());
	});
	app.post("/api/settings/figma/sign-in", async (c) => {
		await startFigmaSignIn();
		return c.json(await figmaStatus());
	});
	app.delete("/api/settings/figma", async (c) => {
		await disconnectFigma();
		return c.json(await figmaStatus());
	});
	app.patch("/api/settings", async (c) => {
		const before = (await readSettings()).networkAccess === true;
		const next = await updateSettings(await body(c));
		const after = next.networkAccess === true;
		if (after !== before) await opts.onNetworkAccess?.(after);
		return c.json(next);
	});

	// ── network access: devices pair here, and are managed from the computer ──
	app.get("/api/network", async (c) =>
		c.json({
			on: (await readSettings()).networkAccess === true,
			port: networkPort(),
			addresses: networkAddresses(),
			devices: await listDevices(),
			tailscale: await tailscaleState(networkPort()),
		}),
	);
	// HTTPS through Tailscale: its link comes first, the plain addresses after it.
	app.post("/api/network/pair-code", async (c) => {
		const { code, expiresAt } = createPairCode();
		const ts = await tailscaleState(networkPort());
		const links = [
			...(ts.serving ? [`https://${ts.httpsName}/#/pair/${code}`] : []),
			...networkAddresses().map((a) => `http://${a}:${networkPort()}/#/pair/${code}`),
		];
		return c.json({ code, expiresAt, links });
	});
	app.post("/api/network/tailscale", async (c) => {
		await setTailscaleServe((await body(c)).on === true, networkPort());
		return c.json(await tailscaleState(networkPort()));
	});
	app.delete("/api/network/devices/:id", async (c) =>
		c.json({ revoked: await revokeDevice(c.req.param("id")) }),
	);
	// Which paired device the page runs on; none on the computer itself.
	app.get("/api/device", async (c) =>
		c.json({
			device: fromNetwork(c.env)
				? ((await deviceFor(cookie(c.req.header("cookie"), DEVICE_COOKIE))) ?? null)
				: null,
		}),
	);
	// A device trades its one-time code for its own token, kept in an HttpOnly cookie.
	app.post("/api/pair", async (c) => {
		const b = await body(c);
		const paired = await pairDevice(b.code, b.name);
		if (!paired) return c.json({ error: "That pairing code is wrong or has expired." }, 403);
		const secure = new URL(c.req.url).protocol === "https:" || seenBy(c).https;
		c.header(
			"set-cookie",
			`${DEVICE_COOKIE}=${paired.token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000${secure ? "; Secure" : ""}`,
		);
		return c.json({ device: paired.device });
	});
	app.get("/api/agents", async (c) => c.json(await listAgents()));
	app.get("/api/setup", async (c) => c.json(await setupChecks(listAgents)));

	// ── agent sign-in with the provider's own login (no terminal) ──
	app.get("/api/agents/:agent/login", (c) => c.json(authState(v.authAgent(c.req.param("agent")))));
	app.post("/api/agents/:agent/login", (c) => c.json(startAuth(v.authAgent(c.req.param("agent")))));
	app.post("/api/agents/:agent/login/code", async (c) => {
		const agent = v.authAgent(c.req.param("agent"));
		const code = v.authCode((await body(c)).code);
		try {
			return c.json(sendAuthCode(agent, code));
		} catch (err) {
			throw new v.InputError((err as Error).message);
		}
	});
	app.delete("/api/agents/:agent/login", (c) =>
		c.json(cancelAuth(v.authAgent(c.req.param("agent")))),
	);

	// ── AEM sign-in (Adobe's own page; the agent keeps the login) ──
	app.get("/api/aem/connections", async (c) => c.json(await aemConnections()));
	app.post("/api/aem/connections/:agent", async (c) =>
		c.json(await connectAem(c.req.param("agent"))),
	);
	app.delete("/api/aem/connections/:agent", async (c) =>
		c.json(await disconnectAem(c.req.param("agent"))),
	);

	// ── GitHub sign-in (device flow; the token never reaches the page) ──
	const flowView = (f: ReturnType<typeof deviceFlowState>) =>
		f && {
			state: f.state,
			userCode: f.userCode,
			verificationUri: f.verificationUri,
			expiresAt: f.expiresAt,
			error: f.error,
		};
	app.post("/api/github/connect", async (c) => {
		try {
			return c.json(flowView(await startDeviceFlow()));
		} catch (err) {
			return c.json({ error: (err as Error).message }, 400);
		}
	});
	app.get("/api/github/connect", (c) => c.json(flowView(deviceFlowState())));
	// A token pasted in Settings: checked with GitHub, then kept in the keychain; never read back.
	app.put("/api/github/token", async (c) =>
		c.json(await saveGithubToken(v.githubToken((await body(c)).token))),
	);
	app.post("/api/github/disconnect", async (c) => {
		await signOut();
		return c.json(await githubStatus());
	});

	// ── projects ──
	app.get("/api/projects", async (c) => c.json(await readProjects()));
	app.post("/api/projects", async (c) => {
		const b = await body(c);
		const p = b.repo ? await addGithubProject(v.repo(b.repo)) : await addLocalProject(b.path);
		// With the team's settings from the start, when the repository has them.
		return c.json((await teamSettings(p.id)).project, 201);
	});
	app.get("/api/projects/:id", async (c) => c.json(await project(c.req.param("id"))));
	app.patch("/api/projects/:id", async (c) => {
		const b = await body(c);
		const m = (b.model ?? {}) as Record<string, unknown>;
		return c.json(
			await updateProject(c.req.param("id"), (p) => ({
				...(b.model !== undefined
					? { model: { agent: v.agent(m.agent), model: v.model(m.model) } }
					: {}),
				...("name" in b ? { name: v.projectName(b.name) } : {}),
				...("ticketKey" in b ? { ticketKey: v.ticketKey(b.ticketKey) } : {}),
				...("content" in b ? { content: contentLink(b.content) } : {}),
				...("environments" in b ? { environments: environments(b.environments) } : {}),
				...("rumDomain" in b ? { rumDomain: v.rumDomain(b.rumDomain) } : {}),
				...("tracker" in b ? { tracker: tracker(b.tracker) } : {}),
				...("linked" in b ? { linked: editLinked(p.linked ?? [], b.linked) } : {}),
				...("migrationHours" in b ? { migrationHours: migrationHours(b.migrationHours) } : {}),
			})),
		);
	});
	app.post("/api/projects/:id/linked", async (c) => {
		const p = await project(c.req.param("id"));
		const b = await body(c);
		const link = b.repo ? await linkGithub(v.repo(b.repo)) : linkFolder(b.path, p.path);
		// Added to what is linked now: a clone takes a while, and the project may have changed meanwhile.
		const changed = await updateProject(p.id, ({ linked = [] }) => {
			if (linked.some((l) => l.path === link.path))
				throw new v.InputError(`${link.name} is already linked.`);
			return { linked: [...linked, link] };
		});
		return c.json(changed, 201);
	});
	app.delete("/api/projects/:id", async (c) => {
		const id = c.req.param("id");
		const prev = previews.get(id);
		if (prev) stopJob(prev);
		return c.json({ removed: await removeProject(id) });
	});
	app.get("/api/github/repos", async (c) => c.json(await listRepos()));
	const repoOf = async (p: Project) =>
		p.source.type === "github" ? p.source.repo : await repoFromGit(p.path);
	// The GTM container ID from the content sheet `eds inspect` names, as the live site reads it.
	app.get("/api/projects/:id/gtm", async (c) => {
		const p = await project(c.req.param("id"));
		const sheet = sheetPath(c.req.query("sheet"));
		const repo = await repoOf(p);
		if (!repo)
			return c.json({ url: null, id: null, error: "No GitHub repository: no live site to read." });
		return c.json(await readGtmSheet(siteOf(repo, liveEnvironment(p)), sheet));
	});
	// Where the site's pages are edited: the saved link, else DA worked out from the repository.
	app.get("/api/projects/:id/content", async (c) => {
		const p = await project(c.req.param("id"));
		return c.json(await contentInfo(p.path, p.content, await repoOf(p)));
	});
	app.get("/api/projects/:id/export", async (c) => {
		const p = await project(c.req.param("id"));
		const settings = exportSettings(p, await repoOf(p));
		const file = `${settings.name.replace(/[^a-z0-9._-]+/gi, "-")}.studio.json`;
		return c.json(settings, 200, { "content-disposition": `attachment; filename="${file}"` });
	});
	app.post("/api/projects/import", async (c) => {
		const { project: p, created } = await importSettings(
			parseExport((await body(c)).settings),
			repoOf,
		);
		return c.json({ project: p, created }, created ? 201 : 200);
	});
	// The settings the team keeps in .studio.json (team-settings.ts): the page asks when a project opens.
	const teamSettings = async (id: string) => {
		const p = await project(id);
		const repo = await repoOf(p);
		return teamQueue(p.path, () => syncSettings(id, repo));
	};
	app.get("/api/projects/:id/team-settings", async (c) => {
		const p = await project(c.req.param("id"));
		await freshTeam(p.path);
		return c.json(await teamSettings(p.id));
	});
	app.post("/api/projects/:id/team-settings/share", async (c) => {
		const p = await project(c.req.param("id"));
		const repo = await repoOf(p);
		if (!repo) return c.json({ error: "This project has no GitHub repository." }, 400);
		const fields = sharedFields((await body(c)).fields);
		const { warning } = await teamQueue(p.path, () => shareSettings(p.id, repo, fields));
		return c.json({ ...(await teamSettings(p.id)), ...(warning ? { warning } : {}) });
	});
	app.post("/api/projects/:id/team-settings/revert", async (c) => {
		const p = await project(c.req.param("id"));
		await teamQueue(p.path, () => revertSettings(p.id));
		return c.json(await teamSettings(p.id));
	});
	// Settings from a file into this project: what would change, then the change.
	app.post("/api/projects/:id/import/preview", async (c) => {
		const p = await project(c.req.param("id"));
		return c.json(importPreview(p, parseExport((await body(c)).settings)));
	});
	app.post("/api/projects/:id/import", async (c) => {
		const p = await project(c.req.param("id"));
		return c.json(await applySettings(p.id, parseExport((await body(c)).settings).shared));
	});
	/** A screen read from the project's GitHub repository: 404 without one, 401 when GitHub isn't connected. */
	const fromGithub =
		(read: (repo: string, p: Project) => Promise<object>) => async (c: Context) => {
			const p = await project(c.req.param("id") ?? "");
			const repo = await repoOf(p);
			if (!repo)
				return c.json(
					{ error: "This project has no GitHub repository (no github.com origin)." },
					404,
				);
			try {
				return c.json(await read(repo, p));
			} catch (err) {
				if (err instanceof NotConnected)
					return c.json({ error: err.message, repo, connect: true }, 401);
				throw err;
			}
		};
	app.get("/api/projects/:id/board", async (c) => {
		const p = await project(c.req.param("id"));
		/** Not waited for: the board shows what it read, and the runs that start next. */
		const goOn = (board: Board) => {
			void resumeFreed(
				p.id,
				p.path,
				board.cards.filter((x) => x.kind !== "jira"),
				(a, thread, o) => runAction(p, thread, a, o),
			).catch((e: Error) => log.warn(`Couldn't go on with a resumed card: ${e.message}`));
			return board;
		};
		if (p.tracker?.kind !== "jira")
			return fromGithub(async (repo) => goOn(await fetchBoard(repo)))(c);
		const token = await trackerToken(p.id);
		return c.json(goOn(await fetchJiraBoard(p.tracker, p.ticketKey, token, await repoOf(p))));
	});

	// ── a card's status, estimate and time, all kept on GitHub (ticket-time.ts) ──
	/** A change to one card: needs the project's repository, and answers what the change left. */
	const onCard =
		(
			change: (
				repo: string,
				number: number,
				b: Record<string, unknown>,
				p: Project,
			) => Promise<object>,
		) =>
		async (c: Context) => {
			const p = await project(c.req.param("id") ?? "");
			const repo = await repoOf(p);
			if (!repo) return c.json({ error: "This project has no GitHub repository." }, 404);
			const number = v.issueNumbers([Number(c.req.param("number"))])[0];
			const b = c.req.method === "DELETE" ? {} : await body(c);
			return c.json(await change(repo, number, b, p));
		};
	app.put(
		"/api/projects/:id/board/:number/status",
		onCard(async (repo, number, b) => {
			// Done is GitHub's own state: an issue is closed, and a pull request gets there by merging.
			if (b.status === "done") {
				if (b.kind !== "issue") throw new v.InputError("A pull request is done once it is merged.");
				await setStatusLabel(repo, number, null);
				await closeAsDone(repo, number);
			} else await setStatusLabel(repo, number, manualStatus(b.status));
			return { ok: true };
		}),
	);
	// Pausing ends the agents' runs on the card, resuming asks them the same again.
	app.put(
		"/api/projects/:id/board/:number/paused",
		onCard(async (repo, number, b, p) => {
			const paused = b.paused === true;
			await setPausedLabel(repo, number, paused);
			if (paused) await pauseCard(p.id, number);
			else await resumeCard(p.id, p.path, number, (a, thread, o) => runAction(p, thread, a, o));
			return { ok: true };
		}),
	);
	app.post(
		"/api/projects/:id/board/:number/stop",
		onCard(async (repo, number, b, p) => {
			for (const job of liveJobsOn(p.id, number)) stopJob(job.id);
			if (b.kind === "issue") await leaveProgress(repo, number);
			return { ok: true };
		}),
	);
	app.put(
		"/api/projects/:id/board/:number/estimate",
		onCard(async (repo, number, b) => {
			const estimate = b.minutes === null ? null : minutes(b.minutes);
			return updateTime(repo, number, (t) => ({ ...t, estimate }));
		}),
	);
	app.post(
		"/api/projects/:id/board/:number/time",
		onCard(async (repo, number, b) => {
			const entry = { minutes: minutes(b.minutes), note: timeNote(b.note) };
			return updateTime(repo, number, (t, me) => ({
				...t,
				entries: [...t.entries, { by: me, at: new Date().toISOString(), ...entry }],
			}));
		}),
	);
	app.delete("/api/projects/:id/board/:number/time/:entry", (c) =>
		onCard(async (repo, number) => {
			const at = Number(c.req.param("entry"));
			return updateTime(repo, number, (t) => ({
				...t,
				entries: t.entries.filter((_, i) => i !== at),
			}));
		})(c),
	);
	// The agent reads the card and the code (eds ask, read-only) and answers with a range.
	// Finished cards with their estimate and real time go along, so it learns from the project.
	app.post(
		"/api/projects/:id/board/:number/estimate/suggest",
		onCard(async (repo, number, _b, p) => {
			const board = await fetchBoard(repo);
			const card = board.cards.find((x) => x.number === number);
			if (!card) throw new v.InputError(`#${number} is no longer on the board.`);
			const dir = path.join(p.path, "tmp", "eds-cli");
			await mkdir(dir, { recursive: true });
			const input = path.join(dir, `estimate-${Date.now()}.json`);
			const message = estimateQuestion(
				{
					...card,
					kind: card.kind === "pr" ? "pr" : "issue",
					labels: card.labels.map((l) => l.name),
				},
				finished(board.cards),
			);
			await writeFile(input, JSON.stringify({ message }));
			try {
				const job = await startJob({
					projectId: p.id,
					cwd: p.path,
					kind: "list",
					args: ["ask", "--input", input],
				});
				const answer = (await waitForJob(job.id)).events.find((e) => e.type === "answer");
				const suggested = readSuggestion(typeof answer?.text === "string" ? answer.text : "");
				if (!suggested) throw new Error("The agent gave no estimate. Try again, or type one.");
				return updateTime(repo, number, (t) => ({ ...t, suggested }));
			} finally {
				await rm(input, { force: true });
			}
		}),
	);

	// ── releases (releases.ts says what can go out, release-run.ts does it) ──
	app.get(
		"/api/projects/:id/releases",
		fromGithub(async (repo, p) => {
			const [releasable, releases] = await Promise.all([
				fetchReleasable(repo, siteOf(repo, liveEnvironment(p))),
				listReleases(p.id),
			]);
			return { ...releasable, releases };
		}),
	);
	// How the latest release goes, without asking GitHub again.
	app.get("/api/projects/:id/releases/latest", async (c) =>
		c.json((await listReleases((await project(c.req.param("id"))).id))[0] ?? null),
	);
	app.post("/api/projects/:id/releases", async (c) => {
		const p = await project(c.req.param("id"));
		const repo = await repoOf(p);
		if (!repo) return c.json({ error: "A release needs the project's GitHub repository." }, 400);
		const picked = v.releasePick(await body(c));
		// A release is always about the environment visitors see.
		const env = liveEnvironment(p);
		const site = siteOf(repo, env);
		// Asked again, since a check may have failed or a commit come in since the page was read.
		const now = await fetchReleasable(repo, site);
		const pulls = picked.pulls.map(({ number, sha }) => {
			const pr = now.pulls.find((x) => x.number === number);
			if (!pr) throw new v.InputError(`#${number} is no longer open.`);
			if (pr.waitsFor) throw new v.InputError(`#${number} can't go out: ${pr.waitsFor}.`);
			if (pr.sha !== sha)
				throw new v.InputError(`#${number} has new commits. Look at it again before releasing.`);
			return pr;
		});
		const pages = picked.pages.map((issue) => {
			const page = now.pages.find((x) => x.issue === issue);
			if (!page) throw new v.InputError(`The publish request #${issue} is no longer open.`);
			return { ...page, path: v.pagePath(page.path) };
		});
		const release = await startRelease(
			{
				projectId: p.id,
				repo,
				site,
				by: await viewerLogin().catch(() => null),
				notes: picked.notes,
				pulls,
				pages,
			},
			{
				checkLive: async (paths, blocks) => {
					const job = await startJob({
						projectId: p.id,
						cwd: p.path,
						kind: "list",
						args: [
							"audit",
							"live",
							...paths,
							...(env ? ["--domain", new URL(liveSite(site)).host] : []),
							...(blocks.length ? ["--blocks", ...blocks] : []),
						],
					});
					// It exits 1 when it finds a problem, so the result is read from its event.
					const done = await waitForJob(job.id);
					const result = done.events.find((e) => e.type === "live-check");
					if (!result) throw new Error(jobError(done));
					return result.pages as CheckedPage[];
				},
				publish: async (page) => {
					const result = await publishPage(p, repo, page.path, env, page.issue);
					if ("live" in result) return result.warning;
					throw new Error(result.error);
				},
			},
		);
		return c.json(release, 201);
	});

	// ── drafts ──
	// ── chat: threads kept here, each message one read-only `eds ask` turn ──
	app.get("/api/projects/:id/chats", async (c) => c.json(await listThreads(c.req.param("id"))));
	app.get("/api/projects/:id/chats/:thread", async (c) => {
		const t = await getThread(c.req.param("id"), c.req.param("thread"));
		return t ? c.json(t) : c.json({ error: "No such conversation." }, 404);
	});
	// An image attached in the chat, for the page to show; only from the thread's own folder.
	app.get("/api/projects/:id/chats/:thread/files/:file", async (c) => {
		const p = await project(c.req.param("id"));
		const dir = path.join(p.path, chatFilesDir(v.id(c.req.param("thread"))));
		return (await savedImage(dir, c.req.param("file"))) ?? c.json({ error: "No such file." }, 404);
	});
	app.delete("/api/projects/:id/chats/:thread", async (c) => {
		const p = await project(c.req.param("id"));
		await deleteThread(p.id, p.path, v.id(c.req.param("thread")));
		return c.json({ deleted: true });
	});
	app.post("/api/projects/:id/chats", async (c) => {
		const p = await project(c.req.param("id"));
		const b = await body(c);
		const pulls = v.pullNumbers(b.pulls);
		const issues = v.issueNumbers(b.issues);
		const sent = await sendMessage({
			projectId: p.id,
			cwd: p.path,
			threadId: b.thread === undefined ? undefined : v.id(b.thread),
			text: v.chatText(b.text),
			pulls,
			quotes: v.quotes(b.quotes),
			code: v.codeQuotes(b.code),
			threads: v.threadIds(b.threads),
			drafts: v.blockNames(b.drafts),
			blocks: v.blockNames(b.blocks),
			issues,
			jobs: v.jobIds(b.jobs),
			files: v.chatFiles(b.files),
			repo: pulls.length || issues.length ? await repoOf(p) : null,
			agent: v.agent(b.agent),
			model: v.model(b.model),
			role: v.workRole(b.role),
			// A yes in words to a change starts it here; a new block's form opens in the page.
			runAccepted: (a, threadId) => runAction(p, threadId, a),
		});
		return c.json(sent, 202);
	});

	// The check on a proposal: run it once, and remember it on the answer.
	app.post("/api/projects/:id/chats/:thread/run", async (c) => {
		const p = await project(c.req.param("id"));
		const b = await body(c);
		const at = typeof b.at === "string" ? b.at : "";
		return c.json(
			await runProposal(
				p.id,
				v.id(c.req.param("thread")),
				at,
				(a) => runAction(p, v.id(c.req.param("thread")), a, b),
				b.ticket,
			),
		);
	});

	// A change to project files the chat's agent made (eds change), by the run that made it.
	app.get("/api/projects/:id/changes/:job", async (c) => {
		const p = await project(c.req.param("id"));
		const state = await changeState(p.id, p.path, v.id(c.req.param("job")));
		return c.json({ ...state, pulls: !!(await repoOf(p)) });
	});
	/** Accept puts it on a branch of its own and, for a GitHub project, opens the pull request. */
	app.post("/api/projects/:id/changes/:job/accept", async (c) => {
		const p = await project(c.req.param("id"));
		const id = await openChangeOf(p.id, v.id(c.req.param("job")));
		if (!id)
			return c.json(
				{ error: "This change ended already, or goes on further down in the chat." },
				409,
			);
		const repo = await repoOf(p);
		// Checked first: accepting pushes the branch, and a change that is on a branch takes no more rounds.
		if (repo && !(await githubToken()))
			return c.json({ error: "Connect GitHub to open the pull request." }, 400);
		const ticket = p.source.type === "github" ? branchArgs(p, (await body(c)).ticket) : [];
		const job = await startJob({
			projectId: p.id,
			cwd: p.path,
			kind: "accept",
			args: ["change", "accept", id, ...ticket],
			locks: projectLock(p.id),
		});
		const done = await waitForJob(job.id);
		const accepted = done.events.find((e) => e.type === "change-accepted");
		if (!accepted) return c.json({ error: jobError(done) }, 500);
		const branch = String(accepted.branch);
		// A pull request that can't be opened leaves the change open, so Accept tries again.
		const pull = repo
			? await openPullWithScope(p, repo, branch, String(accepted.title), String(accepted.body))
			: undefined;
		await endChange(p.id, id, { ended: "accepted", branch, pull });
		return c.json({ state: "accepted", branch, ...(pull ? { pull } : {}) });
	});
	app.post("/api/projects/:id/changes/:job/discard", async (c) => {
		const p = await project(c.req.param("id"));
		const id = await openChangeOf(p.id, v.id(c.req.param("job")));
		if (!id)
			return c.json(
				{ error: "This change ended already, or goes on further down in the chat." },
				409,
			);
		const job = await startJob({
			projectId: p.id,
			cwd: p.path,
			kind: "list",
			args: ["change", "discard", id],
		});
		const done = await waitForJob(job.id);
		if (done.status !== "done") return c.json({ error: jobError(done) }, 500);
		await endChange(p.id, id, { ended: "discarded" });
		return c.json({ state: "discarded" });
	});

	// The blocks in the project's blocks/ folder, for @ in the chat.
	// The pictures in the project's icons/, for the Setup screen.
	app.get("/api/projects/:id/icons", async (c) =>
		c.json(await listIcons((await project(c.req.param("id"))).path)),
	);
	app.get("/api/projects/:id/icons/:file", async (c) => {
		const p = await project(c.req.param("id"));
		const icon = await readIcon(p.path, c.req.param("file"));
		if (!icon) return c.json({ error: "No such icon." }, 404);
		// An SVG can carry scripts. The page shows it in an <img>, where none run,
		// and the sandbox keeps them off when the address is opened on its own.
		return c.body(new Uint8Array(icon.bytes), 200, {
			"content-type": icon.type,
			"x-content-type-options": "nosniff",
			"content-security-policy": "sandbox; default-src 'none'; style-src 'unsafe-inline'",
		});
	});
	app.get("/api/projects/:id/blocks", async (c) => {
		const p = await project(c.req.param("id"));
		const dir = path.join(p.path, "blocks");
		const entries = existsSync(dir) ? await readdir(dir, { withFileTypes: true }) : [];
		return c.json(
			entries
				.filter((e) => e.isDirectory() && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(e.name))
				.map((e) => e.name)
				.sort(),
		);
	});

	// Every block with its variants, for the Blocks screen to frame. A draft's preview replaces it.
	app.post("/api/projects/:id/blocks/preview", async (c) => {
		const p = await project(c.req.param("id"));
		const { job, ev } = await startPreview(p, ["block", "preview", "--no-open"]);
		if (!ev) return c.json({ error: jobError(job) }, 500);
		return c.json({ url: ev.url, blocks: ev.blocks });
	});

	// Analytics picked for a block (eds track block --draft): the draft's next version.
	app.post("/api/projects/:id/blocks/:name/track", async (c) => {
		const p = await project(c.req.param("id"));
		const name = v.blockName(c.req.param("name"));
		const b = await body(c);
		const starts = !existsSync(path.join(p.path, "tmp", "eds-cli", "drafts", name, "draft.json"));
		const job = await startJob({
			projectId: p.id,
			cwd: p.path,
			kind: "change",
			block: name,
			args: [
				"track",
				"block",
				name,
				...v.trackArgs(b),
				"--draft",
				// Nothing is pushed while the draft is reviewed: its branch goes up at Accept.
				...((await repoOf(p)) && starts ? branchArgs(p, b.ticket) : []),
			],
			locks: blockLock(p.id, name),
		});
		return c.json(job, 202);
	});

	/** Runs `eds block docs` on one block; `pushed` says whether it put a commit on GitHub. */
	const runBlockDocs = async (p: Project, name: string, args: string[] = []) => {
		const job = await startJob({
			projectId: p.id,
			cwd: p.path,
			kind: "list",
			args: ["block", "docs", name, ...args],
			...(args.length ? { locks: projectLock(p.id) } : {}),
		});
		const done = await waitForJob(job.id);
		const result = done.events.find((e) => e.type === "block-docs");
		const docs = (result?.blocks as unknown[] | undefined)?.[0];
		if (!docs) throw new Error(jobError(done));
		return { docs, pushed: done.events.some((e) => e.type === "pushed") };
	};
	app.get("/api/projects/:id/blocks/:name/docs", async (c) => {
		const p = await project(c.req.param("id"));
		return c.json((await runBlockDocs(p, v.blockName(c.req.param("name")))).docs);
	});
	// The block's README, on a branch with a pull request; in a project without GitHub, in its folder.
	app.put("/api/projects/:id/blocks/:name/docs", async (c) => {
		const p = await project(c.req.param("id"));
		const name = v.blockName(c.req.param("name"));
		const b = await body(c);
		const about = b.about === undefined ? [] : ["--about", v.blockAbout(b.about)];
		const inFolder = async () => (await runBlockDocs(p, name, ["--write", ...about])).docs;
		const repo = await repoOf(p);
		if (!repo) return c.json({ docs: await inFolder() });
		const branch =
			v.ticketBranch(b.ticket, p.ticketKey) ??
			(await earlierDocsBranch(p, repo, name, v.docsBranch(b.branch, name))) ??
			`docs/${name}-${Date.now().toString(36)}`;
		// eds leaves the branch you are on alone, as your own changes are on it.
		if ((await currentBranch(p.path)) === branch)
			return c.json({
				docs: await inFolder(),
				note: `Written in your folder, as you are on ${branch}. Commit it in Code.`,
			});
		const { docs, pushed } = await runBlockDocs(p, name, ["--branch", branch, ...about]);
		const onGithub = () =>
			readGit(p.path, ["rev-parse", "--verify", "--quiet", `refs/remotes/origin/${branch}`]).then(
				() => true,
				() => false,
			);
		if (!pushed && !(await onGithub()))
			return c.json({ docs, note: "The repository already says this. Pull it in Code." });
		try {
			const pull = await openPullWithScope(
				p,
				repo,
				branch,
				`docs(blocks): ${name}`,
				`The documentation of \`${name}\` in \`blocks/${name}/README.md\`, read from its code by \`eds block docs\`.`,
			);
			return c.json({ docs, branch, pull });
		} catch (err) {
			// The branch is pushed: with its name the page can ask for the pull request again.
			return c.json({ docs, branch, error: (err as Error).message });
		}
	});
	/** The branch of an earlier save, or of the block's open documentation pull request, while a commit can go on it. */
	const earlierDocsBranch = async (p: Project, repo: string, name: string, given?: string) => {
		const prefix = `docs/${name}-`;
		const branch =
			given ??
			(await pullsFrom(repo, prefix)).find((pull) =>
				/^[a-z0-9]+$/.test(pull.branch.slice(prefix.length)),
			)?.branch;
		return branch && (await catchUpBranch(p.path, branch)) ? branch : undefined;
	};

	// The project's own events (.edsrc.json) and the blocks that push each one.
	app.get("/api/projects/:id/events", async (c) => {
		const p = await project(c.req.param("id"));
		const job = await startJob({
			projectId: p.id,
			cwd: p.path,
			kind: "list",
			args: ["track", "events"],
		});
		const done = await waitForJob(job.id);
		const result = done.events.find((e) => e.type === "events");
		if (!result) return c.json({ error: jobError(done) }, 500);
		return c.json({ defs: result.defs ?? {}, uses: result.uses ?? {} });
	});

	// Save or remove one event: the kit writes .edsrc.json and every block that pushes it, in one run,
	// on its own branch for a GitHub project (the page asks for the pull request when it ends).
	const saveEvent = async (p: Project, name: string, args: string[], ticket: unknown) => {
		const repo = await repoOf(p);
		const branch = repo
			? (v.ticketBranch(ticket, p.ticketKey) ??
				`events/${name.replace(/[^\w-]/g, "-")}-${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "")}`)
			: null;
		const job = await startJob({
			projectId: p.id,
			cwd: p.path,
			kind: "change",
			subject: name,
			args: ["track", "event", name, ...args, ...(branch ? ["--branch", branch] : [])],
			locks: projectLock(p.id),
		});
		return { job, branch };
	};
	app.put("/api/projects/:id/events/:name", async (c) => {
		const p = await project(c.req.param("id"));
		const name = v.eventName(c.req.param("name"));
		const b = await body(c);
		return c.json(await saveEvent(p, name, ["--fields", v.eventFields(b.fields)], b.ticket), 202);
	});
	app.delete("/api/projects/:id/events/:name", async (c) => {
		const p = await project(c.req.param("id"));
		const name = v.eventName(c.req.param("name"));
		return c.json(await saveEvent(p, name, ["--remove"], undefined), 202);
	});
	// Every pull request the studio opens ends with What to test (eds pr scope), so QA
	// sees the blocks it touches and their pages. Without it the pull request still opens.
	// Above it is the Jira issue the branch or the title names, for a project with its issues there.
	const openPullWithScope = async (
		p: Project,
		repo: string,
		branch: string,
		title: string,
		body: string,
		reviewers: string[] = [],
	) => {
		const job = await startJob({
			projectId: p.id,
			cwd: p.path,
			kind: "list",
			args: ["pr", "scope", "--head", branch, ...(p.rumDomain ? ["--domain", p.rumDomain] : [])],
		});
		const scope = (await waitForJob(job.id)).events.find((e) => e.type === "pr-scope");
		const markdown = typeof scope?.markdown === "string" ? scope.markdown : "";
		const text = [body, jiraLine(p.tracker, p.ticketKey, { branch, title }), markdown]
			.filter(Boolean)
			.join("\n\n");
		return openPull(repo, branch, title, text, reviewers);
	};

	// ── the Code screen (code.ts), on the computer only ──
	app.get("/api/projects/:id/code", async (c) => {
		const p = await project(c.req.param("id"));
		return c.json({ ...(await codeState(p.path)), pulls: !!(await repoOf(p)) });
	});
	app.get("/api/projects/:id/code/sources", async (c) =>
		c.json(await codeSources((await project(c.req.param("id"))).path)),
	);
	app.get("/api/projects/:id/code/file", async (c) =>
		c.json(await readCode((await project(c.req.param("id"))).path, c.req.query("path"))),
	);
	app.put("/api/projects/:id/code/file", async (c) =>
		c.json(await writeCode((await project(c.req.param("id"))).path, await body(c))),
	);
	app.post("/api/projects/:id/code/folder", async (c) => {
		await makeFolder((await project(c.req.param("id"))).path, (await body(c)).path);
		return c.json({ ok: true });
	});
	/** Move or rename a file or a folder. */
	app.post("/api/projects/:id/code/move", async (c) => {
		await moveCode((await project(c.req.param("id"))).path, await body(c));
		return c.json({ ok: true });
	});
	/** Stage, unstage or discard files. */
	app.post("/api/projects/:id/code/changes", async (c) => {
		await changeStaged((await project(c.req.param("id"))).path, await body(c));
		return c.json({ ok: true });
	});
	app.get("/api/projects/:id/code/branches", async (c) =>
		c.json(await codeBranches((await project(c.req.param("id"))).path)),
	);
	app.post("/api/projects/:id/code/fetch", async (c) => {
		await fetchCode((await project(c.req.param("id"))).path);
		return c.json({ ok: true });
	});
	/** Switch to a branch, or with `create` start a new one. */
	app.post("/api/projects/:id/code/branch", async (c) => {
		const p = await project(c.req.param("id"));
		const b = await body(c);
		const ticket = b.ticket ? v.ticketBranch(b.ticket, p.ticketKey) : undefined;
		const branch = ticket ?? v.branch(b.branch);
		const busy = projectBusy(p.id);
		if (busy) return c.json({ error: `Wait with the branch: ${busy}.` }, 409);
		await switchBranch(p.path, {
			branch,
			create: !!b.create,
			...(b.from ? { from: v.branch(b.from) } : {}),
		});
		return c.json({ branch });
	});
	/** Commit what is staged, or all changes; with `pull`, push the branch and open its pull request too. */
	app.post("/api/projects/:id/code/commit", async (c) => {
		const p = await project(c.req.param("id"));
		const b = await body(c);
		const repo = b.pull ? await repoOf(p) : null;
		if (b.pull && !repo) return c.json({ error: "This project has no GitHub repository." }, 400);
		const commit = commitRequest(b);
		if (b.ticket) commit.branch = v.ticketBranch(b.ticket, p.ticketKey);
		const branch = await commitCode(p.path, commit);
		if (!repo) return c.json({ branch });
		await pushCode(p.path, branch);
		const [title, ...rest] = commit.message.split("\n");
		const pull = await openPullWithScope(p, repo, branch, title, rest.join("\n").trim());
		return c.json({ branch, pull });
	});

	app.post("/api/projects/:id/events/:name/pull", async (c) => {
		const p = await project(c.req.param("id"));
		const name = v.eventName(c.req.param("name"));
		const repo = await repoOf(p);
		if (!repo) return c.json({ error: "This project has no GitHub repository." }, 400);
		const branch = v.branch((await body(c)).branch);
		return c.json(
			await openPullWithScope(
				p,
				repo,
				branch,
				`Tracking: the ${name} event`,
				`The \`${name}\` event's fields, saved from EDSX Studio: \`.edsrc.json\` (\`events\`) and every block that pushes it, written by \`eds track event\`.`,
			),
		);
	});

	// What the studio saved a project: drafts, rounds, time to accept, agent time and cost.
	app.get("/api/projects/:id/metrics", async (c) => {
		const p = await project(c.req.param("id"));
		const days = Math.min(365, Math.max(1, Number(c.req.query("days")) || 30));
		const drafts = await listDrafts(p).catch(() => []);
		const usage = (await readUsage()).filter((u) => u.projectId === p.id);
		return c.json(projectMetrics(drafts, listJobs(p.id), usage, days));
	});

	// Whether a release is under way in any project, asked before the studio restarts.
	app.get("/api/releases/under-way", (c) => c.json({ underWay: releaseUnderWay() }));

	// Today's agent work across projects, for the agents palette.
	app.get("/api/metrics/today", async (c) => {
		const midnight = new Date();
		midnight.setHours(0, 0, 0, 0);
		const days = (Date.now() - midnight.getTime()) / 86_400_000;
		return c.json(projectMetrics([], listJobs(), await readUsage(), days).agents);
	});

	// The Performance tab: Core Web Vitals from the site's RUM data (eds rum), with its domain key.
	app.get("/api/projects/:id/tracker/token", async (c) =>
		c.json(await trackerTokenStatus((await project(c.req.param("id"))).id)),
	);
	app.put("/api/projects/:id/tracker/token", async (c) => {
		const p = await project(c.req.param("id"));
		await saveTrackerToken(p.id, (await body(c)).token);
		return c.json(await trackerTokenStatus(p.id));
	});
	app.delete("/api/projects/:id/tracker/token", async (c) => {
		const p = await project(c.req.param("id"));
		await clearTrackerToken(p.id);
		return c.json(await trackerTokenStatus(p.id));
	});
	// The project's own secrets, each kept in the keychain and never sent back to the page.
	const secretRoutes = (route: string, secret: typeof daToken, field: string) => {
		app.get(`/api/projects/:id/${route}`, async (c) =>
			c.json(await secret.status(c.req.param("id"))),
		);
		app.put(`/api/projects/:id/${route}`, async (c) => {
			const p = await project(c.req.param("id"));
			await secret.save(p.id, (await body(c))[field]);
			return c.json(await secret.status(p.id));
		});
		app.delete(`/api/projects/:id/${route}`, async (c) => {
			const p = await project(c.req.param("id"));
			await secret.clear(p.id);
			return c.json(await secret.status(p.id));
		});
	};
	// The DA token, for a content author's page changes from the chat (eds content).
	secretRoutes("da/token", daToken, "token");
	// The person's own AEM token: their role on the site decides whether they may publish.
	secretRoutes("aem/token", aemToken, "token");
	secretRoutes("rum/key", rumKey, "key");
	secretRoutes("cdn/token", cdnPurgeKey, "token");
	// The Slack webhook a new issue is announced through.
	secretRoutes("slack/token", slackWebhook, "token");
	// A page change in three steps, each after the person's yes: the agent makes it
	// (nothing written), the accepted page goes to DA or AEM and is previewed, then it is published.
	/** The DA and AEM tokens eds needs to write a page and preview or publish it. */
	const contentEnv = async (p: Project) => {
		const [da, aem] = await Promise.all([daToken.get(p.id), aemToken.get(p.id)]);
		return { ...(da ? { DA_TOKEN: da } : {}), ...(aem ? { EDS_ADMIN_TOKEN: aem } : {}) };
	};
	const contentJob = async (p: Project, args: string[], event: string) => {
		const job = await startJob({
			projectId: p.id,
			cwd: p.path,
			kind: "list",
			args,
			env: await contentEnv(p),
		});
		const done = await waitForJob(job.id);
		return { done, result: done.events.find((e) => e.type === event) };
	};
	app.post("/api/projects/:id/content/propose", async (c) => {
		const p = await project(c.req.param("id"));
		const b = await body(c);
		const path = v.pagePath(b.path);
		const change = v.contentChange(b.change);
		const aem = await aemFlags(p, pickEnvironment(p, b.environment));
		const [{ done, result }, editor] = await Promise.all([
			contentJob(
				p,
				// One argument with =, so a request that starts with -- is never read as a flag.
				[
					"content",
					"propose",
					path,
					`--change=${change}`,
					...(aem ? [...aem.author, ...aem.agent, ...aem.model] : []),
				],
				"content-proposal",
			),
			aem && contentJob(p, ["ue", "open", path, "--no-open", ...aem.author], "ue-link"),
		]);
		if (!result) return c.json({ error: jobError(done) }, 500);
		return c.json(editor ? { ...result, editor: editor.result?.url ?? null } : result);
	});
	app.post("/api/projects/:id/content/put", async (c) => {
		const p = await project(c.req.param("id"));
		const b = await body(c);
		const args = ["content", "put", v.pagePath(b.path), "--file", v.contentFile(b.file)];
		const env = pickEnvironment(p, b.environment);
		const aem = await aemFlags(p, env);
		const { done, result } = await contentJob(
			p,
			aem ? [...args, ...aem.author, ...(env ? ["--site", env.site] : []), ...aem.agent] : args,
			"content-saved",
		);
		if (!result) return c.json({ error: jobError(done) }, 500);
		await notePage(p, env, v.pagePath(b.path), "saved");
		return c.json(result);
	});
	/** The person's role on the site doesn't allow it. */
	const isRefused = (result: EdsEvent | undefined) =>
		result?.status === 401 || result?.status === 403;
	/** Previews a DA page as it is now. Says what went wrong, if anything did. */
	const previewPage = async (p: Project, repo: string, path: string) => {
		const [owner, name] = repo.split("/");
		const args = ["preview", path, "--org", owner, "--site", name];
		const { done, result } = await contentJob(p, args, "admin");
		return done.status === "done"
			? undefined
			: { error: jobError(done), refused: isRefused(result) };
	};
	/**
	 * Publish a page with the person's own AEM role, a page kept in AEM from there. `refused` means
	 * their role doesn't allow it, `warning` that the page is live but its request stays open. `issue` is the publish request to close once the page is live.
	 */
	const publishPage = async (
		p: Project,
		repo: string,
		path: string,
		env: Environment | undefined,
		issue?: number,
	): Promise<
		{ live: string; warning?: string; error?: undefined } | { error: string; refused: boolean }
	> => {
		const [owner, name] = repo.split("/");
		const aem = await aemFlags(p, env);
		const { done, result } = await contentJob(
			p,
			aem
				? ["content", "publish", path, ...aem.author, ...aem.agent]
				: ["publish", path, "--org", owner, "--site", name],
			"admin",
		);
		if (done.status !== "done") return { error: jobError(done), refused: isRefused(result) };
		const live =
			typeof result?.url === "string" ? result.url : `${liveSite(siteOf(repo, env))}${path}`;
		await notePage(p, env, path, "published");
		if (issue === undefined) return { live };
		// The page is live either way, so a request left open is only a warning.
		return closeIssue(repo, issue, `Published: ${live}`).then(
			() => ({ live }),
			(e: Error) => ({
				live,
				warning: `The page is live, but its request #${issue} is still open: ${e.message}`,
			}),
		);
	};
	// A refused publish (403) lets the page offer to ask a developer instead.
	app.post("/api/projects/:id/content/publish", async (c) => {
		const p = await project(c.req.param("id"));
		const b = await body(c);
		const path = v.pagePath(b.path);
		const repo = await repoOf(p);
		if (!repo) return c.json({ error: "Publishing needs the project's GitHub repository." }, 400);
		const env = pickEnvironment(p, b.environment);
		// Publishing puts the last preview live. A page edited in DA itself may have an older one.
		if (b.latest === true && !(await aemSite(p.path, env?.content ?? p.content))) {
			const failed = await previewPage(p, repo, path);
			if (failed) return c.json(failed, failed.refused ? 403 : 500);
		}
		const result = await publishPage(p, repo, path, env);
		return "live" in result ? c.json(result) : c.json(result, result.refused ? 403 : 500);
	});
	// A content author without the publish role asks a developer: a labelled issue.
	app.post("/api/projects/:id/content/publish-request", async (c) => {
		const p = await project(c.req.param("id"));
		const b = await body(c);
		const path = v.pagePath(b.path);
		const repo = await repoOf(p);
		if (!repo) return c.json({ error: "Asking needs the project's GitHub repository." }, 400);
		// The Releases screen publishes what is asked for on the live environment only.
		const env = pickEnvironment(p, b.environment);
		if (env && !env.live)
			throw new v.InputError(`Publishing on ${env.name} needs the publish role in its AEM.`);
		const preview =
			typeof b.preview === "string" && /^https:\/\//.test(b.preview) ? b.preview : null;
		const change = typeof b.change === "string" ? b.change : undefined;
		const by = await viewerLogin().catch(() => null);
		const issue = await openIssue(
			repo,
			publishTitle(path),
			publishBody({ path, preview, change, by }),
			[PUBLISH_LABEL],
		);
		return c.json(issue);
	});
	/** The preview of a project's site, without the slash at its end. */
	const previewOf = (repo: string, env: Environment | undefined) =>
		previewUrl(siteOf(repo, env), "main").replace(/\/$/, "");
	// The site's pages with what is published (Sites), from the kept list unless `fresh`.
	app.get("/api/projects/:id/pages", async (c) => {
		const p = await project(c.req.param("id"));
		const env = pickEnvironment(p, c.req.query("environment"));
		const list = await sitePages(p, env, c.req.query("fresh") === "1", async () => {
			const aem = await aemFlags(p, env);
			const da = daSite(p.content ?? null);
			const { done, result } = await contentJob(
				p,
				[
					"content",
					"list",
					...(aem ? [...aem.author, ...aem.agent] : []),
					...(da ? ["--org", da.org, "--site", da.site] : []),
				],
				"site-pages",
			);
			if (!result) throw new Error(jobError(done));
			return result as unknown as Omit<SitePages, "readAt">;
		});
		const repo = await repoOf(p);
		return c.json({
			...list,
			preview: repo && previewOf(repo, env),
			live: repo && liveSite(siteOf(repo, env)),
		});
	});
	// Redirects, Meta and Sitemap: what the last crawl found, and how far one under way is.
	const checkedSite = async (p: Project, environment: unknown) => {
		const repo = await repoOf(p);
		if (!repo) throw new v.InputError("Checks need the project's GitHub repository.");
		const env = pickEnvironment(p, environment);
		return { repo, env, site: siteOf(repo, env) };
	};
	app.get("/api/projects/:id/checks", async (c) => {
		const p = await project(c.req.param("id"));
		const { repo, env, site } = await checkedSite(p, c.req.query("environment"));
		const list = await keptSitePages(p, env);
		// Before the kept result: a crawl that has ended has kept it already.
		const state = crawlState(p, site);
		return c.json({
			...state,
			check: (await readCheck(p, site)) ?? null,
			old: await readOld(p, site),
			hosts: hostsOf(p, repo, env),
			// Where each page is edited. Null when Sites was never read, so a page nothing links to can be missed.
			editors: list
				? Object.fromEntries(list.pages.flatMap((x) => (x.path ? [[x.path, x.editor]] : [])))
				: null,
		});
	});
	// Only a person starts a crawl.
	app.post("/api/projects/:id/checks", async (c) => {
		const p = await project(c.req.param("id"));
		const b = await body(c);
		const { repo, env, site } = await checkedSite(p, b.environment);
		await startCrawl(
			p,
			site,
			b.host,
			hostsOf(p, repo, env),
			await keptSitePages(p, env),
			b.old === undefined ? undefined : oldAddresses(b.old),
			jobError,
		);
		return c.json(crawlState(p, site), 202);
	});
	const siteFlags = (site: string) => {
		const [org, name] = site.split("/");
		return ["--org", org, "--site", name];
	};
	// The sitemap's settings from the last crawl, on a branch of their own.
	app.post("/api/projects/:id/checks/sitemap", async (c) => {
		const p = await project(c.req.param("id"));
		const b = await body(c);
		const { repo, env, site } = await checkedSite(p, b.environment);
		const check = await readCheck(p, site);
		if (!check) throw new v.InputError("Crawl the site first.");
		const branch =
			v.ticketBranch(b.ticket, p.ticketKey) ??
			`sitemap/${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "")}`;
		const ticked = { leaveOut: b.leaveOut === true, add: b.add === true };
		const job = await startJob({
			projectId: p.id,
			cwd: p.path,
			kind: "list",
			args: [
				"sitemap",
				"setup",
				"--branch",
				branch,
				...siteFlags(site),
				...sitemapArgs(check, ticked, productionDomain(p, env)),
			],
			env: await contentEnv(p),
			locks: projectLock(p.id),
		});
		const done = await waitForJob(job.id);
		if (done.status !== "done") return c.json({ error: jobError(done) }, 500);
		const setup = done.events.find((e) => e.type === "sitemap-setup");
		const leftOut = (setup?.leftOut ?? []) as string[];
		const pushed = done.events.some((e) => e.type === "pushed");
		// Nothing new on the ticket's branch: its pull request may still be missing, after a failed first try.
		if (!pushed && !b.ticket) return c.json({ pull: null, leftOut });
		const pull = await openPullWithScope(
			p,
			repo,
			branch,
			"Sitemap: list the pages visitors should find",
			"`helix-query.yaml` decides which pages are indexed and `helix-sitemap.yaml` which sitemaps are made from them. The header, the footer, fragments and pages marked noindex are left out.\n\nAfter the merge, press **Apply to the site** on EDSX Studio's Sitemap screen: the pages are indexed again and the sitemap is made again.\n\nGenerated with `eds sitemap setup`.",
		).catch((e: Error) => {
			// 422: the branch isn't there or has nothing the default branch lacks.
			if (!pushed && e.message.startsWith("GitHub 422")) return null;
			throw e;
		});
		if (!pull) return c.json({ pull, leftOut });
		await notePull(p, site, pull);
		return c.json({ pull, leftOut });
	});
	// After the merge. It changes what the live site serves, so it is only ever a person's click.
	app.post("/api/projects/:id/checks/sitemap/apply", async (c) => {
		const p = await project(c.req.param("id"));
		const { site } = await checkedSite(p, (await body(c)).environment);
		const { done, result } = await contentJob(
			p,
			["sitemap", "apply", ...siteFlags(site)],
			"sitemap-applied",
		);
		if (!result) return c.json({ error: jobError(done) }, 500);
		return c.json({ ok: true });
	});
	// Whether the preview has the page: one that was never previewed would show as the site's 404.
	app.get("/api/projects/:id/pages/preview", async (c) => {
		const p = await project(c.req.param("id"));
		const env = pickEnvironment(p, c.req.query("environment"));
		const path = v.pagePath(c.req.query("path"));
		const repo = await repoOf(p);
		if (!repo) return c.json({ found: false });
		const res = await fetch(`${previewOf(repo, env)}${path.replace(/\/index$/, "/")}`, {
			method: "HEAD",
			signal: AbortSignal.timeout(10_000),
		}).catch(() => null);
		return c.json({ found: res?.ok === true });
	});
	// Who can merge into the default branch, as eds repo check reads it from GitHub.
	app.get("/api/projects/:id/repo-check", async (c) => {
		const p = await project(c.req.param("id"));
		if (!(await repoOf(p))) return c.json({ error: "The project has no GitHub repository." }, 400);
		const token = await githubToken();
		const job = await startJob({
			projectId: p.id,
			cwd: p.path,
			kind: "list",
			args: ["repo", "check"],
			env: token ? { GITHUB_TOKEN: token } : {},
		});
		const done = await waitForJob(job.id);
		const result = done.events.find((e) => e.type === "repo-check");
		return result ? c.json(result) : c.json({ error: jobError(done) }, 500);
	});

	// The domains the project is known by, to pick the one RUM records (eds rum --sites).
	// An older kit has no such list: the form then asks to type the domain.
	app.get("/api/projects/:id/rum/sites", async (c) => {
		const p = await project(c.req.param("id"));
		const job = await startJob({
			projectId: p.id,
			cwd: p.path,
			kind: "list",
			args: ["rum", "--sites"],
		});
		const done = await waitForJob(job.id);
		return c.json(done.events.find((e) => e.type === "rum-sites")?.sites ?? []);
	});

	app.get("/api/projects/:id/rum", async (c) => {
		const p = await project(c.req.param("id"));
		if (!p.rumDomain) return c.json({ error: "Set the site's domain first." }, 400);
		const key = await rumKey.get(p.id);
		if (!key) return c.json({ error: "Add the site's RUM domain key first." }, 400);
		const days = String(Math.min(31, Math.max(1, Number(c.req.query("days")) || 7)));
		const device = ["mobile", "desktop", "all"].includes(c.req.query("device") ?? "")
			? (c.req.query("device") as string)
			: "mobile";
		const job = await startJob({
			projectId: p.id,
			cwd: p.path,
			kind: "list",
			args: ["rum", "--domain", p.rumDomain, "--days", days, "--device", device],
			env: { EDS_RUM_DOMAINKEY: key },
		});
		const done = await waitForJob(job.id);
		const result = done.events.find((e) => e.type === "rum");
		if (!result) return c.json({ error: jobError(done) }, 500);
		return c.json(result);
	});

	// Pages, views and clicks per block (eds block usage). The domain and the RUM key are
	// optional: without them the kit reads the main preview's pages and skips RUM.
	app.get("/api/projects/:id/block-usage", async (c) => {
		const p = await project(c.req.param("id"));
		const key = p.rumDomain ? await rumKey.get(p.id) : null;
		const job = await startJob({
			projectId: p.id,
			cwd: p.path,
			kind: "list",
			args: ["block", "usage", ...(p.rumDomain ? ["--domain", p.rumDomain] : []), "--days", "30"],
			env: key ? { EDS_RUM_DOMAINKEY: key } : {},
		});
		const done = await waitForJob(job.id);
		const result = done.events.find((e) => e.type === "block-usage");
		if (!result) return c.json({ error: jobError(done) }, 500);
		return c.json(result);
	});

	// The go-live check of the site's domain (eds cdn check): it exits 1 when something blocks
	// go-live, so the result is read from its event, not from how the job ended.
	app.get("/api/projects/:id/cdn-check", async (c) => {
		const p = await project(c.req.param("id"));
		if (!p.rumDomain) return c.json({ error: "Set the site's domain first." }, 400);
		const job = await startJob({
			projectId: p.id,
			cwd: p.path,
			kind: "list",
			args: ["cdn", "check", p.rumDomain],
		});
		const done = await waitForJob(job.id);
		const result = done.events.find((e) => e.type === "cdn-check");
		if (!result) return c.json({ error: jobError(done) }, 500);
		return c.json(result);
	});

	// The CDN's settings (eds cdn show), from the project or else from a linked repository.
	app.get("/api/projects/:id/cdn", async (c) => {
		const p = await project(c.req.param("id"));
		const read = [];
		for (const place of cdnPlaces(p, await refreshLinked(p.linked ?? []))) {
			const job = await startJob({
				projectId: p.id,
				cwd: p.path,
				kind: "list",
				args: ["cdn", "show", place.path],
			});
			const done = await waitForJob(job.id);
			const config = done.events.find((e) => e.type === "cdn-config")?.config;
			if (!config) return c.json({ error: jobError(done) }, 500);
			read.push({ linked: place.linked, repo: place.repo, config: config as CdnConfig });
		}
		return c.json({ source: pickCdn(read) });
	});

	// The first settings, written into the project from Adobe's guide for that CDN.
	app.post("/api/projects/:id/cdn", async (c) => {
		const p = await project(c.req.param("id"));
		const type = setupType((await body(c)).type);
		if (!p.rumDomain) return c.json({ error: "Set the site's domain first." }, 400);
		if (!(await repoOf(p)))
			return c.json(
				{ error: "This project has no GitHub repository, so the CDN's origin isn't known." },
				400,
			);
		const job = await startJob({
			projectId: p.id,
			cwd: p.path,
			kind: "list",
			args: ["cdn", "setup", type, "--host", p.rumDomain],
			locks: projectLock(p.id),
		});
		const done = await waitForJob(job.id);
		if (!done.events.some((e) => e.type === "cdn-setup"))
			return c.json({ error: jobError(done) }, 500);
		return c.json({}, 201);
	});

	// Which site the cache card clears in an environment, and whether the ways of Adobe's CDN work there.
	app.get("/api/projects/:id/cache", async (c) => {
		const p = await project(c.req.param("id"));
		const env = pickEnvironment(p, c.req.query("environment"));
		const repo = await repoOf(p);
		return c.json({
			site: repo ? siteOf(repo, env) : null,
			domain: productionDomain(p, env) ?? null,
			hasKey: !!(await cdnPurgeKey.get(p.id)),
		});
	});

	// Clears pages, or the whole site, from the caches (eds cache clear). The job fails when one
	// page does, so how each went is read from its event.
	app.post("/api/projects/:id/cache", async (c) => {
		const p = await project(c.req.param("id"));
		const b = await body(c);
		const env = pickEnvironment(p, b.environment);
		const domain = productionDomain(p, env);
		const wanted = cacheRequest(b, domain);
		const repo = await repoOf(p);
		if (!repo)
			return c.json(
				{ error: "This project has no GitHub repository, so its site isn't known." },
				400,
			);
		const hard = wanted.how === "hard";
		const secret = await (hard ? aemToken : cdnPurgeKey).get(p.id);
		if (!hard && !secret)
			return c.json({ error: "Add the purge key of Adobe's CDN in Project settings first." }, 400);
		const job = await startJob({
			projectId: p.id,
			cwd: p.path,
			kind: "list",
			args: cacheArgs(wanted, siteOf(repo, env), domain),
			env: secret ? { [hard ? "EDS_ADMIN_TOKEN" : "EDS_CDN_PURGE_KEY"]: secret } : {},
		});
		const done = await waitForJob(job.id);
		const pages = done.events.find((e) => e.type === "cache-clear")?.pages;
		if (!pages) return c.json({ error: jobError(done) }, 500);
		return c.json({ pages });
	});

	// page_meta: the properties the team added, and which functions the agent has written.
	app.get("/api/projects/:id/page-meta", async (c) => {
		const p = await project(c.req.param("id"));
		return c.json(await readPageMeta(p.path));
	});

	// Save page_meta in one kit run: the properties, the functions still to write, and on a
	// GitHub project a commit on its own branch (the page asks for the pull request when it ends).
	app.post("/api/projects/:id/page-meta", async (c) => {
		const p = await project(c.req.param("id"));
		const b = await body(c);
		const repo = await repoOf(p);
		const ticketed = v.ticketBranch(b.ticket, p.ticketKey);
		const branch = repo
			? (ticketed ?? `page-meta/${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "")}`)
			: null;
		const job = await startJob({
			projectId: p.id,
			cwd: p.path,
			kind: "change",
			subject: "page_meta",
			args: [
				"track",
				"page",
				"--set-page-meta",
				pageMetaArg(b.properties, b.event),
				"--write-functions",
				...modelArgs(p, b),
				...(branch ? ["--branch", branch] : []),
			],
			locks: projectLock(p.id),
		});
		return c.json({ job, branch }, 202);
	});

	// The pull request for a saved page_meta branch.
	app.post("/api/projects/:id/page-meta/pull", async (c) => {
		const p = await project(c.req.param("id"));
		const repo = await repoOf(p);
		if (!repo) return c.json({ error: "This project has no GitHub repository." }, 400);
		const branch = v.branch((await body(c)).branch);
		const pull = await openPullWithScope(
			p,
			repo,
			branch,
			"Tracking: page_meta properties",
			"The properties every page pushes in `page_meta` before GTM and GA load, saved from EDSX Studio: `.edsrc.json` (`pageMeta`), `scripts/page-meta.js` written from it, and the functions in `scripts/page-meta-custom.js`.\n\nGenerated with `eds track page`.",
		);
		return c.json(pull);
	});

	// The site's published pages against page_meta's rules (eds track page-check).
	app.post("/api/projects/:id/page-meta/check", async (c) => {
		const p = await project(c.req.param("id"));
		const env = liveEnvironment(p);
		const repo = env && (await repoOf(p));
		const job = await startJob({
			projectId: p.id,
			cwd: p.path,
			kind: "list",
			args: [
				"track",
				"page-check",
				...(repo ? ["--base", previewUrl(siteOf(repo, env), "main")] : []),
			],
		});
		const done = await waitForJob(job.id);
		const result = done.events.find((e) => e.type === "page-meta-check");
		if (!result) return c.json({ error: jobError(done) }, 500);
		return c.json(result);
	});

	// What the project already has (eds inspect): blocks, UE components, third parties, analytics, setup.
	app.get("/api/projects/:id/inventory", async (c) => {
		const p = await project(c.req.param("id"));
		const job = await startJob({ projectId: p.id, cwd: p.path, kind: "list", args: ["inspect"] });
		const done = await waitForJob(job.id);
		const inventory = done.events.find((e) => e.type === "inventory")?.inventory;
		if (!inventory) return c.json({ error: jobError(done) }, 500);
		return c.json(inventory);
	});

	// The AEM projects among the linked repositories, each as eds migrate scan reads it.
	app.get("/api/projects/:id/migration", async (c) => {
		const p = await project(c.req.param("id"));
		const linked = p.linked ?? [];
		const readable = await refreshLinked(linked);
		const sources = [];
		let error = "";
		for (const { name, path: dir } of readable) {
			const job = await startJob({
				projectId: p.id,
				cwd: p.path,
				kind: "list",
				args: ["migrate", "scan", dir],
			});
			const done = await waitForJob(job.id);
			const scan = done.events.find((e) => e.type === "migration-scan")?.scan;
			if (scan) sources.push({ name, scan });
			else error = jobError(done);
		}
		return c.json({
			linked: linked.length,
			sources,
			hours: p.migrationHours ?? DEFAULT_MIGRATION_HOURS,
			// A repository that isn't an AEM project fails the same way, so the reason only helps when none is.
			...(sources.length ? {} : { error }),
		});
	});

	app.get("/api/projects/:id/drafts", async (c) => {
		return c.json(await listDrafts(await project(c.req.param("id"))));
	});

	app.post("/api/projects/:id/drafts", async (c) => {
		const p = await project(c.req.param("id"));
		const b = await body(c);
		const name = v.blockName(b.name);
		const design = v.design(b.design);
		const exported = isExport(b.source) ? await saveExport(p.path, name, b.export) : undefined;
		const figma = await figmaEnv();
		const args = [
			"block",
			"from-design",
			...(design === "sample" ? ["--sample"] : [exported ?? design]),
			"--name",
			name,
			"--draft",
			// A GitHub project keeps each version on the draft's branch, with its aem.page preview:
			// the ticket's (feature/STUDIO-1) when the project names branches after tickets.
			...((await repoOf(p)) ? branchArgs(p, b.ticket) : []),
			...v.sourceArgs(design, b.source, Object.keys(figma).length > 0),
			...modelArgs(p, b),
		];
		const job = await startJob({
			projectId: p.id,
			cwd: p.path,
			kind: "new draft",
			block: name,
			args,
			locks: blockLock(p.id, name),
			env: figma,
		});
		return c.json(job, 202);
	});

	/** `--branch feature/STUDIO-1` for a draft that starts, when the project names branches after tickets. */
	const branchArgs = (p: Project, ticket: unknown) => {
		const branch = v.ticketBranch(ticket, p.ticketKey);
		return branch ? ["--branch", branch] : [];
	};

	/** Run what the chat's agent proposed, after the person's yes; a new block's form opens in the page. */
	const runAction = async (
		p: Project,
		threadId: string,
		a: ChatAction,
		b: Record<string, unknown> = {},
	): Promise<string | undefined> => {
		const held = await heldBy(p.id, threadId);
		if (held) throw new v.InputError(`#${held} is paused. Resume it on the Work board first.`);
		const t = await getThread(p.id, threadId);
		if (a.type === "refine" && a.feedback)
			return (await startRefine(p, v.blockName(a.name), v.feedback(a.feedback), b, t?.cards)).id;
		if (a.type !== "change") return undefined;
		return startChange({
			projectId: p.id,
			cwd: p.path,
			threadId,
			title: t?.title,
			cards: t?.cards,
			request: a.change,
			history: (t?.messages ?? []).filter((m) => m.text).map(({ role, text }) => ({ role, text })),
			filesDir: chatFilesDir(threadId),
			modelArgs: modelArgs(p, { agent: t?.agent, model: t?.model }),
		});
	};

	const startRefine = async (
		p: Project,
		name: string,
		feedback: string,
		b: Record<string, unknown> = {},
		cards?: number[],
	) => {
		const ver = v.version(b.version);
		// A block with no draft yet starts one here, on its ticket's branch when the project uses tickets.
		const starts = !existsSync(path.join(p.path, "tmp", "eds-cli", "drafts", name, "draft.json"));
		// `--` ends the options, so a comment can never be read as a flag.
		const args = [
			"draft",
			"refine",
			...(ver ? ["--from", String(ver)] : []),
			...((await repoOf(p)) && starts ? branchArgs(p, b.ticket) : []),
			...modelArgs(p, b),
			"--",
			name,
			feedback,
		];
		return startJob({
			projectId: p.id,
			cwd: p.path,
			kind: "change",
			block: name,
			cards,
			args,
			locks: blockLock(p.id, name),
			env: await figmaEnv(),
		});
	};

	/** One more agent round on a draft (or a block in blocks/): the next version. */
	app.post("/api/projects/:id/drafts/:name/refine", async (c) => {
		const p = await project(c.req.param("id"));
		const name = v.blockName(c.req.param("name"));
		const b = await body(c);
		if (b.notes !== true) return c.json(await startRefine(p, name, v.feedback(b.feedback), b), 202);
		// The next version from the changes collected in review; they are cleared once it starts.
		const notes = await listNotes(p.id, name);
		if (!notes.length) throw new v.InputError("Add a change for the next version first.");
		const job = await startRefine(p, name, asFeedback(notes), b);
		await removeNotes(
			p.id,
			name,
			notes.map((n) => n.id),
		);
		return c.json(job, 202);
	});

	// ── changes collected for a draft's next version (notes.ts) ──
	app.get("/api/projects/:id/drafts/:name/notes", async (c) => {
		const p = await project(c.req.param("id"));
		return c.json(await listNotes(p.id, v.blockName(c.req.param("name"))));
	});
	app.post("/api/projects/:id/drafts/:name/notes", async (c) => {
		const p = await project(c.req.param("id"));
		const name = v.blockName(c.req.param("name"));
		const b = await body(c);
		return c.json(await addNote(p.id, name, v.feedback(b.text), v.pickedElement(b.element)));
	});
	app.delete("/api/projects/:id/drafts/:name/notes/:note", async (c) => {
		const p = await project(c.req.param("id"));
		const name = v.blockName(c.req.param("name"));
		return c.json(await removeNotes(p.id, name, [v.id(c.req.param("note"))]));
	});

	// ── comments left in review, waiting for a person (comments.ts) ──
	app.get("/api/projects/:id/drafts/:name/comments", async (c) => {
		const p = await project(c.req.param("id"));
		return c.json(await listComments(p.id, v.blockName(c.req.param("name"))));
	});
	app.get("/api/projects/:id/drafts/:name/comments/files/:file", async (c) => {
		const p = await project(c.req.param("id"));
		const dir = path.join(p.path, commentFilesDir(v.blockName(c.req.param("name"))));
		return (await savedImage(dir, c.req.param("file"))) ?? c.json({ error: "No such file." }, 404);
	});
	app.post("/api/projects/:id/drafts/:name/comments", async (c) => {
		const p = await project(c.req.param("id"));
		const name = v.blockName(c.req.param("name"));
		const b = await body(c);
		const element = v.pickedElement(b.element);
		if (!element) throw new v.InputError("Select an element to comment on first.");
		const pictures = v.chatFiles(b.files);
		if (pictures.some((f) => !IMAGE_TYPES[path.extname(f.name).toLowerCase()]))
			throw new v.InputError(
				"A comment takes pictures only (PNG, JPEG, WebP, GIF). Report takes other files too.",
			);
		const comment = {
			text: v.feedback(b.text),
			role: v.workRole(b.role) ?? "developer",
			element,
		};
		return c.json(await addComment(p.id, p.path, name, comment, pictures));
	});
	// The picked comments as notes for the agent. The review starts the round, as for any note.
	app.post("/api/projects/:id/drafts/:name/comments/fix", async (c) => {
		const p = await project(c.req.param("id"));
		const name = v.blockName(c.req.param("name"));
		const { ids } = await body(c);
		const picked = (await listComments(p.id, name)).filter(
			(m) => Array.isArray(ids) && ids.includes(m.id) && !m.resolved,
		);
		if (!picked.length) throw new v.InputError("Pick an open comment first.");
		const dir = commentFilesDir(name).split(path.sep).join("/");
		for (const m of picked)
			await addNote(p.id, name, m.text, m.element, {
				comment: m.n,
				pictures: m.pictures.map((file) => `${dir}/${file}`),
			});
		const comments = await markAsked(
			p.id,
			name,
			picked.map((m) => m.id),
		);
		return c.json({ comments, notes: await listNotes(p.id, name) });
	});
	app.patch("/api/projects/:id/drafts/:name/comments/:comment", async (c) => {
		const p = await project(c.req.param("id"));
		const name = v.blockName(c.req.param("name"));
		const { resolved } = await body(c);
		return c.json(
			await resolveComment(p.id, name, v.id(c.req.param("comment")), resolved === true),
		);
	});

	/** The top of a template's page as a PNG next to its spec (eds template shot). */
	const shootTemplate = async (p: Project, spec: string) => {
		const port = await freePort();
		const job = await startJob({
			projectId: p.id,
			cwd: p.path,
			kind: "list",
			args: ["template", "shot", spec, "--port", String(port)],
		});
		void waitForJob(job.id).then(() => releasePort(port));
		if (!(await waitForEvent(job.id, "template-shot")))
			throw new Error(jobError(getJob(job.id) ?? job));
	};

	// The template builder: its specs, a block's fields, and the whole-page preview
	// (eds template preview), which reloads by itself whenever the spec is saved.
	app.get("/api/projects/:id/templates", async (c) => {
		const p = await project(c.req.param("id"));
		await freshTeam(p.path);
		const pulls = await sharePulls(await repoOf(p));
		const specs = await teamQueue(p.path, async () => {
			await syncTeam(p.path).catch((e: Error) =>
				log.warn(`The team's templates can't be read: ${e.message}`),
			);
			return listTemplates(p.path);
		});
		return c.json(
			await Promise.all(
				specs.map(async (s) => ({ ...s, share: await shareOf(p.path, s.name, pulls) })),
			),
		);
	});
	app.put("/api/projects/:id/templates/:name", async (c) => {
		const p = await project(c.req.param("id"));
		const spec = v.templateSpec({ ...(await body(c)), name: c.req.param("name") });
		await teamQueue(p.path, () => saveTemplate(p.path, spec));
		const pulls = await sharePulls(await repoOf(p));
		return c.json({ ...spec, share: await shareOf(p.path, spec.name, pulls) });
	});
	app.delete("/api/projects/:id/templates/:name", async (c) => {
		const p = await project(c.req.param("id"));
		const name = v.blockName(c.req.param("name"));
		return c.json({ removed: await teamQueue(p.path, () => deleteTemplate(p.path, name)) });
	});
	// The team's templates are in the repository (team-templates.ts): a pull request adds,
	// changes or, with `remove`, removes one.
	app.post("/api/projects/:id/templates/:name/share", async (c) => {
		const p = await project(c.req.param("id"));
		const name = v.blockName(c.req.param("name"));
		const repo = await repoOf(p);
		if (!repo) return c.json({ error: "This project has no GitHub repository." }, 400);
		const ask = (await body(c)).remove ? unshareTemplate : shareTemplate;
		return c.json(await teamQueue(p.path, () => ask(p.path, repo, name)));
	});
	app.post("/api/projects/:id/templates/:name/revert", async (c) => {
		const p = await project(c.req.param("id"));
		const name = v.blockName(c.req.param("name"));
		const spec = await teamQueue(p.path, () => revertTemplate(p.path, name));
		const pulls = await sharePulls(await repoOf(p));
		return c.json({ ...spec, share: await shareOf(p.path, name, pulls) });
	});
	/** A new page in DA that starts as the template (eds template page). */
	app.post("/api/projects/:id/templates/:name/page", async (c) => {
		const p = await project(c.req.param("id"));
		const name = v.blockName(c.req.param("name"));
		const page = v.newPage(await body(c));
		if (await aemSite(p.path, p.content))
			throw new v.InputError(
				"This site's pages are in AEM. Starting one from a template works with Document Authoring for now.",
			);
		const da = daSite((await contentInfo(p.path, p.content, await repoOf(p))).link);
		// Values go with =, so a title that starts with -- is never read as a flag.
		const { done, result } = await contentJob(
			p,
			[
				"template",
				"page",
				specFile(p.path, name),
				`--path=${page.path}`,
				`--title=${page.title}`,
				...(page.description ? [`--description=${page.description}`] : []),
				...(da ? ["--org", da.org, "--site", da.site] : []),
			],
			"page-created",
		);
		return result ? c.json(result) : c.json({ error: jobError(done) }, 500);
	});
	app.get("/api/projects/:id/templates/:name/picture", async (c) => {
		const p = await project(c.req.param("id"));
		const png = await templatePicture(p.path, v.blockName(c.req.param("name")), (spec) =>
			shootTemplate(p, spec),
		);
		if (!png) return c.json({ error: "The template has no blocks to show yet." }, 404);
		return c.body(new Uint8Array(png), 200, {
			"content-type": "image/png",
			"cache-control": "no-store",
		});
	});
	app.get("/api/projects/:id/blocks/:name/fields", async (c) => {
		const p = await project(c.req.param("id"));
		return c.json(await blockFields(p.path, v.blockName(c.req.param("name"))));
	});
	app.post("/api/projects/:id/templates/:name/preview", async (c) => {
		const p = await project(c.req.param("id"));
		const name = v.blockName(c.req.param("name"));
		const { job, ev } = await startPreview(p, ["template", "preview", specFile(p.path, name)]);
		if (!ev) return c.json({ error: jobError(job) }, 500);
		return c.json({ jobId: job.id, url: ev.url });
	});

	app.post("/api/projects/:id/drafts/:name/preview", async (c) => {
		const p = await project(c.req.param("id"));
		const name = v.blockName(c.req.param("name"));
		const ver = v.version((await body(c)).version);
		const { job, ev } = await startPreview(p, [
			"draft",
			"preview",
			name,
			...(ver ? [String(ver)] : []),
			"--no-open",
		]);
		if (!ev) return c.json({ error: jobError(job) }, 500);
		return c.json({ jobId: job.id, url: ev.url, version: ev.version });
	});

	/** What Select picked an element on: a draft, or a block in blocks/ in one of its variants. */
	type ElementOn = { kind: "drafts" | "blocks"; name: string; variant?: string };
	/** One element as Select shows it, its box and values drawn on (eds draft shot, eds block shot). */
	const shootElement = async (p: Project, on: ElementOn, selector: string, width: unknown) => {
		const px = Math.min(3840, Math.max(320, Math.round(Number(width) || 1920)));
		const port = await freePort();
		const job = await startJob({
			projectId: p.id,
			cwd: p.path,
			kind: "list",
			args: [
				on.kind === "drafts" ? "draft" : "block",
				"shot",
				on.name,
				"--element",
				selector,
				...(on.variant ? ["--variant", on.variant] : []),
				"--width",
				String(px),
				"--port",
				String(port),
			],
		});
		void waitForJob(job.id).then(() => releasePort(port));
		const ev = await waitForEvent(job.id, "element-shot");
		if (!ev || typeof ev.file !== "string") throw new Error(jobError(getJob(job.id) ?? job));
		return readFile(ev.file);
	};
	const elementOn = (kind: string, name: string, b: Record<string, unknown>): ElementOn =>
		kind === "blocks"
			? { kind, name: v.blockName(name), variant: v.variant(b.variant) }
			: { kind: "drafts", name: v.blockName(name) };
	const pickedSelector = (b: Record<string, unknown>) =>
		v.pickedElement({ selector: b.selector })?.selector ?? "";

	// The picked element as a PNG, for QA to save.
	app.post("/api/projects/:id/:kind{drafts|blocks}/:name/element-shot", async (c) => {
		const p = await project(c.req.param("id"));
		const b = await body(c);
		const on = elementOn(c.req.param("kind"), c.req.param("name"), b);
		const png = await shootElement(p, on, pickedSelector(b), b.width);
		return c.body(png, 200, { "content-type": "image/png" });
	});

	// A QA report on the picked element: a Bug in the project's tracker with the screenshot
	// attached, or a GitHub issue with the screenshot on the qa-screenshots branch.
	// The templates the Manager's issues are written with, one per kind. A kind the
	// project didn't change shows the default, and saving the default again forgets the change.
	app.get("/api/projects/:id/issue-templates", async (c) =>
		c.json(templatesFor((await project(c.req.param("id"))).issueTemplates)),
	);
	app.put("/api/projects/:id/issue-templates/:kind", async (c) => {
		const kind = kindOf(c.req.param("kind"));
		const b = await body(c);
		const given = b.reset ? undefined : issueTemplate(b);
		const template = given && !isDefaultTemplate(kind, given) ? given : undefined;
		const saved = await updateProject(c.req.param("id"), (p) => {
			const { [kind]: _old, ...rest } = p.issueTemplates ?? {};
			return { issueTemplates: template ? { ...rest, [kind]: template } : rest };
		});
		return c.json(templatesFor(saved.issueTemplates));
	});
	// Where a new issue can go, for the page's Send to: the repository on GitHub, the
	// project's tracker and Slack, each with whether it is set up.
	app.get("/api/projects/:id/issue-targets", async (c) => {
		const p = await project(c.req.param("id"));
		const repo = await repoOf(p);
		const t = p.tracker;
		return c.json([
			{ id: "github", name: "GitHub", where: repo ?? "", ready: !!repo },
			...(t
				? [
						{
							id: "tracker",
							name: t.kind === "jira" ? "Jira" : "Azure DevOps",
							where: t.kind === "jira" ? (p.ticketKey ?? "") : t.project,
							ready: !!(await trackerToken(p.id)) && (t.kind === "ado" || !!p.ticketKey),
						},
					]
				: []),
			{ id: "slack", name: "Slack", where: "", ready: !!(await slackWebhook.get(p.id)) },
		]);
	});
	// A Manager's new issue. The person writes into the kind's template, and on request
	// the agent improves it (eds issue write, read-only), adding the pages a picked block
	// is on. Only the second call opens it, in each place the person ticked.
	app.post("/api/projects/:id/issues/write", async (c) => {
		const p = await project(c.req.param("id"));
		const raw = await body(c);
		const notes = issueNotes(raw);
		let block: { name: string; pages: number | null } | undefined;
		if (notes.block) {
			const usage = await startJob({
				projectId: p.id,
				cwd: p.path,
				kind: "list",
				args: ["block", "usage", ...(p.rumDomain ? ["--domain", p.rumDomain] : [])],
			});
			const found = (
				(await waitForJob(usage.id)).events.find((e) => e.type === "block-usage")?.blocks as
					| Array<{ name: string; pages: number | null }>
					| undefined
			)?.find((b) => b.name === notes.block);
			block = { name: notes.block, pages: found?.pages ?? null };
		}
		const dir = path.join(p.path, "tmp", "eds-cli");
		await mkdir(dir, { recursive: true });
		// Files come with the first call and are kept for the agent's later changes and for Create.
		const b = raw;
		const saved = await saveIssueFiles(p.path, b.files);
		const filesId = saved?.id ?? (b.filesId ? v.issueFilesId(b.filesId) : undefined);
		const attachments = saved
			? saved.paths
			: filesId
				? (await readIssueFiles(p.path, filesId)).map((f) =>
						path.join(issueFilesDir(filesId), f.name).split(path.sep).join("/"),
					)
				: [];
		const input = path.join(dir, `issue-${Date.now()}.json`);
		const template = templateFor(p.issueTemplates, notes.kind);
		await writeFile(input, JSON.stringify({ ...notes, template, block, attachments }));
		const job = await startJob({
			projectId: p.id,
			cwd: p.path,
			kind: "list",
			args: ["issue", "write", "--input", input],
		});
		const done = await waitForJob(job.id);
		const draft = done.events.find((e) => e.type === "issue-draft");
		if (!draft) return c.json({ error: jobError(done) }, 500);
		return c.json({ kind: notes.kind, title: draft.title, body: draft.body, filesId });
	});

	app.post("/api/projects/:id/issues", async (c) => {
		const p = await project(c.req.param("id"));
		const b = await body(c);
		const issue = acceptedIssue(b);
		const found = b.found === true;
		const targets = issueTargets(b.to, !!p.tracker);
		// An issue created without the agent brings its files now, one it improved named their folder.
		const filesId = b.filesId
			? v.issueFilesId(b.filesId)
			: (await saveIssueFiles(p.path, b.files))?.id;
		const files = filesId ? await readIssueFiles(p.path, filesId) : [];
		const toTracker = async () => {
			const token = await trackerToken(p.id);
			if (!p.tracker || !token)
				throw new v.InputError("Add the tracker and its token in the project's settings.");
			return openTicket(p.tracker, p.ticketKey, token, {
				type: TICKET_TYPE[issue.kind],
				files,
				title: issue.title,
				body:
					p.tracker.kind === "jira" ? issueJira(issue.body, found) : issueHtml(issue.body, found),
			});
		};
		const toGithub = async () => {
			const repo = await repoOf(p);
			if (!repo) throw new v.InputError("This project has no GitHub repository.");
			const stamp = new Date().toISOString().replace(/[:.]/g, "-");
			const linked = [];
			for (const f of files)
				linked.push({
					name: f.name,
					type: f.type,
					url: await saveQaFile(repo, `issues/${stamp}/${f.name}`, f.bytes),
				});
			const opened = await openIssue(
				repo,
				issue.title,
				githubBody(issue.body + githubFiles(linked), found),
				githubLabels(issue.kind),
			);
			return { label: `Issue #${opened.number}`, url: opened.url };
		};
		// One place failing doesn't undo the others: the page shows what opened and what didn't.
		const created: Array<{ label: string; url: string }> = [];
		const failed: Array<{ to: string; error: string }> = [];
		const attempt = async (
			to: string,
			open: () => Promise<{ label: string; url: string } | null>,
		) => {
			try {
				const opened = await open();
				if (opened) created.push(opened);
			} catch (e) {
				failed.push({ to, error: (e as Error).message });
			}
		};
		if (targets.includes("github")) await attempt("github", toGithub);
		if (targets.includes("tracker")) await attempt("tracker", toTracker);
		let slack = false;
		if (targets.includes("slack"))
			await attempt("slack", async () => {
				const webhook = await slackWebhook.get(p.id);
				if (!webhook) throw new v.InputError("Add the Slack webhook in the project's settings.");
				await postToSlack(webhook, slackText(issue, created));
				slack = true;
				return null;
			});
		return c.json({ created, slack, failed });
	});

	app.post("/api/projects/:id/:kind{drafts|blocks}/:name/report", async (c) => {
		const p = await project(c.req.param("id"));
		const repo = p.tracker ? undefined : await repoOf(p);
		if (!p.tracker && !repo)
			return c.json(
				{ error: "This project has no GitHub repository or tracker to report to." },
				400,
			);
		const token = p.tracker ? await trackerToken(p.id) : undefined;
		if (p.tracker && !token)
			return c.json({ error: "Add the tracker's token in the project's settings." }, 400);
		const b = await body(c);
		const on = elementOn(c.req.param("kind"), c.req.param("name"), b);
		const { name, variant } = on;
		const report: QaReport = {
			block: variant ? `${name} (${variant})` : name,
			selector: pickedSelector(b),
			device: v.pickedElement({ selector: "x", device: b.device })?.device ?? "the preview",
			text: reportText(b.text),
			tests: reportTests(b.tests),
			values: reportValues(b.style),
			preview: previewLink(b.preview),
		};
		// What the reporter pasted or attached themselves, next to the element's own screenshot.
		const own = ticketFiles(b.files);
		const png = await shootElement(p, on, report.selector, b.width);
		const stamp = new Date().toISOString().replace(/[:.]/g, "-");
		if (p.tracker && token) {
			const body = p.tracker.kind === "jira" ? jiraBody(report) : htmlBody(report);
			const screenshot = { name: `${name}-${stamp}.png`, bytes: png, type: "image/png" };
			return c.json(
				await openTicket(p.tracker, p.ticketKey, token, {
					type: "Bug",
					title: issueTitle(report),
					body,
					files: [screenshot, ...own],
				}),
			);
		}
		if (!repo) return c.json({ error: "This project has no GitHub repository to report to." }, 400);
		const image = await saveQaFile(repo, `qa/${name}/${stamp}.png`, png);
		const linked = [];
		for (const file of own)
			linked.push({
				name: file.name,
				type: file.type,
				url: await saveQaFile(repo, `qa/${name}/${stamp}-${file.name}`, file.bytes),
			});
		const issue = await openIssue(
			repo,
			issueTitle(report),
			issueBody(report, image, githubFiles(linked)),
		);
		return c.json({ label: `Issue #${issue.number}`, url: issue.url });
	});

	// What to test after the fix (eds issue tests, read-only), for the person to pick from.
	app.post("/api/projects/:id/:kind{drafts|blocks}/:name/tests", async (c) => {
		const p = await project(c.req.param("id"));
		const b = await body(c);
		const { name, variant } = elementOn(c.req.param("kind"), c.req.param("name"), b);
		const problem = reportText(b.text);
		const element = pickedSelector(b);
		const device = v.pickedElement({ selector: element, device: b.device })?.device;
		const job = await startJob({
			projectId: p.id,
			cwd: p.path,
			kind: "list",
			args: [
				...["issue", "tests", "--block", name],
				`--problem=${variant ? `${problem} (variant: ${variant})` : problem}`,
				`--element=${element}`,
				`--device=${device}`,
				...modelArgs(p, {}),
			],
		});
		const done = await waitForJob(job.id);
		const found = done.events.find((e) => e.type === "test-cases");
		if (!found) return c.json({ error: jobError(done) }, 500);
		return c.json(reportTests(found.cases));
	});

	app.post("/api/projects/:id/drafts/:name/accept", async (c) => {
		const p = await project(c.req.param("id"));
		const name = v.blockName(c.req.param("name"));
		const b = await body(c);
		const ver = v.version(b.version);
		// A GitHub project accepts on the draft's branch and opens a pull request from it;
		// a local folder commits into blocks/ on a branch of its own.
		const repo = await repoOf(p);
		const br = !repo && b.branch ? v.branch(b.branch) : undefined;
		const args = [
			"draft",
			"accept",
			name,
			...(ver ? [String(ver)] : []),
			...(repo ? ["--on-branch"] : br ? ["--branch", br] : b.commit ? ["--commit"] : []),
		];
		const job = await startJob({
			projectId: p.id,
			cwd: p.path,
			kind: "accept",
			block: name,
			args,
			locks: projectLock(p.id),
		});
		const done = await waitForJob(job.id);
		const accepted = done.events.find((e) => e.type === "accepted");
		if (!accepted) return c.json({ error: jobError(done) }, 500);
		return c.json({
			...accepted,
			ok: done.status === "done",
			error: done.status === "done" ? undefined : jobError(done),
		});
	});

	// The step after accepting a branch draft: a pull request from draft/<name>, with the
	// review rounds (from eds draft list) as its description.
	/** The pull request's title and English description, written by the agent (eds draft describe). */
	const describeDraft = async (p: Project, name: string, version: number) => {
		const job = await startJob({
			projectId: p.id,
			cwd: p.path,
			kind: "describe",
			block: name,
			args: ["draft", "describe", name, String(version), ...modelArgs(p, {})],
		});
		const done = await waitForJob(job.id);
		return done.events.find((e) => e.type === "description") as
			| { title: string; body: string }
			| undefined;
	};

	/**
	 * The accepted version's screenshots (eds draft shot --push), committed on
	 * the draft's branch: one image per breakpoint, linked from the pull
	 * request. Without a browser for them, the pull request opens anyway.
	 */
	const screenshotsOnBranch = async (
		p: Project,
		repo: string,
		name: string,
		version: number,
	): Promise<{ list?: Shot[]; error?: string }> => {
		const job = await startJob({
			projectId: p.id,
			cwd: p.path,
			kind: "screenshots",
			block: name,
			args: ["draft", "shot", name, String(version), "--push"],
			locks: blockLock(p.id, name),
		});
		const done = await waitForJob(job.id);
		const shots = done.events.find((e) => e.type === "shots") as
			| { files: string[]; widths: number[] }
			| undefined;
		const pushed = done.events.find((e) => e.type === "pushed") as { commit?: string } | undefined;
		if (!shots?.files.length || !pushed?.commit) return { error: jobError(done) };
		const commit = pushed.commit;
		return {
			list: shots.files.map((file, i) => ({
				width: shots.widths[i],
				url: `https://github.com/${repo}/blob/${commit}/blocks/${name}/${file}?raw=true`,
			})),
		};
	};

	/** `eds draft <verb>` on a version, with a preview port of its own. */
	const inspectVersion = async (p: Project, verb: string, name: string, version: number) => {
		const port = await freePort();
		const job = await startJob({
			projectId: p.id,
			cwd: p.path,
			kind: "list",
			block: name,
			args: ["draft", verb, name, String(version), "--port", String(port)],
			locks: blockLock(p.id, name),
		});
		const done = await waitForJob(job.id);
		releasePort(port);
		return done;
	};

	/** What a developer would ask before merging (eds draft check). */
	const checkVersion = async (p: Project, name: string, version: number) => {
		const done = await inspectVersion(p, "check", name, version);
		const check = done.events.find((e) => e.type === "draft-check");
		if (!check) log.warn(`The checks of ${name} v${version} didn't run: ${jobError(done)}`);
		return check as unknown as DraftCheck | undefined;
	};

	/**
	 * The design, with its picture and the block's at the same width when eds has
	 * one (eds draft fidelity). They go to the qa-screenshots branch, so the
	 * design never lands in the block's folder.
	 */
	const designOf = async (
		p: Project,
		repo: string,
		draft: ListedDraft,
		version: number,
	): Promise<Design | undefined> => {
		const ref = draft.source?.designRef;
		if (!ref) return undefined;
		const done = await inspectVersion(p, "fidelity", draft.name, version);
		const measured = done.events.find((e) => e.type === "fidelity") as
			| { files: string[]; width: number }
			| undefined;
		if (!measured) return { ref };
		const stamp = new Date().toISOString().replace(/[:.]/g, "-");
		const save = async (file: string, what: string) =>
			saveQaFile(
				repo,
				`pulls/${draft.name}/${stamp}-${what}.png`,
				await readFile(path.join(p.path, file)),
			);
		try {
			const [design, block] = measured.files;
			return {
				ref,
				images: {
					design: await save(design, "design"),
					block: await save(block, "block"),
					width: measured.width,
				},
			};
		} catch (e) {
			log.warn(`Couldn't keep the design's picture of ${draft.name}: ${(e as Error).message}`);
			return { ref };
		}
	};

	/** The comments the review left open, with their pictures on the qa-screenshots branch. */
	const openComments = async (p: Project, repo: string, name: string) => {
		const open = (await listComments(p.id, name)).filter((m) => !m.resolved);
		const stamp = new Date().toISOString().replace(/[:.]/g, "-");
		const upload = async (file: string) => {
			try {
				const bytes = await readFile(path.join(p.path, commentFilesDir(name), file));
				return await saveQaFile(repo, `pulls/${name}/${stamp}-comment-${file}`, bytes);
			} catch (e) {
				log.warn(`Couldn't upload a comment's picture of ${name}: ${(e as Error).message}`);
				return null;
			}
		};
		const comments = [];
		for (const m of open) {
			const pictures = [];
			for (const file of m.pictures) pictures.push(await upload(file));
			comments.push({ ...m, pictures });
		}
		return comments;
	};

	app.post("/api/projects/:id/drafts/:name/pull", async (c) => {
		const p = await project(c.req.param("id"));
		const name = v.blockName(c.req.param("name"));
		const reviewers = v.logins((await body(c)).reviewers);
		const repo = await repoOf(p);
		if (!repo) return c.json({ error: "Pull requests need a project on GitHub." }, 400);
		const draft = (await listDrafts(p)).find((d) => d.name === name);
		if (!draft?.accepted || !draft.branch)
			return c.json({ error: `Accept the draft "${name}" first.` }, 400);
		// Before the agent describes it and the screenshots are taken again.
		const open = await pullForBranch(repo, draft.branch).catch(() => null);
		if (open) return c.json({ pull: open });
		const version = draft.accepted.version;
		const text = await describeDraft(p, name, version);
		const check = await checkVersion(p, name, version);
		const design = await designOf(p, repo, draft, version);
		const shots = await screenshotsOnBranch(p, repo, name, version);
		const comments = await openComments(p, repo, name);
		const pull = await openPullWithScope(
			p,
			repo,
			draft.branch,
			text?.title ?? `feat(blocks): ${name}`,
			pullBody({
				repo,
				base: await defaultBranch(repo),
				branch: draft.branch,
				name,
				version,
				description: text?.body,
				check,
				design,
				comments,
				made: madeBy(draft, version, listJobs(p.id)),
				shots: shots.list,
			}),
			reviewers,
		);
		return c.json({ pull, ...(shots.error ? { warning: shots.error } : {}) });
	});

	// Who can review a pull request in this project's repository, and who you are.
	app.get("/api/projects/:id/collaborators", async (c) => {
		const repo = await repoOf(await project(c.req.param("id")));
		if (!repo) return c.json({ error: "No GitHub repository." }, 400);
		return c.json(await collaborators(repo));
	});

	// The pull request opened from an accepted draft's branch, for the review to link.
	// The draft as the table an author pastes into a document, e.g. in da.live (eds draft content).
	app.get("/api/projects/:id/drafts/:name/content", async (c) => {
		const p = await project(c.req.param("id"));
		const name = v.blockName(c.req.param("name"));
		const job = await startJob({
			projectId: p.id,
			cwd: p.path,
			kind: "list",
			args: ["draft", "content", name],
		});
		const done = await waitForJob(job.id);
		const table = done.events.find((e) => e.type === "content");
		if (!table) return c.json({ error: jobError(done) }, 404);
		return c.json({ html: table.html, text: table.text, sample: table.sample });
	});

	app.get("/api/projects/:id/drafts/:name/pull", async (c) => {
		const p = await project(c.req.param("id"));
		const name = v.blockName(c.req.param("name"));
		const repo = await repoOf(p);
		if (!repo) return c.json({ pull: null });
		// The draft's own branch: a ticket's (feature/STUDIO-1) or draft/<name>.
		const draft = (await listDrafts(p).catch(() => [])).find((d) => d.name === name);
		const branch = draft?.branch ?? `draft/${name}`;
		return c.json({ pull: await pullForBranch(repo, branch).catch(() => null) });
	});

	/** A quick `eds draft <verb> <name>` on one draft; its event or the job's error. */
	const draftStep = async (
		p: Project,
		name: string,
		verb: "reopen" | "update" | "undo",
		event: string,
	) => {
		const job = await startJob({
			projectId: p.id,
			cwd: p.path,
			kind: verb,
			block: name,
			args: ["draft", verb, name],
			locks: blockLock(p.id, name),
		});
		const done = await waitForJob(job.id);
		return done.events.find((e) => e.type === event) ?? { error: jobError(done) };
	};

	// Back into review, with its versions and branch (eds draft reopen).
	app.post("/api/projects/:id/drafts/:name/reopen", async (c) => {
		const p = await project(c.req.param("id"));
		const r = await draftStep(p, v.blockName(c.req.param("name")), "reopen", "reopened");
		return c.json(r, "error" in r ? 500 : 200);
	});

	// Take the draft's last change back (eds draft undo): the draft is as it was before it.
	app.post("/api/projects/:id/drafts/:name/undo", async (c) => {
		const p = await project(c.req.param("id"));
		const r = await draftStep(p, v.blockName(c.req.param("name")), "undo", "undone");
		return c.json(r, "error" in r ? 409 : 200);
	});

	// The default branch's newer commits merged into the draft's branch (eds draft update).
	app.post("/api/projects/:id/drafts/:name/update", async (c) => {
		const p = await project(c.req.param("id"));
		const r = await draftStep(p, v.blockName(c.req.param("name")), "update", "updated");
		return c.json(r, "error" in r ? 409 : 200);
	});

	app.post("/api/projects/:id/drafts/:name/discard", async (c) => {
		const p = await project(c.req.param("id"));
		const name = v.blockName(c.req.param("name"));
		const job = await startJob({
			projectId: p.id,
			cwd: p.path,
			kind: "discard",
			block: name,
			args: ["draft", "discard", name],
			locks: blockLock(p.id, name),
		});
		const done = await waitForJob(job.id);
		if (done.status !== "done") return c.json({ error: jobError(done) }, 500);
		await dropComments(p.id, p.path, name);
		return c.json({ discarded: name });
	});

	// ── jobs ──
	app.get("/api/usage", async (c) => c.json(summarize(await readUsage())));
	app.get("/api/projects/:id/history", async (c) =>
		c.json(await projectHistory((await project(c.req.param("id"))).path)),
	);
	// The pull requests for the History window; `pulls` is null without GitHub access.
	app.get("/api/projects/:id/pulls", async (c) => {
		const repo = await repoOf(await project(c.req.param("id")));
		try {
			return c.json({ repo, pulls: repo ? await listPulls(repo) : null });
		} catch (err) {
			return c.json({ repo, pulls: null, error: (err as Error).message });
		}
	});
	// Developer or contributor in the project's GitHub repository; null for a local folder or without GitHub.
	app.get("/api/projects/:id/role", async (c) => {
		const repo = await repoOf(await project(c.req.param("id")));
		try {
			return c.json({ role: repo && (await isOn("github")) ? await repoRole(repo) : null });
		} catch {
			return c.json({ role: null });
		}
	});
	app.get("/api/projects/:id/jobs", (c) => c.json(listJobs(c.req.param("id"))));
	// Every project's live jobs, for the header: what runs and what waits.
	app.get("/api/jobs", async (c) => {
		const names = new Map((await readProjects()).map((p) => [p.id, p.name]));
		return c.json(
			listJobs()
				.filter((j) => j.status === "running" || j.status === "queued" || endedLately(j))
				.map((j) => ({
					...j,
					project: names.get(j.projectId) ?? j.projectId,
					events: [],
					stderr: [],
				})),
		);
	});
	app.get("/api/jobs/:id", (c) => {
		const job = getJob(c.req.param("id"));
		return job ? c.json(job) : c.json({ error: "No such job." }, 404);
	});
	app.post("/api/jobs/:id/stop", (c) => c.json({ stopped: stopJob(c.req.param("id")) }));
	app.get("/api/jobs/:id/events", (c) => {
		const id = c.req.param("id");
		if (!getJob(id)) return c.json({ error: "No such job." }, 404);
		return streamSSE(c, async (stream) => {
			await new Promise<void>((resolve) => {
				const queue: Array<{ event: string; data: string }> = [];
				let writing = false;
				let ended = false;
				const flush = async () => {
					if (writing) return;
					writing = true;
					while (queue.length) {
						const m = queue.shift();
						if (m) await stream.writeSSE(m);
					}
					writing = false;
					if (ended) resolve();
				};
				const off = followJob(
					id,
					(e: EdsEvent) => {
						queue.push({ event: "eds", data: JSON.stringify(e) });
						void flush();
					},
					(job) => {
						queue.push({ event: "end", data: JSON.stringify(job) });
						ended = true;
						void flush();
					},
				);
				stream.onAbort(() => {
					off?.();
					resolve();
				});
			});
		});
	});

	// ── the UI ──
	const webDir = opts.webDir ?? defaultWebDir();
	app.get("*", async (c) => {
		if (!webDir) return c.text("The UI isn't built: run pnpm run build.", 404);
		const rel = decodeURIComponent(new URL(c.req.url).pathname).replace(/^\/+/, "");
		let file = path.resolve(webDir, rel || "index.html");
		if (!insideDir(webDir, file) || !existsSync(file) || !path.extname(file))
			file = path.join(webDir, "index.html");
		const type = MIME[path.extname(file)] ?? "application/octet-stream";
		return c.body(await readFile(file), 200, { "content-type": type, ...UI_HEADERS });
	});

	return app;
}

const MIME: Record<string, string> = {
	".html": "text/html; charset=utf-8",
	".js": "text/javascript; charset=utf-8",
	".css": "text/css; charset=utf-8",
	".svg": "image/svg+xml",
	".png": "image/png",
	".json": "application/json",
	".ico": "image/x-icon",
	".ttf": "font/ttf",
};

function isExport(source: unknown): boolean {
	return !!source && typeof source === "object" && (source as { read?: unknown }).read === "export";
}

/**
 * Save a Figma export where eds can read it, next to its drafts (tmp/ is not
 * committed). eds reads the file from disk, so the design costs no Figma call.
 */
async function saveExport(projectPath: string, block: string, raw: unknown): Promise<string> {
	const { extension, bytes } = v.designExport(raw);
	const dir = path.join(projectPath, "tmp", "eds-cli", "exports");
	await mkdir(dir, { recursive: true });
	const file = path.join(dir, `${block}${extension}`);
	await writeFile(file, bytes);
	return file;
}

/** The person's Figma access for a job that may read Figma, if there is any. */
async function figmaEnv(): Promise<Record<string, string>> {
	const access = await figmaAccess();
	if (!access) return {};
	return access.oauth ? { FIGMA_OAUTH_TOKEN: access.token } : { FIGMA_TOKEN: access.token };
}

/**
 * The UI's own code only: scripts and connections to this server, styles
 * inline for React, images from GitHub (board screenshots), and frames from
 * the local block preview (`eds block preview` on localhost) and the site's
 * preview (Sites).
 */
export const CSP = [
	"default-src 'self'",
	"script-src 'self'",
	"style-src 'self' 'unsafe-inline'",
	"img-src 'self' data: https:",
	"font-src 'self' data:",
	"connect-src 'self'",
	"frame-src http://localhost:* http://127.0.0.1:* https://*.aem.page",
	"object-src 'none'",
	"base-uri 'none'",
	"form-action 'self'",
	"frame-ancestors 'none'",
].join("; ");

const UI_HEADERS = {
	"content-security-policy": CSP,
	"x-content-type-options": "nosniff",
	"referrer-policy": "no-referrer",
};

function defaultWebDir(): string | undefined {
	const here = path.dirname(fileURLToPath(import.meta.url));
	const dir = path.resolve(here, "..", "web");
	return existsSync(path.join(dir, "index.html")) ? dir : undefined;
}

/** The most useful error text from a failed job: its last error log, else stderr. */
function jobError(job: Job): string {
	const err = job.events.findLast((e) => e.type === "log" && e.level === "error");
	if (err && typeof err.message === "string") return err.message;
	const tail = job.stderr.filter((l) => l.trim()).at(-1);
	return tail ?? `eds exited with code ${job.exitCode ?? "?"}`;
}
