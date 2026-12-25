import { useCallback, useEffect, useState } from "react";
import { isLive, useProjectJobs } from "./Agents.js";
import { AgentsPalette } from "./AgentsPalette.js";
import {
	api,
	type Device,
	desktop,
	type Project,
	type SetupCheck,
	type Status,
	UNPAIRED,
} from "./api.js";
import { DraftView } from "./DraftView.js";
import { GitHubPill } from "./GitHubConnect.js";
import { HelpDialog } from "./HelpDialog.js";
import { HistoryDialog } from "./HistoryDialog.js";
import { Icon, type IconName, Lockup } from "./Icon.js";
import { restoreKept } from "./kept.js";
import { PairedDevice, PairScreen, Unpaired, useOnComputer } from "./Pairing.js";
import { Projects } from "./Projects.js";
import { ProjectView } from "./ProjectView.js";
import { PullsPanel } from "./PullsPanel.js";
import { OpenMenu } from "./phone.js";
import { RolePicker } from "./RolePicker.js";
import { href, type Route, useRoute } from "./router.js";
import { SettingsDialog, type SettingsTab } from "./SettingsDialog.js";
import { openIssues } from "./SetupPanel.js";
import { SECTION_GROUPS, type Section } from "./sections.js";
import { ThreadLinks } from "./ThreadLinks.js";
import { Tutorial } from "./Tutorial.js";
import { UpdatePill } from "./UpdatePill.js";
import { UsageDialog } from "./UsageDialog.js";

export function App() {
	const route = useRoute();
	const [status, setStatus] = useState<Status | null>(null);
	const [projects, setProjects] = useState<Project[]>([]);
	const [tour, setTour] = useState(false);
	const [collapsed, setCollapsed] = useState(false);
	const [drawer, setDrawer] = useState(false);
	const openMenu = useCallback(() => setDrawer(true), []);
	const [setupIssues, setSetupIssues] = useState(0);
	const [settingsOpen, setSettingsOpen] = useState<SettingsTab | null>(null);
	const [historyOpen, setHistoryOpen] = useState(false);
	const [usageOpen, setUsageOpen] = useState(false);
	const [helpOpen, setHelpOpen] = useState(false);
	// A project waits for the settings: they say whether the role was already picked.
	const [loaded, setLoaded] = useState(false);
	// Set on a phone or another computer paired over the network; null on the computer itself.
	const [device, setDevice] = useState<Device | null>(null);
	const [unpaired, setUnpaired] = useState(false);
	const review = route.page === "draft";

	useEffect(() => {
		const onUnpaired = () => setUnpaired(true);
		window.addEventListener(UNPAIRED, onUnpaired);
		return () => window.removeEventListener(UNPAIRED, onUnpaired);
	}, []);
	// The pairing page loads nothing else: the device has no access yet.
	const pairing = route.page === "pair";
	useEffect(() => {
		if (pairing) return;
		api.status().then(setStatus, () => setStatus(null));
		Promise.all([api.settings(), api.setup().catch(() => []), api.device().then((d) => d.device)])
			.then(
				([s, checks, paired]) => {
					setDevice(paired);
					if (!paired) restoreKept(s, (patch) => void api.updateSettings(patch).catch(() => {}));
					// The first launch opens the tutorial; finishing or skipping it is remembered.
					// Otherwise something the studio can't work without opens Settings on its Setup tab
					// (on the computer). A recommended item only shows as a count on Settings.
					const issues = openIssues(checks);
					setSetupIssues(issues.length);
					if (!s.tutorialDone) setTour(true);
					else if (issues.some((c) => c.need === "required") && !paired) setSettingsOpen("setup");
					setCollapsed(!!s.sidebarCollapsed);
				},
				() => {},
			)
			.finally(() => setLoaded(true));
	}, [pairing]);
	// The side menu's project list follows the page (a project added, removed or renamed).
	// biome-ignore lint/correctness/useExhaustiveDependencies: reload on every navigation
	useEffect(() => {
		api.projects().then(setProjects, () => {});
		setDrawer(false);
	}, [route]);

	// Settings live on the computer: a paired device keeps these changes to itself.
	const closeTour = useCallback(() => {
		setTour(false);
		if (!device) void api.updateSettings({ tutorialDone: true });
	}, [device]);
	const toggle = () => {
		const next = !collapsed;
		setCollapsed(next);
		if (!device) void api.updateSettings({ sidebarCollapsed: next });
	};
	const onChecked = useCallback((checks: SetupCheck[]) => {
		setSetupIssues(openIssues(checks).length);
		api.status().then(setStatus, () => {});
	}, []);
	const setGithub = (github: Status["github"]) => setStatus((s) => s && { ...s, github });

	if (route.page === "pair") return <PairScreen code={route.code} />;
	if (unpaired) return <Unpaired />;

	return (
		<PairedDevice.Provider value={device}>
			<OpenMenu.Provider value={openMenu}>
				{/* A project and a review have their own bar on a phone, menu button included. */}
				<div
					className={`app shell${collapsed ? " shell-collapsed" : ""}${review ? " app-review" : ""}${drawer ? " drawer-open" : ""}${route.page === "project" || review ? " own-bar" : ""}`}
				>
					<header className="mobile-bar">
						<Lockup href={href.projects()} />
						<button
							type="button"
							className="btn btn-ghost btn-icon"
							aria-label="Menu"
							aria-expanded={drawer}
							onClick={() => setDrawer((d) => !d)}
						>
							<Icon name="menu" />
						</button>
					</header>
					<button
						type="button"
						className="drawer-scrim"
						aria-label="Close menu"
						tabIndex={-1}
						onClick={() => setDrawer(false)}
					/>

					<aside className="sidebar" aria-label="Studio">
						<div className="side-top">
							<Lockup href={href.projects()} />
							<button
								type="button"
								className="btn btn-ghost btn-icon side-toggle"
								aria-label={collapsed ? "Expand the menu" : "Collapse the menu"}
								title={collapsed ? "Expand the menu" : "Collapse the menu"}
								onClick={toggle}
							>
								<Icon name={collapsed ? "panelClose" : "panelOpen"} />
							</button>
						</div>

						<nav className="side-nav" aria-label="Main">
							<SideLink
								href={href.projects()}
								icon="folder"
								label="All projects"
								on={route.page === "projects"}
							/>
							{projects.length > 0 && <div className="side-label">Projects</div>}
							{projects.map((p) => (
								<ProjectLinks key={p.id} project={p} route={route} />
							))}
						</nav>

						<div className="side-foot">
							{"id" in route && !collapsed && <PullsPanel projectId={route.id} />}
							{!collapsed && <RolePicker projectId={"id" in route ? route.id : undefined} />}
							<div className="side-pills">
								<UpdatePill />
								{status && (
									<span
										className={`pill ${status.eds.ok ? "" : "pill-bad"}`}
										title={
											status.eds.ok
												? "The aem-eds-kit engine (the eds CLI) the studio runs"
												: status.eds.error
										}
									>
										<span className={`dot ${status.eds.ok ? "dot-done" : "dot-failed"}`} />
										<span className="side-text">
											{status.eds.ok ? `aem-eds-kit ${status.eds.version}` : "aem-eds-kit missing"}
										</span>
									</span>
								)}
								{status && <GitHubPill github={status.github} onChange={setGithub} />}
							</div>
							<div className="side-actions">
								<SideButton
									icon="settings"
									label="Settings"
									title={setupIssues ? `Settings: ${setupIssues} thing(s) to set up` : "Settings"}
									count={setupIssues}
									onClick={() => setSettingsOpen(setupIssues ? "setup" : "settings")}
								/>
								<SideButton
									icon="usage"
									label="Usage"
									title="Usage: plan limits and tokens"
									onClick={() => setUsageOpen(true)}
								/>
								<SideButton
									icon="branch"
									label="Project history"
									title="Project history (git)"
									onClick={() => setHistoryOpen(true)}
								/>
								<SideButton
									icon="help"
									label="Help"
									title="Help: a tour for each role, and the setup guide"
									onClick={() => setHelpOpen(true)}
								/>
							</div>
						</div>
					</aside>

					<div className="main">
						{status && !status.eds.ok && (
							<div className="banner">
								{status.eds.error} The studio runs the <code>eds</code> CLI for every step.
							</div>
						)}
						{tour && <Tutorial onClose={closeTour} />}
						{settingsOpen && (
							<SettingsDialog
								device={device}
								status={status}
								tab={settingsOpen}
								setupIssues={setupIssues}
								onGithub={setGithub}
								onChecked={onChecked}
								onClose={() => setSettingsOpen(null)}
							/>
						)}
						{usageOpen && <UsageDialog onClose={() => setUsageOpen(false)} />}
						{helpOpen && (
							<HelpDialog
								projectId={"id" in route ? route.id : projects[0]?.id}
								onSetup={() => {
									setHelpOpen(false);
									setTour(true);
								}}
								onClose={() => setHelpOpen(false)}
							/>
						)}
						{historyOpen && (
							<HistoryDialog
								project={projects.find((p) => "id" in route && p.id === route.id)}
								onClose={() => setHistoryOpen(false)}
							/>
						)}
						{route.page === "projects" && <Projects status={status} onGithub={setGithub} />}
						{route.page === "project" && loaded && (
							<ProjectView
								key={route.id}
								id={route.id}
								tab={route.tab}
								thread={route.thread}
								job={route.job}
							/>
						)}
						{route.page === "draft" && (
							<DraftView key={`${route.id}/${route.name}`} id={route.id} name={route.name} />
						)}
					</div>
					{/* The review is about one draft: the palette would cover its preview. */}
					{/* The desktop app has its own palette in the screen's corner, shown while the window is away. */}
					{!review && !desktop && <AgentsPalette />}
				</div>
			</OpenMenu.Provider>
		</PairedDevice.Provider>
	);
}

/** An action in the side menu's foot: an icon with its name, the icon alone when the menu is folded. */
function SideButton(props: {
	icon: IconName;
	label: string;
	title: string;
	count?: number;
	onClick: () => void;
}) {
	return (
		<button type="button" className="side-link" title={props.title} onClick={props.onClick}>
			<Icon name={props.icon} />
			<span className="side-text">{props.label}</span>
			{!!props.count && <span className="side-count">{props.count}</span>}
		</button>
	);
}

function SideLink(props: {
	href: string;
	icon: IconName;
	label: string;
	on: boolean;
	sub?: boolean;
	/** A number at the right, e.g. the drafts in review. */
	count?: number;
	/** The name a role's tour points at this link by (roleTours.ts). */
	tour?: string;
	/** Shown instead of the icon when the menu is folded (a project's initial). */
	initial?: string;
}) {
	return (
		<a
			href={props.href}
			className={`side-link${props.on ? " on" : ""}${props.sub ? " side-sub" : ""}`}
			aria-current={props.on ? "page" : undefined}
			title={props.label}
			data-tour={props.tour}
		>
			<Icon name={props.icon} className={props.initial ? "side-icon" : undefined} />
			{props.initial && (
				<span className="side-initial" aria-hidden="true">
					{props.initial}
				</span>
			)}
			<span className="side-text">{props.label}</span>
			{!!props.count && <span className="side-count side-count-quiet">{props.count}</span>}
		</a>
	);
}

/**
 * Whether a fold in the side menu is open: as the user left it, remembered on
 * this computer, else `initial` (which may change, e.g. a project once opened).
 */
function useFold(key: string, initial: boolean): [boolean, () => void] {
	const storeKey = `studio.fold.${key}`;
	const [saved, setSaved] = useState<boolean | null>(() => {
		try {
			const v = localStorage.getItem(storeKey);
			return v === null ? null : v === "1";
		} catch {
			return null;
		}
	});
	const open = saved ?? initial;
	const toggle = () => {
		try {
			localStorage.setItem(storeKey, open ? "0" : "1");
		} catch {}
		setSaved(!open);
	};
	return [open, toggle];
}

/** The chevron that opens or folds a part of the side menu. */
function FoldButton(props: { open: boolean; onClick: () => void; label: string }) {
	return (
		<button
			type="button"
			className={`side-fold${props.open ? " open" : ""}`}
			aria-expanded={props.open}
			aria-label={`${props.open ? "Fold" : "Open"} ${props.label}`}
			title={`${props.open ? "Fold" : "Open"} ${props.label}`}
			onClick={props.onClick}
		>
			<Icon name="chevron" size={14} />
		</button>
	);
}

/**
 * A project in the side menu, folding like an accordion. The open project shows
 * every screen it has, in the same order for every role (sections.ts). Another
 * project unfolds to its chat and threads.
 */
function ProjectLinks(props: { project: Project; route: Route }) {
	const { project: p, route } = props;
	const here = "id" in route && route.id === p.id;
	const [open, toggle] = useFold(`project.${p.id}`, here);
	return (
		<div className={`side-project${here ? " here" : ""}`}>
			<div className="side-row">
				<SideLink
					href={href.project(p.id)}
					icon={p.source.type === "github" ? "github" : "folder"}
					label={p.name}
					initial={p.name.slice(0, 1).toUpperCase()}
					on={false}
				/>
				<FoldButton open={open} onClick={toggle} label={p.name} />
			</div>
			{open && here && <ProjectNav project={p} route={route} />}
			{open && !here && <ChatLinks projectId={p.id} />}
		</div>
	);
}

/** The chat's link with its threads under a fold. */
function ChatLinks(props: { projectId: string; on?: boolean; thread?: string }) {
	const [open, toggle] = useFold(`chat.${props.projectId}`, true);
	return (
		<>
			<div className="side-row">
				<SideLink
					href={href.project(props.projectId)}
					icon="chat"
					label="Chat"
					on={!!props.on}
					tour="nav-chat"
					sub
				/>
				<FoldButton open={open} onClick={toggle} label="the threads" />
			</div>
			{open && <ThreadLinks projectId={props.projectId} current={props.thread} />}
		</>
	);
}

/**
 * A group of screens that folds under its label. The links stay in the page when
 * it is folded, so the styles can keep the open screen in view, and all of them
 * in the menu of icons, which has no labels to unfold.
 */
function SideGroup(props: { label?: string; children: React.ReactNode }) {
	const [open, toggle] = useFold(`group.${props.label}`, true);
	if (!props.label) return <div className="side-group">{props.children}</div>;
	return (
		<div className={`side-group${open ? "" : " folded"}`}>
			<button
				type="button"
				className="side-label side-label-sub"
				aria-expanded={open}
				onClick={toggle}
			>
				{props.label}
				<Icon name="chevron" size={14} />
			</button>
			{props.children}
		</div>
	);
}

/** The open project's screens, with what waits in two of them: drafts in review and agents at work. */
function ProjectNav(props: { project: Project; route: Route }) {
	const { project: p, route } = props;
	const [drafts, setDrafts] = useState(0);
	const onComputer = useOnComputer();
	const working = useProjectJobs(p.id)?.filter(isLive).length ?? 0;
	// biome-ignore lint/correctness/useExhaustiveDependencies: count again on every navigation
	useEffect(() => {
		api.drafts(p.id).then(
			(list) => setDrafts(list.filter((d) => d.status !== "accepted").length),
			() => {},
		);
	}, [p.id, route]);
	const tab = route.page === "project" ? route.tab : route.page === "draft" ? "drafts" : null;
	const thread = route.page === "project" ? route.thread : undefined;
	const count = (s: Section) => (s.tab === "drafts" ? drafts : s.tab === "agents" ? working : 0);
	return (
		<>
			{SECTION_GROUPS.map((group) => (
				<SideGroup key={group.label ?? "top"} label={group.label}>
					{group.sections
						.filter((s) => onComputer || !s.computerOnly)
						.map((s) =>
							s.tab === "chat" ? (
								<ChatLinks
									key={s.tab}
									projectId={p.id}
									on={tab === "chat" && !thread}
									thread={thread}
								/>
							) : (
								<SideLink
									key={s.tab}
									href={s.link(p.id)}
									icon={s.icon}
									label={s.label}
									on={tab === s.tab && route.page === "project"}
									count={count(s)}
									tour={`nav-${s.tab}`}
									sub
								/>
							),
						)}
					{group.label === "Work" && route.page === "draft" && (
						<SideLink
							href={href.draft(p.id, route.name)}
							icon="pointer"
							label={`Review: ${route.name}`}
							on
							sub
						/>
					)}
				</SideGroup>
			))}
		</>
	);
}
