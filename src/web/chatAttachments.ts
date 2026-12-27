/**
 * The attachments waiting in the chat's message box are kept per project on this
 * computer. Other screens add to them here, and the chat shows them when it opens.
 */
export const attachmentsKey = (projectId: string) => `studio:attachments:${projectId}`;

/** The words another screen puts in the message box, for the person to finish and send. */
const wordsKey = (projectId: string) => `studio:words:${projectId}`;
export function startMessage(projectId: string, text: string): void {
	try {
		sessionStorage.setItem(wordsKey(projectId), text);
	} catch {
		// Storage closed (a private window): the chat opens with an empty box.
	}
}
export function startedMessage(projectId: string): string {
	try {
		return sessionStorage.getItem(wordsKey(projectId)) ?? "";
	} catch {
		return "";
	}
}
export function forgetStartedMessage(projectId: string): void {
	try {
		sessionStorage.removeItem(wordsKey(projectId));
	} catch {
		// Nothing was kept.
	}
}

/** An issue or a pull request as the chat attaches it. */
interface CardAttachment {
	kind: "issue" | "pull";
	number: number;
	title: string;
}

/** Puts a card from the Work board into the message box, once. */
export function attachCard(
	projectId: string,
	card: { kind: "issue" | "pr"; number: number; title: string },
	store: Pick<Storage, "getItem" | "setItem"> = localStorage,
): void {
	const next: CardAttachment = {
		kind: card.kind === "pr" ? "pull" : "issue",
		number: card.number,
		title: card.title,
	};
	let waiting: Array<{ kind: string; number?: number }> = [];
	try {
		const kept = JSON.parse(store.getItem(attachmentsKey(projectId)) ?? "[]");
		if (Array.isArray(kept)) waiting = kept;
	} catch {
		// What was kept can't be read: start the list again with this card.
	}
	if (waiting.some((a) => a.kind === next.kind && a.number === next.number)) return;
	try {
		store.setItem(attachmentsKey(projectId), JSON.stringify([...waiting, next]));
	} catch {
		// Storage closed (a private window): the chat opens without the card.
	}
}
