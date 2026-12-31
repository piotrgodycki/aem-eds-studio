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

/** Something the studio itself did to a page. */
interface Note {
	path: string;
	did: "saved" | "published";
	at: string;
}

const file = (projectId: string) => path.join(studioHome(), "pages", `${projectId}.json`);
const inTurn = oneAtATime();
/** The readings under way, with what was done to the pages meanwhile: a reading may have missed it. */
const reading = new Map<string, { list: Promise<SitePages>; notes: Note[] }>();

/** The lists are kept by the link they were read through, so another author's never shows for this one. */
const whereOf = (p: Project, env: Environment | undefined) =>
	(env?.content ?? p.content)?.url ?? "repository";
const readingKey = (p: Project, where: string) => `${p.id} ${where}`;

const keptPages = (projectId: string) => readJson<Record<string, SitePages>>(file(projectId), {});
const keepPages = (projectId: string, all: Record<string, SitePages>) =>
	writeJson(file(projectId), all, { compact: true });

function applyNote(list: SitePages, note: Note): void {
	const page = list.pages.find((p) => p.path === note.path);
	if (!page) return;
	if (note.did === "published") {
		page.state = "live";
		page.published = note.at;
		return;
	}
	if (page.state === "live") page.state = "changed";
	page.modified = note.at;
	// Who the person is in AEM or DA isn't known here.
	page.modifiedBy = null;
}

/** The list read last, with nothing read now. */
export const keptSitePages = async (
	p: Project,
	env: Environment | undefined,
): Promise<SitePages | undefined> => (await keptPages(p.id))[whereOf(p, env)];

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
	const key = readingKey(p, where);
	const underWay = reading.get(key);
	if (underWay) return underWay.list;
	const notes: Note[] = [];
	const readAndKeep = async () => {
		const { source, pages, more } = await read();
		return inTurn(async () => {
			const list = { source, pages, more, readAt: new Date().toISOString() };
			for (const note of notes) applyNote(list, note);
			await keepPages(p.id, { ...(await keptPages(p.id)), [where]: list });
			return list;
		});
	};
	const list = readAndKeep().finally(() => reading.delete(key));
	reading.set(key, { list, notes });
	return list;
}

/** What the studio itself did to a page goes into the kept list, so it is right without reading it all again. */
export function notePage(
	p: Project,
	env: Environment | undefined,
	pagePath: string,
	did: Note["did"],
): Promise<void> {
	const where = whereOf(p, env);
	const note = { path: pagePath, did, at: new Date().toISOString() };
	return inTurn(async () => {
		reading.get(readingKey(p, where))?.notes.push(note);
		const all = await keptPages(p.id);
		if (!all[where]) return;
		applyNote(all[where], note);
		await keepPages(p.id, all);
	});
}
