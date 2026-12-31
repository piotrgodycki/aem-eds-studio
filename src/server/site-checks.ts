import path from "node:path";
import { type Environment, siteOf } from "./environments.js";
import { liveSite } from "./gtm-sheet.js";
import { getJob, type Job, startJob, waitForJob } from "./jobs.js";
import { readJson, writeJson } from "./json-file.js";
import { oneAtATime } from "./one-at-a-time.js";
import { studioHome } from "./paths.js";
import type { Project } from "./projects.js";
import type { SitePages } from "./site-pages.js";
import { InputError } from "./validate.js";

/** What one crawl found, as `eds audit site` gives it. The page's SiteAudit (api.ts) has every field. */
interface SiteAudit {
	origin: string;
	sitemap: { missing: string[]; parts: string[] };
}

export interface SiteCheck {
	audit: SiteAudit;
	at: string;
	/** The pull request opened with the sitemap's settings from this crawl. */
	pull?: { number: number; url: string };
}

/** Kept until the next crawl, which only a person starts. */
const file = (projectId: string) => path.join(studioHome(), "checks", `${projectId}.json`);
/** What the crawl of a site asks for besides the links it finds. */
const listFile = (p: Project, site: string, list: "pages" | "old") =>
	path.join(studioHome(), "checks", `${p.id}.${site.replace("/", ".")}.${list}.json`);
const inTurn = oneAtATime();
interface Crawl {
	running: boolean;
	job?: string;
	error?: string;
}
const crawls = new Map<string, Crawl>();
const keyOf = (p: Project, site: string) => `${p.id} ${site}`;

const keptChecks = (projectId: string) => readJson<Record<string, SiteCheck>>(file(projectId), {});
export const readCheck = async (p: Project, site: string): Promise<SiteCheck | undefined> =>
	(await keptChecks(p.id))[site];
const changeCheck = (
	p: Project,
	site: string,
	change: (last: SiteCheck | undefined) => SiteCheck | undefined,
) =>
	inTurn(async () => {
		const all = await keptChecks(p.id);
		await writeJson(file(p.id), { ...all, [site]: change(all[site]) }, { compact: true });
	});

/** The addresses of the site before this one, which every crawl asks for too. */
export const readOld = (p: Project, site: string) =>
	readJson<string[]>(listFile(p, site, "old"), []);

/** The domain visitors use, for the site they see. */
export const productionDomain = (p: Project, env: Environment | undefined) =>
	!env || env.live ? p.rumDomain : undefined;

/** The addresses the same site has, the one visitors use first. */
export function hostsOf(p: Project, repo: string, env: Environment | undefined): string[] {
	const live = new URL(liveSite(siteOf(repo, env))).host;
	const domain = productionDomain(p, env);
	return [...new Set([...(domain ? [domain] : []), live, live.replace(/live$/, "page")])];
}

/** How far the crawl under way is, or why the last one didn't finish. */
export function crawlState(p: Project, site: string) {
	const crawl = crawls.get(keyOf(p, site));
	if (!crawl?.running) return { running: null, error: crawl?.error ?? null };
	const progress = getJob(crawl.job ?? "")?.events.findLast(
		(e) => e.type === "site-audit-progress",
	);
	return {
		running: {
			job: crawl.job ?? null,
			done: Number(progress?.done ?? 0),
			found: Number(progress?.found ?? 0),
		},
		error: null,
	};
}

const MAX_OLD = 5000;
/** Enough for most sites. The old addresses come on top, so they never push the site's own pages out. */
const PAGE_LIMIT = 2000;

/** Old addresses as people have them: a path or a whole address on each line, also as the first column of a CSV. */
export function oldAddresses(v: unknown): string[] {
	if (typeof v !== "string") return [];
	const paths = v.split(/\r?\n/).flatMap((line) => {
		const [, quoted, plain] = line.trim().match(/^(?:"([^"]*)"|([^,;\t]*))/) ?? [];
		const address = (quoted ?? plain ?? "").trim();
		if (!/^(\/(?!\/)|https?:\/\/)/i.test(address) || !URL.canParse(address, "https://site"))
			return [];
		const { pathname, search } = new URL(address, "https://site");
		return [pathname + search];
	});
	const all = [...new Set(paths)];
	if (!all.length && v.trim())
		throw new InputError("There is no address in it. Each starts with / or https://.");
	if (all.length > MAX_OLD)
		throw new InputError(`That is ${all.length} addresses. Check up to ${MAX_OLD} at a time.`);
	return all;
}

const isPublished = (page: SitePages["pages"][number]) =>
	page.state ? page.state !== "new" : page.published !== null;

/** Starts a crawl of the host and keeps what it finds. A second ask while one runs joins it. */
export async function startCrawl(
	p: Project,
	site: string,
	host: unknown,
	hosts: string[],
	list: SitePages | undefined,
	/** The old addresses to ask for from now on. Not given: the same as the last time. */
	newOld: string[] | undefined,
	whyFailed: (job: Job) => string,
): Promise<void> {
	const key = keyOf(p, site);
	if (crawls.get(key)?.running) return;
	if (typeof host !== "string" || !hosts.includes(host))
		throw new InputError("Pick one of the site's own addresses.");
	const crawl: Crawl = { running: true };
	// Before anything is waited for, so a second click finds it.
	crawls.set(key, crawl);
	try {
		const pages = (list?.pages ?? []).filter((page) => page.path && isPublished(page));
		await writeJson(
			listFile(p, site, "pages"),
			pages.map((page) => page.path),
		);
		const old = newOld ?? (await readOld(p, site));
		// eds needs the file also when there are none.
		await writeJson(listFile(p, site, "old"), old);
		const others = hosts.filter((h) => h !== host);
		const job = await startJob({
			projectId: p.id,
			cwd: p.path,
			kind: "list",
			args: [
				...["audit", "site", "--domain", host, "--alias", ...others],
				...["--pages", listFile(p, site, "pages"), "--old", listFile(p, site, "old")],
				...["--limit", String(PAGE_LIMIT + old.length)],
			],
		});
		crawl.job = job.id;
	} catch (e) {
		crawls.delete(key);
		throw e;
	}
	void finish(p, site, crawl, whyFailed);
}

/** The crawl counts as running until its result is kept, so nobody reads the one before it as the new one. */
async function finish(p: Project, site: string, crawl: Crawl, whyFailed: (job: Job) => string) {
	try {
		const done = await waitForJob(crawl.job ?? "");
		const { v: _, type, ...audit } = done.events.find((e) => e.type === "site-audit") ?? {};
		if (type) {
			// The pull request stays: its settings may still wait to be merged or applied.
			await changeCheck(p, site, (last) => ({
				audit: audit as unknown as SiteAudit,
				at: new Date().toISOString(),
				...(last?.pull && { pull: last.pull }),
			}));
		} else if (done.status !== "stopped") crawl.error = whyFailed(done);
	} catch (e) {
		crawl.error = (e as Error).message;
	} finally {
		crawl.running = false;
	}
}

/** The `eds sitemap setup` options for what the person ticked, from the kept crawl and not from the request. */
export function sitemapArgs(
	{ audit: { sitemap } }: SiteCheck,
	ticked: { leaveOut: boolean; add: boolean },
	domain: string | undefined,
): string[] {
	return [
		...(ticked.leaveOut && sitemap.parts.length ? ["--exclude", ...sitemap.parts] : []),
		...(ticked.add && sitemap.missing.length ? ["--include", ...sitemap.missing] : []),
		...(domain ? ["--domain", domain] : []),
	];
}

/** Keeps the pull request with the settings next to the crawl. */
export const notePull = (
	p: Project,
	site: string,
	{ number, url }: { number: number; url: string },
): Promise<void> => changeCheck(p, site, (check) => check && { ...check, pull: { number, url } });
