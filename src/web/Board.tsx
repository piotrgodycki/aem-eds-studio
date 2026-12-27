import { useCallback, useEffect, useState } from "react";
import { agentOf, isLive, jobTitle } from "./Agents.js";
import {
	api,
	type BoardCard,
	type BoardColumn,
	type BoardData,
	type Draft,
	type Job,
} from "./api.js";
import { waitsOn } from "./boardCard.js";
import { daysAgo, draftLine } from "./drafts.js";
import { Icon } from "./Icon.js";
import { href } from "./router.js";

const COLUMNS: Array<{ id: BoardColumn; title: string; hint: string; empty: string }> = [
	{
		id: "prepared",
		title: "To do",
		hint: "Open issues, no pull request yet",
		empty: "No open issues",
	},
	{
		id: "progress",
		title: "In progress",
		hint: "Draft pull requests and studio work",
		empty: "Nothing in progress",
	},
	{
		id: "review",
		title: "Code review",
		hint: "Waiting for a developer",
		empty: "Nothing to review",
	},
	{ id: "qa", title: "QA", hint: "Waiting for a test", empty: "Nothing to test" },
	{
		id: "release",
		title: "To release",
		hint: "Waiting to go live",
		empty: "Nothing to release",
	},
	{
		id: "done",
		title: "Done",
		hint: "Finished in the last 14 days",
		empty: "Nothing finished yet",
	},
];

const CI_TEXT = { success: "Checks passed", failure: "Checks failed", pending: "Checks running" };

const ROLE_NAMES: Array<[role: keyof typeof ROLES, label: string]> = [
	["all", "Everyone"],
	["developer", "DEV"],
	["qa", "QA"],
	["devops", "DevOps"],
	["manager", "Manager"],
];

/** Which columns each role cares about. */
const ROLES: Record<string, BoardColumn[]> = {
	all: ["prepared", "progress", "review", "qa", "release", "done"],
	developer: ["prepared", "progress", "review"],
	qa: ["qa"],
	devops: ["release", "done"],
	manager: ["prepared", "done"],
};

function CardView({
	card,
	projectId,
	onChange,
}: {
	card: BoardCard;
	projectId: string;
	onChange: () => void;
}) {
	const needsShot = card.column === "qa" && !card.screenshot;
	const waits = waitsOn(card);
	return (
		<li className={`board-card${card.column === "qa" && card.qaPassed ? " is-passed" : ""}`}>
			{card.column === "qa" && card.screenshot && (
				<a href={card.url} target="_blank" rel="noreferrer" className="board-shot">
					<img src={card.screenshot} alt={`Screenshot for #${card.number}`} loading="lazy" />
				</a>
			)}
			<div className="board-card-top">
				<span className="mono small muted">
					{card.kind === "pr" ? "PR" : "Issue"} #{card.number}
				</span>
				{card.ci && <span className={`ci ci-${card.ci}`} title={CI_TEXT[card.ci]} />}
			</div>
			<a href={card.url} target="_blank" rel="noreferrer" className="board-title">
				{card.title}
			</a>
			<div className="board-tags">
				{card.changesRequested && <span className="tag warn">changes requested</span>}
				{card.ci === "failure" && <span className="tag warn">checks failed</span>}
				{card.qaPassed && <span className="tag ok">QA passed</span>}
				{needsShot && <span className="tag warn">needs a screenshot</span>}
				{card.labels
					.filter((l) => !["qa", "qa-passed"].includes(l.name.toLowerCase()))
					.slice(0, 3)
					.map((l) => (
						<span key={l.name} className="tag" style={{ borderColor: `#${l.color}` }}>
							{l.name}
						</span>
					))}
			</div>
			<div className="board-meta small muted">
				<span>
					<b>{card.author}</b> · {daysAgo(card.updatedAt)}
				</span>
				{waits && <span>{waits}</span>}
			</div>
			{card.publishPath && (
				<PublishRequest
					projectId={projectId}
					path={card.publishPath}
					issue={card.number}
					onDone={onChange}
				/>
			)}
			{card.preview && card.column !== "done" && (
				<a href={card.preview} target="_blank" rel="noreferrer" className="board-preview small">
					<Icon name="external" size={12} /> Preview
				</a>
			)}
		</li>
	);
}

/**
 * A content author's publish request: a developer publishes the page with
 * their own AEM role, and the issue is closed with the live link.
 */
function PublishRequest(props: {
	projectId: string;
	path: string;
	issue: number;
	onDone: () => void;
}) {
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	return (
		<div className="board-publish">
			<button
				type="button"
				className="btn btn-accent btn-sm"
				disabled={busy}
				onClick={async () => {
					setBusy(true);
					setError("");
					try {
						const { warning } = await api.publishContent(props.projectId, props.path, props.issue);
						if (warning) setError(warning);
						props.onDone();
					} catch (e) {
						setError((e as Error).message);
					} finally {
						setBusy(false);
					}
				}}
			>
				{busy ? "Publishing…" : "Publish page"}
			</button>
			{error && <p className="error small">{error}</p>}
		</div>
	);
}

/** Work in the studio itself, before any pull request: a running job or an open draft. */
interface StudioCard {
	key: string;
	column: BoardColumn;
	title: string;
	meta: string;
	link?: string;
	running?: boolean;
}

const minutes = (since: string) => {
	const m = Math.round((Date.now() - new Date(since).getTime()) / 60_000);
	return m < 1 ? "just started" : `${m} min`;
};

/** The jobs that build or change a block. */
const BLOCK_WORK = new Set(["new draft", "change"]);

function studioCards(projectId: string, jobs: Job[], drafts: Draft[]): StudioCard[] {
	const busy = jobs.filter((j) => j.block && BLOCK_WORK.has(j.kind) && isLive(j));
	const working = busy.map((j) => ({
		key: `job-${j.id}`,
		column: "progress" as const,
		title: jobTitle(j),
		meta: [agentOf(j), j.status === "queued" ? "queued" : minutes(j.startedAt)]
			.filter(Boolean)
			.join(" · "),
		link: href.agents(projectId, j.id),
		running: true,
	}));
	const waiting = drafts
		.filter((d) => d.status === "open" && !busy.some((j) => j.block === d.name))
		.map((d) => ({
			key: `draft-${d.name}`,
			// A draft isn't a pull request yet: it is still in progress until it's accepted.
			column: "progress" as const,
			title: `Draft ${d.name}`,
			meta: `${draftLine(d)} · in review`,
			link: href.draft(projectId, d.name),
		}));
	return [...working, ...waiting];
}

function StudioCardView({ card }: { card: StudioCard }) {
	return (
		<li className="board-card studio-card">
			<div className="board-card-top">
				<span className="mono small muted">Studio</span>
				{card.running && <span className="spinner" title="Running" aria-hidden="true" />}
			</div>
			{card.link ? (
				<a href={card.link} className="board-title">
					{card.title}
				</a>
			) : (
				<span className="board-title">{card.title}</span>
			)}
			<div className="board-meta small muted">{card.meta}</div>
		</li>
	);
}

/** The project's work, by who acts next: GitHub's pull requests and issues, and the studio's own. */
export function Board(props: { projectId: string }) {
	const [data, setData] = useState<BoardData | null>(null);
	const [studio, setStudio] = useState<StudioCard[]>([]);
	const [error, setError] = useState<{ message: string; connect?: boolean } | null>(null);
	const [role, setRole] = useState<keyof typeof ROLES>("all");
	const [loading, setLoading] = useState(false);

	const load = useCallback(async () => {
		setLoading(true);
		setError(null);
		try {
			setData(await api.board(props.projectId));
		} catch (e) {
			const err = e as Error & { connect?: boolean };
			setError({ message: err.message, connect: err.connect });
		} finally {
			setLoading(false);
		}
	}, [props.projectId]);
	useEffect(() => {
		void load();
	}, [load]);
	// The studio's work changes by the minute: read it again while something runs.
	const running = studio.some((c) => c.running);
	useEffect(() => {
		const read = () =>
			Promise.all([api.jobs(props.projectId), api.drafts(props.projectId)]).then(
				([jobs, drafts]) => setStudio(studioCards(props.projectId, jobs, drafts)),
				() => {},
			);
		void read();
		if (!running) return;
		const t = setInterval(read, 3000);
		return () => clearInterval(t);
	}, [props.projectId, running]);

	const shown = COLUMNS.filter((c) => ROLES[role].includes(c.id));
	return (
		<section className="board">
			<div className="board-bar">
				<fieldset className="seg">
					<legend className="sr-only">Role</legend>
					{ROLE_NAMES.map(([r, label]) => (
						<button
							key={r}
							type="button"
							aria-pressed={role === r}
							className={role === r ? "on" : ""}
							onClick={() => setRole(r)}
						>
							{label}
						</button>
					))}
				</fieldset>
				<span className="muted small">
					{data ? (
						<>
							<Icon name="github" size={13} /> {data.repo}
						</>
					) : null}
				</span>
				<button
					type="button"
					className="btn btn-outline btn-sm push-right"
					onClick={load}
					disabled={loading}
				>
					{loading ? "Loading…" : "Refresh"}
				</button>
			</div>
			{error && (
				<p className="board-note muted small">
					<Icon name="github" size={13} /> {error.message}{" "}
					{error.connect
						? "The token stays on this machine."
						: "Showing the work in the studio only."}
				</p>
			)}
			{(data || error) && (
				<div
					className="board-cols"
					style={{
						gridTemplateColumns: `repeat(${shown.length}, minmax(140px, ${shown.length > 2 ? "1fr" : "340px"}))`,
					}}
				>
					{shown.map((col) => {
						const cards = (data?.cards ?? []).filter((c) => c.column === col.id);
						const own = studio.filter((c) => c.column === col.id);
						return (
							<div key={col.id} className={`board-col col-${col.id}`}>
								<div className="board-col-head">
									<span className="eyebrow">{col.title}</span>
									<span className="count">{cards.length + own.length}</span>
								</div>
								<p className="muted small">{col.hint}</p>
								<ul>
									{own.map((c) => (
										<StudioCardView key={c.key} card={c} />
									))}
									{cards.map((c) => (
										<CardView
											key={`${c.kind}-${c.number}`}
											card={c}
											projectId={props.projectId}
											onChange={load}
										/>
									))}
									{cards.length + own.length === 0 && (
										<li className="board-empty muted small">{col.empty}</li>
									)}
									{col.id === "release" && cards.length > 0 && (
										<li>
											<a
												href={href.releases(props.projectId)}
												className="btn btn-accent btn-sm board-release"
											>
												<Icon name="rocket" size={14} /> Open Releases
											</a>
										</li>
									)}
								</ul>
							</div>
						);
					})}
				</div>
			)}
		</section>
	);
}
