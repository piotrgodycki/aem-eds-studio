import { useEffect } from "react";
import { createPortal } from "react-dom";
import type { BoardCard } from "./api.js";
import { waitsOn } from "./boardCard.js";
import { daysAgo } from "./drafts.js";
import { Icon } from "./Icon.js";
import { Markdown } from "./Markdown.js";

export const CI_TEXT = {
	success: "Checks passed",
	failure: "Checks failed",
	pending: "Checks running",
};

export const cardName = (card: BoardCard) =>
	`${card.kind === "pr" ? "PR" : "Issue"} #${card.number}`;

/** What stands out about a card, then its GitHub labels. The board shows the first three labels, the details all. */
export function CardTags({ card, labels = 3 }: { card: BoardCard; labels?: number }) {
	const needsShot = card.column === "qa" && !card.screenshot;
	return (
		<div className="board-tags">
			{card.changesRequested && <span className="tag warn">changes requested</span>}
			{card.ci === "failure" && <span className="tag warn">checks failed</span>}
			{card.qaPassed && <span className="tag ok">QA passed</span>}
			{needsShot && <span className="tag warn">needs a screenshot</span>}
			{card.labels
				.filter((l) => !["qa", "qa-passed"].includes(l.name.toLowerCase()))
				.slice(0, labels)
				.map((l) => (
					<span key={l.name} className="tag" style={{ borderColor: `#${l.color}` }}>
						{l.name}
					</span>
				))}
		</div>
	);
}

/** An issue or a pull request opened from the Work board: what it says and where it stands, without leaving the studio. */
export function CardDetails(props: { card: BoardCard; status: string; onClose: () => void }) {
	const { card, onClose } = props;
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [onClose]);
	const waits = waitsOn(card);
	const facts: Array<[label: string, value: string]> = [
		["Status", props.status],
		["Author", card.author],
		["Updated", daysAgo(card.updatedAt)],
	];
	if (waits) facts.push(["Waits for", waits]);
	if (card.ci) facts.push(["Checks", CI_TEXT[card.ci]]);
	if (card.closes?.length) facts.push(["Closes", card.closes.map((n) => `#${n}`).join(", ")]);

	return createPortal(
		// biome-ignore lint/a11y/noStaticElementInteractions: a click beside the dialog closes it, as Escape and Close do
		<div
			className="dialog-backdrop"
			role="presentation"
			onMouseDown={(e) => e.target === e.currentTarget && onClose()}
		>
			<dialog
				open
				className="dialog panel board-details"
				aria-modal="true"
				aria-labelledby="board-details-title"
			>
				<span className="eyebrow">{cardName(card)}</span>
				<h2 id="board-details-title">{card.title}</h2>
				<CardTags card={card} labels={10} />
				<dl className="board-facts">
					{facts.map(([label, value]) => (
						<div key={label}>
							<dt className="muted small">{label}</dt>
							<dd>{value}</dd>
						</div>
					))}
				</dl>
				<div className="board-body">
					{card.body ? (
						<Markdown text={card.body} />
					) : (
						<p className="muted small">No description.</p>
					)}
				</div>
				<div className="board-details-foot">
					<a href={card.url} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm">
						<Icon name="github" size={14} /> Open on GitHub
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
				<button type="button" className="btn btn-ghost dialog-close" onClick={onClose}>
					Close
				</button>
			</dialog>
		</div>,
		document.body,
	);
}
