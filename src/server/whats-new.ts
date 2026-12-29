import { readFile } from "node:fs/promises";
import { readSettings } from "./settings.js";
import { studioFile, studioVersion } from "./studio-version.js";

/** One change: what it is, and the rest of its entry. */
interface Change {
	title: string;
	details: string;
}

export interface Release {
	version: string;
	/** The CHANGELOG's own groups: Added, Changed, Fixed and so on. */
	groups: Array<{ name: string; changes: Change[] }>;
}

/** Where an entry's title ends. The full stop of "e.g." ends nothing. */
const TITLE_END = /:\s|(?<!\b(?:e\.g|i\.e))\.\s/;

/** An entry up to its first colon or full stop is its title. The ticket keys mean nothing to the reader. */
function toChange(entry: string): Change {
	const text = entry
		.replace(/\s*\((?:STUDIO-\d+(?:, )?)+\)\.?\s*$/, "")
		.replace(/\*\*/g, "")
		.trim();
	const end = text.search(TITLE_END);
	if (end < 0) return { title: text.replace(/\.$/, ""), details: "" };
	const details = text.slice(end + 1).trim();
	return { title: text.slice(0, end), details: details[0].toUpperCase() + details.slice(1) };
}

/** What a reader looks for first. The CHANGELOG has them in the order they were written. */
const GROUP_ORDER = ["Added", "Changed", "Fixed", "Security", "Removed"];
const place = (name: string) => GROUP_ORDER.indexOf(name) + 1 || GROUP_ORDER.length + 1;

/** The version's group by this name: a merge can leave the CHANGELOG with the same one twice. */
function groupOf(release: Release, name: string) {
	const found = release.groups.find((g) => g.name === name);
	if (found) return found;
	const group = { name, changes: [] };
	release.groups.push(group);
	return group;
}

/** The CHANGELOG's released versions, in its order: the newest first. */
export function parseChangelog(text: string): Release[] {
	const releases: Release[] = [];
	let group: Release["groups"][number] | undefined;
	for (const line of text.split(/\r?\n/)) {
		const release = releases.at(-1);
		const version = line.match(/^## \[(\d+\.\d+\.\d+)\]/)?.[1];
		if (version) {
			releases.push({ version, groups: [] });
			group = undefined;
		} else if (release && line.startsWith("### ")) group = groupOf(release, line.slice(4).trim());
		else if (line.startsWith("- ")) group?.changes.push(toChange(line.slice(2)));
	}
	for (const r of releases) r.groups.sort((a, b) => place(a.name) - place(b.name));
	return releases;
}

/** Below zero when version `a` is older than `b`. */
const compare = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });

/**
 * What the updates since `seen` brought, up to the version running now. Versions before
 * 0.4.15 didn't save which one was seen, so without it only the running one is told.
 */
export function releasesSince(all: Release[], current: string, seen?: string): Release[] {
	if (!seen) return all.filter((r) => r.version === current);
	return all.filter((r) => compare(r.version, seen) > 0 && compare(r.version, current) <= 0);
}

/** What the page tells after an update. A first install has nothing to compare with. */
export async function whatsNew(): Promise<{ version: string; releases: Release[] }> {
	const { tutorialDone, seenVersion } = await readSettings();
	const version = await studioVersion();
	if (!tutorialDone || seenVersion === version) return { version, releases: [] };
	const all = parseChangelog(await readFile(studioFile("CHANGELOG.md"), "utf-8"));
	return { version, releases: releasesSince(all, version, seenVersion) };
}
