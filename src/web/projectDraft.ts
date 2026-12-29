import type {
	ContentInfo,
	ContentLink,
	Environment,
	ModelChoice,
	Project,
	SharedField,
	Tracker,
} from "./api.js";

/** The tracker as Project settings edits it: every field kept while the kind is switched. */
export interface TrackerDraft {
	kind: "github" | Tracker["kind"];
	site: string;
	email: string;
	org: string;
	project: string;
	/** A new API token to save; never read back. */
	token: string;
}

/** What Project settings saves with one Save changes. */
export interface ProjectDraft {
	/** The name given in the studio. Empty: the project goes by its repository or folder. */
	name: string;
	agent: ModelChoice;
	ticketKey: string;
	tracker: TrackerDraft;
	content: ContentLink;
	/** Empty while the project has a single AEM author, or none. */
	environments: Environment[];
	/** The domain Adobe records the site's visits for. */
	rumDomain: string;
}

export type DraftPart = keyof ProjectDraft;

const PARTS: DraftPart[] = [
	"name",
	"agent",
	"ticketKey",
	"tracker",
	"content",
	"environments",
	"rumDomain",
];

/** The name a project has until the user gives it one: its repository, or its folder. */
export const defaultName = (project: Project): string =>
	project.source.type === "github"
		? project.source.repo
		: (project.path.split(/[\\/]/).filter(Boolean).at(-1) ?? project.path);

/** The project's saved settings as a draft. The content link is the saved one, else the one found. */
export function draftOf(project: Project, content: ContentInfo | null): ProjectDraft {
	const t = project.tracker;
	return {
		name: project.name === defaultName(project) ? "" : project.name,
		agent: project.model ?? {},
		ticketKey: project.ticketKey ?? "",
		tracker: {
			kind: t?.kind ?? "github",
			site: t?.kind === "jira" ? t.site : "",
			email: t?.kind === "jira" ? t.email : "",
			org: t?.kind === "ado" ? t.org : "",
			project: t?.kind === "ado" ? t.project : "",
			token: "",
		},
		content: content?.link ?? { source: content?.detected === "ue" ? "ue" : "da", url: "" },
		environments: project.environments ?? [],
		rumDomain: project.rumDomain ?? "",
	};
}

/** The tracker a draft stands for: none when the team uses GitHub Issues. */
export function trackerOf(d: TrackerDraft): Tracker | null {
	if (d.kind === "jira") return { kind: "jira", site: d.site, email: d.email };
	if (d.kind === "ado") return { kind: "ado", org: d.org, project: d.project };
	return null;
}

/** The content link a draft stands for: none while the address is empty. */
export function contentOf(d: ContentLink): ContentLink | null {
	const url = d.url.trim();
	return url ? { source: d.source, url } : null;
}

/** What saving a part would send, so fields that don't count (another tracker's address) never read as a change. */
function saved(d: ProjectDraft, part: DraftPart): unknown {
	if (part === "tracker")
		return [trackerOf(d.tracker), d.tracker.kind === "github" ? "" : d.tracker.token];
	if (part === "name") return d.name.trim();
	if (part === "content") return contentOf(d.content);
	if (part === "agent") return [d.agent.agent ?? "", d.agent.model ?? ""];
	return d[part];
}

/** The parts of the draft that differ from what is saved. */
export function changedParts(draft: ProjectDraft, base: ProjectDraft): DraftPart[] {
	return PARTS.filter((p) => JSON.stringify(saved(draft, p)) !== JSON.stringify(saved(base, p)));
}

/** Where the tracker is, without the person's own email and token. */
const trackerPlace = (d: TrackerDraft) => {
	const t = trackerOf(d);
	return t?.kind === "jira" ? { kind: t.kind, site: t.site } : t;
};

/** The changed parts that are the team's settings, not only this person's. */
export function sharedParts(draft: ProjectDraft, base: ProjectDraft): SharedField[] {
	return changedParts(draft, base).flatMap((part): SharedField[] => {
		if (part === "name") return [];
		if (part === "agent") return ["model"];
		if (part !== "tracker") return [part];
		const [now, before] = [trackerPlace(draft.tracker), trackerPlace(base.tracker)];
		return JSON.stringify(now) === JSON.stringify(before) ? [] : ["tracker"];
	});
}

/**
 * The draft after the saved settings changed under it (a save, or the content
 * link arriving): the parts the person is editing stay, the rest follow.
 */
export function rebase(
	draft: ProjectDraft,
	base: ProjectDraft,
	editing: ReadonlySet<DraftPart>,
): ProjectDraft {
	const next = { ...base };
	for (const p of PARTS) if (editing.has(p)) Object.assign(next, { [p]: draft[p] });
	return next;
}
