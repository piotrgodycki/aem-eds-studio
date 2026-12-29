import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./Icon.js";
import { Markdown } from "./Markdown.js";
import { editor, type FunctionInfo, functionAt, type IRange, onNameClick } from "./monaco.js";

const covers = (at: IRange, line: number, column: number) =>
	at.startLineNumber === line && at.startColumn <= column && at.endColumn >= column;

/** What a function does, under its name, after Cmd (or Ctrl) and a click on it. */
export function FunctionHint(props: {
	projectId: string;
	view: editor.IStandaloneCodeEditor;
	onOpen: (path: string, at: IRange) => void;
	onAsk: (line: number, question: string) => void;
}) {
	const { projectId, view } = props;
	const [info, setInfo] = useState<FunctionInfo | null>(null);
	const [node] = useState(() => document.createElement("div"));
	const shown = useRef(info);
	shown.current = info;

	useEffect(() => {
		// Only the latest click opens a card.
		let latest = 0;
		const close = () => {
			latest++;
			setInfo(null);
		};
		const clicks = onNameClick(view, async (position, follow) => {
			const open = shown.current?.at;
			close();
			const model = view.getModel();
			// A second click on the same name goes to its definition.
			if (!model || (open && covers(open, position.lineNumber, position.column))) return follow();
			const click = latest;
			const found = await functionAt(projectId, model, position).catch(() => null);
			if (click !== latest) return;
			if (found) setInfo(found);
			else follow();
		});
		const heard = [clicks, view.onDidChangeModel(close), view.onDidChangeModelContent(close)];
		const press = (e: PointerEvent) => {
			const following = e.metaKey || e.ctrlKey;
			if (!following && !node.contains(e.target as Node)) close();
		};
		const key = (e: KeyboardEvent) => {
			if (e.key === "Escape") close();
		};
		window.addEventListener("pointerdown", press, true);
		window.addEventListener("keydown", key, true);
		return () => {
			latest++;
			for (const h of heard) h.dispose();
			window.removeEventListener("pointerdown", press, true);
			window.removeEventListener("keydown", key, true);
		};
	}, [projectId, view, node]);
	useEffect(() => {
		if (!info) return;
		const widget: editor.IContentWidget = {
			allowEditorOverflow: true,
			getId: () => "studio.function-hint",
			getDomNode: () => node,
			getPosition: () => ({
				position: { lineNumber: info.at.startLineNumber, column: info.at.startColumn },
				preference: [
					editor.ContentWidgetPositionPreference.BELOW,
					editor.ContentWidgetPositionPreference.ABOVE,
				],
			}),
		};
		view.addContentWidget(widget);
		return () => view.removeContentWidget(widget);
	}, [view, info, node]);

	if (!info) return null;
	const { definition } = info;
	return createPortal(
		<section className="fn-hint" aria-label={`What ${info.name} does`}>
			<header>
				<strong className="mono">{info.name}</strong>
				<span className="muted small">
					{definition
						? `${definition.path}, line ${definition.at.startLineNumber}`
						: "Built into the browser"}
				</span>
				<button
					type="button"
					className="icon-btn icon-btn-sm"
					aria-label="Close"
					onClick={() => setInfo(null)}
				>
					<Icon name="close" size={13} />
				</button>
			</header>
			{info.description ? (
				<Markdown text={info.description} />
			) : (
				<p className="muted">
					{info.mdn ? "What it does is on MDN." : "Nobody described this function yet."}
					{definition && " This is how it starts:"}
				</p>
			)}
			{!info.description && definition && <pre>{definition.start}</pre>}
			{info.params.length > 0 && (
				<dl>
					{info.params.map((p) => (
						<div key={p.name}>
							<dt className="mono">{p.name}</dt>
							<dd>{p.text}</dd>
						</div>
					))}
				</dl>
			)}
			{(info.returns || info.type) && (
				<p>
					<span className="muted">Gives back:</span>{" "}
					{info.returns || <span className="mono">{info.type}</span>}
				</p>
			)}
			<footer>
				{definition && (
					<button
						type="button"
						className="btn btn-outline btn-sm"
						onClick={() => {
							setInfo(null);
							props.onOpen(definition.path, definition.at);
						}}
					>
						Go to definition <kbd>F12</kbd>
					</button>
				)}
				{info.mdn && (
					<a className="btn btn-outline btn-sm" href={info.mdn} target="_blank" rel="noreferrer">
						Read on MDN <Icon name="external" size={12} />
					</a>
				)}
				<button
					type="button"
					className="btn btn-outline btn-sm"
					onClick={() => {
						setInfo(null);
						props.onAsk(info.at.startLineNumber, `What does ${info.name} do?`);
					}}
				>
					<Icon name="chat" size={13} /> {info.description ? "Ask the chat" : "Explain in chat"}
				</button>
			</footer>
		</section>,
		node,
	);
}
