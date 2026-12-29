import path from "node:path";
import type { Environment } from "./environments.js";
import { readJson, writeJson } from "./json-file.js";
import { oneAtATime } from "./one-at-a-time.js";
import { studioHome } from "./paths.js";
import type { Project } from "./projects.js";

/** live: published as it is now. changed: published, then changed. new: never published. */
type PageState = "live" | "changed" | "new";

/** A page as `eds content list` gives it. */
export interface SitePage {
	/** Its place in the tree from the site's root. */
	at: string;
	/** Its path on the site, null when it has none. */
	path: string | null;
	title: string | null;
	/** Null when the site didn't say. */
	state: PageState | null;
	modified: string | null;
	modifiedBy: string | null;
	published: string | null;
	/** Where the page is edited, in the Universal Editor or DA. */
	editor: string;
}

export interface SitePages {
	source: "aem" | "da";
	pages: SitePage[];
	/** The site has more pages than eds reads. */
	more: boolean;
	readAt: string;
}

const file = (projectId: string) => path.join(studioHome(), "pages", `${projectId}.json`);
const inTurn = oneAtATime();
const reading = new Map<string, Promise<SitePages>>();

/** The lists are kept by the link they were read through, so another author's never shows for this one. */
const whereOf = (p: Project, env: Environment | undefined) =>
	(env?.content ?? p.content)?.url ?? "repository";

const keptPages = (projectId: string) => readJson<Record<string, SitePages>>(file(projectId), {});

function keep(projectId: string, where: string, list: SitePages): Promise<void> {
	return inTurn(async () =>
		writeJson(
			file(projectId),
			{ ...(await keptPages(projectId)), [where]: list },
			{ compact: true },
		),
	);
}

/**
 * The site's pages. In AEM an agent reads them, which takes a while, so the last list is kept and
 * read again only when asked (`fresh`). Two asks at once share one reading.
 */
export async function sitePages(
	p: Project,
	env: Environment | undefined,
	fresh: boolean,
	read: () => Promise<Omit<SitePages, "readAt">>,
): Promise<SitePages> {
	const where = whereOf(p, env);
	const kept = fresh ? undefined : (await keptPages(p.id))[where];
	if (kept) return kept;
	const key = `${p.id} ${where}`;
	const underWay = reading.get(key);
	if (underWay) return underWay;
	const started = read()
		.then(async ({ source, pages, more }) => {
			const list = { source, pages, more, readAt: new Date().toISOString() };
			await keep(p.id, where, list);
			return list;
		})
		.finally(() => reading.delete(key));
	reading.set(key, started);
	return started;
}

/** What the studio itself did to a page goes into the kept list, so it is right without reading it all again. */
export function notePage(
	p: Project,
	env: Environment | undefined,
	pagePath: string,
	did: "saved" | "published",
): Promise<void> {
	return inTurn(async () => {
		const all = await keptPages(p.id);
		const page = all[whereOf(p, env)]?.pages.find((x) => x.path === pagePath);
		if (!page) return;
		const now = new Date().toISOString();
		if (did === "published") {
			page.state = "live";
			page.published = now;
		} else {
			if (page.state === "live") page.state = "changed";
			page.modified = now;
			// Who the person is in AEM or DA isn't known here.
			page.modifiedBy = null;
		}
		await writeJson(file(p.id), all, { compact: true });
	});
}
