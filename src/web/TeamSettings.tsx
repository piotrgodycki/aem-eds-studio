import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import {
	api,
	type ImportPreview,
	type Project,
	type SharedField,
	type TeamSettings as Team,
} from "./api.js";
import { confirmAction } from "./Confirm.js";
import { Icon } from "./Icon.js";
import { Group, PaneHead, Row, State } from "./SettingsShell.js";
import { changeInWords, inWords, labels, SHARED } from "./sharedSettings.js";

/**
 * How the project stands against the team's settings, read again when the project
 * changes. `onProject` gets the project when the team's settings were copied into it.
 */
export function useTeamSettings(project: Project | null, onProject: (p: Project) => void) {
	const [team, setTeam] = useState<Team | null>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const heard = useRef(onProject);
	heard.current = onProject;
	/** The project as last asked about, so an answer that brings the same one isn't a change. */
	const seen = useRef("");
	/** Only the latest answer counts: one asked before a save would bring the old settings back. */
	const turn = useRef(0);
	/** A share or a revert answers with the project as it is then, so nothing is asked beside it. */
	const running = useRef(false);
	const ask = useCallback(async (question: Promise<Team>) => {
		const mine = ++turn.current;
		const next = await question;
		if (mine !== turn.current) return;
		setTeam(next);
		setError("");
		const text = JSON.stringify(next.project);
		if (text !== seen.current) heard.current(next.project);
		seen.current = text;
	}, []);
	const now = project ? JSON.stringify(project) : "";
	const id = project?.id;
	useEffect(() => {
		if (!id || now === seen.current) return;
		seen.current = now;
		if (running.current) return;
		// Without an answer the project works on with what is here, and Share says why.
		ask(api.teamSettings(id)).catch((e: Error) => setError(e.message));
	}, [id, now, ask]);

	const run = async (question: (id: string) => Promise<Team>) => {
		if (!id) return;
		setBusy(true);
		setError("");
		running.current = true;
		try {
			await ask(question(id));
		} catch (e) {
			// The state first: its answer clears the error, and this one is still to be read.
			await ask(api.teamSettings(id)).catch(() => {});
			setError((e as Error).message);
		} finally {
			running.current = false;
			setBusy(false);
		}
	};
	return {
		team,
		busy,
		error,
		share: (fields: SharedField[]) => run((p) => api.shareSettings(p, fields)),
		revert: () => run(api.revertSettings),
	};
}
export type TeamState = ReturnType<typeof useTeamSettings>;

/** The team reads the file, so a change to one of its settings goes by pull request. */
export const goesByPull = (team: Team | null): boolean =>
	!!team && team.canShare && team.onMain && !team.error;

/** What the button that brings a change to the team says. */
export const pullLabel = (team: Team | null): string =>
	team?.pull ? `Update #${team.pull.number}` : "Open pull request";

const PullLink = ({ pull }: { pull: { number: number; url: string } }) => (
	<a className="btn btn-outline btn-sm" href={pull.url} target="_blank" rel="noreferrer">
		Open #{pull.number} ↗
	</a>
);

/** Next to a setting that saves by itself: the team doesn't have the change yet, and the way to share it. */
export function TeamNote(props: { state: TeamState; field: SharedField }) {
	const { team, busy, error, share } = props.state;
	if (!team || !goesByPull(team) || !team.changed.includes(props.field)) return null;
	const waits = !team.toShare.includes(props.field);
	return (
		<div className="team-bar team-note">
			<span className="small">
				{waits
					? "The team gets this once the pull request is merged."
					: "Only on this computer. The team still has theirs."}
			</span>
			{waits && team.pull ? (
				<PullLink pull={team.pull} />
			) : (
				<button
					type="button"
					className="btn btn-outline btn-sm"
					disabled={busy}
					onClick={() => void share([props.field])}
				>
					{busy ? "Opening…" : pullLabel(team)}
				</button>
			)}
			{error && <span className="error small">{error}</span>}
		</div>
	);
}

/** The file in the repository: whether it is there, what differs here, and the way to change it. */
function FileRows(props: { state: TeamState }) {
	const { busy, share, revert } = props.state;
	const team = props.state.team as Team;
	const [shown, setShown] = useState(false);
	const back = async () => {
		const ok = await confirmAction({
			title: "Back to the team's settings?",
			item: labels(team.toRevert),
			detail: team.pull
				? `What you changed here is dropped. If it is in pull request #${team.pull.number}, close that on GitHub too.`
				: "What you changed here is dropped.",
			action: "Use the team's",
			icon: "undo",
		});
		if (ok) await revert();
	};
	const view = (
		<button
			type="button"
			className="btn btn-ghost btn-sm"
			aria-expanded={shown}
			onClick={() => setShown(!shown)}
		>
			<Icon name="eye" size={14} /> {shown ? "Hide file" : "View file"}
		</button>
	);
	const open = (
		<button
			type="button"
			className="btn btn-accent btn-sm"
			disabled={busy}
			onClick={() => void share(team.toShare)}
		>
			{busy ? "Opening…" : pullLabel(team)}
		</button>
	);
	const first = !team.onMain && !team.pull;
	const waiting = team.toShare.length === 0 && !!team.pull;
	return (
		<>
			{first ? (
				<Row
					label="Keep these settings in the repository"
					hint={
						<span>
							Adds <code>.studio.json</code>. Everyone who opens the project then gets them.
						</span>
					}
				>
					{view}
					{open}
				</Row>
			) : (
				<Row
					label=".studio.json"
					hint={
						team.onMain
							? "Read from the main branch. Changes go by pull request."
							: "The team gets the settings once the pull request is merged."
					}
				>
					{view}
					{team.pull ? <PullLink pull={team.pull} /> : <State ok>On main</State>}
				</Row>
			)}
			{shown && (
				<pre className="team-file mono">
					{JSON.stringify({ version: 1, ...team.shared }, null, 2)}
				</pre>
			)}
			{!first && (team.changed.length > 0 || team.toShare.length > 0) && (
				<Row
					label={waiting ? "Waiting for the merge" : "Changed here"}
					hint={labels(waiting ? team.changed : team.toShare)}
				>
					{team.toRevert.length > 0 && (
						<button
							type="button"
							className="btn btn-ghost btn-sm"
							disabled={busy}
							onClick={() => void back()}
						>
							Back to the team's
						</button>
					)}
					{!waiting && open}
				</Row>
			)}
		</>
	);
}

/** Project settings, Share: the team's settings in the repository, and the same settings as a file. */
export function SharePane(props: {
	state: TeamState;
	onExport: () => void;
	onImport: (file: File) => void;
	/** Unsaved changes are finished first, so an import never mixes with them. */
	canImport: boolean;
}) {
	const { team, error } = props.state;
	const input = useRef<HTMLInputElement>(null);
	const problem = error || team?.error;
	return (
		<>
			<PaneHead title="Share" lead="One setup for the whole team." />
			<Group title="In the repository">
				{!team && !error && <Row label="Reading the repository…" />}
				{team && !team.error && team.canShare && <FileRows state={props.state} />}
				{team && !team.canShare && (
					<Row
						label="No GitHub repository"
						hint="The studio keeps the settings in a repository on GitHub. Share them as a file instead."
					/>
				)}
				{problem && (
					<Row label="Something is in the way" hint={<span className="error">{problem}</span>} />
				)}
				{team?.warning && <Row label="The pull request is open" hint={team.warning} />}
			</Group>
			<Group title="As a file">
				<Row label="Export or import" hint="The same settings, to send to someone.">
					<button type="button" className="btn btn-outline btn-sm" onClick={props.onExport}>
						<Icon name="download" size={14} /> Export
					</button>
					<button
						type="button"
						className="btn btn-outline btn-sm"
						disabled={!props.canImport}
						title={props.canImport ? undefined : "Save or discard your changes first"}
						onClick={() => input.current?.click()}
					>
						Import
					</button>
					<input
						ref={input}
						type="file"
						accept="application/json,.json"
						className="sr-only"
						aria-label="Settings file"
						tabIndex={-1}
						onChange={(e) => {
							const file = e.target.files?.[0];
							e.target.value = "";
							if (file) props.onImport(file);
						}}
					/>
				</Row>
			</Group>
			{team && (
				<Group title="What the team shares">
					<ul className="team-list">
						{SHARED.map((s) => (
							<li key={s.field}>
								<Icon name={s.icon} size={15} />
								<strong>{s.label}</strong>
								<span className="muted">{inWords(team.shared, s.field)}</span>
							</li>
						))}
					</ul>
				</Group>
			)}
			<Group title="Stays on this computer">
				<Row
					label="Tokens, keys and your Jira email"
					hint="Never in the repository or in a file. So do linked folders and the project's name in the studio."
				/>
			</Group>
		</>
	);
}

/** What a chosen file would change, before anything is saved. */
export function ImportPane(props: { fileName: string; preview: ImportPreview }) {
	const { now, next, changes } = props.preview;
	return (
		<>
			<PaneHead
				title="Import settings"
				lead={
					changes.length
						? `What ${props.fileName} changes. Nothing is saved yet.`
						: `${props.fileName} has the same settings as this project.`
				}
			/>
			{changes.length > 0 && (
				<Group title={changes.length === 1 ? "1 change" : `${changes.length} changes`}>
					<div className="team-diff">
						<span className="muted small">Setting</span>
						<span className="muted small">Now</span>
						<span className="muted small">From the file</span>
						{SHARED.filter((s) => changes.includes(s.field)).map((s) => {
							const { before, after } = changeInWords(now, next, s.field);
							return (
								<Fragment key={s.field}>
									<strong>{s.label}</strong>
									<span className="muted">{before}</span>
									<span>{after}</span>
								</Fragment>
							);
						})}
					</div>
				</Group>
			)}
			<p className="muted small">A setting the file doesn't have stays as it is.</p>
		</>
	);
}
