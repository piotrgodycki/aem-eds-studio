import { useCallback, useEffect, useRef, useState } from "react";
import { api, type CodeBranch, type Project, type Ticket } from "./api.js";
import { Icon } from "./Icon.js";
import { TicketField, usesTickets } from "./TicketField.js";
import { useOutside } from "./useOutside.js";

type SwitchTo = Parameters<typeof api.switchBranch>[1];

/** The branch checked out in the project's folder, and the way to another or a new one. */
export function BranchMenu(props: {
	project: Project;
	current: string | null;
	/** How many files aren't committed: they come along to the other branch. */
	uncommitted: number;
	onSwitch: (to: SwitchTo) => Promise<void>;
}) {
	const { project, current, uncommitted } = props;
	const [open, setOpen] = useState(false);
	const [creating, setCreating] = useState(false);
	const [list, setList] = useState<{ branches: CodeBranch[]; base: string | null } | null>(null);
	const [find, setFind] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const box = useRef<HTMLDivElement>(null);
	const close = useCallback(() => {
		setOpen(false);
		setCreating(false);
		setFind("");
		setError("");
	}, []);
	useOutside(box, open, close);

	useEffect(() => {
		if (!open) return;
		const read = () =>
			api.codeBranches(project.id).then(setList, (e: Error) => setError(e.message));
		// What is known at once, then again with what is new on GitHub; offline, the first list stays.
		void read().then(() => api.fetchCode(project.id).then(read, () => {}));
	}, [open, project.id]);

	const go = async (to: SwitchTo) => {
		setBusy(true);
		setError("");
		try {
			await props.onSwitch(to);
			close();
		} catch (e) {
			setError((e as Error).message);
		} finally {
			setBusy(false);
		}
	};
	const found = (list?.branches ?? []).filter((b) =>
		b.name.toLowerCase().includes(find.trim().toLowerCase()),
	);
	const group = (title: string, branches: CodeBranch[]) =>
		branches.length > 0 && (
			<section aria-label={title}>
				<h3>{title}</h3>
				<ul className="code-tree">
					{branches.map((b) => (
						<li key={b.name}>
							<button
								type="button"
								className={`code-row${b.name === current ? " on" : ""}`}
								aria-current={b.name === current || undefined}
								disabled={busy || b.name === current}
								title={b.name}
								onClick={() => void go({ branch: b.name })}
							>
								<span className="branch-check">
									{b.name === current && <Icon name="check" size={13} />}
								</span>
								<span className="code-name">{b.name}</span>
								<span className="muted branch-at">{ago(b.at)}</span>
							</button>
						</li>
					))}
				</ul>
			</section>
		);

	return (
		<div className="branch-menu" ref={box}>
			<button
				type="button"
				className="btn btn-outline btn-sm branch-btn"
				aria-expanded={open}
				title="Switch the branch or start a new one"
				onClick={() => (open ? close() : setOpen(true))}
			>
				<Icon name="branch" size={14} />
				<span className="code-name">{current ?? "no branch"}</span>
				<Icon name="chevron" size={13} />
			</button>
			{open && (
				<div className="branch-pop">
					{creating ? (
						<NewBranch
							project={project}
							current={current}
							base={list?.base ?? null}
							busy={busy}
							onCreate={(to) => void go(to)}
							onBack={() => {
								setCreating(false);
								setError("");
							}}
						/>
					) : (
						<>
							<input
								className="code-search"
								aria-label="Find a branch"
								placeholder="Find a branch"
								value={find}
								onChange={(e) => setFind(e.target.value)}
								// biome-ignore lint/a11y/noAutofocus: the menu opens because its button was just pressed
								autoFocus
							/>
							<div className="branch-list">
								{group(
									"On this computer",
									found.filter((b) => !b.remote),
								)}
								{group(
									"Only on GitHub",
									found.filter((b) => b.remote),
								)}
								{list && !found.length && (
									<p className="muted small code-note">No branch has that in its name.</p>
								)}
							</div>
							<button
								type="button"
								className="btn btn-ghost btn-sm branch-new"
								onClick={() => {
									setCreating(true);
									setError("");
								}}
							>
								<Icon name="plus" size={14} /> New branch
							</button>
						</>
					)}
					{error ? (
						<p className="error small code-note code-error">{error}</p>
					) : (
						uncommitted > 0 && (
							<p className="muted small code-note">
								{uncommitted === 1
									? "1 uncommitted file comes along."
									: `${uncommitted} uncommitted files come along.`}
							</p>
						)
					)}
				</div>
			)}
		</div>
	);
}

/** Name a branch, or its ticket, and pick what it starts from. */
function NewBranch(props: {
	project: Project;
	current: string | null;
	base: string | null;
	busy: boolean;
	onCreate: (to: SwitchTo) => void;
	onBack: () => void;
}) {
	const { project, current, base } = props;
	const tickets = usesTickets(project);
	const [name, setName] = useState("");
	const [ticket, setTicket] = useState<Ticket>({ type: "feature", number: "" });
	const starts = [...new Set([base, current])].filter((b) => b !== null);
	const [from, setFrom] = useState(starts[0] ?? "");
	return (
		<form
			className="branch-form"
			onSubmit={(e) => {
				e.preventDefault();
				props.onCreate({
					create: true,
					...(tickets ? { ticket } : { branch: name }),
					...(from ? { from } : {}),
				});
			}}
		>
			<div className="branch-form-head">
				<button
					type="button"
					className="icon-btn icon-btn-sm"
					aria-label="Back to the branches"
					onClick={props.onBack}
				>
					<Icon name="back" size={14} />
				</button>
				<h3>New branch</h3>
			</div>
			{tickets && project.ticketKey ? (
				<TicketField ticketKey={project.ticketKey} value={ticket} onChange={setTicket} />
			) : (
				<label className="field">
					<span>Name</span>
					<input
						className="mono"
						placeholder="feature/cards"
						value={name}
						onChange={(e) => setName(e.target.value.replace(/\s/g, "-"))}
						// biome-ignore lint/a11y/noAutofocus: the form opens because New branch was just pressed
						autoFocus
					/>
				</label>
			)}
			{starts.length > 1 && (
				<label className="field">
					<span>Start from</span>
					<select value={from} onChange={(e) => setFrom(e.target.value)}>
						{starts.map((b) => (
							<option key={b} value={b}>
								{b}
								{b === current ? " (this branch)" : ""}
							</option>
						))}
					</select>
				</label>
			)}
			<button
				type="submit"
				className="btn btn-accent btn-sm"
				disabled={props.busy || !(tickets ? ticket.number : name)}
			>
				{props.busy ? "Creating…" : "Create and switch"}
			</button>
		</form>
	);
}

/** How long ago the last commit was, short enough for a list. */
function ago(at: string): string {
	const hours = (Date.now() - Date.parse(at)) / 3_600_000;
	if (hours < 1) return "now";
	if (hours < 24) return `${Math.floor(hours)} h`;
	const days = Math.floor(hours / 24);
	return days < 60 ? `${days} d` : `${Math.floor(days / 30)} mo`;
}
