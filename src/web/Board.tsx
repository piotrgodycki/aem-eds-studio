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
import {
	agentsOn,
	canMove,
	cardName,
	isMovable,
	personOn,
	tileTitle,
	waitsOn,
} from "./boardCard.js";
import { CardAgent } from "./CardAgent.js";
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

/** A tile's tooltip: what the tile cuts or leaves out. The title's link covers the tile, so it is there. */
const about = (card: BoardCard) =>
	[
		card.title,
		[waitsOn(card), card.author, daysAgo(card.updatedAt)].filter(Boolean).join(" · "),
	].join("\n");

/** The card's title opens its details. As a tile the whole card is the link, and a long title is cut (styles.css). */
function CardTitle({ card, to, tile }: { card: BoardCard; to: Open; tile?: boolean }) {
	return (
		<a
			href={to(card)}
			className="board-title board-open"
			title={tile ? about(card) : undefined}
			draggable={false}
		>
			{tile ? tileTitle(card.title) : card.title}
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

function CardView(props: {
	card: BoardCard;
	to: Open;
	projectId: string;
	job?: Job;
	dragged: boolean;
	onDrag: (card: BoardCard | null) => void;
	onChange: () => void;
}) {
	const { card, to } = props;
	const spent = timeLine(card.time);
	return (
		<li
			className={`board-card${card.column === "qa" && card.qaPassed ? " is-passed" : ""}${props.dragged ? " is-dragged" : ""}`}
			draggable={isMovable(card)}
			onDragStart={(e) => {
				e.dataTransfer.effectAllowed = "move";
				// Firefox starts a drag only when it carries something.
				e.dataTransfer.setData("text/plain", card.url);
				props.onDrag(card);
			}}
			onDragEnd={() => props.onDrag(null)}
		>
			<div className="board-card-top">
				<CardName card={card} />
				{card.ci && <span className={`ci ci-${card.ci}`} title={CI_TEXT[card.ci]} />}
			</div>
			<CardTitle card={card} to={to} tile />
			<CardTags card={card} status={ownStatus(card)} />
			<div className="board-meta small muted">
				<b>{personOn(card)}</b>
				{spent && <span className="mono board-time">{spent}</span>}
			</div>
			{(props.job || card.paused) && (
				<CardAgent
					projectId={props.projectId}
					card={card}
					job={props.job}
					onChange={props.onChange}
				/>
			)}
		</li>
	);
}

/** A card as one row of the list, under its column's name. */
function CardRow({ card, to, job }: { card: BoardCard; to: Open; job?: Job }) {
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
			{job ? (
				<span className="spinner" title="An agent works on it" />
			) : card.ci ? (
				<span className={`ci ci-${card.ci}`} title={CI_TEXT[card.ci]} />
			) : (
				<span />
			)}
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
	/** The GitHub cards it works on: with one of them on the board, that card shows the run. */
	cards?: number[];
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
		cards: j.cards,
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
				<a href={card.link} className="board-title" title={card.title}>
					{card.title}
				</a>
			) : (
				<span className="board-title" title={card.title}>
					{card.title}
				</span>
			)}
			<div className="board-meta small muted">{card.meta}</div>
		</li>
	);
}

/** The project's work, by who acts next: GitHub's pull requests and issues, and the studio's own. */
export function Board(props: { projectId: string; card?: string }) {
	const [data, setData] = useState<BoardData | null>(null);
	const [studio, setStudio] = useState<StudioCard[]>([]);
	const [jobs, setJobs] = useState<Job[]>([]);
	const [dragged, setDragged] = useState<BoardCard | null>(null);
	const [over, setOver] = useState<BoardColumn | null>(null);
	const [moveError, setMoveError] = useState("");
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
	const running = jobs.length > 0;
	const readStudio = useCallback(
		() =>
			Promise.all([api.jobs(props.projectId), api.drafts(props.projectId)]).then(
				([jobs, drafts]) => {
					setJobs(jobs.filter(isLive));
					setStudio(studioCards(props.projectId, jobs, drafts));
				},
				() => {},
			),
		[props.projectId],
	);
	useEffect(() => {
		void readStudio();
		if (!running) return;
		const t = setInterval(readStudio, 3000);
		return () => clearInterval(t);
	}, [readStudio, running]);
	const reload = () => {
		void load();
		void readStudio();
	};

	/** Same as Status on the card: the column shows at once, then the board says what GitHub holds. */
	const move = async (card: BoardCard, column: BoardColumn) => {
		setMoveError("");
		setData(
			(d) =>
				d && { ...d, cards: d.cards.map((c) => (c === card ? { ...c, column, manual: true } : c)) },
		);
		try {
			await api.setCardStatus(props.projectId, card, column);
		} catch (e) {
			setMoveError(`${cardName(card)} wasn't moved: ${(e as Error).message}`);
		}
		await load();
	};

	const { cards: all, jobOf } = agentsOn(data?.cards ?? [], jobs);
	const to: Open = (card) => href.boardCard(props.projectId, card);
	if (props.card && (data || error)) {
		const open = all.find((c) => `${c.kind}-${c.number}` === props.card);
		const back = href.board(props.projectId);
		return open ? (
			<CardDetails
				card={open}
				columns={COLUMNS}
				accuracy={data?.accuracy ?? null}
				back={back}
				projectId={props.projectId}
				job={jobOf(open)}
				onChange={reload}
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
		cards: all.filter((c) => c.column === col.id),
		own: studio.filter(
			(c) =>
				c.column === col.id &&
				!all.some((card) => card.kind !== "jira" && c.cards?.includes(card.number)),
		),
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
			{moveError && <p className="error small">{moveError}</p>}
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
						// biome-ignore lint/a11y/noStaticElementInteractions: dragging is the mouse's way; Status on the card does the same from the keyboard.
						<div
							key={col.id}
							className={`board-col col-${col.id}${dragged ? (canMove(dragged, col.id) ? " can-drop" : " no-drop") : ""}${over === col.id ? " is-over" : ""}`}
							onDragOver={(e) => {
								if (!dragged || !canMove(dragged, col.id)) return;
								e.preventDefault();
								setOver(col.id);
							}}
							onDragLeave={(e) => {
								if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null);
							}}
							onDrop={(e) => {
								e.preventDefault();
								setOver(null);
								// The dropped tile moves to another column, so its own dragend never comes.
								setDragged(null);
								if (dragged && canMove(dragged, col.id)) void move(dragged, col.id);
							}}
						>
							<div className="board-col-head">
								<span className="eyebrow" title={col.hint}>
									{dragged?.kind === "issue" && col.id === "done" ? "Close issue" : col.title}
								</span>
								<span className="count">{cards.length + own.length}</span>
							</div>
							<ul>
								{own.map((c) => (
									<StudioCardView key={c.key} card={c} />
								))}
								{cards.map((c) => (
									<CardView
										key={`${c.kind}-${c.number}`}
										card={c}
										to={to}
										projectId={props.projectId}
										job={jobOf(c)}
										dragged={c === dragged}
										onDrag={setDragged}
										onChange={reload}
									/>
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
								<span className="eyebrow" title={col.hint}>
									{col.title}
								</span>
								<span className="count">{cards.length + own.length}</span>
							</div>
							<ul>
								{own.map((c) => (
									<StudioRow key={c.key} card={c} />
								))}
								{cards.map((c) => (
									<CardRow key={`${c.kind}-${c.number}`} card={c} to={to} job={jobOf(c)} />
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
