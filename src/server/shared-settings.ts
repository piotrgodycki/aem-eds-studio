import { existsSync } from "node:fs";
import { type ContentLink, contentLink } from "./content-link.js";
import { type Environment, environments } from "./environments.js";
import { githubLink } from "./linked.js";
import { type MigrationHours, migrationHours } from "./migration.js";
import { ISSUE_KINDS, type IssueTemplates, isDefaultTemplate, issueTemplate } from "./new-issue.js";
import {
	addGithubProject,
	addLocalProject,
	defaultName,
	type Project,
	type ProjectPatch,
	readProjects,
	updateProject,
} from "./projects.js";
import { type TrackerPlace, trackerPlace } from "./tracker.js";
import { type Agent, agent, InputError, model, repo, rumDomain, ticketKey } from "./validate.js";

/**
 * The settings a team shares, in .studio.json in the repository (team-settings.ts)
 * and in an exported file. Tokens and keys are in the keychain and never on the
 * project, and the Jira email, a linked folder and the name given in the studio
 * belong to one person or computer, so none of them is here.
 */
export interface SharedSettings {
	model?: { agent?: Agent; model?: string };
	ticketKey?: string;
	tracker?: TrackerPlace;
	issueTemplates?: IssueTemplates;
	content?: ContentLink;
	/** In place of `content`: with environments the project's link follows from them. */
	environments?: Environment[];
	rumDomain?: string;
	linked?: Array<{ repo: string; note?: string }>;
	migrationHours?: MigrationHours;
}
export type SharedField = keyof SharedSettings;

const record = (v: unknown) => (v && typeof v === "object" ? v : {}) as Record<string, unknown>;

function modelChoice(v: unknown): SharedSettings["model"] {
	const m = record(v);
	const [who, which] = [agent(m.agent), model(m.model)];
	if (!who && !which) return undefined;
	return { ...(who ? { agent: who } : {}), ...(which ? { model: which } : {}) };
}

/** An address can carry a sign-in, and this one goes to everyone who can read the repository. */
const SECRET_IN_URL =
	/([?&#])(?:[^=&?#]*(?:token|secret|passw|key|jwt|session|credential)[^=&?#]*|auth|sig|signature|code)=[^&#]*/gi;
function publicLink(v: unknown): ContentLink | undefined {
	const link = contentLink(v);
	if (!link) return undefined;
	const url = new URL(link.url.replace(SECRET_IN_URL, "$1"));
	url.username = "";
	url.password = "";
	return { source: link.source, url: url.href };
}

const publicEnvironments = (v: unknown): Environment[] | undefined =>
	environments(v)?.map((e) => ({ ...e, content: publicLink(e.content) ?? e.content }));

function templates(v: unknown): IssueTemplates | undefined {
	const given = record(v);
	const own = ISSUE_KINDS.filter((kind) => given[kind])
		.map((kind) => [kind, issueTemplate(given[kind])] as const)
		.filter(([kind, template]) => !isDefaultTemplate(kind, template));
	return own.length ? Object.fromEntries(own) : undefined;
}

/** The links to GitHub, in one order, so the same list always reads the same. */
function links(v: unknown): SharedSettings["linked"] {
	const list = (Array.isArray(v) ? v : [])
		.filter((l) => l?.repo)
		.map((l) => {
			const note = String(l.note ?? "")
				.trim()
				.slice(0, 300);
			return { repo: repo(l.repo), ...(note ? { note } : {}) };
		})
		.sort((a, b) => (a.repo < b.repo ? -1 : 1));
	return list.length ? list : undefined;
}

/** Each setting's check. It reads a project and a file alike, so the two can be compared. */
const CHECKS: { [F in SharedField]-?: (v: unknown) => SharedSettings[F] } = {
	model: modelChoice,
	ticketKey,
	tracker: trackerPlace,
	issueTemplates: templates,
	content: publicLink,
	environments: publicEnvironments,
	rumDomain,
	linked: links,
	migrationHours,
};
export const SHARED_FIELDS = Object.keys(CHECKS) as SharedField[];

/** The shared settings in a project or a file, checked. What isn't set is left out. */
export function sharedSettings(from: unknown): SharedSettings {
	const given = record(from);
	const set = SHARED_FIELDS.filter((f) => given[f] !== undefined && given[f] !== null)
		.map((f) => [f, CHECKS[f](given[f])] as const)
		.filter(([, value]) => value !== undefined);
	const settings: SharedSettings = Object.fromEntries(set);
	if (settings.environments) delete settings.content;
	return settings;
}

/** One link or environments: a project has either, so the two are taken, kept and shared together. */
export const together = (fields: SharedField[]): SharedField[] =>
	fields.includes("content") || fields.includes("environments")
		? SHARED_FIELDS.filter((f) => f === "content" || f === "environments" || fields.includes(f))
		: fields;

/** The names of shared settings the page sent. */
export const sharedFields = (v: unknown): SharedField[] =>
	Array.isArray(v) ? SHARED_FIELDS.filter((f) => v.includes(f)) : [];

export const sameSetting = (a: SharedSettings, b: SharedSettings, field: SharedField): boolean =>
	JSON.stringify(a[field]) === JSON.stringify(b[field]);

/** The settings two sides have differently. */
export const differing = (a: SharedSettings, b: SharedSettings): SharedField[] =>
	SHARED_FIELDS.filter((f) => !sameSetting(a, b, f));

/** The change that gives a project these fields, keeping what is only this person's in them. */
export function settingsPatch(
	p: Project,
	shared: SharedSettings,
	fields: SharedField[],
): ProjectPatch {
	const patch: ProjectPatch = {};
	for (const field of together(fields)) {
		if (field === "tracker") {
			const email = p.tracker?.kind === "jira" ? p.tracker.email : "";
			const place = shared.tracker;
			patch.tracker = place?.kind === "jira" ? { ...place, email } : place;
		} else if (field === "linked") {
			const folders = (p.linked ?? []).filter((l) => !l.repo);
			const repos = (shared.linked ?? []).map(({ repo: name, note }) => ({
				...githubLink(name),
				...(note ? { note } : {}),
			}));
			patch.linked = [...repos, ...folders];
		} else Object.assign(patch, { [field]: shared[field] });
	}
	return patch;
}

/** Gives a project the settings a file has. What the file doesn't have stays. */
export const applySettings = (id: string, shared: SharedSettings): Promise<Project> =>
	updateProject(id, (p) =>
		settingsPatch(
			p,
			shared,
			SHARED_FIELDS.filter((f) => shared[f] !== undefined),
		),
	);

// ── Export and import ──

const FORMAT = "aem-eds-studio/project";

/** What an exported file says besides the settings: which project it is. */
interface ProjectExport {
	name: string;
	/** owner/name on GitHub, when the project has one: import clones it. */
	repo: string | null;
	/** The folder on the machine it was exported from (a hint for local projects). */
	path?: string;
	shared: SharedSettings;
}

export const exportSettings = (p: Project, repoName: string | null) => ({
	format: FORMAT,
	version: 1,
	// The name given in the studio stays on this computer.
	name: defaultName(p),
	repo: repoName,
	...(p.source.type === "local" ? { path: p.path } : {}),
	...sharedSettings(p),
	exportedAt: new Date().toISOString(),
});

/** Check an imported file: only known fields, with the values the studio accepts. */
export function parseExport(raw: unknown): ProjectExport {
	const s = record(raw);
	if (s.format !== FORMAT) throw new InputError("That isn't an aem-eds-studio project file.");
	if (s.version !== 1)
		throw new InputError(`Unsupported project file version ${String(s.version)}.`);
	return {
		name: typeof s.name === "string" ? s.name.slice(0, 120) : "project",
		repo: s.repo ? repo(s.repo) : null,
		...(typeof s.path === "string" ? { path: s.path } : {}),
		shared: sharedSettings(s),
	};
}

/** What an exported file would change in a project. A setting the file doesn't have isn't a change. */
export function importPreview(p: Project, { shared }: ProjectExport) {
	const now = sharedSettings(p);
	const brought = together(SHARED_FIELDS.filter((f) => shared[f] !== undefined));
	return {
		now,
		next: shared,
		changes: differing(now, shared).filter((f) => brought.includes(f)),
	};
}

/**
 * Create the project from an exported file, or update it when it is already
 * here (same GitHub repository or same folder).
 */
export async function importSettings(
	s: ProjectExport,
	repoOf: (p: Project) => Promise<string | null>,
): Promise<{ project: Project; created: boolean }> {
	let existing: Project | undefined;
	for (const p of await readProjects()) {
		if ((s.repo && (await repoOf(p)) === s.repo) || (s.path && p.path === s.path)) {
			existing = p;
			break;
		}
	}
	let project = existing;
	if (!project && s.repo) project = await addGithubProject(s.repo);
	if (!project && s.path && existsSync(s.path)) project = await addLocalProject(s.path);
	if (!project)
		throw new InputError(
			"This project is a local folder on another machine and has no GitHub repository to clone. Push it to GitHub, or open the folder here.",
		);
	return { project: await applySettings(project.id, s.shared), created: !existing };
}
