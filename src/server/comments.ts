/**
 * Comments left on a draft in review, each pinned to an element. Unlike a note
 * (notes.ts) a comment starts no agent: it waits until a person asks for the fix
 * or resolves it, and the ones still open go into the pull request. Kept per
 * project in ~/.aem-eds-studio/comments/. Their pictures are in the project's
 * tmp/, where the agent can read them.
 */

import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { PickedElement } from "./notes.js";
import { oneAtATime } from "./one-at-a-time.js";
import { studioHome } from "./paths.js";
import { InputError, type WorkRole } from "./validate.js";

export interface Comment {
	id: string;
	/** Its number for good: the pin on the preview and the pull request show it too. */
	n: number;
	text: string;
	/** The role of the person who left it. */
	role: WorkRole;
	at: string;
	element: PickedElement;
	/** File names in commentFilesDir. */
	pictures: string[];
	/** When the agent was last asked to fix it. It stays open until a person has checked. */
	askedAt?: string;
	resolved?: boolean;
}

type Comments = Record<string, Comment[]>;

export const commentFilesDir = (draft: string) => path.join("tmp", "eds-cli", "comments", draft);

const file = (projectId: string) => path.join(studioHome(), "comments", `${projectId}.json`);

async function read(projectId: string): Promise<Comments> {
	if (!existsSync(file(projectId))) return {};
	return JSON.parse(await readFile(file(projectId), "utf-8")) as Comments;
}

const inTurn = oneAtATime();

/** Changes a draft's comments as they are on disk now, and answers them. */
const change = (
	projectId: string,
	draft: string,
	next: (comments: Comment[]) => Comment[],
): Promise<Comment[]> =>
	inTurn(async () => {
		const all = await read(projectId);
		const comments = next(all[draft] ?? []);
		if (comments.length) all[draft] = comments;
		else delete all[draft];
		await mkdir(path.dirname(file(projectId)), { recursive: true });
		const tmp = `${file(projectId)}.${process.pid}.tmp`;
		await writeFile(tmp, `${JSON.stringify(all, null, 2)}\n`);
		await rename(tmp, file(projectId));
		return comments;
	});

export async function listComments(projectId: string, draft: string): Promise<Comment[]> {
	return (await read(projectId))[draft] ?? [];
}

export async function addComment(
	projectId: string,
	projectPath: string,
	draft: string,
	comment: Pick<Comment, "text" | "role" | "element">,
	pictures: Array<{ name: string; bytes: Buffer }>,
): Promise<Comment[]> {
	const id = randomUUID();
	const dir = path.join(projectPath, commentFilesDir(draft));
	const names = pictures.map((p, i) => `${id}-${i + 1}${path.extname(p.name).toLowerCase()}`);
	if (names.length) await mkdir(dir, { recursive: true });
	for (const [i, name] of names.entries()) await writeFile(path.join(dir, name), pictures[i].bytes);
	return change(projectId, draft, (comments) => [
		...comments,
		{
			id,
			n: Math.max(0, ...comments.map((c) => c.n)) + 1,
			...comment,
			at: new Date().toISOString(),
			pictures: names,
		},
	]);
}

export const resolveComment = (projectId: string, draft: string, id: string, resolved: boolean) =>
	change(projectId, draft, (comments) => {
		if (!comments.some((c) => c.id === id)) throw new InputError("That comment is gone.");
		return comments.map((c) => (c.id === id ? { ...c, resolved } : c));
	});

export const markAsked = (projectId: string, draft: string, ids: string[]) =>
	change(projectId, draft, (comments) =>
		comments.map((c) => (ids.includes(c.id) ? { ...c, askedAt: new Date().toISOString() } : c)),
	);

/** A discarded draft takes its comments and their pictures with it. */
export async function dropComments(projectId: string, projectPath: string, draft: string) {
	await change(projectId, draft, () => []);
	await rm(path.join(projectPath, commentFilesDir(draft)), { recursive: true, force: true });
}

const ROLE_NAMES: Record<WorkRole, string> = {
	manager: "Manager",
	developer: "DEV",
	qa: "QA",
	devops: "DevOps",
	content: "Author",
};

/** One line that can't add tags or end a code span in the pull request. */
const line = (text: string) => text.replace(/\s+/g, " ").replace(/</g, "&lt;").trim();
const code = (text: string) => `\`${text.replace(/[`\s]+/g, " ").trim()}\``;

/** What the review left open, for the developer. `pictures` are links, null for one that didn't upload. */
export function commentsSection(
	comments: Array<Omit<Comment, "pictures"> & { pictures: Array<string | null> }>,
): string {
	return [
		"## Open comments",
		"",
		"Left in the studio's review and not resolved yet.",
		"",
		...comments.flatMap((c) => [
			`- [ ] **${c.n}, ${ROLE_NAMES[c.role]}:** ${line(c.text)} (${code(c.element.selector)}, ${line(c.element.device)})`,
			...c.pictures.map((url) =>
				url
					? `\n  ![Picture for comment ${c.n}](${url})\n`
					: "\n  Its picture couldn't be uploaded, it is in the studio's review.\n",
			),
		]),
	]
		.join("\n")
		.trim();
}
