import { useCallback, useEffect, useState } from "react";
import {
	api,
	type ChangeState,
	type FilesChange,
	type Job,
	type Project,
	type Ticket,
} from "./api.js";
import { diffByFile } from "./diff.js";
import { Icon } from "./Icon.js";
import { JobLog } from "./JobLog.js";
import { startedJob } from "./jobState.js";
import { TicketField, usesTickets } from "./TicketField.js";

/** Heard by every card in the chat. */
const CHANGED = "studio-files-change";
const tellCards = () => window.dispatchEvent(new Event(CHANGED));

/** Files past this many start folded, so a big change is first a list to pick from. */
const OPEN_FILES = 3;

/**
 * A change to any project files the chat's agent proposes. The yes has it made
 * on a copy; then the card shows the files with their diff, and Accept puts it
 * on a branch as a pull request. To change it further, the person writes in the
 * chat: the next change goes on from this one.
 */
export function FilesChangeCard(props: {
	project: Project;
	change: string;
	/** The talk moved on before it ran: shown greyed, with nothing to press. */
	past?: boolean;
	/** The answer it sits under, so the check runs it through the thread, which remembers it. */
	from?: { threadId: string; at: string };
	/** The run that makes it, once it was accepted. */
	jobId?: string;
}) {
	const { project, from } = props;
	const [started, setStarted] = useState<string>();
	const jobId = started ?? props.jobId;
	const [state, setState] = useState<ChangeState | null>(null);
	const [busy, setBusy] = useState<"" | "starting" | "accepting" | "discarding">("");
	const [error, setError] = useState("");
	const step = async (what: typeof busy, fn: () => Promise<void>) => {
		setBusy(what);
		setError("");
		try {
			await fn();
		} catch (e) {
			setError((e as Error).message);
		} finally {
			setBusy("");
		}
	};
	const read = useCallback(() => {
		if (jobId)
			api.change(project.id, jobId).then(setState, (e: Error) => {
				setError(e.message);
			});
	}, [project.id, jobId]);
	// Another round takes over from the card before it, so every card reads again when one starts or ends.
	useEffect(() => {
		window.addEventListener(CHANGED, read);
		return () => window.removeEventListener(CHANGED, read);
	}, [read]);
	useEffect(() => {
		if (jobId) tellCards();
	}, [jobId]);

	const running = jobId && (state?.state === "running" || state?.state === "failed");
	return (
		<div
			className={`action-bubble files-change${jobId ? " started" : ""}${props.past ? " past" : ""}`}
		>
			<div className="action-head">
				<span className="action-mark" aria-hidden="true">
					<Icon name="pencil" size={16} />
				</span>
				<span className="action-what">
					<strong>Change project files</strong>
					<span className="muted small files-request">“{props.change}”</span>
				</span>
				{!jobId && !props.past && from && (
					<button
						type="button"
						className="check-btn"
						aria-label="Yes, make the change"
						title="Yes, make the change on a copy, or just say yes"
						disabled={busy !== ""}
						onClick={() =>
							void step("starting", async () =>
								setStarted((await api.runProposal(project.id, from.threadId, from.at)).jobId),
							)
						}
					>
						<Icon name="check" size={16} />
					</button>
				)}
			</div>
			{running && <ChangeLog jobId={jobId} onEnd={tellCards} />}
			{state?.state === "open" && (
				<Review
					project={project}
					change={state.change}
					pulls={state.pulls}
					busy={busy}
					onAccept={(ticket) =>
						void step("accepting", async () =>
							setState(await api.acceptChange(project.id, jobId as string, ticket)),
						)
					}
					onDiscard={() =>
						void step("discarding", async () =>
							setState(await api.discardChange(project.id, jobId as string)),
						)
					}
				/>
			)}
			{state?.state === "accepted" && (
				<p className="small files-end">
					<Icon name="check" size={14} /> Accepted on <code>{state.branch}</code>{" "}
					{state.pull && (
						<a href={state.pull.url} target="_blank" rel="noreferrer">
							Pull request #{state.pull.number} ↗
						</a>
					)}
				</p>
			)}
			{state?.state === "continued" && (
				<p className="muted small files-end">
					Changed again further down, where the whole change is.
				</p>
			)}
			{state?.state === "discarded" && (
				<p className="muted small files-end">Discarded. The project stays as it was.</p>
			)}
			{error && <p className="error small">{error}</p>}
		</div>
	);
}

/** The run's log; its job object stays the same while the card re-renders. */
function ChangeLog(props: { jobId: string; onEnd: () => void }) {
	const [job] = useState<Job>(() => startedJob(props.jobId, "change"));
	return (
		<JobLog
			job={job}
			title="Working on a copy of the project"
			onEnd={props.onEnd}
			onGone={props.onEnd}
		/>
	);
}

function Review(props: {
	project: Project;
	change: FilesChange;
	/** Accepting opens a pull request: the project is on GitHub. */
	pulls: boolean;
	busy: string;
	onAccept: (ticket?: Ticket) => void;
	onDiscard: () => void;
}) {
	const { project, change, busy } = props;
	const tickets = usesTickets(project);
	const [ticket, setTicket] = useState<Ticket>({ type: "feature", number: "" });
	const lines = diffByFile(change.diff);
	return (
		<div className="content-diff">
			{change.note && <p className="small files-note">{change.note}</p>}
			{change.files.length === 0 && <p className="muted small">The agent changed no files.</p>}
			{change.files.map((f, i) => (
				<details key={f.path} className="file-diff" open={change.files.length <= OPEN_FILES}>
					<summary>
						<code>{f.path}</code>
						{f.status !== "changed" && <span className="muted small">{f.status}</span>}
						<span className="file-counts small mono">
							{f.added === null ? (
								<span className="muted">binary</span>
							) : (
								<>
									<span className="count-add">+{f.added}</span>{" "}
									<span className="count-del">−{f.removed}</span>
								</>
							)}
						</span>
					</summary>
					{lines[i]?.length ? (
						<pre>
							{lines[i].map((l, n) => (
								// biome-ignore lint/suspicious/noArrayIndexKey: a diff's lines repeat and never move
								<span key={n} className={`diff-${l.kind}`}>
									{l.text || " "}
								</span>
							))}
						</pre>
					) : (
						<p className="muted small">No text to show.</p>
					)}
				</details>
			))}
			{change.cut && (
				<p className="muted small">
					The change is too long to show whole. The pull request has all of it.
				</p>
			)}
			{change.skipped.length > 0 && (
				<p className="small files-warn">
					Left out, because an agent may not change them: {change.skipped.join(", ")}
				</p>
			)}
			{change.warnings.map((w) => (
				<p key={w} className="small files-warn">
					{w}
				</p>
			))}
			{tickets && project.ticketKey && change.files.length > 0 && (
				<div className="action-ticket">
					<span className="muted small">Which ticket is it for?</span>
					<TicketField ticketKey={project.ticketKey} value={ticket} onChange={setTicket} />
				</div>
			)}
			<p className="muted small">Want something different? Write it in the chat.</p>
			<div className="row">
				<button
					type="button"
					className="btn btn-ghost btn-sm"
					disabled={busy !== ""}
					onClick={props.onDiscard}
				>
					Discard
				</button>
				<button
					type="button"
					className="btn btn-accent btn-sm push-right"
					disabled={busy !== "" || !change.files.length || (tickets && !ticket.number)}
					onClick={() => props.onAccept(tickets ? ticket : undefined)}
				>
					<Icon name="check" size={14} />{" "}
					{busy === "accepting"
						? "Accepting…"
						: props.pulls
							? "Accept and open a pull request"
							: "Accept on a new branch"}
				</button>
			</div>
		</div>
	);
}
