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
import { CardDetails, CardTags, CI_TEXT } from "./BoardDetails.js";
import { cardName, waitsOn } from "./boardCard.js";
import { daysAgo, draftLine } from "./drafts.js";
import { timeLine } from "./duration.js";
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

/** Tiles in columns, or one row per card. Kept on this device. */
type View = "board" | "list";
const VIEW_KEY = "studio.boardView";
const VIEWS: Array<[view: View, label: string, icon: "board" | "menu"]> = [
	["board", "Board", "board"],
	["list", "List", "menu"],
];

function keptView(): View {
	try {
		return localStorage.getItem(VIEW_KEY) === "list" ? "list" : "board";
	} catch {
		return "board";
	}
}

function keepView(view: View) {
	try {
		localStorage.setItem(VIEW_KEY, view);
	} catch {
		// Storage closed (a private window): the view holds until the page reloads.
	}
}

/** The card's title opens its details. As a tile the whole card is the link (styles.css). */
function CardTitle({ card, to }: { card: BoardCard; to: Open }) {
	return (
		<a href={to(card)} className="board-title board-open">
			{card.title}
		</a>
	);
}

/** Jira's own status, unless the column's title already says it. */
const ownStatus = ({ status, column }: BoardCard) =>
	COLUMNS.some((c) => c.id === column && c.title.toLowerCase() === status?.toLowerCase())
		? undefined
		: status;

/** What a card is called, with Jira's mark on a Jira issue. */
function CardName({ card }: { card: BoardCard }) {
	return (
		<span className="mono small muted board-name">
			{card.kind === "jira" && <Icon name="jira" size={12} />} {cardName(card)}
		</span>
	);
}

/** The address of a card's details. */
type Open = (card: BoardCard) => string;

function CardView({ card, to }: { card: BoardCard; to: Open }) {
	const waits = waitsOn(card);
	const spent = timeLine(card.time);
	return (
		<li className={`board-card${card.column === "qa" && card.qaPassed ? " is-passed" : ""}`}>
			<div className="board-card-top">
				<CardName card={card} />
				{card.ci && <span className={`ci ci-${card.ci}`} title={CI_TEXT[card.ci]} />}
			</div>
			<CardTitle card={card} to={to} />
			<CardTags card={card} status={ownStatus(card)} />
			<div className="board-meta small muted">
				<span>
					<b>{card.author}</b> · {daysAgo(card.updatedAt)}
				</span>
				{waits && <span>{waits}</span>}
				{spent && <span className="mono board-time">{spent}</span>}
			</div>
		</li>
	);
}

/** A card as one row of the list, under its column's name. */
function CardRow({ card, to }: { card: BoardCard; to: Open }) {
	return (
		<li className="board-row">
			<CardName card={card} />
			<span className="board-row-main">
				<CardTitle card={card} to={to} />
				<CardTags card={card} status={ownStatus(card)} />
			</span>
			<span className="small muted board-row-waits">
				<span>{waitsOn(card)}</span>
				<span className="mono">{timeLine(card.time)}</span>
			</span>
			<span className="small muted board-row-by">
				<b>{card.author}</b> · {daysAgo(card.updatedAt)}
			</span>
			{card.ci ? <span className={`ci ci-${card.ci}`} title={CI_TEXT[card.ci]} /> : <span />}
		</li>
	);
}

function StudioRow({ card }: { card: StudioCard }) {
	return (
		<li className="board-row studio-card">
			<span className="mono small muted">Studio</span>
			<span className="board-row-main">
				{card.link ? (
					<a href={card.link} className="board-title">
						{card.title}
					</a>
				) : (
					<span className="board-title">{card.title}</span>
				)}
			</span>
			<span />
			<span className="small muted board-row-by">{card.meta}</span>
			{card.running ? <span className="spinner" title="Running" aria-hidden="true" /> : <span />}
		</li>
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
export function Board(props: { projectId: string; card?: string }) {
	const [data, setData] = useState<BoardData | null>(null);
	const [studio, setStudio] = useState<StudioCard[]>([]);
	const [error, setError] = useState<{ message: string; connect?: boolean } | null>(null);
	const [role, setRole] = useState<keyof typeof ROLES>("all");
	const [loading, setLoading] = useState(false);
	const [view, setView] = useState<View>(keptView);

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

	const to: Open = (card) => href.boardCard(props.projectId, card);
	if (props.card && (data || error)) {
		const open = data?.cards.find((c) => `${c.kind}-${c.number}` === props.card);
		const back = href.board(props.projectId);
		return open ? (
			<CardDetails
				card={open}
				columns={COLUMNS}
				accuracy={data?.accuracy ?? null}
				back={back}
				projectId={props.projectId}
				onChange={load}
			/>
		) : (
			<p className="board-note muted small">
				This card is no longer on the board. <a href={back}>Back to the Work board</a>
			</p>
		);
	}

	const shown = COLUMNS.filter((c) => ROLES[role].includes(c.id));
	const columns = shown.map((col) => ({
		col,
		cards: (data?.cards ?? []).filter((c) => c.column === col.id),
		own: studio.filter((c) => c.column === col.id),
	}));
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
				<fieldset className="seg">
					<legend className="sr-only">View</legend>
					{VIEWS.map(([v, label, icon]) => (
						<button
							key={v}
							type="button"
							aria-pressed={view === v}
							className={view === v ? "on" : ""}
							onClick={() => {
								setView(v);
								keepView(v);
							}}
						>
							<Icon name={icon} size={13} /> {label}
						</button>
					))}
				</fieldset>
				<span className="muted small">
					{data?.repo && (
						<>
							<Icon name="github" size={13} /> {data.repo}
						</>
					)}
					{data?.jira && (
						<>
							{data.repo && " · "}
							<Icon name="jira" size={13} /> {data.jira} in Jira
						</>
					)}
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
			{data?.problems?.map((p) => (
				<p key={p.from} className="board-note muted small">
					<Icon name={p.from} size={13} /> {p.message}
					{p.connect && " The token stays on this machine."}
				</p>
			))}
			{(data || error) && view === "board" && (
				<div
					className="board-cols"
					style={{
						gridTemplateColumns: `repeat(${shown.length}, minmax(140px, ${shown.length > 2 ? "1fr" : "340px"}))`,
					}}
				>
					{columns.map(({ col, cards, own }) => (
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
									<CardView key={`${c.kind}-${c.number}`} card={c} to={to} />
								))}
								{cards.length + own.length === 0 && (
									<li className="board-empty muted small">{col.empty}</li>
								)}
							</ul>
						</div>
					))}
				</div>
			)}
			{(data || error) && view === "list" && (
				<div className="board-list">
					{columns.map(({ col, cards, own }) => (
						<section key={col.id}>
							<div className="board-list-head">
								<span className="eyebrow">{col.title}</span>
								<span className="count">{cards.length + own.length}</span>
								<span className="muted small">{col.hint}</span>
							</div>
							<ul>
								{own.map((c) => (
									<StudioRow key={c.key} card={c} />
								))}
								{cards.map((c) => (
									<CardRow key={`${c.kind}-${c.number}`} card={c} to={to} />
								))}
								{cards.length + own.length === 0 && (
									<li className="board-row board-row-empty muted small">{col.empty}</li>
								)}
							</ul>
						</section>
					))}
				</div>
			)}
		</section>
	);
}
