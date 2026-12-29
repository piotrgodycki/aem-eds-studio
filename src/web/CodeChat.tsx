import { useCallback, useEffect, useRef, useState } from "react";
import { AgentChips } from "./AgentChips.js";
import { JOB_SEEN } from "./AgentsPalette.js";
import { api, type ChatThread, type CodeQuote, type ModelChoice, type Project } from "./api.js";
import { Message } from "./ChatView.js";
import { Icon } from "./Icon.js";
import { useAnswers, useGrowingBox } from "./openThread.js";
import { href } from "./router.js";
import { useWorkRole } from "./workRole.js";

/** "article.js, lines 10-13", for the chip of a selection. */
const labelOf = (q: CodeQuote) =>
	`${q.path.split("/").at(-1)}, ${q.start === q.end ? `line ${q.start}` : `lines ${q.start}-${q.end}`}`;

/**
 * The chat under the editor: the selected code goes along with the message, and
 * the answer comes here, so the person stays on the file. The conversation is a
 * thread like any other.
 */
export function CodeChat(props: {
	project: Project;
	quote: CodeQuote | null;
	/** Put in the message box, unless something is typed there already. */
	question?: { text: string };
	/** Kept, with its conversation and what was typed, but out of sight. */
	hidden: boolean;
	onRemoveQuote: () => void;
	onClose: () => void;
}) {
	const { project, quote, question, hidden } = props;
	const [workRole] = useWorkRole();
	const [thread, setThread] = useState<ChatThread | null>(null);
	const [text, setText] = useState("");
	const [model, setModel] = useState<ModelChoice>({});
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");

	const box = useGrowingBox(text);
	useEffect(() => {
		if (!question) return;
		setText((typed) => (typed.trim() ? typed : question.text));
		box.current?.focus();
	}, [question, box]);
	useAnswers(project.id, thread, setThread, !hidden);
	// The answer lands here, in sight, so the agents palette needn't announce it over the code.
	const working = thread?.messages.find((m) => m.jobId)?.jobId;
	const ran = useRef<string>(undefined);
	useEffect(() => {
		if (working) {
			ran.current = working;
			return;
		}
		if (ran.current && thread && !hidden)
			window.dispatchEvent(new CustomEvent(JOB_SEEN, { detail: ran.current }));
		ran.current = undefined;
	}, [working, thread, hidden]);
	const last = thread?.messages.at(-1);
	// The newest message is in sight, also when its answer lands.
	const toEnd = useCallback((el: HTMLLIElement | null) => el?.scrollIntoView({ block: "end" }), []);

	const send = async () => {
		if (!text.trim() || busy) return;
		setBusy(true);
		setError("");
		try {
			const r = await api.sendChat(project.id, {
				thread: thread?.id,
				text,
				...(quote ? { code: [quote] } : {}),
				...(workRole ? { role: workRole } : {}),
				...model,
			});
			setText("");
			props.onRemoveQuote();
			setThread(await api.chat(project.id, r.thread.id));
		} catch (e) {
			setError((e as Error).message);
		} finally {
			setBusy(false);
		}
	};

	const close = (
		<button
			type="button"
			className="icon-btn icon-btn-sm code-chat-close"
			aria-label="Close the chat"
			title="Close (Esc)"
			onClick={props.onClose}
		>
			<Icon name="close" size={14} />
		</button>
	);
	return (
		<section className="code-chat" aria-label="Chat about the code" hidden={hidden}>
			{thread && (
				<>
					<div className="code-chat-head small">
						<strong>{thread.title}</strong>
						<a href={href.thread(project.id, thread.id)}>Open in Chat</a>
						<button type="button" className="code-chat-link" onClick={() => setThread(null)}>
							New thread
						</button>
						{close}
					</div>
					<ol className="chat-log code-chat-log">
						{thread.messages.map((m) => (
							<Message
								key={`${m.role}-${m.at}-${m.jobId ?? ""}`}
								project={project}
								threadId={thread.id}
								m={m}
								latest={m === last}
								held={thread.held}
							/>
						))}
						<li key={`${last?.at}-${last?.jobId}`} ref={toEnd} aria-hidden="true" />
					</ol>
				</>
			)}
			<form
				className="composer"
				onSubmit={(e) => {
					e.preventDefault();
					void send();
				}}
			>
				{!thread && close}
				{quote && (
					<div className="row composer-attachments">
						<span className="tag" title={quote.path}>
							<Icon name="code" size={12} /> {labelOf(quote)}
							<button
								type="button"
								className="icon-btn"
								aria-label={`Remove ${labelOf(quote)}`}
								onClick={props.onRemoveQuote}
							>
								×
							</button>
						</span>
					</div>
				)}
				<textarea
					ref={box}
					rows={1}
					placeholder={
						quote ? "Ask about this code, or say what to change…" : "Ask, or select more code…"
					}
					aria-label="Message about the code"
					value={text}
					onChange={(e) => setText(e.target.value)}
					onKeyDown={(e) => {
						if (e.key === "Escape") props.onClose();
						if (e.key === "Enter" && !e.shiftKey) {
							e.preventDefault();
							void send();
						}
					}}
				/>
				<div className="row composer-foot">
					<AgentChips value={model} onChange={setModel} projectAgent={project.model?.agent} />
					<button
						type="submit"
						className="send-btn push-right"
						aria-label={busy ? "Sending" : "Send"}
						disabled={busy || !text.trim()}
					>
						<Icon name="arrowUp" size={18} />
					</button>
				</div>
				{error && <p className="msg-error small">{error}</p>}
			</form>
		</section>
	);
}
