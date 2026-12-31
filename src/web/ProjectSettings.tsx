import { useEffect, useMemo, useRef, useState } from "react";
import {
	api,
	type Environment,
	type ImportPreview,
	type Project,
	type SharedField,
} from "./api.js";
import { confirmAction } from "./Confirm.js";
import { ContentRows, useContent } from "./ContentLink.js";
import { EnvironmentRows } from "./EnvironmentRows.js";
import { authorOf, firstEnvironments } from "./environments.js";
import { Icon } from "./Icon.js";
import { LinkedRepos } from "./LinkedRepos.js";
import { ModelPicker } from "./ModelPicker.js";
import { ProjectTokenSetting } from "./ProjectToken.js";
import {
	changedParts,
	contentOf,
	type DraftPart,
	defaultName,
	draftOf,
	type ProjectDraft,
	rebase,
	sharedParts,
	trackerOf,
} from "./projectDraft.js";
import { RepoCheckSetting } from "./RepoCheck.js";
import { RumRows } from "./RumSettings.js";
import { href } from "./router.js";
import { Group, PaneHead, Row, type SettingsSection, SettingsShell } from "./SettingsShell.js";
import {
	goesByPull,
	ImportPane,
	pullLabel,
	SharePane,
	TeamNote,
	type TeamState,
} from "./TeamSettings.js";
import { TrackerRows } from "./Tracker.js";

export type SettingsPane =
	"general" | "content" | "performance" | "repository" | "linked" | "share" | "remove";

/** A chosen file, shown before its settings are saved. */
interface Incoming {
	fileName: string;
	settings: unknown;
	preview: ImportPreview;
}

/**
 * The project's settings: its default agent, tickets, content and tokens,
 * sharing and removing it. The agent, ticket key, tracker, content link and environments are
 * edited as one draft and saved together by the button in the foot, which also opens the
 * pull request when the team keeps its settings in the repository.
 */
export function ProjectSettings(props: {
	project: Project;
	onSaved: (p: Project) => void;
	onClose: () => void;
	/** How the project stands against the team's settings. */
	team: TeamState;
	/** The pane it opens on. General when not given. */
	pane?: SettingsPane;
}) {
	const { project, onSaved } = props;
	const [pane, setPane] = useState<SettingsPane>(props.pane ?? "general");
	const info = useContent(project);
	const base = useMemo(() => draftOf(project, info), [project, info]);
	const [draft, setDraft] = useState(base);
	// The parts being edited: they keep their values when the saved settings change under them.
	const editing = useRef(new Set<DraftPart>());
	useEffect(() => setDraft((d) => rebase(d, base, editing.current)), [base]);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [tokenCheck, setTokenCheck] = useState(0);

	const edit = <P extends DraftPart>(part: P, value: ProjectDraft[P]) => {
		editing.current.add(part);
		setError("");
		setDraft((d) => ({ ...d, [part]: value }));
	};
	/** One environment left is a project like any other: its link is the content link again. */
	const editEnvironments = (list: Environment[]) => {
		if (list.length > 1) return edit("environments", list);
		edit("environments", []);
		if (list[0]) edit("content", list[0].content);
	};
	const changed = changedParts(draft, base);

	const [incoming, setIncoming] = useState<Incoming | null>(null);
	/** What waits for the button in the foot: the file's changes while one is being imported. */
	const waiting = incoming ? incoming.preview.changes.length : changed.length;
	const forTeam = incoming ? incoming.preview.changes : sharedParts(draft, base);
	const byPull = goesByPull(props.team.team) && forTeam.length > 0;
	const working = busy || props.team.busy;

	const discard = () => {
		if (incoming) {
			setIncoming(null);
			setError("");
			return;
		}
		editing.current.clear();
		setError("");
		setDraft(base);
	};

	const savePart = async (part: DraftPart): Promise<Project> => {
		if (part === "name") return api.setName(project.id, draft.name);
		if (part === "agent") return api.setModel(project.id, draft.agent);
		if (part === "ticketKey") return api.setTicketKey(project.id, draft.ticketKey);
		if (part === "content") return api.setContent(project.id, contentOf(draft.content));
		if (part === "environments") return api.setEnvironments(project.id, draft.environments);
		if (part === "rumDomain") return api.setRumDomain(project.id, draft.rumDomain);
		const tracker = trackerOf(draft.tracker);
		const saved = await api.setTracker(project.id, tracker);
		if (tracker && draft.tracker.token) {
			await api.saveTrackerToken(project.id, draft.tracker.token);
			setTokenCheck((n) => n + 1);
		}
		return saved;
	};
	// One part after another: a part that fails stays in the draft with its error, the saved ones are done.
	const save = async () => {
		setBusy(true);
		setError("");
		try {
			const [toTeam, fields] = [byPull, forTeam];
			for (const part of changed) {
				onSaved(await savePart(part));
				editing.current.delete(part);
				if (part === "tracker") setDraft((d) => ({ ...d, tracker: { ...d.tracker, token: "" } }));
			}
			if (toTeam) await shareNow(fields);
		} catch (e) {
			setError((e as Error).message);
		} finally {
			setBusy(false);
		}
	};

	/** The settings are saved here already, so a pull request that fails is told and tried again in Share. */
	const shareNow = async (fields: SharedField[]) => {
		setPane("share");
		await props.team.share(fields);
	};

	const chooseImport = async (file: File) => {
		setError("");
		try {
			const settings: unknown = JSON.parse(await file.text());
			const preview = await api.importPreview(project.id, settings);
			setIncoming({ fileName: file.name, settings, preview });
			setPane("share");
		} catch (e) {
			setError(e instanceof SyntaxError ? "That file isn't JSON." : (e as Error).message);
		}
	};
	const saveImport = async () => {
		if (!incoming) return;
		setBusy(true);
		setError("");
		try {
			onSaved(await api.importInto(project.id, incoming.settings));
			setIncoming(null);
			if (byPull) await shareNow(incoming.preview.changes);
		} catch (e) {
			setError((e as Error).message);
		} finally {
			setBusy(false);
		}
	};

	// Escape reaches this window too while the question is open: ask once.
	const asking = useRef(false);
	const close = async () => {
		if (waiting === 0) return props.onClose();
		if (asking.current) return;
		asking.current = true;
		const ok = await confirmAction({
			title: "Close without saving?",
			detail: "The changes you made here are dropped.",
			item: changesLabel(waiting, 0),
			action: "Discard changes",
			icon: "settings",
		});
		asking.current = false;
		if (ok) props.onClose();
	};

	const exportSettings = async () => {
		const settings = await api.exportSettings(project.id);
		const blob = new Blob([`${JSON.stringify(settings, null, 2)}\n`], {
			type: "application/json",
		});
		const a = document.createElement("a");
		a.href = URL.createObjectURL(blob);
		a.download = `${settings.name.replace(/[^a-z0-9._-]+/gi, "-")}.studio.json`;
		a.click();
		URL.revokeObjectURL(a.href);
	};
	const remove = async () => {
		const ok = await confirmAction({
			title: "Remove this project?",
			item: project.name,
			detail: "Its folder and repository stay as they are.",
			action: "Remove project",
			icon: "folder",
		});
		if (!ok) return;
		try {
			await api.removeProject(project.id);
			location.hash = href.projects();
		} catch (e) {
			setError((e as Error).message);
		}
	};

	const sections: SettingsSection<SettingsPane>[] = [
		{ id: "general", label: "General", icon: "settings" },
		{ id: "content", label: "Content", icon: "pencil" },
		{ id: "performance", label: "Performance", icon: "gauge" },
		...(project.source.type === "github"
			? [{ id: "repository" as const, label: "Repository", icon: "github" as const }]
			: []),
		{ id: "linked", label: "Linked repositories", icon: "branch" },
		{ id: "share", label: "Share", icon: "download", divided: true },
		{ id: "remove", label: "Remove", icon: "trash", danger: true },
	];

	return (
		<SettingsShell
			eyebrow="Project settings"
			title={project.name}
			sections={sections}
			active={pane}
			onSelect={(next) => {
				// Leaving an import drops it: nothing of it was saved, and it never mixes with edits.
				if (incoming) discard();
				setPane(next);
			}}
			onClose={() => void close()}
			foot={
				(waiting > 0 || incoming || error) && (
					<footer className="set-foot">
						{error ? (
							<span className="error small">{error}</span>
						) : (
							waiting > 0 && (
								<span className="set-state warn">
									<i aria-hidden="true" />
									{changesLabel(waiting, byPull ? forTeam.length : 0)}
								</span>
							)
						)}
						{(waiting > 0 || incoming) && (
							<button
								type="button"
								className="btn btn-ghost btn-sm push-right"
								disabled={working}
								onClick={discard}
							>
								{waiting > 0 ? "Discard" : "Back"}
							</button>
						)}
						{waiting > 0 && (
							<button
								type="button"
								className="btn btn-accent btn-sm"
								disabled={working}
								onClick={() => void (incoming ? saveImport() : save())}
							>
								{working ? "Saving…" : byPull ? pullLabel(props.team.team) : "Save changes"}
							</button>
						)}
					</footer>
				)
			}
		>
			{pane === "general" && (
				<>
					<PaneHead
						title="General"
						lead="The project's name, and what every job in it starts from."
					/>
					<Group title="Project">
						<Row
							label="Name in the studio"
							hint="Only on this computer. The repository, folder and site addresses stay as they are."
						>
							<input
								aria-label="Name in the studio"
								placeholder={defaultName(project)}
								maxLength={60}
								value={draft.name}
								onChange={(e) => edit("name", e.target.value)}
							/>
						</Row>
					</Group>
					<Group title="Default agent">
						<Row label="Agent and model" stacked hint="The default. A job can pick another.">
							<ModelPicker value={draft.agent} onChange={(m) => edit("agent", m)} />
						</Row>
					</Group>
					<Group title="Tickets">
						<Row
							label="Ticket key"
							hint={
								<>
									With STUDIO, drafts go on feature/STUDIO-1 or bug/STUDIO-2. Empty:
									draft/&lt;name&gt;.
								</>
							}
						>
							<input
								className="mono"
								aria-label="Ticket key"
								placeholder="STUDIO"
								value={draft.ticketKey}
								onChange={(e) =>
									edit("ticketKey", e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))
								}
							/>
						</Row>
						<TrackerRows
							projectId={project.id}
							value={draft.tracker}
							onChange={(t) => edit("tracker", t)}
							tokenCheck={tokenCheck}
						/>
						<ProjectTokenSetting project={project} kind="slack" />
					</Group>
				</>
			)}
			{pane === "content" && (
				<>
					<PaneHead
						title="Content"
						lead="Where the site's pages are edited, and the tokens for it."
					/>
					{draft.environments.length > 0 ? (
						<Group title="Environments">
							<EnvironmentRows value={draft.environments} onChange={editEnvironments} />
						</Group>
					) : (
						<Group title="Authoring">
							<ContentRows info={info} value={draft.content} onChange={(c) => edit("content", c)} />
							{draft.content.source === "ue" && authorOf(draft.content) && (
								<Row label="Environments" hint="For a site with a separate AEM for stage.">
									<button
										type="button"
										className="btn btn-outline btn-sm"
										onClick={() => editEnvironments(firstEnvironments(project, draft.content))}
									>
										<Icon name="plus" size={14} /> Add environment
									</button>
								</Row>
							)}
						</Group>
					)}
					<Group title="Tokens">
						<ProjectTokenSetting project={project} kind="da" />
						<ProjectTokenSetting project={project} kind="aem" />
					</Group>
				</>
			)}
			{pane === "performance" && (
				<>
					<PaneHead
						title="Performance"
						lead="Where the Performance tab reads the site's real visits from, and the key that clears its CDN."
					/>
					<Group title="Speed data (RUM)">
						<RumRows
							project={project}
							domain={draft.rumDomain}
							onDomain={(d) => edit("rumDomain", d)}
						/>
					</Group>
					<Group title="CDN">
						<ProjectTokenSetting project={project} kind="cdn" />
					</Group>
				</>
			)}
			{pane === "repository" && (
				<>
					<PaneHead
						title="Repository"
						lead="The rules GitHub keeps on this project's repository."
					/>
					<Group>
						<RepoCheckSetting project={project} />
					</Group>
				</>
			)}
			{pane === "linked" && (
				<>
					<PaneHead
						title="Linked repositories"
						lead="The chat's agent can read them, but changes only this project."
					/>
					<LinkedRepos project={project} onSaved={onSaved} />
					<TeamNote state={props.team} field="linked" />
				</>
			)}
			{pane === "share" &&
				(incoming ? (
					<ImportPane fileName={incoming.fileName} preview={incoming.preview} />
				) : (
					<SharePane
						state={props.team}
						onExport={() => void exportSettings()}
						onImport={(file) => void chooseImport(file)}
						canImport={changed.length === 0}
					/>
				))}
			{pane === "remove" && (
				<>
					<PaneHead title="Remove" lead="Take the project out of the studio." />
					<Group danger>
						<Row label="Remove from studio" hint="Its folder and repository stay as they are.">
							<button type="button" className="btn btn-outline btn-danger btn-sm" onClick={remove}>
								<Icon name="trash" size={14} /> Remove
							</button>
						</Row>
					</Group>
				</>
			)}
		</SettingsShell>
	);
}

/** How many changes wait, and how many of them are the whole team's. */
const changesLabel = (n: number, forTeam: number) => {
	const s = n === 1 ? "" : "s";
	if (forTeam === 0) return `${n} unsaved change${s}`;
	return forTeam === n
		? `${n} change${s} for the whole team`
		: `${n} unsaved changes, ${forTeam} for the whole team`;
};
