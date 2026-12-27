import { type FormEvent, useState } from "react";
import { api, type BoardCard, type BoardColumn, type BoardData, type CardTime } from "./api.js";
import { daysAgo } from "./drafts.js";
import { formatDuration, loggedMinutes, parseDuration, progress } from "./duration.js";
import { Icon } from "./Icon.js";

/**
 * What the team sets on a card: its status, an estimate and the time it took.
 * Each change is written to GitHub at once (a label, or the studio's comment),
 * then the board is read again, so the card shows what GitHub holds.
 */
export function CardWork(props: {
	projectId: string;
	card: BoardCard;
	columns: Array<{ id: BoardColumn; title: string }>;
	accuracy: BoardData["accuracy"];
	onChange: () => void;
}) {
	const { projectId, card, onChange } = props;
	const [busy, setBusy] = useState<"status" | "time" | "estimate" | "suggest" | null>(null);
	const [error, setError] = useState("");
	// What the last change answered, shown until the board has been read again.
	const [saved, setSaved] = useState<CardTime | null>(null);
	const time = saved ?? card.time;

	const run = async (what: NonNullable<typeof busy>, change: () => Promise<CardTime | unknown>) => {
		setBusy(what);
		setError("");
		try {
			const answer = await change();
			if (what !== "status") setSaved(answer as CardTime);
			onChange();
			return true;
		} catch (e) {
			setError((e as Error).message);
			return false;
		} finally {
			setBusy(null);
		}
	};

	const done = card.column === "done";
	return (
		<>
			<Status
				card={card}
				columns={props.columns}
				disabled={busy !== null}
				onPick={(status) => run("status", () => api.setCardStatus(projectId, card, status))}
			/>
			<section className="card-time">
				<div className="card-time-head">
					<span className="muted small">Time</span>
					<b>
						{formatDuration(loggedMinutes(time))}
						{time.estimate !== null && ` of ${formatDuration(time.estimate)}`}
					</b>
				</div>
				<Bar time={time} />
				<Estimate
					time={time}
					accuracy={props.accuracy}
					busy={busy}
					readOnly={done}
					onSet={(minutes) =>
						run("estimate", () => api.setCardEstimate(projectId, card.number, minutes))
					}
					onSuggest={() => run("suggest", () => api.suggestCardEstimate(projectId, card.number))}
				/>
				{time.entries.length > 0 && (
					<ul className="card-log">
						{time.entries.map((e, i) => (
							<li key={`${e.at}-${e.by}`}>
								<b>{e.by}</b>
								<span className="muted small">
									{daysAgo(e.at)}
									{e.note && ` · ${e.note}`}
								</span>
								<span className="mono">{formatDuration(e.minutes)}</span>
								<button
									type="button"
									className="btn btn-ghost btn-sm"
									title="Remove this entry"
									aria-label={`Remove ${formatDuration(e.minutes)} by ${e.by}`}
									disabled={busy !== null}
									onClick={() => run("time", () => api.removeCardTime(projectId, card.number, i))}
								>
									<Icon name="close" size={12} />
								</button>
							</li>
						))}
					</ul>
				)}
				<LogTime
					busy={busy === "time"}
					onLog={(minutes, note) =>
						run("time", () => api.logCardTime(projectId, card.number, minutes, note))
					}
				/>
				{error && <p className="error small">{error}</p>}
			</section>
		</>
	);
}

/** The card's column as a list. Done is GitHub's own: an issue is closed, a pull request merged. */
function Status(props: {
	card: BoardCard;
	columns: Array<{ id: BoardColumn; title: string }>;
	disabled: boolean;
	onPick: (status: BoardColumn | null) => void;
}) {
	const { card } = props;
	const title = (id: BoardColumn) => props.columns.find((c) => c.id === id)?.title ?? id;
	if (card.column === "done")
		return (
			<div className="card-status">
				<span className="muted small">Status</span>
				<span>{title("done")}</span>
			</div>
		);
	return (
		<label className="card-status">
			<span className="muted small">Status</span>
			<select
				value={card.column}
				disabled={props.disabled}
				onChange={(e) => props.onPick(e.target.value as BoardColumn)}
			>
				{props.columns
					.filter((c) => c.id !== "done" || card.kind === "issue")
					.map((c) => (
						<option key={c.id} value={c.id}>
							{c.id === "done" ? `${c.title} (closes the issue)` : c.title}
						</option>
					))}
			</select>
			<span className="muted small">
				{card.manual ? (
					<>
						Set by hand.{" "}
						<button
							type="button"
							className="link-btn"
							disabled={props.disabled}
							onClick={() => props.onPick(null)}
						>
							Back to automatic
						</button>
					</>
				) : (
					"Sorted by the board. Pick a column to move it by hand."
				)}
			</span>
		</label>
	);
}

function Bar({ time }: { time: CardTime }) {
	const p = progress(time);
	if (!p) return null;
	return (
		<div
			className={`usage-bar${p.over ? " bad" : ""}`}
			role="progressbar"
			aria-valuenow={p.percent}
			aria-valuemin={0}
			aria-valuemax={100}
			aria-label="Logged time against the estimate"
		>
			<span style={{ width: `${p.percent}%` }} />
		</div>
	);
}

/** The estimate: typed, or taken from the range the agent suggests. */
function Estimate(props: {
	time: CardTime;
	accuracy: BoardData["accuracy"];
	busy: string | null;
	readOnly: boolean;
	onSet: (minutes: number | null) => Promise<boolean>;
	onSuggest: () => void;
}) {
	const { time } = props;
	const [text, setText] = useState("");
	const typed = parseDuration(text);
	const submit = async (e: FormEvent) => {
		e.preventDefault();
		if (typed && (await props.onSet(typed))) setText("");
	};
	const s = time.suggested;
	return (
		<div className="card-estimate">
			{!props.readOnly && (
				<form onSubmit={submit} className="card-form">
					<input
						value={text}
						onChange={(e) => setText(e.target.value)}
						placeholder={time.estimate === null ? "Estimate, e.g. 6h" : "New estimate"}
						aria-label="Estimate"
					/>
					<button
						type="submit"
						className="btn btn-outline btn-sm"
						disabled={!typed || props.busy !== null}
					>
						Set
					</button>
					<button
						type="button"
						className="btn btn-outline btn-sm"
						disabled={props.busy !== null}
						onClick={props.onSuggest}
					>
						<Icon name="sparkle" size={14} /> {props.busy === "suggest" ? "Reading…" : "Suggest"}
					</button>
				</form>
			)}
			{props.busy === "suggest" && (
				<p className="muted small">The agent reads the card and the code. This takes a minute.</p>
			)}
			{s && (
				<div className="card-suggested">
					<span className="small">
						<Icon name="sparkle" size={12} /> The agent suggests{" "}
						<b>
							{formatDuration(s.low)} to {formatDuration(s.high)}
						</b>
					</span>
					{s.why && <span className="muted small">{s.why}</span>}
					{!props.readOnly && (
						<span className="card-suggested-use">
							{[s.low, Math.round((s.low + s.high) / 2 / 15) * 15, s.high]
								.filter((m, i, all) => all.indexOf(m) === i)
								.map((m) => (
									<button
										key={m}
										type="button"
										className="btn btn-outline btn-sm"
										disabled={props.busy !== null || time.estimate === m}
										onClick={() => props.onSet(m)}
									>
										Use {formatDuration(m)}
									</button>
								))}
						</span>
					)}
				</div>
			)}
			{props.accuracy && (
				<p className="muted small">
					Finished cards took {props.accuracy.ratio}× their estimate ({props.accuracy.count}{" "}
					{props.accuracy.count === 1 ? "card" : "cards"}). The agent's suggestion counts that in.
				</p>
			)}
		</div>
	);
}

function LogTime(props: {
	busy: boolean;
	onLog: (minutes: number, note: string) => Promise<boolean>;
}) {
	const [text, setText] = useState("");
	const [note, setNote] = useState("");
	const typed = parseDuration(text);
	const submit = async (e: FormEvent) => {
		e.preventDefault();
		if (!typed || !(await props.onLog(typed, note))) return;
		setText("");
		setNote("");
	};
	return (
		<form onSubmit={submit} className="card-form card-log-form">
			<input
				value={text}
				onChange={(e) => setText(e.target.value)}
				placeholder="1h 30m"
				aria-label="Time spent"
			/>
			<input
				value={note}
				onChange={(e) => setNote(e.target.value)}
				placeholder="What on (optional)"
				aria-label="Note"
				maxLength={200}
			/>
			<button type="submit" className="btn btn-accent btn-sm" disabled={!typed || props.busy}>
				<Icon name="plus" size={14} /> {props.busy ? "Saving…" : "Log time"}
			</button>
		</form>
	);
}
