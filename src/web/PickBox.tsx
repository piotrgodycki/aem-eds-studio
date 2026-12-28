import { useState } from "react";
import { api, type ElementOn, type ElementStyle, type PickedElement } from "./api.js";
import { markStep } from "./firstSteps.js";
import { Icon } from "./Icon.js";
import { toBase64 } from "./ProjectView.js";
import { type ListedCase, TestScenarios } from "./TestScenarios.js";
import { reportsTo, useProject } from "./Tracker.js";

/** An element's values, as QA compares them with the design (DevTools' Computed tab). */
function ElementValues(props: { style: ElementStyle }) {
	const s = props.style;
	const swatch = (c: string) => (
		<span className="swatch" style={{ background: c.split(" ")[0] }} aria-hidden="true" />
	);
	const groups: Array<[string, Array<[string, React.ReactNode]>]> = [
		[
			"Box",
			[
				["Size", `${s.width} × ${s.height}`],
				["Margin", s.margin],
				["Padding", s.padding],
				...(s.radius !== "0px" ? [["Radius", s.radius] as [string, string]] : []),
			],
		],
		[
			"Type",
			[
				["Font", s.font],
				["Size", `${s.fontSize} / ${s.lineHeight}`],
				["Weight", s.fontWeight],
				...(s.letterSpacing !== "normal" ? [["Spacing", s.letterSpacing] as [string, string]] : []),
			],
		],
		[
			"Colour",
			[
				[
					"Text",
					<>
						{swatch(s.color)}
						{s.color}
					</>,
				],
				[
					"Background",
					<>
						{swatch(s.background)}
						{s.background}
					</>,
				],
			],
		],
	];
	return (
		<div className="element-values">
			{groups.map(([title, rows]) => (
				<section key={title}>
					<h4>{title}</h4>
					<dl>
						{rows.map(([k, val]) => (
							<div key={k}>
								<dt>{k}</dt>
								<dd>{val}</dd>
							</div>
						))}
					</dl>
				</section>
			))}
		</div>
	);
}

/** Save a screenshot of the element with its box and values drawn on, for a bug report. */
function ScreenshotButton(props: { id: string; on: ElementOn; element: PickedElement }) {
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const save = async () => {
		setBusy(true);
		setError("");
		try {
			const png = await api.elementShot(
				props.id,
				props.on,
				props.element.selector,
				props.element.width,
			);
			const a = document.createElement("a");
			a.href = URL.createObjectURL(png);
			a.download = `${props.on.name}-${props.element.selector
				.split(" > ")
				.at(-1)
				?.replace(/[^a-z0-9-]+/gi, "-")}.png`;
			a.click();
			URL.revokeObjectURL(a.href);
		} catch (e) {
			setError((e as Error).message);
		} finally {
			setBusy(false);
		}
	};
	return (
		<>
			<button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={save}>
				{busy ? (
					<span className="spinner spinner-sm" aria-hidden="true" />
				) : (
					<Icon name="download" size={14} />
				)}{" "}
				Screenshot
			</button>
			{error && <p className="error small">{error}</p>}
		</>
	);
}

/** The element's own screenshot is the fifth file a report can carry. */
const MAX_REPORT_FILES = 4;

interface SentFile {
	name: string;
	/** Base64. */
	data: string;
}

const sentFiles = (files: File[]): Promise<SentFile[]> =>
	Promise.all(files.map(async (f) => ({ name: f.name || "pasted.png", data: await toBase64(f) })));

/** Report the element to GitHub or the project's tracker: what's wrong (the box's text), its values and a screenshot. */
function ReportButton(props: {
	id: string;
	on: ElementOn;
	element: PickedElement;
	text: string;
	tests: ListedCase[];
	/** The reporter's own screenshots and files. */
	files: File[];
	preview?: string;
}) {
	const [busy, setBusy] = useState(false);
	const [issue, setIssue] = useState<{ label: string; url: string } | null>(null);
	const [error, setError] = useState("");
	const to = reportsTo(useProject(props.id));
	if (issue)
		return (
			<a className="btn btn-ghost btn-sm" href={issue.url} target="_blank" rel="noreferrer">
				{issue.label} ↗
			</a>
		);
	return (
		<>
			<button
				type="button"
				className="btn btn-outline btn-sm"
				disabled={busy || !props.text.trim()}
				title={
					props.text.trim()
						? `Open ${to === "GitHub" ? "an issue" : "a Bug"} in ${to} with what's wrong, the values, a screenshot and what you attached`
						: "Say what's wrong first"
				}
				onClick={async () => {
					setBusy(true);
					setError("");
					try {
						setIssue(
							await api.report(props.id, props.on, {
								...props.element,
								text: props.text,
								tests: props.tests,
								preview: props.preview,
								files: await sentFiles(props.files),
							}),
						);
						markStep("problem-reported");
					} catch (e) {
						setError((e as Error).message);
					} finally {
						setBusy(false);
					}
				}}
			>
				{busy ? (
					<span className="spinner spinner-sm" aria-hidden="true" />
				) : (
					to === "GitHub" && <Icon name="github" size={14} />
				)}{" "}
				Report to {to}
			</button>
			{error && <p className="error small">{error}</p>}
		</>
	);
}

/** The element just picked on the preview: its values, a screenshot, and what to change in it. */
export function PickBox(props: {
	id: string;
	on: ElementOn;
	preview?: string;
	element: PickedElement;
	/** Sends the text to the agent as a change; left out where nothing can be changed. */
	onAdd?: (text: string) => Promise<void>;
	/** Leaves the text on the element as a comment, for a person to read first. */
	onComment?: (text: string, files: SentFile[]) => Promise<void>;
	/** Enter leaves a comment instead of starting the agent (QA). */
	commentFirst?: boolean;
	onCancel: () => void;
}) {
	const [text, setText] = useState("");
	const [error, setError] = useState("");
	const [commenting, setCommenting] = useState(false);
	const [testing, setTesting] = useState(false);
	const [cases, setCases] = useState<ListedCase[]>([]);
	/** The reporter's own screenshots and files, sent with the report. */
	const [files, setFiles] = useState<File[]>([]);
	const addFiles = (list: FileList) =>
		setFiles([...files, ...Array.from(list)].slice(0, MAX_REPORT_FILES));
	const comment = async () => {
		if (!text.trim() || !props.onComment || commenting) return;
		setError("");
		setCommenting(true);
		try {
			await props.onComment(text.trim(), await sentFiles(files));
		} catch (e) {
			setError((e as Error).message);
			setCommenting(false);
		}
	};
	const picked = cases.filter((c) => c.picked && c.text.trim());
	const { element } = props;
	return (
		<form
			className="pick-box"
			onPaste={(e) => {
				if (e.clipboardData.files.length) addFiles(e.clipboardData.files);
			}}
			onDragOver={(e) => e.preventDefault()}
			onDrop={(e) => {
				e.preventDefault();
				addFiles(e.dataTransfer.files);
			}}
			onSubmit={async (e) => {
				e.preventDefault();
				if (props.commentFirst) return void comment();
				if (!text.trim() || !props.onAdd) return;
				try {
					await props.onAdd(text.trim());
				} catch (err) {
					setError((err as Error).message);
				}
			}}
		>
			<div className="pick-head small">
				<code>{element.selector.split(" > ").at(-1)}</code>
				{element.text && <span>“{element.text}”</span>}
				<span className="muted">· {element.device}</span>
				<button
					type="button"
					className="icon-btn icon-btn-sm push-right"
					aria-label="Close"
					title="Close"
					onClick={props.onCancel}
				>
					<Icon name="close" size={14} />
				</button>
			</div>
			{element.style && !testing && <ElementValues style={element.style} />}
			<div className="pick-ask">
				<input
					aria-label={props.onAdd ? "What should change in it" : "What's wrong with it"}
					placeholder={
						props.onAdd ? "What should change here, or what's wrong?" : "What's wrong here?"
					}
					value={text}
					onChange={(e) => setText(e.target.value)}
					// biome-ignore lint/a11y/noAutofocus: the box opens because you just picked this element
					autoFocus
				/>
				{props.onAdd && !props.commentFirst && (
					<button
						type="submit"
						className="send-btn"
						aria-label="Send to the agent as a change"
						title="Send to the agent as a change (Enter)"
						disabled={!text.trim()}
					>
						<Icon name="arrowUp" size={16} />
					</button>
				)}
			</div>
			{files.length > 0 && (
				<div className="pick-files">
					{files.map((f, i) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: two pasted images share a name, their place tells them apart
						<span key={`${f.name}-${i}`} className="tag">
							<Icon name="paperclip" size={12} /> {f.name || "pasted image"}
							<button
								type="button"
								className="icon-btn icon-btn-sm"
								aria-label={`Remove ${f.name || "the pasted image"}`}
								onClick={() => setFiles(files.filter((_, j) => j !== i))}
							>
								<Icon name="close" size={10} />
							</button>
						</span>
					))}
					<span className="muted small">
						go with the {props.onComment ? "comment or the report" : "report"}
					</span>
				</div>
			)}
			{testing && (
				<TestScenarios
					cases={cases}
					onChange={setCases}
					canSuggest={!!text.trim()}
					onSuggest={() => api.suggestTests(props.id, props.on, { ...element, text })}
				/>
			)}
			<div className="pick-foot">
				<span className="muted small">
					{props.commentFirst
						? "Enter leaves a comment"
						: props.onAdd
							? "Enter sends it to the agent as a change"
							: "The height depends on the sample text."}
				</span>
				{files.length < MAX_REPORT_FILES && (
					<label
						className="icon-btn icon-btn-sm pick-attach"
						title="Attach your own screenshots or files to the report. You can paste or drop them too"
						aria-label="Attach your own screenshots or files to the report"
					>
						<Icon name="paperclip" size={14} />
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
				<ScreenshotButton id={props.id} on={props.on} element={element} />
				<button
					type="button"
					className="btn btn-outline btn-sm"
					aria-expanded={testing}
					title="Scenarios and edge cases to check after the fix, for the bug"
					onClick={() => setTesting(!testing)}
				>
					<Icon name="check" size={14} /> What to test{picked.length ? ` (${picked.length})` : ""}
				</button>
				<ReportButton
					id={props.id}
					on={props.on}
					element={element}
					text={text}
					tests={picked}
					files={files}
					preview={props.preview}
				/>
				{props.onComment && (
					<button
						type="button"
						className={`btn btn-sm ${props.commentFirst ? "btn-accent" : "btn-outline"}`}
						disabled={!text.trim() || commenting}
						title="Leave it on this element for the team. The agent doesn't start"
						onClick={() => void comment()}
					>
						<Icon name="chat" size={14} /> Comment
					</button>
				)}
			</div>
			{error && <p className="error small">{error}</p>}
		</form>
	);
}
