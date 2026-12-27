import { useEffect, useLayoutEffect, useRef } from "react";
import { api, type ChatThread } from "./api.js";
import { markSeen, THREADS_CHANGED } from "./ThreadLinks.js";

/**
 * Keeps a thread on screen up to date: reads it again while the agent answers,
 * marks its answers as seen and tells the side menu. `shown` is false while the
 * thread is kept but out of sight. Returns whether an answer is awaited.
 */
export function useAnswers(
	projectId: string,
	thread: ChatThread | null,
	setThread: (t: ChatThread) => void,
	shown = true,
): boolean {
	const waiting = !!thread?.messages.some((m) => m.jobId || m.queued);
	useEffect(() => {
		if (!thread || !waiting) return;
		// An answer to an old read must not bring back a thread that was left meanwhile.
		let left = false;
		const t = setTimeout(
			() =>
				api.chat(projectId, thread.id).then(
					(next) => !left && setThread(next),
					() => {},
				),
			1500,
		);
		return () => {
			left = true;
			clearTimeout(t);
		};
	}, [projectId, thread, waiting, setThread]);
	const threadId = thread?.id;
	const answeredAt = thread?.messages.findLast((m) => m.role === "agent" && !m.jobId)?.at;
	useEffect(() => {
		if (shown && threadId && answeredAt) markSeen(projectId, threadId, answeredAt);
	}, [projectId, threadId, answeredAt, shown]);
	// biome-ignore lint/correctness/useExhaustiveDependencies: tell the side menu when this thread starts or stops working
	useEffect(() => {
		window.dispatchEvent(new Event(THREADS_CHANGED));
	}, [waiting]);
	return waiting;
}

/** A message box that grows with its text, up to a limit, then scrolls. */
export function useGrowingBox(text: string) {
	const box = useRef<HTMLTextAreaElement>(null);
	// biome-ignore lint/correctness/useExhaustiveDependencies: measure again whenever the text changes
	useLayoutEffect(() => {
		const el = box.current;
		if (!el) return;
		el.style.height = "auto";
		// Out of sight it has no height to measure.
		if (!el.scrollHeight) return;
		el.style.height = `${Math.min(el.scrollHeight, 240)}px`;
		// A scrollbar only once the text no longer fits.
		el.style.overflowY = el.scrollHeight > 240 ? "auto" : "hidden";
	}, [text]);
	return box;
}
