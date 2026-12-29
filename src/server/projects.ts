import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ContentLink } from "./content-link.js";
import { defaultContent, type Environment } from "./environments.js";
import { cloneRepo } from "./github.js";
import { refuseLinksOut } from "./inside.js";
import type { LinkedRepo } from "./linked.js";
import type { MigrationHours } from "./migration.js";
import type { IssueTemplates } from "./new-issue.js";
import { oneAtATime } from "./one-at-a-time.js";
import { projectsFile, workspacesDir } from "./paths.js";
import type { SharedSettings } from "./shared-settings.js";
import type { Tracker } from "./tracker.js";
import { type Agent, InputError } from "./validate.js";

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
	/** The team's settings this computer last took, to tell the person's change from the team's. */
	team?: SharedSettings;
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
export const defaultName = (p: Project): string =>
	p.source.type === "github" ? p.source.repo : path.basename(p.path);

export type ProjectPatch = Partial<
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
		| "team"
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
	if ("migrationHours" in patch) {
		if (patch.migrationHours) p.migrationHours = patch.migrationHours;
		else delete p.migrationHours;
	}
	if ("team" in patch) {
		if (patch.team) p.team = patch.team;
		else delete p.team;
	}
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
