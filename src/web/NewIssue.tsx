import { useEffect, useState } from "react";
import { api, type IssueKind, type IssueTarget, type IssueTemplates, type Project } from "./api.js";
import { markStep } from "./firstSteps.js";
import { Icon, type IconName } from "./Icon.js";
import { IssueEditor } from "./IssueEditor.js";
import { IssueTemplatesDialog } from "./IssueTemplates.js";
import { ISSUE_KINDS, KindIcon } from "./issueKinds.js";
import { hasOwnText, templateHints, templateSkeleton } from "./issueTemplate.js";
import { toBase64 } from "./ProjectView.js";

const MAX_FILES = 5;

/** A selected fragment as the list of requests shows it. */
const short = (text: string) => (text.length > 60 ? `${text.slice(0, 57)}…` : text);

/** Changes people ask for most, one press each. */
const QUICK_ASKS = ["Make it shorter", "Use simpler words", "Add acceptance criteria"];

const TARGET_ICON: Record<string, IconName> = {
	GitHub: "github",
	Jira: "jira",
	Slack: "slack",
	"Azure DevOps": "board",
};

/** "GitHub", "GitHub and Jira", "GitHub, Jira and Slack". */
const listed = (names: string[]) =>
	names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

/** What Create will do, in the button's words. */
function createLabel(picked: IssueTarget[]): string {
	const trackers = picked.filter((t) => t.id !== "slack").map((t) => t.name);
	const slack = picked.some((t) => t.id === "slack");
	if (!trackers.length) return slack ? "Post to Slack" : "Create";
	return `Create in ${listed(trackers)}${slack ? ", post to Slack" : ""}`;
}

/** The places ticked last time in this project, kept in the browser. */
const pickedKey = (projectId: string) => `studio.issueTargets.${projectId}`;
function keptTargets(projectId: string): string[] | null {
	try {
		const kept = JSON.parse(localStorage.getItem(pickedKey(projectId)) ?? "null");
		return Array.isArray(kept) ? kept : null;
	} catch {
		return null;
	}
}
function keepTargets(projectId: string, ids: string[]): void {
	try {
		localStorage.setItem(pickedKey(projectId), JSON.stringify(ids));
	} catch {
		// Storage closed (a private window): the choice holds until the page reloads.
	}
}

/**
 * The Manager's New issue, on one screen. The person picks a kind and writes
 * under its template's headings, the agent improves the text when asked, and
 * only Create opens it: in GitHub, the tracker and Slack, whichever are ticked.
 */
export function NewIssue(props: { project: Project }) {
	const { project } = props;
	const [open, setOpen] = useState(false);
	const [kind, setKind] = useState<IssueKind>("feature");
	const [title, setTitle] = useState("");
	const [body, setBody] = useState("");
	const [block, setBlock] = useState("");
	const [blocks, setBlocks] = useState<string[]>([]);
	const [templates, setTemplates] = useState<IssueTemplates | null>(null);
	const [editingTemplates, setEditingTemplates] = useState(false);
	const [targets, setTargets] = useState<IssueTarget[]>([]);
	const [picked, setPicked] = useState<string[]>([]);
	/** The text before the agent's last rewrite, until the person keeps or undoes it. */
	const [before, setBefore] = useState<{ title: string; body: string } | null>(null);
	/** Whether the agent has written here, which is when asking for a change makes sense. */
	const [improved, setImproved] = useState(false);
	/** What the person has asked the agent to change so far, newest last. */
	const [asks, setAsks] = useState<string[]>([]);
	const [ask, setAsk] = useState("");
	/** The fragment of the text the person selected, for the next request. */
	const [quote, setQuote] = useState("");
	/** Screenshots and files to attach: sent once, then kept by the server. */
	const [files, setFiles] = useState<File[]>([]);
	const [filesId, setFilesId] = useState<string | undefined>();
	const [busy, setBusy] = useState<"" | "improving" | "creating">("");
	const [created, setCreated] = useState<Array<{ label: string; url: string }>>([]);
	const [error, setError] = useState("");

	useEffect(() => {
		if (!open) return;
		api.inventory(project.id).then(
			(inv) => setBlocks(inv.blocks.map((b) => b.name)),
			() => setBlocks([]),
		);
		api.issueTemplates(project.id).then(setTemplates, (e) => setError((e as Error).message));
		api.issueTargets(project.id).then(
			(list) => {
				setTargets(list);
				const ready = list.filter((t) => t.ready).map((t) => t.id as string);
				const kept = keptTargets(project.id)?.filter((id) => ready.includes(id));
				// The first time: the tracker when the project has one, else GitHub, as before.
				setPicked(kept?.length ? kept : ready.filter((id) => id !== "slack").slice(-1));
			},
			() => setTargets([]),
		);
	}, [open, project.id]);

	// The text starts as the template's headings, and follows the kind until the person writes.
	useEffect(() => {
		if (templates && !hasOwnText(body)) setBody(templateSkeleton(templates[kind].sections));
	}, [templates, kind, body]);

	/** Runs one step at a time and shows its error. True when it went through. */
	const run = async (what: "improving" | "creating", fn: () => Promise<void>) => {
		setBusy(what);
		setError("");
		try {
			await fn();
			return true;
		} catch (e) {
			setError((e as Error).message);
			return false;
		} finally {
			setBusy("");
		}
	};
	const addFiles = (list: FileList | File[]) => {
		setFiles([...files, ...Array.from(list)].slice(0, MAX_FILES));
		// The agent read the earlier set: a new one is sent again.
		setFilesId(undefined);
	};
	const encoded = () =>
		Promise.all(
			files.map(async (f) => ({ name: f.name || "pasted.png", data: await toBase64(f) })),
		);
	/** The agent rewrites the text to the template, or changes it as asked. */
	const improve = (change?: string) =>
		run("improving", async () => {
			const w = await api.writeIssue(project.id, {
				kind,
				title,
				details: body,
				...(block ? { block } : {}),
				...(change ? { current: { title, body }, change } : {}),
				...(filesId ? { filesId } : { files: await encoded() }),
			});
			setFilesId(w.filesId);
			setBefore({ title, body });
			setTitle(w.title);
			setBody(w.body);
			setImproved(true);
		});
	const change = (text: string) => {
		if (!text.trim()) return;
		void improve(quote ? `About this part: "${quote}"\n${text}` : text).then((done) => {
			if (!done) return;
			setAsks((list) => [...list, quote ? `"${short(quote)}": ${text.trim()}` : text.trim()]);
			setAsk("");
			setQuote("");
		});
	};
	const undo = () => {
		if (!before) return;
		setTitle(before.title);
		setBody(before.body);
		setBefore(null);
	};
	const reset = () => {
		setTitle("");
		setBody("");
		setBlock("");
		setFiles([]);
		setFilesId(undefined);
		setBefore(null);
		setImproved(false);
		setAsks([]);
		setQuote("");
		setOpen(false);
	};
	const toggle = (id: string) => {
		const next = picked.includes(id) ? picked.filter((p) => p !== id) : [...picked, id];
		setPicked(next);
		keepTargets(project.id, next);
	};
	const create = () =>
		run("creating", async () => {
			const result = await api.newIssue(project.id, {
				kind,
				title,
				body,
				to: picked as IssueTarget["id"][],
				...(filesId ? { filesId } : { files: await encoded() }),
			});
			setCreated((list) => [...result.created, ...list]);
			if (result.created.length || result.slack) markStep("issue-created");
			if (!result.failed.length) return reset();
			// What opened stays unticked, so pressing Create again doesn't open it twice.
			const failedIds = result.failed.map((f) => f.to as string);
			setPicked(picked.filter((id) => failedIds.includes(id)));
			setError(
				result.failed
					.map((f) => `${targets.find((t) => t.id === f.to)?.name ?? f.to}: ${f.error}`)
					.join("\n"),
			);
		});

	const pickedTargets = targets.filter((t) => picked.includes(t.id));
	const canCreate = !!title.trim() && hasOwnText(body) && pickedTargets.length > 0 && busy === "";
	const sections = templates ? Object.keys(templateHints(templates[kind].sections)).length : 0;
	const kindName = ISSUE_KINDS.find((k) => k.kind === kind)?.name;

	return (
		<section className="home-box new-issue" data-tour="home-issue">
			<div className="row row-middle">
				<span className="label">{open ? "New issue" : "Issues"}</span>
				{open ? (
					<button
						type="button"
						className="link-btn push-right"
						disabled={!templates}
						onClick={() => setEditingTemplates(true)}
					>
						<Icon name="pencil" size={14} /> Templates
					</button>
				) : (
					<button
						type="button"
						className="btn btn-outline btn-sm push-right"
						onClick={() => setOpen(true)}
					>
						<Icon name="plus" size={14} /> New issue
					</button>
				)}
			</div>
			{open && (
				<form
					className="new-issue-form"
					// Enter in a field never creates the issue: only the button does.
					onSubmit={(e) => e.preventDefault()}
					onPaste={(e) => {
						if (e.clipboardData.files.length) addFiles(e.clipboardData.files);
					}}
					onDragOver={(e) => e.preventDefault()}
					onDrop={(e) => {
						e.preventDefault();
						addFiles(e.dataTransfer.files);
					}}
				>
					<fieldset className="issue-kinds">
						<legend className="sr-only">Type</legend>
						{ISSUE_KINDS.map((k) => (
							<button
								key={k.kind}
								type="button"
								className={`kind-${k.kind}${kind === k.kind ? " on" : ""}`}
								aria-pressed={kind === k.kind}
								onClick={() => setKind(k.kind)}
							>
								<KindIcon kind={k.kind} />
								<span>
									<strong>{k.name}</strong>
									<span className="issue-kind-hint">{k.hint}</span>
								</span>
								<Icon name="check" size={16} className="issue-kind-tick" />
							</button>
						))}
					</fieldset>
					<label className="issue-field small">
						<span className="muted">Title</span>
						<input
							value={title}
							placeholder="Hero should show the price on mobile"
							onChange={(e) => setTitle(e.target.value)}
						/>
					</label>
					<div className="issue-field small">
						<span className="muted">Description</span>
						<IssueEditor
							value={body}
							onChange={setBody}
							onSelect={setQuote}
							hints={templates ? templateHints(templates[kind].sections) : undefined}
							before={before?.body}
							tools={
								<button
									type="button"
									className="issue-improve"
									aria-label="Improve with AI"
									disabled={!title.trim() || busy !== ""}
									title="The agent rewrites your text to the template and completes it from the project"
									onClick={() => void improve()}
								>
									<Icon name="sparkle" size={15} />
									<span>{busy === "improving" ? "The agent is writing…" : "Improve with AI"}</span>
								</button>
							}
							footer={
								<>
									<KindIcon kind={kind} small />
									<span>
										{kindName} template, {sections} sections
									</span>
									{!improved && (
										<span className="push-right issue-foot-tip">
											Write a few words, the agent does the rest.
										</span>
									)}
								</>
							}
						>
							{before && (
								<div className="issue-ai-bar small">
									<Icon name="sparkle" size={15} />
									<span>
										The agent improved your text. What it added or changed is marked green.
									</span>
									<span className="push-right row row-middle">
										<button type="button" className="btn btn-ghost btn-sm" onClick={undo}>
											<Icon name="undo" size={13} /> Undo
										</button>
										<button
											type="button"
											className="btn btn-outline btn-sm"
											onClick={() => setBefore(null)}
										>
											Keep
										</button>
									</span>
								</div>
							)}
						</IssueEditor>
					</div>
					{improved && (
						<>
							{asks.length > 0 && (
								<ul className="new-issue-asks muted small">
									{asks.map((a, i) => (
										// biome-ignore lint/suspicious/noArrayIndexKey: the same request may be asked twice
										<li key={i}>You asked: {a}</li>
									))}
								</ul>
							)}
							{quote && (
								<p className="new-issue-quote small">
									<span className="muted">About:</span> “{quote}”
									<button
										type="button"
										className="icon-btn icon-btn-sm"
										aria-label="Forget the selected part"
										onClick={() => setQuote("")}
									>
										<Icon name="close" size={10} />
									</button>
								</p>
							)}
							<div className="new-issue-ask">
								<input
									aria-label="Ask the agent to change it"
									placeholder={
										quote
											? "What to change in the selected part"
											: "Ask the agent to change it, or select a sentence first"
									}
									value={ask}
									onChange={(e) => setAsk(e.target.value)}
									onKeyDown={(e) => {
										if (e.key !== "Enter") return;
										e.preventDefault();
										if (busy === "") change(ask);
									}}
								/>
								<button
									type="button"
									className="icon-btn"
									aria-label="Send to the agent"
									title="Send to the agent"
									disabled={!ask.trim() || busy !== ""}
									onClick={() => change(ask)}
								>
									<Icon name={busy === "improving" ? "history" : "send"} size={16} />
								</button>
							</div>
							<div className="issue-chips">
								{QUICK_ASKS.map((q) => (
									<button
										key={q}
										type="button"
										className="issue-chip"
										disabled={busy !== ""}
										onClick={() => change(q)}
									>
										{q}
									</button>
								))}
							</div>
						</>
					)}
					<div className="issue-two">
						<div className="new-issue-files">
							{files.length < MAX_FILES && (
								<label
									className="icon-btn"
									title="Attach screenshots or files"
									aria-label="Attach screenshots or files"
								>
									<Icon name="paperclip" size={16} />
									<input
										type="file"
										multiple
										hidden
										accept="image/*,.pdf,.txt,.md,.json,.csv,.html,.log"
										onChange={(e) => {
											if (e.target.files) addFiles(e.target.files);
											e.target.value = "";
										}}
									/>
								</label>
							)}
							{files.map((f, i) => (
								// biome-ignore lint/suspicious/noArrayIndexKey: two pasted images share a name, their place tells them apart
								<span key={`${f.name}-${i}`} className="tag">
									{f.name || "pasted image"}
									<button
										type="button"
										className="icon-btn icon-btn-sm"
										aria-label={`Remove ${f.name || "the pasted image"}`}
										onClick={() => {
											setFiles(files.filter((_, j) => j !== i));
											setFilesId(undefined);
										}}
									>
										<Icon name="close" size={10} />
									</button>
								</span>
							))}
							{!files.length && (
								<span className="muted small">Add, paste or drop screenshots or files.</span>
							)}
						</div>
						<label className="issue-field small">
							<span className="muted">Block (optional, adds the pages it is on)</span>
							<select value={block} onChange={(e) => setBlock(e.target.value)}>
								<option value="">None</option>
								{blocks.map((b) => (
									<option key={b} value={b}>
										{b}
									</option>
								))}
							</select>
						</label>
					</div>
					<fieldset className="issue-field issue-targets small">
						<legend className="muted">Send to</legend>
						<div className="issue-target-list">
							{targets.map((t) => (
								<label
									key={t.id}
									className={`issue-target${picked.includes(t.id) ? " on" : ""}${t.ready ? "" : " off"}`}
								>
									<input
										type="checkbox"
										checked={picked.includes(t.id)}
										disabled={!t.ready}
										onChange={() => toggle(t.id)}
									/>
									<Icon name={TARGET_ICON[t.name] ?? "external"} size={16} />
									<strong>{t.name}</strong>
									<span className="issue-target-where">
										{t.ready ? t.where : "Set it up in Project settings"}
									</span>
								</label>
							))}
						</div>
						{picked.includes("slack") && (
							<span className="muted">
								{pickedTargets.length > 1
									? "Slack gets the title and the links to the new issues."
									: "Slack gets the title and the text."}
							</span>
						)}
					</fieldset>
					{error && <p className="error small">{error}</p>}
					<div className="issue-foot">
						<button type="button" className="btn btn-ghost btn-sm" onClick={reset}>
							Cancel
						</button>
						<button
							type="button"
							className="btn btn-accent btn-sm push-right"
							disabled={!canCreate}
							onClick={() => void create()}
						>
							{busy === "creating" ? "Creating…" : createLabel(pickedTargets)}
						</button>
					</div>
				</form>
			)}
			{!open && error && <p className="error small">{error}</p>}
			{created.length > 0 && (
				<ul className="home-rows">
					{created.map((c) => (
						<li key={c.url}>
							<a href={c.url} target="_blank" rel="noreferrer">
								{c.label} ↗
							</a>
							<span className="muted small push-right">just created</span>
						</li>
					))}
				</ul>
			)}
			{editingTemplates && templates && (
				<IssueTemplatesDialog
					projectId={project.id}
					templates={templates}
					kind={kind}
					onSaved={setTemplates}
					onClose={() => setEditingTemplates(false)}
				/>
			)}
		</section>
	);
}
