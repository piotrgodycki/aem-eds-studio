import { useEffect, useMemo, useRef, useState } from "react";
import { api, type Project } from "./api.js";
import { confirmAction } from "./Confirm.js";
import { ContentRows, useContent } from "./ContentLink.js";
import { Icon } from "./Icon.js";
import { LinkedRepos } from "./LinkedRepos.js";
import { ModelPicker } from "./ModelPicker.js";
import { ProjectTokenSetting } from "./ProjectToken.js";
import {
	changedParts,
	contentOf,
	type DraftPart,
	draftOf,
	type ProjectDraft,
	rebase,
	trackerOf,
} from "./projectDraft.js";
import { RepoCheckSetting } from "./RepoCheck.js";
import { href } from "./router.js";
import { Group, PaneHead, Row, type SettingsSection, SettingsShell } from "./SettingsShell.js";
import { TrackerRows } from "./Tracker.js";

type Pane = "general" | "content" | "repository" | "linked" | "share" | "remove";

/**
 * The project's settings: its default agent, tickets, content and tokens,
 * sharing and removing it. The agent, ticket key, tracker and content link are
 * edited as one draft and saved together by Save changes in the foot.
 */
export function ProjectSettings(props: {
	project: Project;
	onSaved: (p: Project) => void;
	onClose: () => void;
}) {
	const { project, onSaved } = props;
	const [pane, setPane] = useState<Pane>("general");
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
	const changed = changedParts(draft, base);

	const discard = () => {
		editing.current.clear();
		setError("");
		setDraft(base);
	};

	const savePart = async (part: DraftPart): Promise<Project> => {
		if (part === "agent") return api.setModel(project.id, draft.agent);
		if (part === "ticketKey") return api.setTicketKey(project.id, draft.ticketKey);
		if (part === "content") return api.setContent(project.id, contentOf(draft.content));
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
			for (const part of changed) {
				onSaved(await savePart(part));
				editing.current.delete(part);
				if (part === "tracker") setDraft((d) => ({ ...d, tracker: { ...d.tracker, token: "" } }));
			}
		} catch (e) {
			setError((e as Error).message);
		} finally {
			setBusy(false);
		}
	};

	// Escape reaches this window too while the question is open: ask once.
	const asking = useRef(false);
	const close = async () => {
		if (changed.length === 0) return props.onClose();
		if (asking.current) return;
		asking.current = true;
		const ok = await confirmAction({
			title: "Close without saving?",
			detail: "The changes you made here are dropped.",
			item: changesLabel(changed.length),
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
		a.download = `${project.name.replace(/[^a-z0-9._-]+/gi, "-")}.studio.json`;
		a.click();
		URL.revokeObjectURL(a.href);
	};
	const remove = async () => {
		const ok = await confirmAction({
			title: "Remove this project?",
			item: project.name,
			detail: "The studio forgets it. Its folder and repository stay as they are.",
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

	const sections: SettingsSection<Pane>[] = [
		{ id: "general", label: "General", icon: "settings" },
		{ id: "content", label: "Content", icon: "pencil" },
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
			onSelect={setPane}
			onClose={() => void close()}
			foot={
				(changed.length > 0 || error) && (
					<footer className="set-foot">
						{error ? (
							<span className="error small">{error}</span>
						) : (
							<span className="set-state warn">
								<i aria-hidden="true" />
								{changesLabel(changed.length)}
							</span>
						)}
						{changed.length > 0 && (
							<>
								<button
									type="button"
									className="btn btn-ghost btn-sm push-right"
									disabled={busy}
									onClick={discard}
								>
									Discard
								</button>
								<button
									type="button"
									className="btn btn-accent btn-sm"
									disabled={busy}
									onClick={() => void save()}
								>
									{busy ? "Saving…" : "Save changes"}
								</button>
							</>
						)}
					</footer>
				)
			}
		>
			{pane === "general" && (
				<>
					<PaneHead title="General" lead="What every job in this project starts from." />
					<Group title="Default agent">
						<Row
							label="Agent and model"
							stacked
							hint="Used for every job in this project. A job can pick another."
						>
							<ModelPicker value={draft.agent} onChange={(m) => edit("agent", m)} />
						</Row>
					</Group>
					<Group title="Tickets">
						<Row
							label="Ticket key"
							hint={
								<>
									Your tickets' key, e.g. STUDIO: each draft then asks for its ticket and goes on
									feature/STUDIO-1 or bug/STUDIO-2. Empty: drafts go on draft/&lt;name&gt;.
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
					</Group>
				</>
			)}
			{pane === "content" && (
				<>
					<PaneHead
						title="Content"
						lead="Where the site's pages are edited, and the tokens for changing and publishing them."
					/>
					<Group title="Authoring">
						<ContentRows info={info} value={draft.content} onChange={(c) => edit("content", c)} />
					</Group>
					<Group title="Tokens">
						<ProjectTokenSetting project={project} kind="da" />
						<ProjectTokenSetting project={project} kind="aem" />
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
						lead="Repositories this project works with. The chat's agent can read them, and changes only this project."
					/>
					<LinkedRepos project={project} onSaved={onSaved} />
				</>
			)}
			{pane === "share" && (
				<>
					<PaneHead title="Share" lead="Give a teammate the same setup." />
					<Group>
						<Row
							label="Export settings"
							hint="The project's settings as a file a teammate can import. It holds no secrets."
						>
							<button type="button" className="btn btn-outline btn-sm" onClick={exportSettings}>
								<Icon name="download" size={14} /> Export
							</button>
						</Row>
					</Group>
				</>
			)}
			{pane === "remove" && (
				<>
					<PaneHead title="Remove" lead="Take the project out of the studio." />
					<Group danger>
						<Row
							label="Remove from studio"
							hint="The studio forgets the project. Its folder and repository stay as they are."
						>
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

const changesLabel = (n: number) => `${n} unsaved change${n === 1 ? "" : "s"}`;
