import { defaultRef, fetchCode } from "./code.js";
import type { OpenedPull } from "./github.js";
import { getProject, type Project, type ProjectPatch, updateProject } from "./projects.js";
import {
	differing,
	SHARED_FIELDS,
	type SharedField,
	type SharedSettings,
	sameSetting,
	settingsPatch,
	sharedSettings,
	together,
} from "./shared-settings.js";
import {
	fileAt,
	forgetPulls,
	freeBranch,
	openTeamPull,
	pushFile,
	teamPulls,
} from "./team-files.js";
import { InputError } from "./validate.js";

/**
 * The settings the team keeps in .studio.json in the client's repository, read
 * from its default branch and copied to the project on this computer. A setting
 * the person changed here stays theirs until a pull request shares it.
 */

const FILE = ".studio.json";
const BRANCHES = "studio/settings/";

/** Each setting's name in a pull request. */
const NAMES: Record<SharedField, string> = {
	model: "Default agent",
	ticketKey: "Ticket key",
	tracker: "Tracker",
	issueTemplates: "Issue templates",
	content: "Content link",
	environments: "Environments",
	rumDomain: "RUM domain",
	linked: "Linked repositories",
	migrationHours: "Migration hours",
};

/** The team's settings as Project settings shows them. */
export interface TeamSettings {
	/** The project, with the team's settings copied in. */
	project: Project;
	/** It has a GitHub repository, so a pull request can change the file. */
	canShare: boolean;
	/** The file is on the default branch. */
	onMain: boolean;
	/** The settings as they are here: what the file would hold. */
	shared: SharedSettings;
	/** The settings that differ here from the file on the default branch. */
	changed: SharedField[];
	/** The settings a pull request would still have to bring: not on the branch, nor in the open one. */
	toShare: SharedField[];
	/** The changed settings the team has a version of, to go back to. */
	toRevert: SharedField[];
	pull?: OpenedPull;
	/** Why the file on the default branch can't be read. Nothing is copied from it then. */
	error?: string;
}

interface TeamFile {
	/** Everything the file says, so what a newer studio wrote there is kept. */
	raw: Record<string, unknown>;
	shared: SharedSettings;
}

function parse(text: string): TeamFile {
	let raw: unknown;
	try {
		raw = JSON.parse(text);
	} catch {
		throw new InputError(`${FILE} isn't valid JSON.`);
	}
	if (!raw || typeof raw !== "object" || Array.isArray(raw))
		throw new InputError(`${FILE} doesn't hold settings.`);
	const file = raw as Record<string, unknown>;
	if (file.version !== 1)
		throw new InputError(
			`${FILE} was written by another version of the studio. Update the studio.`,
		);
	try {
		return { raw: file, shared: sharedSettings(file) };
	} catch (err) {
		throw new InputError(`${FILE}: ${(err as Error).message}`);
	}
}

/** The file at a commit or branch, or null when it isn't there. */
async function teamFile(root: string, ref: string | null | undefined): Promise<TeamFile | null> {
	const text = ref ? await fileAt(root, ref, FILE) : null;
	return text === null ? null : parse(text);
}

const branchRef = (branch: string) => `refs/remotes/origin/${branch}`;

async function projectOf(id: string): Promise<Project> {
	const p = await getProject(id);
	if (!p) throw new InputError("No such project.");
	return p;
}

/**
 * Takes the team's settings, except where the person changed theirs: a setting
 * that is no longer what this computer last took from the team stays.
 */
function takeTeam(p: Project, theirs: SharedSettings): ProjectPatch {
	const here = sharedSettings(p);
	const last = p.team ?? {};
	const differ = differing(here, theirs);
	const own = together(differ.filter((f) => !sameSetting(here, last, f)));
	const kept = differ.filter((f) => own.includes(f));
	const team = { ...theirs };
	for (const f of kept) Object.assign(team, { [f]: last[f] });
	const taken = differ.filter((f) => !kept.includes(f));
	return { ...settingsPatch(p, theirs, taken), team };
}

/** What differs and the team has. A setting only this person has is theirs, not a change to the team's. */
const revertable = (here: SharedSettings, theirs: SharedSettings) =>
	differing(here, theirs).filter((f) => theirs[f] !== undefined);

/** Copies the team's settings here and says how the project stands against them. */
export async function syncSettings(id: string, repo: string | null): Promise<TeamSettings> {
	const p = await projectOf(id);
	const ref = await defaultRef(p.path);
	const canShare = !!repo && !!ref;
	let team: TeamFile | null;
	try {
		team = await teamFile(p.path, ref);
	} catch (err) {
		return {
			project: p,
			canShare,
			onMain: true,
			shared: sharedSettings(p),
			changed: [],
			toShare: [],
			toRevert: [],
			error: (err as Error).message,
		};
	}
	const project = await updateProject(id, (now) =>
		// Without the file, what was last taken is kept: the file may come back.
		team ? takeTeam(now, team.shared) : {},
	);
	const shared = sharedSettings(project);
	const [open] = await teamPulls(repo, BRANCHES);
	const asked = open && (await teamFile(p.path, branchRef(open.branch)).catch(() => null));
	const changed = team ? differing(shared, team.shared) : [];
	return {
		project,
		canShare,
		onMain: !!team,
		shared,
		changed,
		toShare: team
			? changed.filter((f) => !asked || !sameSetting(shared, asked.shared, f))
			: differing(shared, asked?.shared ?? {}),
		toRevert: team ? revertable(shared, team.shared) : [],
		...(open ? { pull: { number: open.number, url: open.url } } : {}),
	};
}

/** The site would publish the file, unless the repository keeps it out of the deployment. */
async function published(root: string, ref: string): Promise<boolean> {
	const ignored = (await fileAt(root, ref, ".hlxignore")) ?? "";
	return !ignored.split("\n").some((line) => /^\/?\.(\*|studio\*|studio\.json)$/.test(line.trim()));
}

/**
 * Opens the pull request that gives the team these settings as they are here, or
 * adds them to the open one. The first one has every setting the project has.
 */
export async function shareSettings(
	id: string,
	repo: string,
	fields: SharedField[],
): Promise<OpenedPull> {
	const p = await projectOf(id);
	const root = p.path;
	await fetchCode(root);
	forgetPulls(repo);
	const base = await defaultRef(root);
	if (!base) throw new InputError("The repository has no main branch on GitHub yet.");
	const [open] = await teamPulls(repo, BRANCHES);
	const openRef = open && branchRef(open.branch);
	const team = await teamFile(root, base);
	const from = (await teamFile(root, openRef)) ?? team;
	const here = sharedSettings(p);
	const shared = from ? together(fields) : SHARED_FIELDS.filter((f) => here[f] !== undefined);
	if (!shared.length)
		throw new InputError("There is nothing to share yet. Fill in Project settings first.");
	const next: Record<string, unknown> = { version: 1, ...from?.raw };
	for (const f of shared) {
		if (here[f] === undefined) delete next[f];
		else next[f] = here[f];
	}
	if (from && JSON.stringify(from.raw) === JSON.stringify(next))
		throw new InputError(
			open
				? `Pull request #${open.number} has these settings already.`
				: "The team has these settings already.",
		);
	const names = shared
		.filter((f) => here[f] !== undefined || from?.raw[f] !== undefined)
		.map((f) => NAMES[f]);
	const message = from
		? `Change the studio's settings: ${names.join(", ").toLowerCase()}`
		: "Add the studio's settings for the team";
	const branch = open?.branch ?? (await freeBranch(root, BRANCHES));
	await pushFile(root, {
		parent: openRef ?? base,
		branch,
		file: FILE,
		text: `${JSON.stringify(next, null, 2)}\n`,
		message,
	});
	return openTeamPull(
		repo,
		branch,
		message,
		[
			`Once merged, everyone who opens this project in aem-eds-studio has these settings: ${names.join(", ")}.`,
			`They are in \`${FILE}\`, with no tokens or keys. No page changes.`,
			...((await published(root, base))
				? [
						`**Before merging:** \`.hlxignore\` doesn't leave out files that start with a dot, so the site may publish \`${FILE}\`. Add a line with \`.*\` to it.`,
					]
				: []),
		].join("\n\n"),
	);
}

/** Drops the person's changes: the settings are again as the team has them. */
export async function revertSettings(id: string): Promise<void> {
	const p = await projectOf(id);
	const team = await teamFile(p.path, await defaultRef(p.path));
	if (!team) throw new InputError("The team has no settings in this repository yet.");
	const theirs = team.shared;
	await updateProject(id, (now) => ({
		...settingsPatch(now, theirs, revertable(sharedSettings(now), theirs)),
		team: theirs,
	}));
}
