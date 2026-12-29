/**
 * Changes waiting for a draft's next version. In review, what you ask for is
 * collected here; nothing runs until you choose to make the next version, which
 * takes them all at once. Kept per project in ~/.aem-eds-studio/notes/.
 */

import { randomUUID } from "node:crypto";
import path from "node:path";
import { readJson, writeJson } from "./json-file.js";
import { oneAtATime } from "./one-at-a-time.js";
import { studioHome } from "./paths.js";

/** The element of the block a change is about, picked in the preview. */
export interface PickedElement {
	/** From the block down, e.g. `.hero > div > h2`. */
	selector: string;
	/** Its text, cut short. */
	text: string;
	/** The device it was picked on, e.g. "iPhone 12 Pro · 390px". */
	device: string;
}

export interface Note {
	id: string;
	text: string;
	at: string;
	element?: PickedElement;
	/** The number of the review comment it came from (comments.ts). */
	comment?: number;
	/** That comment's pictures, as paths in the project the agent can read. */
	pictures?: string[];
}

type Notes = Record<string, Note[]>;

const file = (projectId: string) => path.join(studioHome(), "notes", `${projectId}.json`);

const read = (projectId: string) => readJson<Notes>(file(projectId), {});

const inTurn = oneAtATime();
const change = <T>(projectId: string, fn: (notes: Notes) => T): Promise<T> =>
	inTurn(async () => {
		const notes = await read(projectId);
		const result = fn(notes);
		await writeJson(file(projectId), notes);
		return result;
	});

export async function listNotes(projectId: string, draft: string): Promise<Note[]> {
	return (await read(projectId))[draft] ?? [];
}

export function addNote(
	projectId: string,
	draft: string,
	text: string,
	element?: PickedElement,
	from?: Pick<Note, "comment" | "pictures">,
): Promise<Note[]> {
	return change(projectId, (notes) => {
		notes[draft] = [
			...(notes[draft] ?? []),
			{
				id: randomUUID(),
				text,
				at: new Date().toISOString(),
				...(element ? { element } : {}),
				...from,
			},
		];
		return notes[draft];
	});
}

export function removeNotes(projectId: string, draft: string, ids: string[]): Promise<Note[]> {
	return change(projectId, (notes) => {
		notes[draft] = (notes[draft] ?? []).filter((n) => !ids.includes(n.id));
		if (!notes[draft].length) delete notes[draft];
		return notes[draft] ?? [];
	});
}

/**
 * The notes as one request for the agent: a single note as it is, several as a
 * list. A note about a picked element names it, so only that changes.
 */
export function asFeedback(notes: Note[]): string {
	const line = (n: Note) => {
		const text = n.element
			? `In \`${n.element.selector}\`${n.element.text ? ` ("${n.element.text}")` : ""}, seen on ${n.element.device}: ${n.text}`
			: n.text;
		return n.pictures?.length
			? `${text} (pictures to look at: ${n.pictures.map((p) => `\`${p}\``).join(", ")})`
			: text;
	};
	return notes.length === 1 ? line(notes[0]) : notes.map((n) => `- ${line(n)}`).join("\n");
}
