import { useState } from "react";
import type { PickedElement } from "./api.js";
import { Icon } from "./Icon.js";
import { ROLES, type WorkRole } from "./workRole.js";

/** A remark left in a review: it waits for a person, no agent runs until someone asks for the fix. */
export interface ReviewComment {
	id: string;
	/** Its number for good: the pin on the preview and the pull request use it too. */
	n: number;
	text: string;
	role: WorkRole;
	at: string;
	element?: PickedElement;
	/** Pictures of what is wrong, or of how it should look. */
	pictures: string[];
	resolved?: boolean;
}

/** PROTOTYPE: kept in this browser. The real one is saved by the server, next to notes.ts. */
export function useReviewComments(project: string, draft: string) {
	const key = `studio.comments.${project}.${draft}`;
	const [comments, setComments] = useState<ReviewComment[]>(() =>
		JSON.parse(localStorage.getItem(key) ?? "[]"),
	);
	const save = (next: ReviewComment[]) => {
		setComments(next);
		localStorage.setItem(key, JSON.stringify(next));
	};
	return [comments, save] as const;
}

const ago = (at: string) => {
	const min = Math.round((Date.now() - Date.parse(at)) / 60_000);
	return min < 1 ? "just now" : min < 60 ? `${min} min ago` : `${Math.round(min / 60)} h ago`;
};

function Comment(props: {
	comment: ReviewComment;
	onFix: () => void;
	onResolve: (resolved: boolean) => void;
}) {
	const { comment: c } = props;
	return (
		<li className={c.resolved ? "resolved" : ""}>
			<div className="comment-head small">
				<span className={`notes-n${c.resolved ? "" : " pinned"}`}>{c.n}</span>
				<strong>{ROLES.find(([r]) => r === c.role)?.[1]}</strong>
				<span className="muted">{ago(c.at)}</span>
			</div>
			<p>{c.text}</p>
			{c.pictures.map((src) => (
				<img key={src.slice(-40)} src={src} alt="Attached to the comment" />
			))}
			{c.element && (
				<p className="muted small comment-where">
					<code>
						{c.element.selector
							.split(" > ")
							.at(-1)
							?.replace(/:nth.*/, "")}
					</code>{" "}
					{c.element.device}
				</p>
			)}
			<div className="comment-actions">
				{c.resolved ? (
					<button
						type="button"
						className="btn btn-ghost btn-sm"
						onClick={() => props.onResolve(false)}
					>
						Reopen
					</button>
				) : (
					<>
						<button type="button" className="btn btn-outline btn-sm" onClick={props.onFix}>
							<Icon name="agent" size={14} /> Fix with the agent
						</button>
						<button
							type="button"
							className="btn btn-ghost btn-sm"
							onClick={() => props.onResolve(true)}
						>
							<Icon name="check" size={14} /> Resolve
						</button>
					</>
				)}
			</div>
		</li>
	);
}

/** The review's comments beside the preview, open ones first, numbered like their pins. */
export function ReviewComments(props: {
	comments: ReviewComment[];
	onFix: (comments: ReviewComment[]) => void;
	onResolve: (id: string, resolved: boolean) => void;
	onClose: () => void;
}) {
	const open = props.comments.filter((c) => !c.resolved);
	const resolved = props.comments.filter((c) => c.resolved);
	const row = (c: ReviewComment) => (
		<Comment
			key={c.id}
			comment={c}
			onFix={() => props.onFix([c])}
			onResolve={(done) => props.onResolve(c.id, done)}
		/>
	);
	return (
		<aside className="comments" aria-label="Comments">
			<header>
				<h2>Comments</h2>
				<button
					type="button"
					className="icon-btn icon-btn-sm push-right"
					aria-label="Hide comments"
					title="Hide comments"
					onClick={props.onClose}
				>
					<Icon name="close" size={14} />
				</button>
			</header>
			<div className="comments-list">
				{open.length === 0 && (
					<p className="muted small">
						Nothing open. Click Select, pick an element and leave a comment on it.
					</p>
				)}
				<ol>{open.map(row)}</ol>
				{resolved.length > 0 && (
					<details>
						<summary className="muted small">{resolved.length} resolved</summary>
						<ol>{resolved.map(row)}</ol>
					</details>
				)}
			</div>
			{open.length > 1 && (
				<footer>
					<button
						type="button"
						className="btn btn-outline btn-sm"
						onClick={() => props.onFix(open)}
					>
						<Icon name="agent" size={14} /> Fix all {open.length} with the agent
					</button>
				</footer>
			)}
		</aside>
	);
}
