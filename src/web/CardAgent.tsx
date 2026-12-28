import { useState } from "react";
import { agentOf } from "./Agents.js";
import { api, type BoardCard, type Job } from "./api.js";
import { Icon } from "./Icon.js";
import { href } from "./router.js";

const minutes = (since: string) => {
	const m = Math.round((Date.now() - new Date(since).getTime()) / 60_000);
	return m < 1 ? "just started" : `${m} min`;
};

/**
 * The agent on a card: who works on it, with Pause and Stop, or Resume on a
 * paused one. `explain` adds what each does, on the card's own screen.
 */
export function CardAgent(props: {
	projectId: string;
	card: BoardCard;
	job?: Job;
	onChange: () => void;
	explain?: boolean;
}) {
	const { projectId, card, job } = props;
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	if (card.column === "done") return null;
	const run = async (change: () => Promise<unknown>) => {
		setBusy(true);
		setError("");
		try {
			await change();
			props.onChange();
		} catch (e) {
			setError((e as Error).message);
		} finally {
			setBusy(false);
		}
	};
	const pause = (paused: boolean) => run(() => api.setCardPaused(projectId, card.number, paused));
	const hint = job
		? "Pause ends the run and Resume starts it again. Stop ends it for good."
		: card.paused
			? "Agents leave this card until it is resumed."
			: "Pause keeps agents off this card until it is resumed.";
	// A tile is narrow: two buttons show their icons only, the name stays for screen readers.
	const label = job && !props.explain ? "sr-only" : undefined;
	return (
		<section className="card-agent">
			{job && (
				<a href={href.agents(projectId, job.id)} className="card-agent-who small">
					<span className="spinner" aria-hidden="true" />
					{agentOf(job) ?? "Agent"} · {job.status === "queued" ? "queued" : minutes(job.startedAt)}
				</a>
			)}
			<div className="card-agent-do">
				<button
					type="button"
					className="btn btn-outline btn-sm"
					title={card.paused ? "Resume" : "Pause"}
					disabled={busy}
					onClick={() => pause(!card.paused)}
				>
					<Icon name={card.paused ? "play" : "pause"} size={13} />
					<span className={label}>{card.paused ? "Resume" : "Pause"}</span>
				</button>
				{job && (
					<button
						type="button"
						className="btn btn-outline btn-sm"
						title="Stop"
						disabled={busy}
						onClick={() => run(() => api.stopCard(projectId, card))}
					>
						<Icon name="stop" size={13} />
						<span className={label}>Stop</span>
					</button>
				)}
			</div>
			{props.explain && <p className="muted small">{hint}</p>}
			{error && <p className="error small">{error}</p>}
		</section>
	);
}
