import { useCallback, useEffect, useRef, useState } from "react";
import { api, type CodeState, type Project } from "./api.js";
import { CodeChanges } from "./CodeChanges.js";
import { CodeTree } from "./CodeTree.js";
import { type OpenFile, useCodeFiles } from "./codeFiles.js";
import { FileIcon } from "./FileIcon.js";
import { Icon } from "./Icon.js";
import { EDITOR_OPTIONS, editor, type IRange, onFollow, setSources } from "./monaco.js";

/** How often git and the open file are read again: another editor may change them too. */
const READ_EVERY_MS = 4000;

/**
 * The Code screen: the project's own files in VS Code's editor, and what isn't
 * committed yet as a diff with the way to a pull request.
 */
export function Code(props: { project: Project; file?: string }) {
	const { project, file } = props;
	const [files, { tabs, active, saves }] = useCodeFiles(project.id);
	const [code, setCode] = useState<CodeState | null>(null);
	const [view, setView] = useState<"edit" | "changes">("edit");
	const [error, setError] = useState("");
	/** Where a followed definition is, for the editor to show once its file is open. */
	const [goTo, setGoTo] = useState<IRange>();

	const read = useCallback(
		() =>
			api.code(project.id).then(
				(state) => {
					// The same answer keeps the same object, so the lists don't render again.
					setCode((old) => (JSON.stringify(old) === JSON.stringify(state) ? old : state));
					setError("");
				},
				(e: Error) => setError(e.message),
			),
		[project.id],
	);
	const open = useCallback(
		(path: string, at?: IRange) =>
			void files.open(path).then(
				() => setGoTo(at),
				(e: Error) => setError(e.message),
			),
		[files],
	);

	useEffect(() => {
		if (file) open(file);
	}, [file, open]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: a save changes what git says
	useEffect(() => void read(), [read, saves]);
	const activePath = active?.path;
	useEffect(() => {
		const again = () => {
			if (document.hidden) return;
			void read();
			if (activePath) files.refresh(activePath).catch(() => {});
		};
		const timer = setInterval(again, READ_EVERY_MS);
		window.addEventListener("focus", again);
		return () => {
			clearInterval(timer);
			window.removeEventListener("focus", again);
		};
	}, [read, files, activePath]);

	// Completions read the project once, and again when it may have changed as a whole.
	const branch = code?.branch;
	useEffect(() => {
		if (branch === undefined) return;
		const load = () =>
			api.codeSources(project.id).then(
				(sources) => setSources(project.id, sources),
				() => {},
			);
		void load();
		window.addEventListener("focus", load);
		return () => window.removeEventListener("focus", load);
	}, [project.id, branch]);
	useEffect(() => {
		const following = onFollow(project.id, open);
		return () => following.dispose();
	}, [project.id, open]);

	if (!code) return error ? <p className="error">{error}</p> : <p className="muted">Loading…</p>;
	const showChanges = () => {
		setView("changes");
		// The diff starts on a file that has one.
		if (!code.changes.some((c) => c.path === activePath) && code.changes[0])
			open(code.changes[0].path);
	};
	return (
		<section className="code-screen">
			<div className="code-bar">
				<h2>Code</h2>
				<span
					className="muted small code-branch"
					title="The branch checked out in the project's folder"
				>
					<Icon name="branch" size={14} /> {code.branch ?? "no branch"}
				</span>
				{view === "edit" && <NewFile onCreate={(path) => files.create(path)} />}
				<fieldset className="device-switch">
					<legend className="sr-only">Show</legend>
					<button
						type="button"
						aria-pressed={view === "edit"}
						className={view === "edit" ? "on" : ""}
						onClick={() => setView("edit")}
					>
						Edit
					</button>
					<button
						type="button"
						aria-pressed={view === "changes"}
						className={view === "changes" ? "on" : ""}
						onClick={showChanges}
					>
						Changes{" "}
						{code.changes.length > 0 && <span className="count">{code.changes.length}</span>}
					</button>
				</fieldset>
			</div>
			{error && <p className="error small code-note">{error}</p>}
			<div className="code-body">
				<div className="code-side">
					{view === "edit" ? (
						<CodeTree files={code.files} changes={code.changes} active={activePath} onOpen={open} />
					) : (
						<CodeChanges
							project={project}
							code={code}
							active={activePath}
							onOpen={open}
							onRevert={(path) => files.revert(path)}
							saveAll={() => files.saveAll()}
							onCommitted={() => {
								void read();
								if (activePath) files.refresh(activePath).catch(() => {});
							}}
						/>
					)}
				</div>
				<div className="code-main">
					{view === "edit" && tabs.length > 0 && (
						<div className="code-tabs">
							{tabs.map((f) => (
								<span key={f.path} className={`code-tab${f === active ? " on" : ""}`}>
									<button type="button" title={f.path} onClick={() => open(f.path)}>
										<FileIcon path={f.path} />
										{f.path.split("/").at(-1)}
									</button>
									<button
										type="button"
										className="icon-btn icon-btn-sm"
										aria-label={`Close ${f.path}`}
										onClick={() => void files.close(f.path)}
									>
										<Icon name="close" size={12} />
									</button>
								</span>
							))}
						</div>
					)}
					{active?.state === "conflict" && (
						<div className="code-clash small">
							<span>This file was changed outside the studio too.</span>
							<button
								type="button"
								className="btn btn-outline btn-sm"
								onClick={() => void files.loadTheirs(active.path)}
							>
								Load that version
							</button>
							<button
								type="button"
								className="btn btn-outline btn-sm"
								onClick={() => void files.keepMine(active.path)}
							>
								Keep mine
							</button>
						</div>
					)}
					{!active && <p className="muted code-empty">Pick a file to open it here.</p>}
					{active && !active.model && (
						<p className="muted code-empty">
							This file isn't text, or it is too long to edit here.
						</p>
					)}
					{active?.model &&
						(view === "edit" ? (
							<Editor file={active} goTo={goTo} onSave={() => void files.save(active.path)} />
						) : (
							<Diff key={active.path} file={active} />
						))}
					{active && (
						<div className="code-foot muted small">
							<span className="mono">{active.path}</span>
							<SaveState file={active} />
						</div>
					)}
				</div>
			</div>
		</section>
	);
}

const SAVE_LABEL: Record<OpenFile["state"], string> = {
	saved: "Saved",
	unsaved: "Saving…",
	conflict: "Not saved",
	failed: "Not saved",
};

function SaveState(props: { file: OpenFile }) {
	const { state, error, version } = props.file;
	if (version === null && state === "saved") return <span className="push-right">Deleted</span>;
	const bad = state === "conflict" || state === "failed";
	return (
		<span className={`push-right${bad ? " error" : ""}`} role="status">
			{SAVE_LABEL[state]}
			{error && `: ${error}`}
		</span>
	);
}

/** A new file by its path in the project; its folders are made too. */
function NewFile(props: { onCreate: (path: string) => Promise<void> }) {
	const [path, setPath] = useState<string | null>(null);
	const [error, setError] = useState("");
	if (path === null)
		return (
			<button type="button" className="btn btn-ghost btn-sm" onClick={() => setPath("")}>
				<Icon name="plus" size={14} /> New file
			</button>
		);
	return (
		<form
			className="code-new"
			onSubmit={(e) => {
				e.preventDefault();
				props.onCreate(path.trim()).then(
					() => {
						setPath(null);
						setError("");
					},
					(err: Error) => setError(err.message),
				);
			}}
		>
			<input
				className="mono"
				aria-label="Path of the new file"
				placeholder="blocks/cards/cards.js"
				value={path}
				onChange={(e) => setPath(e.target.value)}
				onKeyDown={(e) => e.key === "Escape" && setPath(null)}
				// biome-ignore lint/a11y/noAutofocus: the field opens because New file was just pressed
				autoFocus
			/>
			<button type="submit" className="btn btn-outline btn-sm" disabled={!path.trim()}>
				Create
			</button>
			{error && <span className="error small">{error}</span>}
		</form>
	);
}

/** Where each file was scrolled to and its cursor, for when its tab is opened again. */
const viewStates = new WeakMap<editor.ITextModel, editor.ICodeEditorViewState | null>();

function Editor(props: { file: OpenFile; goTo?: IRange; onSave: () => void }) {
	const { goTo } = props;
	const { model } = props.file;
	const deleted = props.file.version === null;
	const box = useRef<HTMLDivElement>(null);
	const [view, setView] = useState<editor.IStandaloneCodeEditor | null>(null);
	useEffect(() => {
		if (!box.current) return;
		const made = editor.create(box.current, { ...EDITOR_OPTIONS, theme: "studio", model: null });
		setView(made);
		return () => made.dispose();
	}, []);
	useEffect(() => {
		if (!view || !model) return;
		view.setModel(model);
		view.restoreViewState(viewStates.get(model) ?? null);
		view.focus();
		return () => {
			viewStates.set(model, view.saveViewState());
		};
	}, [view, model]);
	useEffect(() => {
		view?.updateOptions({ readOnly: deleted });
	}, [view, deleted]);
	useEffect(() => {
		if (!view || !goTo) return;
		view.setSelection(goTo);
		view.revealRangeInCenter(goTo);
	}, [view, goTo]);
	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: the editor inside takes the keys, this only hears Save
		<div
			className="code-editor"
			ref={box}
			onKeyDown={(e) => {
				if ((e.metaKey || e.ctrlKey) && e.key === "s") {
					e.preventDefault();
					props.onSave();
				}
			}}
		/>
	);
}

/** The last commit on the left, the file as it is now on the right, where it can be edited too. */
function Diff(props: { file: OpenFile }) {
	const { model, head } = props.file;
	const deleted = props.file.version === null;
	const box = useRef<HTMLDivElement>(null);
	useEffect(() => {
		if (!box.current || !model) return;
		const before = editor.createModel(head ?? "", model.getLanguageId());
		const view = editor.createDiffEditor(box.current, {
			...EDITOR_OPTIONS,
			theme: "studio",
			readOnly: deleted,
			renderOverviewRuler: false,
			wordWrap: "on",
		});
		view.setModel({ original: before, modified: model });
		return () => {
			view.dispose();
			before.dispose();
		};
	}, [model, head, deleted]);
	return <div className="code-editor" ref={box} />;
}
