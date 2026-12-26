import { useState } from "react";
import {
	api,
	type CodeChange,
	type CodeState,
	type OpenedPull,
	type Project,
	type Ticket,
} from "./api.js";
import { CHANGE_LETTER } from "./CodeTree.js";
import { confirmAction } from "./Confirm.js";
import { FileIcon } from "./FileIcon.js";
import { Icon } from "./Icon.js";
import { TicketField, usesTickets } from "./TicketField.js";

/** What isn't committed yet: pick the files, say what they do, commit, and open a pull request. */
export function CodeChanges(props: {
	project: Project;
	code: CodeState;
	active?: string;
	onOpen: (path: string) => void;
	onRevert: (path: string) => Promise<void>;
	/** Write the last edits to disk before git reads it; false when some couldn't be. */
	saveAll: () => Promise<boolean>;
	onCommitted: () => void;
}) {
	const { project, code } = props;
	const [left, setLeft] = useState<ReadonlySet<string>>(new Set());
	const [message, setMessage] = useState("");
	const [branch, setBranch] = useState("");
	const [ticket, setTicket] = useState<Ticket>({ type: "feature", number: "" });
	const [busy, setBusy] = useState<"" | "commit" | "pull">("");
	const [error, setError] = useState("");
	const [done, setDone] = useState<{ branch: string; pull?: OpenedPull } | null>(null);

	const picked = code.changes.map((c) => c.path).filter((path) => !left.has(path));
	const needsBranch = code.onDefault || !code.branch;
	const tickets = needsBranch && usesTickets(project);
	const named = !needsBranch || (tickets ? !!ticket.number : !!branch.trim());
	// With no file picked a branch of its own can still be pushed, e.g. after a push that failed.
	const canPull = code.pulls && (picked.length > 0 || !needsBranch);

	const pick = (path: string) => {
		const next = new Set(left);
		if (!next.delete(path)) next.add(path);
		setLeft(next);
	};
	const commit = async (pull: boolean) => {
		setBusy(pull ? "pull" : "commit");
		setError("");
		setDone(null);
		try {
			if (!(await props.saveAll()))
				throw new Error("A file here isn't saved yet. Look at its tab.");
			setDone(
				await api.commitCode(project.id, {
					message,
					paths: picked,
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
	const revert = async (change: CodeChange) => {
		const isNew = change.status === "added";
		const ok = await confirmAction({
			title: isNew ? "Delete this new file?" : "Undo the changes in this file?",
			item: change.path,
			detail: isNew
				? "It was never committed, so it can't be brought back."
				: "It goes back to the last commit, also what was changed outside the studio.",
			action: isNew ? "Delete file" : "Undo changes",
			icon: isNew ? "trash" : "history",
		});
		if (!ok) return;
		setError("");
		await props.onRevert(change.path).catch((e: Error) => setError(e.message));
	};

	return (
		<div className="code-changes">
			{code.changes.length === 0 && (
				<p className="muted small code-note">Everything is committed.</p>
			)}
			<ul className="code-tree">
				{code.changes.map((c) => (
					<li key={c.path} className={`code-change${c.path === props.active ? " on" : ""}`}>
						<input
							type="checkbox"
							aria-label={`Commit ${c.path}`}
							checked={!left.has(c.path)}
							onChange={() => pick(c.path)}
						/>
						<button
							type="button"
							className="code-row"
							title={c.path}
							onClick={() => props.onOpen(c.path)}
						>
							<FileIcon path={c.path} />
							<span className="code-name">{c.path.split("/").at(-1)}</span>
							<span className="code-dir muted">{c.path.split("/").slice(0, -1).join("/")}</span>
							<span className={`code-status ${c.status}`}>{CHANGE_LETTER[c.status]}</span>
						</button>
						<button
							type="button"
							className="icon-btn icon-btn-sm"
							aria-label={`Undo the changes in ${c.path}`}
							title={
								c.status === "added" ? "Delete this new file" : "Undo the changes in this file"
							}
							onClick={() => void revert(c)}
						>
							<Icon name={c.status === "added" ? "trash" : "history"} size={13} />
						</button>
					</li>
				))}
			</ul>
			{(code.changes.length > 0 || canPull) && (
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
						<button
							type="submit"
							className="btn btn-accent btn-sm"
							disabled={!!busy || !message.trim() || !named}
						>
							<Icon name="branch" size={14} />{" "}
							{busy === "pull"
								? "Opening…"
								: picked.length
									? "Commit and open pull request"
									: "Push and open pull request"}
						</button>
					)}
					{code.changes.length > 0 && (
						<button
							type={canPull ? "button" : "submit"}
							className={`btn btn-sm ${canPull ? "btn-ghost" : "btn-accent"}`}
							disabled={!!busy || !message.trim() || !named || !picked.length}
							onClick={canPull ? () => void commit(false) : undefined}
						>
							{busy === "commit" ? "Committing…" : canPull ? "Only commit" : "Commit"}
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
