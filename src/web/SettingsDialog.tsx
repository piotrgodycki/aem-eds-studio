import { useEffect, useState } from "react";
import { AemAccounts } from "./AemAccount.js";
import {
	api,
	type Device,
	desktop,
	type FigmaTokenStatus,
	PALETTE_CORNERS,
	type PaletteCorner,
	type Settings,
	type SetupCheck,
	type Status,
} from "./api.js";
import { ChooseRepos, ConnectGitHubButton } from "./GitHubConnect.js";
import { Icon } from "./Icon.js";
import { NetworkSection } from "./Pairing.js";
import {
	Group,
	PaneHead,
	Row,
	type SettingsSection,
	SettingsShell,
	State,
	SwitchRow,
} from "./SettingsShell.js";
import { SetupPanel } from "./SetupPanel.js";
import { StudioLogs } from "./StudioLogs.js";
import { ROLES, useWorkRole } from "./workRole.js";

type SwitchName = "autoUpdates" | "github";

const GITHUB_SOURCE = { pasted: "a pasted token", env: "GITHUB_TOKEN", signin: "GitHub sign-in" };

/** Who is signed in, and signing out (the token is forgotten on this computer). */
function GithubAccount(props: {
	github: Status["github"];
	onChange: (g: Status["github"]) => void;
}) {
	const g = props.github;
	const [busy, setBusy] = useState(false);
	if (!g.connected)
		return (
			<>
				<Row label="Account" hint={<State ok={false}>Not connected</State>}>
					{g.canSignIn && <ConnectGitHubButton onConnected={props.onChange} />}
				</Row>
				{g.canSaveToken && <TokenFallback canSignIn={g.canSignIn} onSaved={props.onChange} />}
			</>
		);
	return (
		<Row
			label="Account"
			hint={
				<>
					<State ok>
						Signed in as {g.login} · {GITHUB_SOURCE[g.source ?? "signin"]}
					</State>
					{g.source === "env"
						? "Set through GITHUB_TOKEN: unset it to sign out."
						: "Signing out forgets the token on this computer. To withdraw the studio's access on GitHub too: github.com → Settings → Applications."}
					{g.installUrl && <ChooseRepos href={g.installUrl} />}
				</>
			}
		>
			{g.source !== "env" && (
				<button
					type="button"
					className="btn btn-outline btn-sm"
					disabled={busy}
					onClick={async () => {
						setBusy(true);
						props.onChange(await api.disconnectGithub());
						setBusy(false);
					}}
				>
					Sign out
				</button>
			)}
		</Row>
	);
}

/** "Check now", for when automatic updates are off. */
function CheckNow() {
	const [asked, setAsked] = useState(false);
	return (
		<Row
			label="Check for updates"
			hint={
				asked ? "Checked: a new version shows in the side menu." : "Looks for a new version now."
			}
		>
			<button
				type="button"
				className="btn btn-outline btn-sm"
				disabled={asked}
				onClick={async () => {
					setAsked(true);
					await desktop?.update?.check();
				}}
			>
				Check now
			</button>
		</Row>
	);
}

/**
 * The review preview's port: a fixed one keeps its address the same between
 * reviews. It is saved on Enter or when the field is left.
 */
function PreviewPort(props: { port?: number; onSaved: (s: Settings) => void }) {
	const saved = props.port ? String(props.port) : "";
	const [value, setValue] = useState(saved);
	const [error, setError] = useState("");
	const save = async () => {
		if (value === saved) return;
		setError("");
		try {
			props.onSaved(await api.updateSettings({ previewPort: value ? Number(value) : null }));
		} catch (e) {
			setError((e as Error).message);
		}
	};
	return (
		<Row
			label="Preview port"
			hint={
				<>
					The review's preview runs at 127.0.0.1 on this port. Empty or taken: any free port.
					{error && <span className="error">{error}</span>}
				</>
			}
		>
			<form
				onSubmit={(e) => {
					e.preventDefault();
					void save();
				}}
			>
				<input
					type="number"
					min={1024}
					max={65535}
					placeholder="Any free port"
					aria-label="Preview port"
					value={value}
					onChange={(e) => setValue(e.target.value)}
					onBlur={() => void save()}
				/>
			</form>
		</Row>
	);
}

/** The Figma token: saved to the system keychain, never shown again. */
function FigmaToken() {
	const [status, setStatus] = useState<FigmaTokenStatus | null>(null);
	const [token, setToken] = useState("");
	const [error, setError] = useState("");
	useEffect(() => {
		api.figmaToken().then(setStatus, (e: Error) => setError(e.message));
	}, []);

	const run = async (action: () => Promise<FigmaTokenStatus>) => {
		setError("");
		try {
			setStatus(await action());
			setToken("");
		} catch (e) {
			setError((e as Error).message);
		}
	};

	if (!status) return <Row label="Figma token" hint={error || "Checking…"} />;
	const set = status.saved || status.env;
	return (
		<Row
			label="Figma token"
			stacked
			hint={
				<>
					<State ok={set}>
						{status.saved
							? "Saved in the system keychain"
							: status.env
								? "Set through FIGMA_TOKEN"
								: "None yet"}
					</State>
					{set
						? "Figma designs are read through REST."
						: "Figma is read through your agent's MCP or from an export."}
				</>
			}
		>
			{status.canSave ? (
				<div className="row">
					<input
						type="password"
						autoComplete="off"
						placeholder="figd_…"
						aria-label="Figma token"
						value={token}
						onChange={(e) => setToken(e.target.value)}
					/>
					<button
						type="button"
						className="btn btn-outline"
						disabled={!token.trim()}
						onClick={() => run(() => api.saveFigmaToken(token))}
					>
						{status.saved ? "Replace" : "Save"}
					</button>
					{status.saved && (
						<button
							type="button"
							className="btn btn-ghost btn-danger"
							onClick={() => run(api.removeFigmaToken)}
						>
							Remove
						</button>
					)}
				</div>
			) : (
				<p className="muted small">To save one here, use the desktop app.</p>
			)}
			<a
				className="small"
				href="https://help.figma.com/hc/en-us/articles/8085703771159"
				target="_blank"
				rel="noreferrer"
			>
				How to create a Figma token <Icon name="external" size={12} />
			</a>
			{error && <p className="error">{error}</p>}
		</Row>
	);
}

/** A GitHub token pasted here: GitHub checks it first, then the keychain keeps it. */
function GithubToken(props: { onSaved: (github: Status["github"]) => void }) {
	const [token, setToken] = useState("");
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);
	const save = async () => {
		setBusy(true);
		setError("");
		try {
			props.onSaved(await api.saveGithubToken(token));
			setToken("");
		} catch (e) {
			setError((e as Error).message);
		} finally {
			setBusy(false);
		}
	};
	return (
		<Row
			label="GitHub token"
			stacked
			hint="A fine-grained token with access to your project repositories (Contents and Pull requests: read and write, Issues: read)."
		>
			<div className="row">
				<input
					type="password"
					autoComplete="off"
					placeholder="github_pat_… or ghp_…"
					aria-label="GitHub token"
					value={token}
					onChange={(e) => setToken(e.target.value)}
				/>
				<button
					type="button"
					className="btn btn-outline"
					disabled={!token.trim() || busy}
					onClick={save}
				>
					{busy ? "Checking…" : "Save"}
				</button>
			</div>
			<a
				className="small"
				href="https://github.com/settings/personal-access-tokens/new"
				target="_blank"
				rel="noreferrer"
			>
				Create a token on GitHub <Icon name="external" size={12} />
			</a>
			{error && <p className="error">{error}</p>}
		</Row>
	);
}

/**
 * Connect GitHub is the way in. A pasted token is the fallback for an
 * organization that blocks OAuth Apps until an admin approves them.
 */
function TokenFallback(props: { canSignIn: boolean; onSaved: (g: Status["github"]) => void }) {
	const [open, setOpen] = useState(!props.canSignIn);
	if (open) return <GithubToken onSaved={props.onSaved} />;
	return (
		<Row label="Sign-in blocked?" hint="A token works where an organization blocks the sign-in.">
			<button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(true)}>
				Use a token instead
			</button>
		</Row>
	);
}

/** "You work as": the role of the person at this device, kept in this browser. */
function RoleRow() {
	const [role, setRole] = useWorkRole();
	return (
		<Row
			label="You work as"
			hint="Shapes your Home and the chat's welcome. Nothing is locked by it."
		>
			<fieldset className="seg">
				<legend className="sr-only">You work as</legend>
				{ROLES.map(([r, label]) => (
					<button
						key={r}
						type="button"
						className={role === r ? "on" : ""}
						aria-pressed={role === r}
						onClick={() => setRole(r)}
					>
						{label}
					</button>
				))}
			</fieldset>
		</Row>
	);
}

const cornerLabel = (c: PaletteCorner) =>
	c === "off" ? "Off" : `${c[0].toUpperCase()}${c.slice(1).replace("-", " ")}`;

export type SettingsTab = "general" | "connections" | "network" | "setup" | "logs" | "about";

/** Settings for the whole studio, one pane for each part of the menu. */
export function SettingsDialog(props: {
	/** Set when the page runs on a paired device: its settings live on the computer. */
	device: Device | null;
	status: Status | null;
	/** Which pane opens first: a missing requirement opens Setup. */
	tab: SettingsTab;
	/** Requirements still to fix, counted on Setup. */
	setupIssues: number;
	onGithub: (github: Status["github"]) => void;
	onChecked: (checks: SetupCheck[]) => void;
	onClose: () => void;
}) {
	const { status, device } = props;
	const [tab, setTab] = useState<SettingsTab>(device ? "general" : props.tab);
	const [settings, setSettings] = useState<Settings | null>(null);
	useEffect(() => {
		api.settings().then(setSettings, () => setSettings({}));
	}, []);
	const on = (name: SwitchName) => settings?.[name] !== false;
	const flip = async (name: SwitchName, value: boolean) => {
		setSettings(await api.updateSettings({ [name]: value }));
		if (name === "github") props.onGithub((await api.status()).github);
	};
	const network = settings?.networkAccess === true;

	// A paired device only has what is kept in its own browser: the role.
	const sections: SettingsSection<SettingsTab>[] = device
		? [{ id: "general", label: "General", icon: "settings" }]
		: [
				{ id: "general", label: "General", icon: "settings" },
				{ id: "connections", label: "Connections", icon: "github" },
				{ id: "network", label: "Network access", icon: "devices" },
				{ id: "setup", label: "Setup", icon: "check", count: props.setupIssues, divided: true },
				{ id: "logs", label: "Logs", icon: "agent" },
				{ id: "about", label: "About", icon: "help" },
			];

	return (
		<SettingsShell
			eyebrow="Settings"
			title="Studio settings"
			sections={sections}
			active={tab}
			onSelect={setTab}
			onClose={props.onClose}
		>
			{tab === "general" && (
				<>
					<PaneHead
						title="General"
						lead={
							device
								? "What this device keeps for itself."
								: "How the studio behaves on this computer."
						}
					/>
					<Group>
						<RoleRow />
					</Group>
					{device ? (
						<Group>
							<Row
								label="This device"
								hint={
									<>
										Paired as <strong>{device.name}</strong>. Settings, sign-ins and tokens live on
										the computer running the studio. Change them there. To unpair, revoke this
										device in its Settings, Network access.
									</>
								}
							/>
						</Group>
					) : (
						settings && (
							<Group>
								<PreviewPort port={settings.previewPort} onSaved={setSettings} />
								{desktop?.palette && (
									<Row
										label="Agents on the desktop"
										hint="A small palette with the agents at work, over other apps, also while this window is closed. Click an agent to come back here."
									>
										<select
											aria-label="Where the agents palette sits"
											value={settings.desktopPalette ?? "bottom-right"}
											onChange={async (e) =>
												setSettings(
													await api.updateSettings({
														desktopPalette: e.target.value as PaletteCorner,
													}),
												)
											}
										>
											{PALETTE_CORNERS.map((c) => (
												<option key={c} value={c}>
													{cornerLabel(c)}
												</option>
											))}
										</select>
									</Row>
								)}
								{desktop?.update && (
									<SwitchRow
										label="Automatic updates"
										hint="Looks for a new version at start and every 4 hours, and downloads it. Off: only when you check."
										on={on("autoUpdates")}
										onChange={(v) => flip("autoUpdates", v)}
									/>
								)}
								{desktop?.update && !on("autoUpdates") && <CheckNow />}
							</Group>
						)
					)}
				</>
			)}
			{tab === "connections" && (
				<>
					<PaneHead
						title="Connections"
						lead="The accounts and tokens the studio works with. Tokens stay in the system keychain."
					/>
					<Group title="GitHub">
						<SwitchRow
							label="Use GitHub"
							hint="Projects from GitHub, the work board and accepting onto a branch. Off: local folders only, and nothing goes to GitHub. The sign-in stays saved."
							on={on("github")}
							onChange={(v) => flip("github", v)}
						/>
						{on("github") &&
							(status ? (
								<GithubAccount github={status.github} onChange={props.onGithub} />
							) : (
								<Row label="Account" hint="Checking…" />
							))}
					</Group>
					<Group title="Adobe Experience Manager">
						<AemAccounts />
					</Group>
					<Group title="Figma">
						<FigmaToken />
					</Group>
				</>
			)}
			{tab === "network" && (
				<>
					<PaneHead
						title="Network access"
						lead="Open the studio on your phone or another computer, once it is paired."
					/>
					<Group>
						<SwitchRow
							label="Reach the studio from other devices"
							hint="Your phone or another computer on the same Wi-Fi or Tailscale. Off: this computer only."
							on={network}
							onChange={async (v) => setSettings(await api.updateSettings({ networkAccess: v }))}
						/>
					</Group>
					<div className="stack set-loose">
						<NetworkSection on={network} />
					</div>
				</>
			)}
			{tab === "setup" && (
				<>
					<PaneHead title="Setup" lead="What the studio needs to work, each with its fix." />
					<SetupPanel onChecked={props.onChecked} />
				</>
			)}
			{tab === "logs" && (
				<>
					<PaneHead
						title="Logs"
						lead="What the studio did since it started, and what went wrong: agent runs, GitHub, updates, errors. Tokens are masked. Older lines are in the log files."
					/>
					<StudioLogs />
				</>
			)}
			{tab === "about" && (
				<>
					<PaneHead title="About" lead="What is running here." />
					<Group>
						<Row
							label="Engine"
							hint="The eds command line from aem-eds-kit does the work: generation, drafts, checks."
						>
							<span className="mono small">
								{status?.eds.ok
									? `aem-eds-kit ${status.eds.version}`
									: (status?.eds.error ?? "Checking…")}
							</span>
						</Row>
						<Row label="License" hint="MIT License · © 2026 Piotr Godycki">
							<a
								className="btn btn-outline btn-sm"
								href="https://github.com/piotrgodycki/aem-eds-studio/blob/main/LICENSE"
								target="_blank"
								rel="noreferrer"
							>
								Read it <Icon name="external" size={12} />
							</a>
						</Row>
					</Group>
				</>
			)}
		</SettingsShell>
	);
}
