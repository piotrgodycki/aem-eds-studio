import { useEffect, useState } from "react";
import { api, type BlockDocs as Docs, type Project, type SavedDocs, type Ticket } from "./api.js";
import { Icon } from "./Icon.js";
import { useOnComputer } from "./Pairing.js";
import { PullLink } from "./PullLink.js";
import { TicketField, usesTickets } from "./TicketField.js";

const day = (iso: string) =>
	new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/** Saves waiting in a pull request, by project and block, as the project's folder doesn't have them yet. */
const waiting = new Map<string, SavedDocs>();

/** The block's docs with what waits in a pull request on top. */
async function readDocs(projectId: string, name: string): Promise<Docs> {
	const docs = await api.blockDocs(projectId, name);
	const saved = waiting.get(`${projectId}/${name}`);
	if (!saved) return docs;
	const { about, readme } = saved.docs;
	if (docs.readme === "current" && docs.about === about) {
		waiting.delete(`${projectId}/${name}`);
		return docs;
	}
	return { ...docs, about, readme };
}

/** A block's documentation. Everything but the first sentence is read from its code. */
export function BlockDocs(props: { project: Project; name: string }) {
	const { project, name } = props;
	const [docs, setDocs] = useState<Docs | null>(null);
	const [error, setError] = useState("");
	useEffect(() => {
		readDocs(project.id, name).then(setDocs, (e: Error) => setError(e.message));
	}, [project.id, name]);
	return (
		<div className="block-stage">
			{docs ? (
				<article className="block-docs">
					<About project={project} docs={docs} onSaved={setDocs} />
					<ForAuthors docs={docs} />
					<ForDevelopers docs={docs} />
					<Changes docs={docs} />
				</article>
			) : (
				<p className={`block-problem ${error ? "error" : "muted"}`}>
					{error || "Reading the block…"}
				</p>
			)}
		</div>
	);
}

/** The ticket a branch is named after, so asking for its pull request again doesn't ask for it. */
function ticketOf(branch = ""): Ticket {
	const [, type, number] = branch.match(/^(feature|bug)\/.+-(\d+)$/) ?? [];
	return { type: type === "bug" ? "bug" : "feature", number: number ?? "" };
}

/** What the block is for, with the way to change it, and the README when it needs writing. */
function About(props: { project: Project; docs: Docs; onSaved: (docs: Docs) => void }) {
	const { project, docs } = props;
	const onComputer = useOnComputer();
	const github = project.source.type === "github";
	/** The text being edited, null when none is. */
	const [draft, setDraft] = useState<string | null>(null);
	const [askTicket, setAskTicket] = useState(false);
	const key = `${project.id}/${docs.name}`;
	const [saved, setSaved] = useState<SavedDocs | null>(waiting.get(key) ?? null);
	const [ticket, setTicket] = useState<Ticket>(ticketOf(saved?.branch));
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState(saved?.error ?? "");

	const editing = draft !== null;
	const needsTicket = askTicket || (usesTickets(project) && editing);
	const save = async () => {
		setBusy(true);
		setError("");
		try {
			const result = await api.saveBlockDocs(project.id, docs.name, {
				...(editing ? { about: draft } : {}),
				...(ticket.number ? { ticket } : saved?.branch ? { branch: saved.branch } : {}),
			});
			if (result.branch) waiting.set(key, result);
			else waiting.delete(key);
			props.onSaved(result.docs);
			setSaved(result);
			setError(result.error ?? "");
			setDraft(null);
			setAskTicket(false);
		} catch (e) {
			if ((e as { ticket?: boolean }).ticket && !needsTicket) setAskTicket(true);
			else setError((e as Error).message);
		} finally {
			setBusy(false);
		}
	};
	const saveButton = (label: string, disabled = false) => (
		<button
			type="button"
			className="btn btn-outline btn-sm"
			disabled={busy || disabled || (needsTicket && !ticket.number)}
			onClick={save}
		>
			{busy ? "Saving…" : label}
		</button>
	);

	return (
		<>
			{editing ? (
				<textarea
					// biome-ignore lint/a11y/noAutofocus: Edit was just pressed to type here
					autoFocus
					rows={3}
					maxLength={500}
					aria-label="What the block is for"
					placeholder="What the block is for, and when to use each style"
					disabled={busy}
					value={draft}
					onChange={(e) => setDraft(e.target.value)}
				/>
			) : (
				<div className="block-docs-about">
					<p className={docs.about ? "" : "muted"}>
						{docs.about ?? "Nothing says yet what this block is for."}
					</p>
					{onComputer && (
						<button
							type="button"
							className="btn btn-ghost btn-sm"
							onClick={() => setDraft(docs.about ?? "")}
						>
							<Icon name="pencil" size={13} /> {docs.about ? "Edit" : "Write it"}
						</button>
					)}
				</div>
			)}
			{needsTicket && project.ticketKey && (
				<TicketField ticketKey={project.ticketKey} value={ticket} onChange={setTicket} />
			)}
			{editing && (
				<div className="block-docs-actions">
					{saveButton(github ? "Open pull request" : "Save", !draft.trim())}
					<button
						type="button"
						className="btn btn-ghost btn-sm"
						disabled={busy}
						onClick={() => {
							setDraft(null);
							setAskTicket(false);
							setError("");
						}}
					>
						Cancel
					</button>
				</div>
			)}
			{!editing && docs.readme !== "current" && (
				<div className="block-docs-actions small">
					<span className="muted">
						{docs.readme === "missing" ? "No README yet." : "The README is behind the code."}
					</span>
					{onComputer && saveButton(docs.readme === "missing" ? "Add README" : "Update README")}
				</div>
			)}
			{!editing && onComputer && saved?.error && (
				<div className="block-docs-actions">{saveButton("Open pull request")}</div>
			)}
			{saved?.note && <p className="muted small">{saved.note}</p>}
			{saved?.pull && (
				<p className="small">
					<PullLink pull={saved.pull} />
				</p>
			)}
			{error && <p className="error small">{error}</p>}
		</>
	);
}

function ForAuthors(props: { docs: Docs }) {
	const { fields, rows, variants } = props.docs;
	return (
		<>
			<h4>For authors</h4>
			{fields.map((group) => (
				<div key={group.item ?? ""} className="block-table-wrap">
					{group.item && <p className="muted small">Each {group.item}</p>}
					<table className="block-table">
						<thead>
							<tr>
								<th>Field</th>
								<th>What goes in</th>
								<th>Help</th>
							</tr>
						</thead>
						<tbody>
							{group.fields.map((f) => (
								<tr key={f.label}>
									<td>
										{f.label}
										{f.required && <span className="block-docs-required"> required</span>}
									</td>
									<td className="muted">{f.kind}</td>
									<td className={f.help || f.value ? "" : "warn-text"}>
										{f.help || (f.value ? `Starts as "${f.value}"` : "No help text")}
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			))}
			{rows.length > 0 && <SampleRows rows={rows} />}
			{!fields.length && !rows.length && (
				<p className="muted small">The block has no fields and no sample content.</p>
			)}
			<p className="block-docs-styles">
				<span className="muted">Styles</span>
				{["default", ...variants].map((v) => (
					<code key={v}>{v}</code>
				))}
			</p>
		</>
	);
}

/** The table an author writes in a document for a block without fields. */
function SampleRows(props: { rows: string[][] }) {
	const [[title], ...rows] = props.rows;
	const width = Math.max(...rows.map((r) => r.length), 1);
	return (
		<div className="block-table-wrap">
			<table className="block-table">
				<thead>
					<tr>
						<th colSpan={width}>{title}</th>
					</tr>
				</thead>
				<tbody>
					{rows.map((cells, i) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: the rows never change order
						<tr key={i}>
							{cells.map((text, j) => (
								// biome-ignore lint/suspicious/noArrayIndexKey: neither do the cells
								<td key={j} colSpan={j === cells.length - 1 ? width - j : 1}>
									{text}
								</td>
							))}
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
}

function ForDevelopers(props: { docs: Docs }) {
	const { files, imports, breakpoints, events } = props.docs;
	const facts = [
		{ label: "Files", values: files, mono: true },
		{ label: "Loads", values: imports, mono: true },
		{ label: "Layout changes at", values: breakpoints.map((b) => `${b} px`), mono: false },
		{ label: "Sends", values: events, mono: true },
	].filter((f) => f.values.length);
	return (
		<>
			<h4>For developers</h4>
			<dl>
				{facts.map((f) => (
					<div key={f.label}>
						<dt>{f.label}</dt>
						<dd className={f.mono ? "mono" : ""}>{f.values.join(", ")}</dd>
					</div>
				))}
			</dl>
		</>
	);
}

function Changes(props: { docs: Docs }) {
	const { changes } = props.docs;
	if (!changes.length) return null;
	return (
		<>
			<h4>Changes</h4>
			<dl>
				{changes.map((c) => (
					<div key={c.date + c.text}>
						<dt>{day(c.date)}</dt>
						<dd>{c.text}</dd>
					</div>
				))}
			</dl>
		</>
	);
}
