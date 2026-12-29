import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./Icon.js";
import { Markdown } from "./Markdown.js";
import { editor, type FunctionInfo, functionAt, type IRange, onNameClick } from "./monaco.js";

/** What a function does, under its name, after Cmd (or Ctrl) and a click on it. */
export function FunctionHint(props: {
	view: editor.IStandaloneCodeEditor;
	onOpen: (path: string, at: IRange) => void;
	onAsk: (at: IRange) => void;
}) {
	const { view } = props;
	const [info, setInfo] = useState<FunctionInfo | null>(null);
	const [node] = useState(() => document.createElement("div"));
	const shown = useRef<FunctionInfo | null>(null);
	shown.current = info;

	useEffect(() => {
		const clicks = onNameClick(view, async (position, follow) => {
			const now = shown.current;
			const again =
				now &&
				now.at.startLineNumber === position.lineNumber &&
				now.at.startColumn <= position.column &&
				now.at.endColumn >= position.column;
			const found = again ? null : await functionAt(view, position);
			setInfo(found);
			if (!found) follow();
		});
		const close = () => setInfo(null);
		const heard = [view.onDidChangeModel(close), view.onDidChangeModelContent(close)];
		const down = (e: PointerEvent) => {
			if (!node.contains(e.target as Node) && !e.metaKey && !e.ctrlKey) close();
		};
		const key = (e: KeyboardEvent) => e.key === "Escape" && close();
		window.addEventListener("pointerdown", down);
		window.addEventListener("keydown", key, true);
		return () => {
			clicks.dispose();
			for (const h of heard) h.dispose();
			window.removeEventListener("pointerdown", down);
			window.removeEventListener("keydown", key, true);
		};
	}, [view, node]);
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
				<p className="muted">Nobody described this function yet. This is how it starts:</p>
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
			{info.returns && (
				<p className="fn-returns">
					<span className="muted">Gives back</span> <span className="mono">{info.returns}</span>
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
						props.onAsk(info.at);
					}}
				>
					<Icon name="chat" size={13} /> {info.description ? "Ask the chat" : "Explain in chat"}
				</button>
			</footer>
		</section>,
		node,
	);
}
