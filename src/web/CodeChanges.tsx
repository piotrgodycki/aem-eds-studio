import { useState } from "react";
import {
	api,
	type CodeChange,
	type CodeState,
	type OpenedPull,
	type Project,
	type StageAction,
	type Ticket,
} from "./api.js";
import { CHANGE_LETTER } from "./CodeTree.js";
import { confirmAction } from "./Confirm.js";
import { FileIcon } from "./FileIcon.js";
import { Icon } from "./Icon.js";
import { TicketField, usesTickets } from "./TicketField.js";

/** The two lists of what isn't committed yet. */
export type Side = "staged" | "changes";

/** What isn't committed yet: stage files, say what they do, commit, and open a pull request. */
export function CodeChanges(props: {
	project: Project;
	code: CodeState;
	active?: string;
	/** The list the active file is shown from. */
	side: Side;
	onOpen: (path: string, side: Side) => void;
	onChange: (action: StageAction, paths: string[]) => Promise<void>;
	/** Write the last edits to disk before git reads it; false when some couldn't be. */
	saveAll: () => Promise<boolean>;
	onCommitted: () => void;
}) {
	const { project, code } = props;
	const [message, setMessage] = useState("");
	const [branch, setBranch] = useState("");
	const [ticket, setTicket] = useState<Ticket>({ type: "feature", number: "" });
	const [busy, setBusy] = useState<"" | "commit" | "pull">("");
	const [error, setError] = useState("");
	const [done, setDone] = useState<{ branch: string; pull?: OpenedPull } | null>(null);

	// As in VS Code: with nothing staged, a commit takes all changes.
	const take = code.staged.length ? "staged" : code.changes.length ? "all" : "nothing";
	const what = take === "all" ? "Commit all" : "Commit";
	const needsBranch = code.onDefault || !code.branch;
	const tickets = needsBranch && usesTickets(project);
	const named = !needsBranch || (tickets ? !!ticket.number : !!branch.trim());
	// A branch of its own can be pushed with nothing new, e.g. after a push that failed.
	const canPull = code.pulls && (take !== "nothing" || !needsBranch);
	const ready = !busy && !!message.trim() && named;

	const commit = async (pull: boolean, taking: typeof take = take) => {
		setBusy(pull ? "pull" : "commit");
		setError("");
		setDone(null);
		try {
			if (!(await props.saveAll()))
				throw new Error("A file here isn't saved yet. Look at its tab.");
			setDone(
				await api.commitCode(project.id, {
					message,
					take: taking,
					pull,
					...(tickets ? { ticket } : needsBranch ? { branch: branch.trim() } : {}),
				}),
			);
			setMessage("");
			setBranch("");
		} catch (e) {
			setError((e as Error).message);
		} finally {
			setBusy("");
			// Also after an error: the commit may be made and only the push refused.
			props.onCommitted();
		}
	};
	const change = (action: StageAction, paths: string[]) => {
		setError("");
		props.onChange(action, paths).catch((e: Error) => setError(e.message));
	};
	const discard = async (c: CodeChange) => {
		const isNew = c.status === "added";
		const ok = await confirmAction({
			title: isNew ? "Delete this new file?" : "Discard the changes in this file?",
			item: c.path,
			detail: isNew
				? "It was never committed, so it can't be brought back."
				: code.staged.some((s) => s.path === c.path)
					? "It goes back to what is staged, also what was changed outside the studio."
					: "It goes back to the last commit, also what was changed outside the studio.",
			action: isNew ? "Delete file" : "Discard changes",
			icon: isNew ? "trash" : "undo",
		});
		if (ok) change("discard", [c.path]);
	};
	const list = (side: Side) => {
		const isStaged = side === "staged";
		const action = isStaged ? "unstage" : "stage";
		const verb = isStaged ? "Unstage" : "Stage";
		const icon = isStaged ? "minus" : "plus";
		const changes = code[side];
		if (!changes.length) return null;
		return (
			<section aria-label={isStaged ? "Staged changes" : "Changes"}>
				<div className="code-list-head">
					<h3>{isStaged ? "Staged changes" : "Changes"}</h3>
					<span className="count">{changes.length}</span>
					<button
						type="button"
						className="icon-btn icon-btn-sm"
						aria-label={`${verb} all`}
						title={`${verb} all`}
						onClick={() =>
							change(
								action,
								changes.map((c) => c.path),
							)
						}
					>
						<Icon name={icon} size={13} />
					</button>
				</div>
				<ul className="code-tree">
					{changes.map((c) => (
						<li
							key={c.path}
							className={`code-change${c.path === props.active && side === props.side ? " on" : ""}`}
						>
							<button
								type="button"
								className="code-row"
								title={c.path}
								onClick={() => props.onOpen(c.path, side)}
							>
								<FileIcon path={c.path} />
								<span className="code-name">{c.path.split("/").at(-1)}</span>
								<span className="code-dir muted">{c.path.split("/").slice(0, -1).join("/")}</span>
								<span className={`code-status ${c.status}`}>{CHANGE_LETTER[c.status]}</span>
							</button>
							{!isStaged && (
								<button
									type="button"
									className="icon-btn icon-btn-sm"
									aria-label={`Discard the changes in ${c.path}`}
									title={c.status === "added" ? "Delete this new file" : "Discard changes"}
									onClick={() => void discard(c)}
								>
									<Icon name={c.status === "added" ? "trash" : "undo"} size={13} />
								</button>
							)}
							<button
								type="button"
								className="icon-btn icon-btn-sm"
								aria-label={`${verb} ${c.path}`}
								title={verb}
								onClick={() => change(action, [c.path])}
							>
								<Icon name={icon} size={13} />
							</button>
						</li>
					))}
				</ul>
			</section>
		);
	};

	return (
		<div className="code-changes">
			{take === "nothing" && <p className="muted small code-note">Everything is committed.</p>}
			{list("staged")}
			{list("changes")}
			{(take !== "nothing" || canPull) && (
				<form
					className="code-commit"
					onSubmit={(e) => {
						e.preventDefault();
						void commit(canPull);
					}}
				>
					<textarea
						rows={3}
						aria-label="What the change does"
						placeholder="What the change does"
						value={message}
						onChange={(e) => setMessage(e.target.value)}
					/>
					{tickets && project.ticketKey && (
						<TicketField ticketKey={project.ticketKey} value={ticket} onChange={setTicket} />
					)}
					{needsBranch && !tickets && (
						<input
							className="mono"
							aria-label="New branch"
							placeholder="New branch, e.g. feature/cards"
							value={branch}
							onChange={(e) => setBranch(e.target.value.replace(/\s/g, "-"))}
						/>
					)}
					{canPull && (
						<button type="submit" className="btn btn-accent btn-sm" disabled={!ready}>
							<Icon name="branch" size={14} />{" "}
							{busy === "pull"
								? "Opening…"
								: `${take === "nothing" ? "Push" : what} and open pull request`}
						</button>
					)}
					{take !== "nothing" && (
						<button
							type={canPull ? "button" : "submit"}
							className={`btn btn-sm ${canPull ? "btn-ghost" : "btn-accent"}`}
							disabled={!ready}
							onClick={canPull ? () => void commit(false) : undefined}
						>
							{busy === "commit" ? "Committing…" : canPull ? `${what}, no pull request` : what}
						</button>
					)}
					{canPull && take === "all" && !needsBranch && (
						<button
							type="button"
							className="btn btn-ghost btn-sm"
							disabled={!ready}
							onClick={() => void commit(true, "nothing")}
						>
							Push without these changes
						</button>
					)}
				</form>
			)}
			{error && <p className="error small code-note code-error">{error}</p>}
			{done && (
				<p className="small code-note">
					<Icon name="check" size={14} /> On <code>{done.branch}</code>{" "}
					{done.pull && (
						<a href={done.pull.url} target="_blank" rel="noreferrer">
							Pull request #{done.pull.number} ↗
						</a>
					)}
				</p>
			)}
		</div>
	);
}
