import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { EdsEvent } from "./eds.js";
import type { OpenedPull } from "./github.js";
import { getJob, type Job, startJob, waitForJob } from "./jobs.js";
import { oneAtATime } from "./one-at-a-time.js";
import { studioHome } from "./paths.js";

/**
 * Changes to any project file from the chat (eds change, kit 0.4.140+). The kit
 * keeps the change itself; the studio only remembers which run made it, in which
 * thread, and how it ended. A thread has one open change: the next request in it
 * is another round on the same copy.
 */

interface ChangeRun {
	/** The `eds change` job, which the card in the chat knows. */
	jobId: string;
	threadId: string;
	/** The change in the kit, once the run made one. */
	id?: string;
	ended?: "accepted" | "discarded";
	branch?: string;
	pull?: OpenedPull;
}

const file = (projectId: string) => path.join(studioHome(), "changes", `${projectId}.json`);

async function readRuns(projectId: string): Promise<ChangeRun[]> {
	if (!existsSync(file(projectId))) return [];
	try {
		return JSON.parse(await readFile(file(projectId), "utf-8")) as ChangeRun[];
	} catch {
		return [];
	}
}

/** One write at a time, so two runs that end together are both kept. */
const inTurn = oneAtATime();
function updateRuns(projectId: string, change: (runs: ChangeRun[]) => void): Promise<void> {
	return inTurn(async () => {
		const runs = await readRuns(projectId);
		change(runs);
		await mkdir(path.dirname(file(projectId)), { recursive: true });
		const tmp = `${file(projectId)}.${process.pid}.tmp`;
		await writeFile(tmp, `${JSON.stringify(runs, null, 2)}\n`);
		await rename(tmp, file(projectId));
	});
}

const madeBy = (job: Job | undefined): string | undefined => {
	const id = job?.events.find((e) => e.type === "change")?.id;
	return typeof id === "string" ? id : undefined;
};

const isRunning = (jobId: string) => ["running", "queued"].includes(getJob(jobId)?.status ?? "");

/** The change a run made; the job's own event says it before the file does. */
const idOf = (run: ChangeRun) => run.id ?? madeBy(getJob(run.jobId));

const changeLock = (projectId: string, id: string) => [`project:${projectId}:block:change ${id}`];

/** The run that made the thread's change, while it waits for a yes. */
async function openRun(projectId: string, threadId: string) {
	const last = (await readRuns(projectId)).findLast((r) => r.threadId === threadId && idOf(r));
	return last && !last.ended ? { ...last, id: idOf(last) as string } : undefined;
}

/** `eds change show`: the change with its files and diff, or null when it's gone. */
async function showChange(projectId: string, cwd: string, id: string): Promise<EdsEvent | null> {
	const job = await startJob({ projectId, cwd, kind: "list", args: ["change", "show", id] });
	return (await waitForJob(job.id)).events.find((e) => e.type === "change") ?? null;
}

/** How much of a diff goes to the chat's agent. */
const DIFF_FOR_CHAT = 60_000;

/** The thread's open change, for the chat's agent: it reads the project, where the change isn't yet. */
export async function openChangeContext(projectId: string, cwd: string, threadId: string) {
	const run = await openRun(projectId, threadId);
	const change = run && (await showChange(projectId, cwd, run.id));
	if (!change) return [];
	return [
		{
			title: "The change this conversation has open",
			text: [
				"It was made on a copy and waits for the person to accept it with the button on its card, so the project's files don't have it yet. To alter it, propose a change that says only what to do differently: it continues on the same copy.",
				String(change.diff).slice(0, DIFF_FOR_CHAT),
			].join("\n\n"),
		},
	];
}

/** The files in a folder of the project, by their paths in it. */
async function filesIn(cwd: string, dir: string): Promise<string[]> {
	const names = await readdir(path.join(cwd, dir)).catch(() => []);
	return names.map((n) => path.join(dir, n).split(path.sep).join("/"));
}

/** Start the agent on a proposed change, on the thread's open change when it has one. */
export async function startChange(o: {
	projectId: string;
	cwd: string;
	threadId: string;
	/** The thread's title, for the list of agent work. */
	title?: string;
	/** The cards the thread is about. */
	cards?: number[];
	request: string;
	history: Array<{ role: "user" | "agent"; text: string }>;
	/** Where the thread's attached images and text files are, in the project. */
	filesDir: string;
	modelArgs: string[];
}): Promise<string> {
	const { projectId, cwd, threadId } = o;
	const open = await openRun(projectId, threadId);
	const input = path.join(studioHome(), "tmp", `change-${randomUUID()}.json`);
	await mkdir(path.dirname(input), { recursive: true });
	await writeFile(
		input,
		JSON.stringify({
			request: o.request,
			history: o.history,
			files: await filesIn(cwd, o.filesDir),
		}),
	);
	const job = await startJob({
		projectId,
		cwd,
		kind: "change",
		subject: o.title,
		cards: o.cards,
		args: [
			"change",
			...(open ? ["refine", open.id] : ["propose"]),
			"--input",
			input,
			...o.modelArgs,
		],
		locks: open ? changeLock(projectId, open.id) : [],
	});
	await updateRuns(projectId, (runs) => {
		// Another round takes the change over at once, so the older card can't accept it meanwhile.
		runs.push({ jobId: job.id, threadId, ...(open ? { id: open.id } : {}) });
	});
	void waitForJob(job.id).then(async (done) => {
		await rm(input, { force: true });
		await updateRuns(projectId, (runs) => {
			const run = runs.find((r) => r.jobId === job.id);
			// A round that failed gives the change back to the card before it.
			if (run) run.id = madeBy(done);
		});
	});
	return job.id;
}

export type ChangeState =
	| { state: "running" | "failed" | "discarded" }
	/** Another round in the thread went on from it: the newer card shows the whole change. */
	| { state: "continued" }
	| { state: "accepted"; branch?: string; pull?: OpenedPull }
	| { state: "open"; change: EdsEvent };

/** Where the change a run made stands, for its card. */
export async function changeState(
	projectId: string,
	cwd: string,
	jobId: string,
): Promise<ChangeState> {
	const runs = await readRuns(projectId);
	const run = runs.find((r) => r.jobId === jobId);
	if (isRunning(jobId)) return { state: "running" };
	const id = run && idOf(run);
	if (!run || !id) return { state: "failed" };
	const latest = runs.findLast((r) => idOf(r) === id);
	if (latest !== run) return { state: "continued" };
	if (run.ended === "accepted")
		return { state: "accepted", branch: run.branch, ...(run.pull ? { pull: run.pull } : {}) };
	if (run.ended) return { state: "discarded" };
	const change = await showChange(projectId, cwd, id);
	return change ? { state: "open", change } : { state: "discarded" };
}

/** The open change a run made; undefined when it ended, or a later round took it over. */
export async function openChangeOf(projectId: string, jobId: string): Promise<string | undefined> {
	const runs = await readRuns(projectId);
	const run = runs.find((r) => r.jobId === jobId);
	const id = run && !run.ended && !isRunning(jobId) ? idOf(run) : undefined;
	return id && runs.findLast((r) => idOf(r) === id) === run ? id : undefined;
}

/** Remember how a change ended, on every run that worked on it. */
export const endChange = (
	projectId: string,
	id: string,
	how: Pick<ChangeRun, "ended" | "branch" | "pull">,
) =>
	updateRuns(projectId, (runs) => {
		for (const run of runs) if (idOf(run) === id) Object.assign(run, how);
	});
