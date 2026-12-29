import { useCallback, useEffect, useState } from "react";
import { isLive, useProjectJobs } from "./Agents.js";
import { AgentsPalette } from "./AgentsPalette.js";
import {
	api,
	type Device,
	desktop,
	type LinkedRepo,
	LOCKED,
	type Project,
	type SetupCheck,
	type Status,
	UNPAIRED,
} from "./api.js";
import { DraftView } from "./DraftView.js";
import { HelpDialog } from "./HelpDialog.js";
import { Icon, type IconName, Lockup } from "./Icon.js";
import { restoreKept } from "./kept.js";
import { keepOpenProject } from "./openProject.js";
import { Locked, PairedDevice, PairScreen, Unpaired, useOnComputer } from "./Pairing.js";
import { Projects } from "./Projects.js";
import { ProjectView } from "./ProjectView.js";
import { PullsPanel } from "./PullsPanel.js";
import { OpenMenu } from "./phone.js";
import { RolePicker } from "./RolePicker.js";
import { readyPulls } from "./releaseList.js";
import { href, type ProjectTab, type Route, useRoute } from "./router.js";
import { SettingsDialog, type SettingsTab } from "./SettingsDialog.js";
import { openIssues } from "./SetupPanel.js";
import { SECTION_GROUPS, type Section } from "./sections.js";
import { ThreadLinks } from "./ThreadLinks.js";
import { Tutorial } from "./Tutorial.js";
import { UpdatePill } from "./UpdatePill.js";
import { UsageDialog } from "./UsageDialog.js";
import { WhatsNew } from "./WhatsNew.js";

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
	const [usageOpen, setUsageOpen] = useState(false);
	const [helpOpen, setHelpOpen] = useState(false);
	// A project waits for the settings: they say whether the role was already picked.
	const [loaded, setLoaded] = useState(false);
	// Set on a phone or another computer paired over the network; null on the computer itself.
	const [device, setDevice] = useState<Device | null>(null);
	const [unpaired, setUnpaired] = useState(false);
	const [locked, setLocked] = useState(false);
	const review = route.page === "draft";
	const openId = "id" in route ? route.id : undefined;
	useEffect(() => keepOpenProject(openId), [openId]);

	useEffect(() => {
		const onUnpaired = () => setUnpaired(true);
		const onLocked = () => setLocked(true);
		window.addEventListener(UNPAIRED, onUnpaired);
		window.addEventListener(LOCKED, onLocked);
		return () => {
			window.removeEventListener(UNPAIRED, onUnpaired);
			window.removeEventListener(LOCKED, onLocked);
		};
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
	const onProjectChanged = useCallback(
		(p: Project) => setProjects((list) => list.map((x) => (x.id === p.id ? p : x))),
		[],
	);
	const setGithub = (github: Status["github"]) => setStatus((s) => s && { ...s, github });

	const open = "id" in route ? projects.find((p) => p.id === route.id) : undefined;
	const usageLink = (
		<button
			type="button"
			className="side-link"
			title="Usage: plan limits and tokens"
			onClick={() => setUsageOpen(true)}
		>
			<Icon name="gauge" />
			<span className="side-text">Usage</span>
		</button>
	);

	if (route.page === "pair") return <PairScreen code={route.code} />;
	if (unpaired) return <Unpaired />;
	if (locked) return <Locked />;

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

						{open && <OpenProject project={open} />}
						{open?.linked && <WorksWith linked={open.linked} />}
						<nav className="side-nav" aria-label="Main">
							{open ? (
								<ProjectNav key={open.id} project={open} route={route} usage={usageLink} />
							) : (
								<>
									<SideLink
										href={href.projects()}
										icon="folder"
										label="All projects"
										on={route.page === "projects"}
									/>
									{usageLink}
								</>
							)}
						</nav>

						<div className="side-foot">
							{loaded && !device && <WhatsNew />}
							<UpdatePill />
							<div className="side-actions">
								{!collapsed && <RolePicker projectId={"id" in route ? route.id : undefined} />}
								<FootButton
									icon="settings"
									title={setupIssues ? `Settings: ${setupIssues} to set up` : "Settings"}
									dot={setupIssues > 0}
									onClick={() => setSettingsOpen(setupIssues ? "setup" : "general")}
								/>
								<FootButton
									icon="help"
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
						{route.page === "projects" && <Projects status={status} onGithub={setGithub} />}
						{route.page === "project" && loaded && (
							<ProjectView
								key={route.id}
								id={route.id}
								tab={route.tab}
								thread={route.thread}
								job={route.job}
								card={route.card}
								newBlock={route.newBlock}
								block={route.block}
								file={route.file}
								line={route.line}
								onChanged={onProjectChanged}
							/>
						)}
						{route.page === "draft" && (
							<DraftView key={`${route.id}/${route.name}`} id={route.id} name={route.name} />
						)}
					</div>
					{/* The review is about one draft: the palette would cover its preview. */}
					{/* The desktop app has its own palette in the screen's corner, shown while the window is away. */}
					{!review && !desktop && <AgentsPalette openProject={openId} />}
				</div>
			</OpenMenu.Provider>
		</PairedDevice.Provider>
	);
}

/** An action in the side menu's foot, as an icon. The dot says something waits behind it. */
function FootButton(props: { icon: IconName; title: string; dot?: boolean; onClick: () => void }) {
	return (
		<button
			type="button"
			className="icon-btn foot-btn"
			aria-label={props.title}
			title={props.title}
			onClick={props.onClick}
		>
			<Icon name={props.icon} />
			{props.dot && <span className="foot-dot" />}
		</button>
	);
}

function SideLink(props: {
	href: string;
	icon: IconName;
	label: string;
	on: boolean;
	/** A number at the right, e.g. the drafts in review. */
	count?: number;
	/** Something inside it is open, e.g. a chat thread: the icon lights up. */
	holds?: boolean;
	/** The name a role's tour points at this link by (roleTours.ts). */
	tour?: string;
}) {
	return (
		<a
			href={props.href}
			className={`side-link${props.on ? " on" : ""}${props.holds ? " holds" : ""}`}
			aria-current={props.on ? "page" : undefined}
			title={props.label}
			data-tour={props.tour}
		>
			<Icon name={props.icon} />
			<span className="side-text">{props.label}</span>
			{!!props.count && <span className="side-count side-count-quiet">{props.count}</span>}
		</a>
	);
}

/** Whether a group in the side menu is open: as the user left it, remembered on this computer. */
function useFold(label: string): [boolean, () => void] {
	const storeKey = `studio.fold.group.${label}`;
	const [open, setOpen] = useState(() => {
		try {
			return localStorage.getItem(storeKey) !== "0";
		} catch {
			return true;
		}
	});
	const toggle = () => {
		try {
			localStorage.setItem(storeKey, open ? "0" : "1");
		} catch {}
		setOpen(!open);
	};
	return [open, toggle];
}

/** The repositories linked to the open project (Project settings). One from GitHub opens there. */
function WorksWith(props: { linked: LinkedRepo[] }) {
	return (
		<div className="side-linked">
			<span>Works with</span>
			{props.linked.map((l) =>
				l.repo ? (
					<a
						key={l.path}
						href={`https://github.com/${l.repo}`}
						target="_blank"
						rel="noreferrer"
						title={l.note ?? `Open ${l.repo} on GitHub`}
					>
						{l.name}
					</a>
				) : (
					<span key={l.path} title={l.note ?? l.path}>
						{l.name}
					</span>
				),
			)}
		</div>
	);
}

/** The open project, above its screens. It leads to All projects, the one place that names the others. */
function OpenProject(props: { project: Project }) {
	const { name } = props.project;
	return (
		<a className="side-open" href={href.projects()} title={`${name}. Switch project`}>
			<span className="side-open-initial" aria-hidden="true">
				{name.slice(0, 1).toUpperCase()}
			</span>
			<span className="side-open-name">
				<strong>{name}</strong>
				<span>Switch project</span>
			</span>
			<Icon name="forward" size={14} />
		</a>
	);
}

/**
 * A group of screens that folds under its label. The links stay in the page when
 * it is folded, so the styles can keep the open screen in view, and all of them
 * in the menu of icons, which has no labels to unfold.
 */
function SideGroup(props: { label: string; children: React.ReactNode }) {
	const [open, toggle] = useFold(props.label);
	return (
		<div className={`side-group${open ? "" : " folded"}`}>
			<button type="button" className="side-label" aria-expanded={open} onClick={toggle}>
				{props.label}
				<Icon name="chevron" size={14} />
			</button>
			{props.children}
		</div>
	);
}

/**
 * The open project's screens, with what waits in three of them (drafts in review,
 * releases and agents at work), then its recent chats and pull requests.
 */
function ProjectNav(props: { project: Project; route: Route; usage: React.ReactNode }) {
	const { project: p, route } = props;
	const [drafts, setDrafts] = useState(0);
	const [ready, setReady] = useState(0);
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
	// Asks GitHub, so it is counted when the project opens and on the way in and out of Releases.
	const onReleases = tab === "releases";
	// biome-ignore lint/correctness/useExhaustiveDependencies: count again around a visit to Releases
	useEffect(() => {
		api.releases(p.id).then(
			(r) => setReady(readyPulls(r).length + r.pages.length),
			() => setReady(0),
		);
	}, [p.id, onReleases]);
	const thread = route.page === "project" ? route.thread : undefined;
	const counts: Partial<Record<ProjectTab, number>> = {
		drafts,
		releases: ready,
		agents: working,
	};
	const links = (sections: Section[]) =>
		sections
			.filter((s) => onComputer || !s.computerOnly)
			.map((s) => (
				<SideLink
					key={s.tab}
					href={s.link(p.id)}
					icon={s.icon}
					label={s.label}
					on={tab === s.tab && route.page === "project" && !thread}
					holds={s.tab === "chat" && !!thread}
					count={counts[s.tab]}
					tour={`nav-${s.tab}`}
				/>
			));
	return (
		<>
			{SECTION_GROUPS.map(({ label, sections }) =>
				label ? (
					<SideGroup key={label} label={label}>
						{links(sections)}
						{label === "Work" && route.page === "draft" && (
							<SideLink
								href={href.draft(p.id, route.name)}
								icon="pointer"
								label={`Review: ${route.name}`}
								on
							/>
						)}
						{label === "Studio" && props.usage}
					</SideGroup>
				) : (
					<div key="top" className="side-group">
						{links(sections)}
					</div>
				),
			)}
			<ThreadLinks projectId={p.id} current={thread} />
			<PullsPanel projectId={p.id} />
		</>
	);
}
