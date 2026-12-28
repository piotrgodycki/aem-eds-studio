import { api, type ReviewComment } from "./api.js";
import { Icon } from "./Icon.js";
import { ROLES } from "./workRole.js";

const ago = (at: string) => {
	const min = Math.round((Date.now() - Date.parse(at)) / 60_000);
	return min < 1 ? "just now" : min < 60 ? `${min} min ago` : `${Math.round(min / 60)} h ago`;
};

function Comment(props: {
	comment: ReviewComment;
	picture: (file: string) => string;
	/** Left out once the draft is accepted: nothing changes in it then. */
	onFix?: () => void;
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
			{c.pictures.map((file) => (
				<a key={file} href={props.picture(file)} target="_blank" rel="noreferrer">
					<img src={props.picture(file)} alt={`Attached to comment ${c.n}`} />
				</a>
			))}
			<p className="muted small comment-where">
				<code>
					{c.element.selector
						.split(" > ")
						.at(-1)
						?.replace(/:nth.*/, "")}
				</code>{" "}
				{c.element.device}
			</p>
			{c.askedAt && !c.resolved && (
				<p className="muted small">Sent to the agent. Check it, then resolve.</p>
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
						{props.onFix && (
							<button type="button" className="btn btn-outline btn-sm" onClick={props.onFix}>
								<Icon name="agent" size={14} /> {c.askedAt ? "Fix again" : "Fix with the agent"}
							</button>
						)}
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
	id: string;
	name: string;
	comments: ReviewComment[];
	onFix?: (ids: string[]) => void;
	onResolve: (id: string, resolved: boolean) => void;
	onClose: () => void;
}) {
	const open = props.comments.filter((c) => !c.resolved);
	const resolved = props.comments.filter((c) => c.resolved);
	const toFix = open.filter((c) => !c.askedAt);
	const { onFix } = props;
	const row = (c: ReviewComment) => (
		<Comment
			key={c.id}
			comment={c}
			picture={(file) => api.commentPicture(props.id, props.name, file)}
			onFix={onFix && (() => onFix([c.id]))}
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
						{onFix
							? "Nothing open. Click Select, pick an element and leave a comment on it."
							: "Nothing open."}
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
			{onFix && toFix.length > 1 && (
				<footer>
					<button
						type="button"
						className="btn btn-outline btn-sm"
						onClick={() => onFix(toFix.map((c) => c.id))}
					>
						<Icon name="agent" size={14} /> Fix all {toFix.length} with the agent
					</button>
				</footer>
			)}
		</aside>
	);
}
