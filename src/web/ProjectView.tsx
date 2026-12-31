import { lazy, type ReactNode, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Agents, isLive, useProjectJobs } from "./Agents.js";
import { Analytics } from "./Analytics.js";
import {
	api,
	type ContentLink,
	type Draft,
	type Job,
	type ModelChoice,
	type Project,
	type SourceChoice,
	type Ticket,
	useRole,
} from "./api.js";
import { Blocks } from "./Blocks.js";
import { Board } from "./Board.js";
import { Cdn } from "./Cdn.js";
import { ChatView } from "./ChatView.js";
import { Checks } from "./Checks.js";
import { confirmAction } from "./Confirm.js";
import { EditContent, useContent } from "./ContentLink.js";
import { DraftState } from "./DraftState.js";
import { daysAgo, draftLine } from "./drafts.js";
import { EnvironmentMenu } from "./EnvironmentMenu.js";
import { useEnvironment } from "./environments.js";
import { markStep } from "./firstSteps.js";
import { HistoryDialog } from "./HistoryDialog.js";
import { RoleHome } from "./Homes.js";
import { Icon } from "./Icon.js";
import { JobLog } from "./JobLog.js";
import { Migration } from "./Migration.js";
import { AGENTS, ModelPicker, useDefaultAgent } from "./ModelPicker.js";
import { useOnComputer } from "./Pairing.js";
import { Performance } from "./Performance.js";
import { ProjectSettings, type SettingsPane } from "./ProjectSettings.js";
import { useOpenMenu } from "./phone.js";
import { Releases } from "./Releases.js";
import { RoleDialog } from "./RoleDialog.js";
import { RoleTour } from "./RoleTour.js";
import { startTour } from "./roleTours.js";
import { href, type ProjectTab } from "./router.js";
import { SiteSetup } from "./SiteSetup.js";
import { Sites } from "./Sites.js";
import { providerOf, SourcePicker } from "./SourcePicker.js";
import { HOME_LEAD, SECTIONS } from "./sections.js";
import { useTeamSettings } from "./TeamSettings.js";
import { Templates } from "./Templates.js";
import { TicketField, usesTickets } from "./TicketField.js";
import { useOutside } from "./useOutside.js";
import { useWorkRole, type WorkRole } from "./workRole.js";

/** Loaded when it is opened: the editor in it is several megabytes. */
const Code = lazy(() => import("./Code.js").then((m) => ({ default: m.Code })));

/** On a phone, the project's one slim bar: the menu, its name with its sections, a new thread. */
function PhoneBar(props: {
	project: Project;
	content: ContentLink | null;
	/** The switch between AEM environments, when the project has them. */
	environments: ReactNode;
	tab: ProjectTab;
	drafts: number;
	working: number;
	onSettings?: () => void;
	onHistory: () => void;
}) {
	const openMenu = useOpenMenu();
	const onComputer = useOnComputer();
	const [open, setOpen] = useState(false);
	const box = useRef<HTMLDivElement>(null);
	useOutside(box, open, () => setOpen(false));
	const here = SECTIONS.find((s) => s.tab === props.tab);
	const count = (tab: ProjectTab) =>
		tab === "drafts" ? props.drafts : tab === "agents" ? props.working : 0;
	return (
		<div className="phone-bar">
			<button type="button" className="icon-btn" aria-label="Menu" onClick={openMenu}>
				<Icon name="menu" />
			</button>
			<div className="phone-sections" ref={box}>
				<button
					type="button"
					className="phone-title"
					aria-expanded={open}
					onClick={() => setOpen(!open)}
				>
					<strong>{props.project.name}</strong>
					{here && props.tab !== "chat" && <span className="muted"> · {here.label}</span>}
					<Icon name="chevron" size={14} />
				</button>
				{open && (
					<nav className="phone-menu" aria-label="Project">
						{SECTIONS.filter((s) => onComputer || !s.computerOnly).map((s) => (
							<a
								key={s.tab}
								href={s.link(props.project.id)}
								className={s.tab === props.tab ? "on" : ""}
								onClick={() => setOpen(false)}
							>
								<Icon name={s.icon} size={15} /> {s.label}
								{count(s.tab) > 0 && <span className="count">{count(s.tab)}</span>}
							</a>
						))}
						{props.content && <EditContent link={props.content} className="" />}
						<button
							type="button"
							onClick={() => {
								setOpen(false);
								props.onHistory();
							}}
						>
							<Icon name="branch" size={15} /> Project history
						</button>
						{props.onSettings && (
							<button
								type="button"
								onClick={() => {
									setOpen(false);
									props.onSettings?.();
								}}
							>
								<Icon name="settings" size={15} /> Project settings
							</button>
						)}
					</nav>
				)}
			</div>
			{props.environments}
			<a
				className="icon-btn"
				href={href.project(props.project.id)}
				aria-label="New thread"
				title="New thread"
			>
				<Icon name="plus" />
			</a>
		</div>
	);
}

export function ProjectView(props: {
	id: string;
	tab: ProjectTab;
	thread?: string;
	job?: string;
	/** The card open on the Work board. */
	card?: string;
	newBlock?: boolean;
	/** The block shown on the Blocks screen. */
	block?: string;
	/** The file to open on the Code screen. */
	file?: string;
	line?: number;
	/** Its settings were saved: the side menu shows some of them. */
	onChanged: (p: Project) => void;
}) {
	const onComputer = useOnComputer();
	const role = useRole(props.id);
	const [project, setProject] = useState<Project | null>(null);
	const [drafts, setDrafts] = useState<Draft[] | null>(null);
	const [error, setError] = useState("");
	const [job, setJob] = useState<Job | null>(null);
	const [namingTemplate, setNamingTemplate] = useState(false);
	const templateNamed = useCallback(() => setNamingTemplate(false), []);
	/** The pane Project settings is open on, null while it is closed. */
	const [settingsPane, setSettingsPane] = useState<SettingsPane | null>(null);
	/** Goes up when Project settings closes: the Performance tab reads the RUM key's state again. */
	const [settingsClosed, setSettingsClosed] = useState(0);
	const [historyOpen, setHistoryOpen] = useState(false);
	const jobs = useProjectJobs(props.id);
	const working = jobs?.filter(isLive).length ?? 0;
	const tab = props.tab;
	const content = useContent({ id: props.id, content: project?.content });
	const env = useEnvironment(project);
	const editLink = env?.content ?? content?.link ?? null;
	const [workRole, setWorkRole] = useWorkRole();
	const pickRole = (r: WorkRole) => {
		setWorkRole(r);
		location.hash = href.home(props.id);
		startTour(r, true);
	};

	const { onChanged } = props;
	const changeProject = (p: Project) => {
		setProject(p);
		onChanged(p);
	};
	// The studio's own computer copies the team's settings in, a paired device only shows them.
	const team = useTeamSettings(onComputer ? project : null, changeProject);

	const loadDrafts = useCallback(
		() => api.drafts(props.id).then(setDrafts, (e: Error) => setError(e.message)),
		[props.id],
	);
	useEffect(() => {
		api.project(props.id).then(setProject, (e: Error) => setError(e.message));
		void loadDrafts();
	}, [props.id, loadDrafts]);
	useEffect(() => {
		if (tab === "templates") markStep("templates-opened");
		if (tab === "releases") markStep("releases-opened");
	}, [tab]);

	if (error && !project)
		return (
			<main className="page">
				<p className="error">{error}</p>
			</main>
		);
	if (!project)
		return (
			<main className="page">
				<p className="muted">Loading…</p>
			</main>
		);

	const open = drafts?.filter((d) => d.status !== "accepted") ?? [];
	const section = SECTIONS.find((s) => s.tab === tab);
	const accepted = drafts?.filter((d) => d.status === "accepted") ?? [];

	const environmentMenu = (
		<EnvironmentMenu
			project={project}
			liveOnly={tab === "performance" || tab === "releases"}
			onEdit={onComputer ? () => setSettingsPane("content") : undefined}
		/>
	);

	return (
		<main className={`page${tab === "code" ? " page-code" : ""}`}>
			{/* The project's line and the screen's title stay at the top while the page scrolls. */}
			<div className="project-top">
				<PhoneBar
					environments={environmentMenu}
					project={project}
					content={editLink}
					tab={tab}
					drafts={open.length}
					working={working}
					onSettings={onComputer ? () => setSettingsPane("general") : undefined}
					onHistory={() => setHistoryOpen(true)}
				/>
				{/* One compact line: the name and what matters about it, settings at the right. */}
				<div className="page-head project-head">
					<h1 className="project-title">
						<Icon name={project.source.type === "github" ? "github" : "folder"} size={18} />
						{project.name}
					</h1>
					{environmentMenu}
					<ProjectMeta project={project} role={role} />
					<div className="row push-right">
						{editLink && <EditContent link={editLink} className="btn btn-outline btn-sm" />}
						<button
							type="button"
							className="btn btn-outline btn-sm"
							title="Project history (git)"
							onClick={() => setHistoryOpen(true)}
						>
							<Icon name="branch" size={14} /> Project history
						</button>
						{onComputer && (
							<button
								type="button"
								className="btn btn-outline btn-sm"
								onClick={() => setSettingsPane("general")}
							>
								<Icon name="settings" size={14} /> Project settings
							</button>
						)}
					</div>
				</div>
				{historyOpen && <HistoryDialog project={project} onClose={() => setHistoryOpen(false)} />}
				{settingsPane && (
					<ProjectSettings
						project={project}
						pane={settingsPane}
						team={team}
						onSaved={changeProject}
						onClose={() => {
							setSettingsPane(null);
							setSettingsClosed((n) => n + 1);
						}}
					/>
				)}

				{section && tab !== "chat" && tab !== "code" && (
					<div className="screen-head">
						<div>
							<h2>{section.label}</h2>
							<p className="muted">
								{tab === "home" ? HOME_LEAD[workRole ?? "developer"] : section.lead}
							</p>
						</div>
						{tab === "blocks" && !props.newBlock && (
							<a className="btn btn-accent btn-sm" href={href.newBlock(project.id)}>
								<Icon name="plus" size={14} /> New block from a design
							</a>
						)}
						{tab === "templates" && (
							<button
								type="button"
								className="btn btn-accent btn-sm"
								onClick={() => setNamingTemplate(true)}
							>
								<Icon name="plus" size={14} /> New template
							</button>
						)}
					</div>
				)}
			</div>

			{!workRole && <RoleDialog projectName={project.name} onPick={pickRole} />}
			<RoleTour />
			{tab === "home" && (
				<RoleHome role={workRole ?? "developer"} project={project} drafts={drafts} jobs={jobs} />
			)}
			{tab === "chat" && (
				<ChatView key={props.thread ?? "new"} project={project} threadId={props.thread} />
			)}
			{tab === "code" &&
				(onComputer ? (
					<Suspense fallback={<p className="muted">Loading the editor…</p>}>
						<Code project={project} file={props.file} line={props.line} />
					</Suspense>
				) : (
					<p className="muted">Code opens only on the studio's computer.</p>
				))}
			{tab === "analytics" && <Analytics project={project} />}
			{tab === "migration" && (
				<Migration
					project={project}
					onLink={onComputer ? () => setSettingsPane("linked") : undefined}
				/>
			)}
			{(tab === "redirects" || tab === "meta" || tab === "sitemap") && (
				<Checks project={project} tab={tab} />
			)}
			{tab === "sites" && <Sites project={project} />}
			{tab === "setup" && <SiteSetup project={project} />}
			{tab === "performance" && (
				<Performance
					project={project}
					settingsClosed={settingsClosed}
					onSettings={() => setSettingsPane("performance")}
				/>
			)}
			{tab === "cdn" && (
				<Cdn
					project={project}
					settingsClosed={settingsClosed}
					onSettings={onComputer ? (pane) => setSettingsPane(pane) : undefined}
				/>
			)}
			{tab === "board" && <Board projectId={project.id} card={props.card} />}
			{tab === "releases" && <Releases project={project} />}
			{tab === "agents" && <Agents projectId={project.id} jobs={jobs} job={props.job} />}

			{/* The form opens from the button by the title, and stays while its job runs. */}
			{tab === "blocks" && (props.newBlock || job) && (
				<section className="panel">
					<div className="row">
						<span className="eyebrow">
							<Icon name="design" size={13} /> New block from a design
						</span>
						{props.newBlock && (
							<a className="btn btn-ghost btn-sm push-right" href={href.blocks(project.id)}>
								Close
							</a>
						)}
					</div>
					<NewDraft
						project={project}
						onStarted={(started) => {
							setJob(started);
							markStep("draft-started");
						}}
					/>
					{job && (
						<JobLog
							job={job}
							title="New draft"
							onEnd={(_ended, events) => {
								void loadDrafts();
								const d = events.find((e) => e.type === "draft");
								if (d) location.hash = href.draft(project.id, String(d.name));
							}}
						/>
					)}
				</section>
			)}
			{tab === "blocks" && <Blocks project={project} drafts={drafts} block={props.block} />}
			{tab === "templates" && (
				<Templates project={project} naming={namingTemplate} onNamed={templateNamed} />
			)}

			{tab === "drafts" && (
				<section className="drafts-panel">
					{!drafts && <p className="muted">Loading…</p>}
					{drafts && open.length === 0 && (
						<p className="drafts-empty muted small">Nothing to review yet.</p>
					)}
					<ul className="draft-list">
						{open.map((d) => (
							<DraftRow
								key={d.name}
								project={project}
								draft={d}
								onDiscarded={onComputer ? () => void loadDrafts() : undefined}
							/>
						))}
					</ul>
					{accepted.length > 0 && (
						<details className="accepted">
							<summary className="muted small">Accepted ({accepted.length})</summary>
							<ul className="draft-list">
								{accepted.map((d) => (
									<DraftRow key={d.name} project={project} draft={d} />
								))}
							</ul>
						</details>
					)}
				</section>
			)}
		</main>
	);
}

/** Beside the title: a link to the repository, the path behind a button, your role and the agent that answers. */
function ProjectMeta(props: { project: Project; role: ReturnType<typeof useRole> }) {
	const { project, role } = props;
	const agent = useDefaultAgent(project.model?.agent);
	const info = AGENTS.find((a) => a.id === agent.id);
	const model = project.model?.model;
	const modelLabel = info?.models?.find((m) => m.id === model)?.label ?? model;
	return (
		<div className="project-meta small">
			{project.source.type === "github" && (
				<a
					className="icon-btn"
					href={`https://github.com/${project.source.repo}`}
					target="_blank"
					rel="noreferrer"
					aria-label={`Open ${project.source.repo} on GitHub`}
					title={`Open ${project.source.repo} on GitHub`}
				>
					<Icon name="external" size={14} />
				</a>
			)}
			<PathButton path={project.path} />
			{role && (
				<span
					className={`role-pill role-${role}`}
					title={
						role === "developer"
							? "You can accept drafts into this repository"
							: "You create and review; a developer accepts"
					}
				>
					{role === "developer" ? "Developer" : "Contributor"}
				</span>
			)}
			<span className="muted" title="The agent that answers unless a thread picks another">
				<Icon name="agent" size={14} /> {agent.label ?? (agent.loading ? "…" : "No agent")}
				{modelLabel ? ` · ${modelLabel}` : ""}
			</span>
		</div>
	);
}

/** The workspace path, hidden until asked for, with Copy. */
function PathButton(props: { path: string }) {
	const [open, setOpen] = useState(false);
	const [copied, setCopied] = useState(false);
	const box = useRef<HTMLSpanElement>(null);
	const close = useCallback(() => setOpen(false), []);
	useOutside(box, open, close);
	const copy = async () => {
		await navigator.clipboard?.writeText(props.path);
		setCopied(true);
		setTimeout(() => setCopied(false), 1500);
	};
	return (
		<span className="path-btn" ref={box}>
			<button
				type="button"
				className="icon-btn"
				aria-expanded={open}
				aria-label="Workspace path"
				title="Where the project is on this computer"
				onClick={() => setOpen(!open)}
			>
				<Icon name="desktop" size={14} />
			</button>
			{open && (
				<span className="path-pop" role="dialog" aria-label="Workspace path">
					<code>{props.path}</code>
					<button type="button" className="btn btn-outline btn-sm" onClick={() => void copy()}>
						<Icon name={copied ? "check" : "copy"} size={13} /> {copied ? "Copied" : "Copy"}
					</button>
				</span>
			)}
		</span>
	);
}

function DraftRow(props: { project: Project; draft: Draft; onDiscarded?: () => void }) {
	const { draft } = props;
	const last = draft.versions.at(-1);
	const accepted = draft.status === "accepted";
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	return (
		<li className="draft-row">
			<a href={href.draft(props.project.id, draft.name)}>
				{accepted && (
					<span className="draft-badge" title="Accepted" aria-hidden="true">
						<Icon name="check" size={16} />
					</span>
				)}
				<span className="draft-main">
					<span className="draft-title">
						<strong>{draft.name}</strong>
						<DraftState draft={draft} />
					</span>
					<span className="draft-sub muted small">
						{accepted
							? `Accepted${draft.accepted?.commit ? ` · ${draft.accepted.commit}` : ""}`
							: draftLine(draft)}
						{draft.branch && <span className="mono"> · {draft.branch}</span>}
						{last?.feedback && <span className="draft-feedback"> · {last.feedback}</span>}
					</span>
				</span>
				{accepted && draft.accepted?.at && (
					<time
						className="muted small draft-when"
						dateTime={draft.accepted.at}
						title={new Date(draft.accepted.at).toLocaleString()}
					>
						{daysAgo(draft.accepted.at)}
					</time>
				)}
				{!accepted && <span className="btn btn-accent btn-sm">Review</span>}
			</a>
			{props.onDiscarded && (
				<button
					type="button"
					className="icon-btn draft-delete"
					aria-label={`Delete the draft ${draft.name}`}
					title="Delete draft"
					disabled={busy}
					onClick={async () => {
						const ok = await confirmAction({
							title: "Delete this draft?",
							item: draft.name,
							detail: "The draft and its changes are deleted. The repository stays as it is.",
							action: "Delete draft",
						});
						if (!ok) return;
						setBusy(true);
						setError("");
						try {
							await api.discard(props.project.id, draft.name);
							props.onDiscarded?.();
						} catch (e) {
							setError((e as Error).message);
							setBusy(false);
						}
					}}
				>
					<Icon name="trash" />
				</button>
			)}
			{error && <p className="error small">{error}</p>}
		</li>
	);
}

/** A file as base64, to send it inside the JSON request. */
export async function toBase64(file: File): Promise<string> {
	const bytes = new Uint8Array(await file.arrayBuffer());
	let binary = "";
	for (let i = 0; i < bytes.length; i += 0x8000)
		binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	return btoa(binary);
}

/** The New block form; the chat opens it too, filled in from what the agent proposed. */
export function NewDraft(props: {
	project: Project;
	onStarted: (job: Job) => void;
	initial?: { design?: string; name?: string };
}) {
	const [design, setDesign] = useState(props.initial?.design ?? "");
	const [name, setName] = useState(props.initial?.name ?? "");
	const [model, setModel] = useState<ModelChoice>({});
	const [source, setSource] = useState<SourceChoice>({});
	const [exportFile, setExportFile] = useState<File | null>(null);
	const [ticket, setTicket] = useState<Ticket>({ type: "feature", number: "" });
	const tickets = usesTickets(props.project);
	const [figmaConnected, setFigmaConnected] = useState(false);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	useEffect(() => {
		api.status().then(
			(s) => setFigmaConnected(!!s.figma?.connected),
			() => {},
		);
	}, []);

	const submit = async (useSample = false) => {
		setBusy(true);
		setError("");
		try {
			const read = providerOf(design) === "figma" ? source.read : undefined;
			if (!useSample && read === "export" && !exportFile)
				throw new Error("Choose the PNG or SVG you exported from Figma.");
			props.onStarted(
				await api.newDraft(props.project.id, {
					design: useSample ? "sample" : design.trim(),
					export:
						!useSample && read === "export" && exportFile
							? { name: exportFile.name, data: await toBase64(exportFile) }
							: undefined,
					name: name.trim() || (useSample ? "hero" : ""),
					source: useSample
						? undefined
						: providerOf(design) === "figma"
							? { ...source, read: source.read ?? (figmaConnected ? "rest" : "mcp") }
							: source,
					...(tickets ? { ticket } : {}),
					...model,
				}),
			);
		} catch (e) {
			setError((e as Error).message);
		} finally {
			setBusy(false);
		}
	};

	return (
		<form
			className="stack"
			onSubmit={(e) => {
				e.preventDefault();
				void submit();
			}}
		>
			<div className="draft-fields">
				<label className="field">
					<span>Block name</span>
					<input
						className="mono"
						placeholder="hero"
						value={name}
						onChange={(e) => setName(e.target.value.toLowerCase())}
					/>
				</label>
				<ModelPicker value={model} onChange={setModel} projectAgent={props.project.model?.agent} />
			</div>
			<label className="field">
				<span>Design link</span>
				<input
					type="url"
					placeholder="Link to a block, section or component"
					value={design}
					onChange={(e) => {
						if (providerOf(e.target.value) !== providerOf(design)) setSource({});
						setDesign(e.target.value);
					}}
				/>
			</label>
			<SourcePicker
				link={design}
				value={source}
				onChange={setSource}
				figmaConnected={figmaConnected}
				onExportFile={setExportFile}
			/>
			{tickets && props.project.ticketKey && (
				<div className="field">
					<span>Ticket</span>
					<TicketField ticketKey={props.project.ticketKey} value={ticket} onChange={setTicket} />
				</div>
			)}
			<div className="row">
				<button
					type="submit"
					className="btn btn-accent"
					disabled={busy || !design.trim() || !name.trim() || (tickets && !ticket.number)}
				>
					<Icon name="sparkle" /> Generate draft
				</button>
				<button
					type="button"
					className="btn btn-ghost"
					disabled={busy || (tickets && !ticket.number)}
					onClick={() => submit(true)}
				>
					or try the sample design
				</button>
			</div>
			{error && <p className="error">{error}</p>}
		</form>
	);
}
