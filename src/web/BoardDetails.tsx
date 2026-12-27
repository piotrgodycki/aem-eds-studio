import { useState } from "react";
import type { BoardCard, BoardColumn, BoardData, Job } from "./api.js";
import { cardName, cardText, waitsOn } from "./boardCard.js";
import { CardAgent } from "./CardAgent.js";
import { CardWork } from "./CardWork.js";
import { attachCard } from "./chatAttachments.js";
import { daysAgo } from "./drafts.js";
import { Icon } from "./Icon.js";
import { Markdown } from "./Markdown.js";
import { href } from "./router.js";

export const CI_TEXT = {
	success: "Checks passed",
	failure: "Checks failed",
	pending: "Checks running",
};

/** Labels the card already says in its own words: QA's two, and a status set by hand. */
const HIDDEN_LABEL = /^(qa|qa-passed|paused|status: .+)$/i;

/** What stands out about a card, then its GitHub labels. The board shows the first three labels, the details all. */
export function CardTags({
	card,
	labels = 3,
	status,
}: {
	card: BoardCard;
	labels?: number;
	/** Jira's own name for where it stands. */
	status?: string;
}) {
	const needsShot = card.kind !== "jira" && card.column === "qa" && !card.screenshot;
	return (
		<div className="board-tags">
			{card.tickets?.map((t) => (
				<a key={t.key} href={t.url} target="_blank" rel="noreferrer" className="tag tag-jira">
					<Icon name="jira" size={11} /> {t.key}
				</a>
			))}
			{status && <span className="tag">{status}</span>}
			{card.paused && <span className="tag warn">paused</span>}
			{card.changesRequested && <span className="tag warn">changes requested</span>}
			{card.ci === "failure" && <span className="tag warn">checks failed</span>}
			{card.qaPassed && <span className="tag ok">QA passed</span>}
			{needsShot && <span className="tag warn">needs a screenshot</span>}
			{card.labels
				.filter((l) => !HIDDEN_LABEL.test(l.name))
				.slice(0, labels)
				.map((l) => (
					<span
						key={l.name}
						className="tag"
						style={l.color ? { borderColor: `#${l.color}` } : undefined}
					>
						{l.name}
					</span>
				))}
		</div>
	);
}

/**
 * An issue or a pull request opened from the Work board, on the whole screen:
 * what it says on the left, where it stands on the right. It has its own
 * address, so it can be sent to someone and the browser's Back returns to the board.
 */
export function CardDetails(props: {
	card: BoardCard;
	columns: Array<{ id: BoardColumn; title: string }>;
	accuracy: BoardData["accuracy"];
	back: string;
	projectId: string;
	/** The agent's run on the card now, if any. */
	job?: Job;
	/** Called after a change to the card, to read the board again. */
	onChange: () => void;
}) {
	const { card } = props;
	const status = props.columns.find((c) => c.id === card.column)?.title ?? "";
	const { kind } = card;
	const inJira = kind === "jira";
	const [copied, setCopied] = useState<"link" | "text" | null>(null);
	const copy = async (what: "link" | "text") => {
		try {
			await navigator.clipboard.writeText(what === "link" ? card.url : cardText(card, status));
			setCopied(what);
		} catch {
			setCopied(null);
		}
	};
	const waits = waitsOn(card);
	const facts: Array<[label: string, value: string]> = [
		["Author", card.author],
		["Updated", daysAgo(card.updatedAt)],
	];
	if (waits) facts.push(["Waits for", waits]);
	if (card.ci) facts.push(["Checks", CI_TEXT[card.ci]]);
	if (card.closes?.length) facts.push(["Closes", card.closes.map((n) => `#${n}`).join(", ")]);

	return (
		<article className="board-details">
			<a href={props.back} className="board-back small">
				<Icon name="back" size={14} /> Work board
			</a>
			<header>
				<span className="eyebrow">{cardName(card)}</span>
				<h3>{card.title}</h3>
				<CardTags card={card} labels={10} />
			</header>
			<div className="board-details-cols">
				<div className="board-body panel">
					{card.body ? (
						<Markdown text={card.body} />
					) : (
						<p className="muted small">No description.</p>
					)}
				</div>
				<aside className="panel">
					{inJira ? (
						<div className="card-status">
							<span className="muted small">Status</span>
							<span>{card.status}</span>
							<span className="muted small">
								Shown under {status}. The status is changed in Jira.
							</span>
						</div>
					) : (
						<>
							<CardAgent
								projectId={props.projectId}
								card={card}
								job={props.job}
								onChange={props.onChange}
								explain
							/>
							<CardWork
								projectId={props.projectId}
								card={card}
								columns={props.columns}
								accuracy={props.accuracy}
								onChange={props.onChange}
							/>
						</>
					)}
					<dl className="board-facts">
						{facts.map(([label, value]) => (
							<div key={label}>
								<dt className="muted small">{label}</dt>
								<dd>{value}</dd>
							</div>
						))}
					</dl>
					{card.screenshot && (
						<span className="board-shot">
							<img src={card.screenshot} alt={`Screenshot for #${card.number}`} loading="lazy" />
						</span>
					)}
					<div className="board-details-foot">
						{kind !== "jira" && (
							<a
								href={href.project(props.projectId)}
								className="btn btn-accent btn-sm"
								onClick={() => attachCard(props.projectId, { ...card, kind })}
							>
								<Icon name="chat" size={14} /> Ask in chat
							</a>
						)}
						<button type="button" className="btn btn-outline btn-sm" onClick={() => copy("link")}>
							<Icon name={copied === "link" ? "check" : "copy"} size={14} />{" "}
							{copied === "link" ? "Link copied" : "Copy link"}
						</button>
						<button type="button" className="btn btn-outline btn-sm" onClick={() => copy("text")}>
							<Icon name={copied === "text" ? "check" : "copy"} size={14} />{" "}
							{copied === "text" ? "Text copied" : "Copy as text"}
						</button>
						<a href={card.url} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm">
							<Icon name={inJira ? "jira" : "github"} size={14} />{" "}
							{inJira ? "Open in Jira" : "Open on GitHub"}
						</a>
						{card.preview && card.column !== "done" && (
							<a
								href={card.preview}
								target="_blank"
								rel="noreferrer"
								className="btn btn-outline btn-sm"
							>
								<Icon name="external" size={14} /> Preview
							</a>
						)}
					</div>
				</aside>
			</div>
		</article>
	);
}
