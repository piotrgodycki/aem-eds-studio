import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { type ContentLink, contentLink } from "./content-link.js";
import { defaultContent, type Environment } from "./environments.js";
import { cloneRepo } from "./github.js";
import { refuseLinksOut } from "./inside.js";
import type { LinkedRepo } from "./linked.js";
import type { MigrationHours } from "./migration.js";
import type { IssueTemplates } from "./new-issue.js";
import { oneAtATime } from "./one-at-a-time.js";
import { projectsFile, workspacesDir } from "./paths.js";
import type { Tracker } from "./tracker.js";
import {
	type Agent,
	agent as agentName,
	InputError,
	model as modelName,
	repo as repoName,
} from "./validate.js";

export interface Project {
	id: string;
	/** What the studio calls it: its repository or folder, until the user names it in Project settings. */
	name: string;
	/** Absolute path of the project's folder (a local folder or the studio's clone). */
	path: string;
	source: { type: "local" } | { type: "github"; repo: string };
	/** The project's default model; a job can override it. */
	model?: { agent?: Agent; model?: string };
	/** The team's ticket key (e.g. STUDIO): drafts then start on feature/STUDIO-1 or bug/STUDIO-2. */
	ticketKey?: string;
	/** Where authors edit the site's pages (DA or the Universal Editor), for the studio to link to. */
	content?: ContentLink;
	/** Its AEM environments, e.g. Stage and Production, when it has more than one author. */
	environments?: Environment[];
	/** The site's domain as RUM records it, e.g. www.example.com, for the Performance tab. */
	rumDomain?: string;
	/** The team's tracker when it isn't GitHub Issues: QA reports open Bugs there. */
	tracker?: Tracker;
	/** Other repositories the project works with, for the chat's agent to read. */
	linked?: LinkedRepo[];
	/** The team's hours for one migrated component, when they differ from the studio's. */
	migrationHours?: MigrationHours;
	/** The issue templates the Manager changed, so every issue of a kind reads the same. */
	issueTemplates?: IssueTemplates;
	addedAt: string;
}

/** The markers `eds` itself looks for to recognise an Edge Delivery project. */
const EDS_MARKERS = [
	"fstab.yaml",
	"head.html",
	"helix-query.yaml",
	"component-definition.json",
	"paths.json",
	"scripts/scripts.js",
	"scripts/aem.js",
];

function isEdsProject(dir: string): boolean {
	return EDS_MARKERS.some((m) => existsSync(path.join(dir, m)));
}

export async function readProjects(): Promise<Project[]> {
	const file = projectsFile();
	if (!existsSync(file)) return [];
	return JSON.parse(await readFile(file, "utf-8")) as Project[];
}

const inTurn = oneAtATime();

/** Changes the list in place, as it is on disk now, and saves it when something changed. */
const updateList = <T>(change: (list: Project[]) => T): Promise<T> =>
	inTurn(async () => {
		const list = await readProjects();
		const before = JSON.stringify(list);
		const result = change(list);
		if (JSON.stringify(list) !== before) await writeProjects(list);
		return result;
	});

/** Adds a project, or answers the one already here: another request may have added it meanwhile. */
const addProject = (project: Project): Promise<Project> =>
	updateList((list) => {
		const existing = list.find((p) => p.path === project.path);
		if (!existing) list.push(project);
		return existing ?? project;
	});

async function writeProjects(list: Project[]): Promise<void> {
	const file = projectsFile();
	await mkdir(path.dirname(file), { recursive: true });
	const tmp = `${file}.${process.pid}.tmp`;
	await writeFile(tmp, `${JSON.stringify(list, null, 2)}\n`);
	await rename(tmp, file);
}

export async function getProject(id: string): Promise<Project | undefined> {
	return (await readProjects()).find((p) => p.id === id);
}

export async function addLocalProject(dir: unknown): Promise<Project> {
	if (typeof dir !== "string" || !path.isAbsolute(dir))
		throw new InputError("Give the project's full folder path.");
	const abs = path.resolve(dir);
	if (!existsSync(abs)) throw new InputError(`There's no folder at ${abs}.`);
	if (!isEdsProject(abs))
		throw new InputError(
			`${abs} doesn't look like an Edge Delivery project (no fstab.yaml, head.html or scripts/aem.js).`,
		);
	await refuseLinksOut(abs);
	return addProject({
		id: randomUUID(),
		name: path.basename(abs),
		path: abs,
		source: { type: "local" },
		addedAt: new Date().toISOString(),
	});
}

export async function addGithubProject(fullName: string): Promise<Project> {
	const existing = (await readProjects()).find(
		(p) => p.source.type === "github" && p.source.repo === fullName,
	);
	if (existing) return existing;
	const dest = path.join(workspacesDir(), ...fullName.split("/"));
	if (!existsSync(dest)) {
		await mkdir(path.dirname(dest), { recursive: true });
		await cloneRepo(fullName, dest);
	}
	if (!isEdsProject(dest))
		throw new InputError(
			`${fullName} doesn't look like an Edge Delivery project (no fstab.yaml, head.html or scripts/aem.js).`,
		);
	return addProject({
		id: randomUUID(),
		name: fullName,
		path: dest,
		source: { type: "github", repo: fullName },
		addedAt: new Date().toISOString(),
	});
}

/** The name a project has until the user gives it one. */
const defaultName = (p: Project): string =>
	p.source.type === "github" ? p.source.repo : path.basename(p.path);

type ProjectPatch = Partial<
	Pick<
		Project,
		| "name"
		| "model"
		| "ticketKey"
		| "content"
		| "environments"
		| "rumDomain"
		| "tracker"
		| "linked"
		| "issueTemplates"
		| "migrationHours"
	>
>;

/** Changes a project; a patch that builds on what the project has is a function of it. */
export const updateProject = (
	id: string,
	patch: ProjectPatch | ((p: Project) => ProjectPatch),
): Promise<Project> =>
	updateList((list) => {
		const p = list.find((x) => x.id === id);
		if (!p) throw new InputError("No such project.");
		applyPatch(p, typeof patch === "function" ? patch(p) : patch);
		return p;
	});

function applyPatch(p: Project, patch: ProjectPatch): void {
	if ("name" in patch) p.name = patch.name || defaultName(p);
	if ("model" in patch) p.model = patch.model;
	if ("ticketKey" in patch) {
		if (patch.ticketKey) p.ticketKey = patch.ticketKey;
		else delete p.ticketKey;
	}
	if ("rumDomain" in patch) {
		if (patch.rumDomain) p.rumDomain = patch.rumDomain;
		else delete p.rumDomain;
	}
	if ("tracker" in patch) {
		if (patch.tracker) p.tracker = patch.tracker;
		else delete p.tracker;
	}
	if ("linked" in patch) {
		if (patch.linked?.length) p.linked = patch.linked;
		else delete p.linked;
	}
	if (patch.migrationHours) p.migrationHours = patch.migrationHours;
	if ("issueTemplates" in patch) {
		if (Object.keys(patch.issueTemplates ?? {}).length) p.issueTemplates = patch.issueTemplates;
		else delete p.issueTemplates;
	}
	if ("content" in patch) {
		if (patch.content) p.content = patch.content;
		else delete p.content;
	}
	if ("environments" in patch) {
		p.environments = patch.environments;
		// What reads the one link of a project, like the kind of its content, follows the environments.
		if (patch.environments) p.content = defaultContent(patch.environments);
	}
}

/** Forget a project. Its folder (and the studio's clone) stay on disk. */
export const removeProject = (id: string): Promise<boolean> =>
	updateList((list) => {
		const at = list.findIndex((p) => p.id === id);
		if (at >= 0) list.splice(at, 1);
		return at >= 0;
	});

// ── Settings export / import ──

/** A project's settings as a file a teammate can import. Never holds secrets. */
export interface ProjectSettings {
	format: "aem-eds-studio/project";
	version: 1;
	name: string;
	/** owner/name on GitHub, when the project has one: import clones it. */
	repo: string | null;
	/** The folder on the machine it was exported from (a hint for local projects). */
	path?: string;
	model?: { agent?: Agent; model?: string };
	content?: ContentLink;
	exportedAt: string;
}

export function exportSettings(p: Project, repo: string | null): ProjectSettings {
	return {
		format: "aem-eds-studio/project",
		version: 1,
		// The name given in the studio stays on this computer.
		name: defaultName(p),
		repo,
		...(p.source.type === "local" ? { path: p.path } : {}),
		...(p.model ? { model: p.model } : {}),
		...(p.content ? { content: p.content } : {}),
		exportedAt: new Date().toISOString(),
	};
}

/** Check an imported file: only known fields, with the values the studio accepts. */
export function parseSettings(raw: unknown): ProjectSettings {
	const s = raw as Partial<ProjectSettings> | null;
	if (!s || typeof s !== "object" || s.format !== "aem-eds-studio/project")
		throw new InputError("That isn't an aem-eds-studio project file.");
	if (s.version !== 1)
		throw new InputError(`Unsupported project file version ${String(s.version)}.`);
	const m = (s.model ?? {}) as Record<string, unknown>;
	return {
		format: "aem-eds-studio/project",
		version: 1,
		name: typeof s.name === "string" ? s.name.slice(0, 120) : "project",
		repo: s.repo ? repoName(s.repo) : null,
		...(typeof s.path === "string" ? { path: s.path } : {}),
		model: { agent: agentName(m.agent), model: modelName(m.model) },
		...(s.content ? { content: contentLink(s.content) } : {}),
		exportedAt: typeof s.exportedAt === "string" ? s.exportedAt : new Date().toISOString(),
	};
}

/**
 * Create the project from a settings file, or update it when it is already
 * here (same GitHub repository or same folder).
 */
export async function importSettings(
	s: ProjectSettings,
	repoOf: (p: Project) => Promise<string | null>,
): Promise<{ project: Project; created: boolean }> {
	const list = await readProjects();
	let existing: Project | undefined;
	for (const p of list) {
		if ((s.repo && (await repoOf(p)) === s.repo) || (s.path && p.path === s.path)) {
			existing = p;
			break;
		}
	}
	let project: Project;
	let created = false;
	if (existing) project = existing;
	else if (s.repo) {
		project = await addGithubProject(s.repo);
		created = true;
	} else if (s.path && existsSync(s.path)) {
		project = await addLocalProject(s.path);
		created = true;
	} else
		throw new InputError(
			"This project is a local folder on another machine and has no GitHub repository to clone. Push it to GitHub, or open the folder here.",
		);
	if (s.model && (s.model.agent || s.model.model))
		project = await updateProject(project.id, { model: s.model });
	if (s.content) project = await updateProject(project.id, { content: s.content });
	return { project, created };
}
