import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { openChangeContext } from "./changes.js";
import { aemSite } from "./content-link.js";
import { firstPaused, issueForChat, pullForChat } from "./github.js";
import { getJob, type Job, liveJobsOn, startJob, stopJob, waitForJob } from "./jobs.js";
import { refreshLinked } from "./linked.js";
import { studioHome } from "./paths.js";
import { getProject } from "./projects.js";
import { InputError, type WorkRole } from "./validate.js";

/**
 * The project's chat. The studio keeps the threads; each message is one
 * `eds ask` turn (aem-eds-kit 0.4.81+), which keeps the agent read-only and
 * inside the project. The earlier turns and attachments go in with it, since
 * eds keeps no conversation. An action the agent proposes is only shown: the
 * page runs it after the user says yes.
 */

export type ChatAction =
	| { type: "block" | "refine"; name: string; design?: string; feedback?: string }
	/** A change to a page's content in DA or AEM (eds content propose), shown before and after to accept. */
	| { type: "content"; path: string; change: string }
	/** A change to any project files (eds change), made on a copy and shown as a diff to accept. */
	| { type: "change"; change: string };

interface ChatMessage {
	role: "user" | "agent";
	text: string;
	at: string;
	/** What went along with a user's message, e.g. "PR #14 Hero block". */
	attachments?: string[];
	/** The `eds ask` job answering this message, while it runs. */
	jobId?: string;
	/** Sent while the agent was busy: answered together with the others, in the next turn. */
	queued?: boolean;
	/** Images attached to the message, by their path in the project (for the page to show). */
	images?: string[];
	/** A queued message's attachments, kept until its turn starts. */
	pending?: Attachment[];
	action?: ChatAction;
	/**
	 * The developer said yes in words to the proposal before this answer: that
	 * action, and the job it started (a change runs at once; a new block opens
	 * its form in the page).
	 */
	confirmed?: { action: ChatAction; jobId?: string };
	/** Its proposal was run with the check: the job it started (none for a new block's form). */
	ran?: { jobId?: string; at: string; ticket?: unknown };
	/** The turn failed: the agent's error instead of an answer. */
	error?: string;
}

type Attachment = { title: string; text: string };

export interface Thread {
	id: string;
	title: string;
	createdAt: string;
	updatedAt: string;
	agent?: string;
	model?: string;
	/** The role of the person writing, told to the agent every turn. */
	role?: WorkRole;
	/** The issues and pull requests attached so far: the cards its agent works on, in this repository. */
	cards?: number[];
	repo?: string;
	/** The paused card it waits for: nothing starts here until that card is resumed. */
	held?: number;
	/** The change a pause ended, by its job: resuming makes it again. */
	interrupted?: string;
	messages: ChatMessage[];
}

const file = (projectId: string) => path.join(studioHome(), "chats", `${projectId}.json`);

async function readThreads(projectId: string): Promise<Thread[]> {
	if (!existsSync(file(projectId))) return [];
	try {
		const threads = JSON.parse(await readFile(file(projectId), "utf-8")) as Thread[];
		for (const t of threads) dropLostTurns(t);
		return threads;
	} catch {
		return [];
	}
}

async function writeThreads(projectId: string, threads: Thread[]) {
	await mkdir(path.dirname(file(projectId)), { recursive: true });
	const tmp = `${file(projectId)}.${process.pid}.tmp`;
	await writeFile(tmp, `${JSON.stringify(threads, null, 2)}\n`);
	await rename(tmp, file(projectId));
}

/** Writes to one project's threads one at a time, so two answers never overwrite each other. */
const queues = new Map<string, Promise<unknown>>();
function update<T>(projectId: string, change: (threads: Thread[]) => T): Promise<T> {
	const next = (queues.get(projectId) ?? Promise.resolve()).then(async () => {
		const threads = await readThreads(projectId);
		const before = JSON.stringify(threads);
		const result = change(threads);
		// A turn that ends with nothing waiting changes nothing, so it leaves the file alone.
		if (JSON.stringify(threads) !== before) await writeThreads(projectId, threads);
		return result;
	});
	queues.set(
		projectId,
		next.catch(() => {}),
	);
	return next;
}

/**
 * The threads for the side menu, newest first. `working` says the agent is
 * answering or messages wait for it; `answeredAt` is when its latest answer
 * landed, so the page can mark one the user hasn't seen yet.
 */
export async function listThreads(projectId: string) {
	return (await readThreads(projectId))
		.map(({ messages, ...t }) => ({
			...t,
			messages: messages.length,
			working: messages.some((m) => m.jobId || (m.queued && !t.held)),
			answeredAt: messages.findLast((m) => m.role === "agent" && !m.jobId)?.at,
		}))
		.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** A thread for the page: waiting attachments stay here (a diff can be long). */
export async function getThread(projectId: string, id: string): Promise<Thread | undefined> {
	const t = (await readThreads(projectId)).find((x) => x.id === id);
	return t && { ...t, messages: t.messages.map(({ pending, ...m }) => m) };
}

/** Stands in for a turn's job id until the job has one. */
const STARTING = "starting";
/** The threads whose turn this studio is starting right now. */
const starting = new Set<string>();

/**
 * A turn whose job this studio no longer knows (it was closed meanwhile) won't
 * answer: say so, so the thread doesn't wait for it forever.
 */
function dropLostTurns(t: Thread) {
	for (const m of t.messages)
		if (m.jobId && !(m.jobId === STARTING ? starting.has(t.id) : getJob(m.jobId))) {
			m.jobId = undefined;
			m.error = "The studio was closed before the agent answered. Send the message again.";
		}
}

/** The proposals being started, so a second click gets the first one's job. */
const runs = new Map<string, Promise<{ jobId?: string }>>();

/**
 * Run the proposal under one answer (the check on its card) once: `start` runs
 * it, and the message keeps what it started, so the card shows it as run
 * whenever the thread is opened again.
 */
export function runProposal(
	projectId: string,
	threadId: string,
	at: string,
	start: (action: ChatAction) => Promise<string | undefined>,
	/** The ticket it was run with, to run it the same way again. */
	ticket?: unknown,
): Promise<{ jobId?: string }> {
	const key = `${projectId}/${threadId}/${at}`;
	const run =
		runs.get(key) ??
		startProposal(projectId, threadId, at, start, ticket).finally(() => {
			runs.delete(key);
		});
	runs.set(key, run);
	return run;
}

async function startProposal(
	projectId: string,
	threadId: string,
	at: string,
	start: (action: ChatAction) => Promise<string | undefined>,
	ticket?: unknown,
): Promise<{ jobId?: string }> {
	const t = await getThread(projectId, threadId);
	const m = t?.messages.find((x) => x.role === "agent" && x.at === at && x.action);
	if (!m?.action) throw new InputError("There's no proposal there.");
	if (m.ran) return { jobId: m.ran.jobId };
	const jobId = await start(m.action);
	await update(projectId, (threads) => {
		const msg = threads
			.find((x) => x.id === threadId)
			?.messages.find((x) => x.at === at && x.action);
		if (msg)
			msg.ran = {
				...(jobId ? { jobId } : {}),
				at: new Date().toISOString(),
				...(ticket ? { ticket } : {}),
			};
	});
	return { jobId };
}

/** Forget a thread, and the files attached in it (they live in the project's tmp/). */
export async function deleteThread(projectId: string, cwd: string, id: string) {
	await update(projectId, (threads) => {
		const i = threads.findIndex((t) => t.id === id);
		if (i >= 0) threads.splice(i, 1);
	});
	await rm(path.join(cwd, chatFilesDir(id)), { recursive: true, force: true });
}

export interface SendOptions {
	projectId: string;
	cwd: string;
	threadId?: string;
	text: string;
	/** Pull request numbers dragged into the message. */
	pulls?: number[];
	/** Text quoted from a message in this or another thread. */
	quotes?: Array<{ thread: string; text: string }>;
	/** Lines selected on the Code screen, as the editor holds them. */
	code?: Array<{ path: string; start: number; end: number; text: string }>;
	/** Other threads the message refers to: their conversation goes along. */
	threads?: string[];
	/** Drafts and blocks in the project the message points at with @. */
	drafts?: string[];
	blocks?: string[];
	/** GitHub issues (from the work board) the message points at. */
	issues?: number[];
	/** Agent work (jobs) the message points at: its log goes along. */
	jobs?: string[];
	/** Images and text files pasted or dropped into the message. */
	files?: Array<{ name: string; kind: "image" | "text"; bytes: Buffer }>;
	repo?: string | null;
	agent?: string;
	model?: string;
	/** Runs a proposal the developer accepted in words; returns its job, if it started one. */
	runAccepted?: Runner;
	/** The role of the person writing, so the agent answers for them. */
	role?: WorkRole;
}

type Runner = (
	action: ChatAction,
	threadId: string,
	options?: { ticket?: unknown },
) => Promise<string | undefined>;

/** The first words of the first message, as the thread's title. */
function titleOf(text: string): string {
	const line = text.trim().split("\n")[0];
	return line.length > 60 ? `${line.slice(0, 57)}…` : line;
}

/** How much of a referred thread goes along: its latest turns, up to this many characters. */
const THREAD_LIMIT = 20_000;

/** A thread as context for another: its title and conversation. */
function threadContext(t: Thread): { title: string; text: string } {
	let text = "";
	for (const m of [...t.messages].reverse()) {
		if (!m.text) continue;
		const line = `${m.role === "user" ? "Developer" : "Agent"}: ${m.text}\n\n`;
		if (text.length + line.length > THREAD_LIMIT) break;
		text = line + text;
	}
	return { title: `Thread “${t.title}” (${t.id})`, text: text.trim() };
}

/** Where a thread's files go: inside the project, where the agent may read them. */
export const chatFilesDir = (threadId: string) => path.join("tmp", "eds-cli", "chat", threadId);

/** Text a file attachment carries at most; the agent can read the rest from the project. */
const TEXT_FILE_LIMIT = 100_000;

/**
 * Save the message's files in the project and describe them for the agent: a
 * text file goes in as text; an image as its path, which the agent reads with
 * its file tool (a local model gets the name only: it can't see images here).
 */
async function saveFiles(
	cwd: string,
	threadId: string,
	files: NonNullable<SendOptions["files"]>,
): Promise<{ attachments: Attachment[]; images: string[] }> {
	const attachments: Attachment[] = [];
	const images: string[] = [];
	for (const f of files) {
		const rel = path.join(
			chatFilesDir(threadId),
			`${randomUUID().slice(0, 8)}-${f.name.replace(/[^\w.-]+/g, "_")}`,
		);
		await mkdir(path.join(cwd, path.dirname(rel)), { recursive: true });
		await writeFile(path.join(cwd, rel), f.bytes);
		const where = rel.split(path.sep).join("/");
		if (f.kind === "image") {
			images.push(where);
			attachments.push({
				title: `Image ${f.name}`,
				text: `The developer attached an image, saved in the project at ${where}. Read that file to see it.`,
			});
		} else {
			const text = f.bytes.toString("utf-8");
			attachments.push({
				title: `File ${f.name}`,
				text:
					text.length > TEXT_FILE_LIMIT
						? `${text.slice(0, TEXT_FILE_LIMIT)}\n… (cut; the whole file is at ${where})`
						: text,
			});
		}
	}
	return { attachments, images };
}

/** How much of a job's log goes along: its last lines, up to this many characters. */
const JOB_LOG_LIMIT = 12_000;

/** Agent work as context: what it was, how it ended, and the end of its log. */
function jobContext(job: Job): { title: string; text: string } {
	const lines = job.events
		.map((e) =>
			typeof e.message === "string" ? e.message : typeof e.text === "string" ? e.text : "",
		)
		.filter(Boolean);
	let log = "";
	for (const line of [...lines, ...job.stderr].reverse()) {
		if (log.length + line.length > JOB_LOG_LIMIT) break;
		log = `${line}\n${log}`;
	}
	const what = [job.kind, job.block].filter(Boolean).join(" ");
	return {
		title: `Agent work: ${what} (${job.status})`,
		text: [
			`eds ${job.args.join(" ")}`,
			`Started ${job.startedAt}${job.endedAt ? `, ended ${job.endedAt}` : ""}, ${job.status}.`,
			"Its log, last lines:",
			log.trim() || "(nothing logged)",
		].join("\n"),
	};
}

/**
 * Drafts and blocks go along as where to look, not their files: the agent may
 * read the project, and a draft's rounds and comments sit next to its versions.
 */
const draftContext = (name: string) => ({
	title: `Draft ${name}`,
	text: `The developer points at the draft "${name}". Its review rounds and comments are in tmp/eds-cli/drafts/${name}/draft.json; each version's files are in tmp/eds-cli/drafts/${name}/v<N>/ (the highest N is the latest). Read what you need.`,
});
const blockContext = (name: string) => ({
	title: `Block ${name}`,
	text: `The developer points at the block "${name}", whose files are in blocks/${name}/. Read what you need.`,
});

/** The pull requests, quotes, threads and @ references a message carries, as `eds ask` attachments. */
async function attachmentsFor(o: SendOptions): Promise<Array<{ title: string; text: string }>> {
	const pulls = o.repo
		? await Promise.all((o.pulls ?? []).map((n) => pullForChat(o.repo as string, n)))
		: [];
	const issues = o.repo
		? await Promise.all((o.issues ?? []).map((n) => issueForChat(o.repo as string, n)))
		: [];
	const all = await readThreads(o.projectId);
	const titleOfThread = (id: string) => all.find((t) => t.id === id)?.title ?? "a deleted thread";
	const quotes = (o.quotes ?? []).map((q) => ({
		title: `Quote from “${titleOfThread(q.thread)}” (${q.thread})`,
		text: q.text,
	}));
	const code = (o.code ?? []).map((q) => ({
		title: `Code ${q.path}, ${q.start === q.end ? `line ${q.start}` : `lines ${q.start}-${q.end}`}`,
		text: q.text,
	}));
	const threads = (o.threads ?? []).flatMap((id) => {
		const t = all.find((x) => x.id === id);
		return t ? [threadContext(t)] : [];
	});
	const jobs = (o.jobs ?? []).flatMap((id) => {
		const job = getJob(id);
		return job && job.projectId === o.projectId ? [jobContext(job)] : [];
	});
	return [
		...pulls,
		...issues,
		...quotes,
		...code,
		...threads,
		...(o.drafts ?? []).map(draftContext),
		...(o.blocks ?? []).map(blockContext),
		...jobs,
	];
}

/**
 * Append the user's message and answer it. While the agent is still answering
 * an earlier message, the new one waits: when that turn ends, every waiting
 * message goes to the agent together, in one turn.
 */
/** Who the agent is talking to, so it answers for that person rather than for a developer. */
const ROLE_NOTES: Record<WorkRole, string> = {
	manager:
		"The person is the project's manager. They plan and report, they don't write code. Answer in plain words about progress, what waits on whom, risks and how big a change is. Show no code unless they ask. They may ask for a new text on a page.",
	qa: "The person does QA. Answer about what to test and where: the blocks, the pages, the devices, and how to reproduce a problem. In a draft's review they report problems with Select and Report. They may ask for a new text on a page.",
	devops:
		"The person does DevOps and decides what goes live and when. Answer about what is ready to release, what a release changes, which pages it touches, and what to check after it. Code and pull requests are welcome.",
	developer: "The person is a developer. Code, blocks and pull requests are welcome.",
	content:
		"The person is a content author. They edit pages, not code. Answer about which block to use, what to type in its table row by row, and which pages need fixing. Show no code.",
};

function roleNote(role: WorkRole): Attachment {
	return { title: "Who you are talking to", text: ROLE_NOTES[role] };
}

export async function sendMessage(o: SendOptions): Promise<{ thread: Thread; job: Job | null }> {
	const threadId = o.threadId ?? randomUUID();
	const saved = await saveFiles(o.cwd, threadId, o.files ?? []);
	const attachments = [...(await attachmentsFor(o)), ...saved.attachments];
	const now = new Date().toISOString();
	const id = await update(o.projectId, (threads) => {
		let t = threads.find((x) => x.id === threadId);
		if (!t) {
			t = {
				id: threadId,
				title: titleOf(o.text),
				createdAt: now,
				updatedAt: now,
				agent: o.agent,
				model: o.model,
				messages: [],
			};
			threads.push(t);
		}
		t.messages.push({
			role: "user",
			text: o.text,
			at: now,
			queued: true,
			...(saved.images.length ? { images: saved.images } : {}),
			...(attachments.length
				? { attachments: attachments.map((a) => a.title), pending: attachments }
				: {}),
		});
		// The agent picked for this message answers from now on; none means the project's default.
		t.agent = o.agent;
		t.model = o.model;
		if (o.role) t.role = o.role;
		const cards = [...(o.issues ?? []), ...(o.pulls ?? [])];
		if (o.repo && cards.length) {
			t.cards = [...new Set([...(t.cards ?? []), ...cards])];
			t.repo = o.repo;
		}
		t.updatedAt = now;
		return t.id;
	});
	const job = await startTurn(o.projectId, o.cwd, id, o.runAccepted);
	return { thread: (await getThread(o.projectId, id)) as Thread, job };
}

/** The messages each running turn answers, with their attachments, so a pause can put them back. */
const answering = new Map<string, Array<{ at: string; pending?: Attachment[] }>>();
/** Turns a pause ended: their messages wait again, so their end isn't a failed answer. */
const pausedTurns = new Set<string>();

/**
 * The paused card that holds a thread, if any. GitHub is asked each time, since
 * a teammate may have paused or resumed it. When it doesn't answer, what was
 * known last stands.
 */
export async function heldBy(projectId: string, threadId: string): Promise<number | undefined> {
	const t = await getThread(projectId, threadId);
	if (!t?.cards?.length || !t.repo) return undefined;
	const held = await firstPaused(t.repo, t.cards).catch(() => t.held);
	if (held !== t.held)
		await update(projectId, (threads) => {
			const now = threads.find((x) => x.id === threadId);
			if (now) now.held = held;
		});
	return held;
}

/** End the agents' runs on a card that was just paused, keeping what they were asked for its resuming. */
export async function pauseCard(projectId: string, card: number): Promise<void> {
	await update(projectId, (threads) => {
		for (const t of threads) if (t.cards?.includes(card)) t.held ??= card;
	});
	await Promise.all(
		liveJobsOn(projectId, card).map(async (job) => {
			const asked = answering.get(job.id);
			if (!stopJob(job.id)) return;
			if (asked) pausedTurns.add(job.id);
			await waitForJob(job.id);
			await update(projectId, (threads) => {
				for (const t of threads) {
					const at = t.messages.findIndex((m) => jobOf(m) === job.id);
					if (at < 0) continue;
					if (!asked) {
						t.interrupted = job.id;
						continue;
					}
					t.messages.splice(at, 1);
					for (const { at, pending } of asked) {
						const m = t.messages.find((x) => x.role === "user" && x.at === at);
						if (m) Object.assign(m, { queued: true, pending });
					}
				}
			});
		}),
	);
}

/** The job a message waits for, or the change its proposal started. */
const jobOf = (m: ChatMessage) => m.jobId ?? m.ran?.jobId ?? m.confirmed?.jobId;

/** Go on where a pause ended the agents: the same change again, and the messages that waited. */
export async function resumeCard(
	projectId: string,
	cwd: string,
	card: number,
	run: Runner,
): Promise<void> {
	for (const t of (await readThreads(projectId)).filter((x) => x.cards?.includes(card))) {
		// Another card of the thread may still be paused.
		if (await heldBy(projectId, t.id)) continue;
		await runInterrupted(projectId, t.id, run);
		await startTurn(projectId, cwd, t.id, run);
	}
}

/** Resume the threads held by a card that a teammate resumed meanwhile, as the board just read shows. */
export async function resumeFreed(
	projectId: string,
	cwd: string,
	cards: Array<{ number: number; paused: boolean }>,
	run: Runner,
): Promise<void> {
	const held = new Set((await readThreads(projectId)).map((t) => t.held));
	for (const c of cards)
		if (!c.paused && held.has(c.number)) await resumeCard(projectId, cwd, c.number, run);
}

/** Make the change a pause ended again, under the answer that proposed it. */
async function runInterrupted(projectId: string, threadId: string, run: Runner): Promise<void> {
	// Taken off first, so two resumes at once make it only once.
	const was = await update(projectId, (threads) => {
		const t = threads.find((x) => x.id === threadId);
		const jobId = t?.interrupted;
		if (t) t.interrupted = undefined;
		const m = jobId ? t?.messages.find((x) => jobOf(x) === jobId) : undefined;
		const action = m?.confirmed?.action ?? m?.action;
		return jobId && action ? { jobId, action, ticket: m?.ran?.ticket } : undefined;
	});
	if (!was) return;
	const keep = (change: (t: Thread) => void) =>
		update(projectId, (threads) => {
			const t = threads.find((x) => x.id === threadId);
			if (t) change(t);
		});
	try {
		const jobId = await run(was.action, threadId, { ticket: was.ticket });
		await keep((t) => {
			const m = t.messages.find((x) => jobOf(x) === was.jobId);
			const started = m?.ran ?? m?.confirmed;
			if (started) started.jobId = jobId;
		});
	} catch (e) {
		await keep((t) => {
			t.interrupted = was.jobId;
		});
		throw e;
	}
}

/** Start the agent on the thread's waiting messages, unless it is still answering or its card is paused. */
async function startTurn(
	projectId: string,
	cwd: string,
	threadId: string,
	runAccepted?: Runner,
): Promise<Job | null> {
	const now = await getThread(projectId, threadId);
	if (!now?.messages.some((m) => m.queued)) return null;
	if (await heldBy(projectId, threadId)) return null;
	const turn = await update(projectId, (threads) => {
		const t = threads.find((x) => x.id === threadId);
		if (!t) return null;
		if (t.messages.some((m) => m.jobId)) return null;
		const waiting = t.messages.filter((m) => m.queued);
		if (!waiting.length) return null;
		const first = t.messages.indexOf(waiting[0]);
		const history = t.messages
			.slice(0, first)
			.filter((m) => !m.error && m.text)
			.map((m) => ({ role: m.role, text: m.text }));
		const attachments = [
			...(t.role ? [roleNote(t.role)] : []),
			...waiting.flatMap((m) => m.pending ?? []),
		];
		// The proposal under the answer just before these messages still waits for a yes.
		const before = t.messages[first - 1];
		const pending =
			before?.role === "agent" && before.action && !before.ran ? before.action : undefined;
		const asked = waiting.map((m) => ({ at: m.at, pending: m.pending }));
		for (const m of waiting) {
			m.queued = undefined;
			m.pending = undefined;
		}
		// Taken now, so a second message arriving meanwhile waits for this turn.
		starting.add(threadId);
		t.messages.push({ role: "agent", text: "", at: new Date().toISOString(), jobId: STARTING });
		return {
			message: waiting.map((m) => m.text).join("\n\n"),
			history,
			attachments,
			pending,
			agent: t.agent,
			model: t.model,
			title: t.title,
			cards: t.cards,
			asked,
		};
	});
	if (!turn) return null;
	const openChange = await openChangeContext(projectId, cwd, threadId).catch(() => []);

	// The conversation so far goes in a file eds reads (--input): it can be long.
	const input = path.join(studioHome(), "tmp", `ask-${randomUUID()}.json`);
	const settle = (change: (m: ChatMessage) => void) =>
		update(projectId, (threads) => {
			const t = threads.find((x) => x.id === threadId);
			const m = t?.messages.find((x) => x.jobId === STARTING);
			if (m) change(m);
		}).finally(() => starting.delete(threadId));
	let job: Job;
	try {
		const linked = (await getProject(projectId))?.linked ?? [];
		await refreshLinked(linked);
		await mkdir(path.dirname(input), { recursive: true });
		await writeFile(
			input,
			JSON.stringify({
				message: turn.message,
				history: turn.history,
				attachments: [...turn.attachments, ...openChange],
				actions: (await aemSite(cwd, undefined)) ? ["change", "content"] : ["change"],
				...(turn.pending ? { pending: turn.pending } : {}),
				...(linked.length
					? { linked: linked.map(({ name, path, note }) => ({ name, path, note })) }
					: {}),
			}),
		);
		job = await startJob({
			projectId,
			cwd,
			kind: "chat",
			subject: turn.title,
			cards: turn.cards,
			args: [
				"ask",
				"--input",
				input,
				...(turn.agent ? ["--agent", turn.agent] : []),
				...(turn.model ? ["--model", turn.model] : []),
			],
		});
	} catch (err) {
		await rm(input, { force: true });
		await settle((m) => {
			m.jobId = undefined;
			m.error = `The agent couldn't start: ${(err as Error).message}`;
		});
		// Messages sent meanwhile are next, and get their own answer or error.
		return startTurn(projectId, cwd, threadId, runAccepted);
	}
	answering.set(job.id, turn.asked);
	await settle((m) => {
		m.jobId = job.id;
	});

	void waitForJob(job.id).then(async (done) => {
		await rm(input, { force: true });
		answering.delete(job.id);
		if (pausedTurns.delete(job.id)) return;
		const answer = done.events.find((e) => e.type === "answer") as
			| { text?: string; action?: ChatAction; accepts?: boolean }
			| undefined;
		// A yes in words runs exactly the proposal that waited for it, never a new one.
		const confirmed =
			answer?.accepts && turn.pending
				? {
						action: turn.pending,
						jobId: await runAccepted?.(turn.pending, threadId).catch(() => undefined),
					}
				: undefined;
		const error = done.events
			.filter((e) => e.type === "log" && (e as { level?: string }).level === "error")
			.map((e) => String((e as { message?: string }).message))
			.join("\n");
		await update(projectId, (threads) => {
			const m = threads.find((x) => x.id === threadId)?.messages.find((x) => x.jobId === job.id);
			if (!m) return;
			m.jobId = undefined;
			m.at = new Date().toISOString();
			if (answer?.text !== undefined) {
				m.text = answer.text;
				if (answer.action) m.action = answer.action;
				if (confirmed) m.confirmed = confirmed;
			} else m.error = error || "The agent didn't answer.";
		});
		// Messages sent while this turn ran are next.
		await startTurn(projectId, cwd, threadId, runAccepted);
	});
	return job;
}
