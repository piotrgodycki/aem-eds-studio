import { type ChildProcess, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import readline from "node:readline";
import { type EdsEvent, resolveEds } from "./eds.js";
import { endProcess } from "./end-process.js";
import { log } from "./log.js";
import { studioHome } from "./paths.js";
import { recordUsage } from "./usage.js";

type JobStatus = "queued" | "running" | "done" | "failed" | "stopped";

export interface Job {
	id: string;
	projectId: string;
	/** What the job does, for the UI: "new draft", "change", "preview", … */
	kind: string;
	/** The block it works on, if any (shown in the jobs list). */
	block?: string;
	/** The `eds` arguments (after `--json`), shown in the log. */
	args: string[];
	status: JobStatus;
	/** Agent work is numbered (shown as AG-142); the numbers never repeat. */
	number?: number;
	/** What it's about besides its block, e.g. the chat thread's title. */
	subject?: string;
	/** The issues and pull requests it works on, by number, so their cards on the board show it. */
	cards?: number[];
	/** Set while queued: what it waits for. */
	waitingFor?: string;
	startedAt: string;
	endedAt?: string;
	events: EdsEvent[];
	/** The last lines the CLI printed on stderr, for when something fails before any event. */
	stderr: string[];
	exitCode?: number | null;
}

interface Running {
	job: Job;
	child?: ChildProcess;
	bus: EventEmitter;
	timer?: NodeJS.Timeout;
	opts: StartOptions;
	locks: string[];
}

const MAX_STDERR_LINES = 200;
/** A generation round that runs longer than this is stopped. */
const JOB_TIMEOUT_MS = 20 * 60 * 1000;

const jobs = new Map<string, Running>();
const queue: Running[] = [];
const held = new Map<string, string>(); // lock → job id
/** The CLI the last job ran with, so a freed lock starts the next job right away. */
let lastEds: Awaited<ReturnType<typeof resolveEds>> | undefined;

export interface StartOptions {
	projectId: string;
	cwd: string;
	kind: string;
	args: string[];
	block?: string;
	subject?: string;
	cards?: number[];
	/**
	 * What the job must have to itself. `project:<id>` (git work: accept)
	 * excludes every lock in that project; `project:<id>:block:<name>`
	 * (generate, change, discard) excludes only that block. Different
	 * projects never wait for each other.
	 */
	locks?: string[];
	/** Long-running jobs (preview) are not timed out. */
	timeoutMs?: number | null;
	/** Extra environment for this job only, e.g. the Figma access from Settings. */
	env?: Record<string, string>;
}

/** The lock that makes `lock` wait, if any. */
export function conflict(lock: string, taken: Iterable<string>): string | undefined {
	for (const t of taken)
		if (t === lock || t.startsWith(`${lock}:`) || lock.startsWith(`${t}:`)) return t;
	return undefined;
}

const describe = (lock: string) => {
	const m = lock.match(/^project:[^:]+(?::block:(.+))?$/);
	return m?.[1] ? `block "${m[1]}" is busy` : "the project is busy (git)";
};

/** What runs in the project's folder now, for work that can't share it; undefined when nothing does. */
export function projectBusy(projectId: string): string | undefined {
	const lock = conflict(`project:${projectId}`, held.keys());
	return lock && describe(lock);
}

/** Spawn `eds --json <args>` in the project now, or queue it until its locks are free. */
export async function startJob(opts: StartOptions): Promise<Job> {
	const eds = await resolveEds(); // fail fast, before queueing
	lastEds = eds;
	const job: Job = {
		id: randomUUID(),
		projectId: opts.projectId,
		kind: opts.kind,
		block: opts.block,
		subject: opts.subject,
		cards: opts.cards,
		args: opts.args,
		status: "queued",
		...(HOUSEKEEPING.has(opts.kind) ? {} : { number: nextNumber++ }),
		startedAt: new Date().toISOString(),
		events: [],
		stderr: [],
	};
	const r: Running = { job, bus: new EventEmitter(), opts, locks: opts.locks ?? [] };
	jobs.set(job.id, r);
	if (job.number) void saveHistory();
	// First come, first served: a job also waits for queued jobs it conflicts with,
	// so block jobs can't keep overtaking a waiting accept.
	const waiting = queue.flatMap((q) => q.locks);
	const blocked = r.locks.map((l) => conflict(l, [...held.keys(), ...waiting])).find(Boolean);
	if (blocked) {
		job.waitingFor = describe(blocked);
		queue.push(r);
	} else launch(r, eds.file, eds.prefix, eds.env);
	return job;
}

/**
 * The environment eds runs in. EDS_CONFINED_ONLY makes eds refuse an agent
 * that could read outside the project (Cursor, Codex without a sandbox); it
 * comes last, so nothing in the user's environment can turn it off.
 */
export function jobEnv(
	edsEnv: Record<string, string>,
	jobOnly: Record<string, string> = {},
): NodeJS.ProcessEnv {
	return {
		...process.env,
		...edsEnv,
		...jobOnly,
		NO_COLOR: "1",
		FORCE_COLOR: "0",
		EDS_CONFINED_ONLY: "1",
	};
}

function launch(r: Running, file: string, prefix: string[], edsEnv: Record<string, string>) {
	const { job, opts, bus } = r;
	for (const l of r.locks) held.set(l, job.id);
	job.status = "running";
	job.waitingFor = undefined;
	job.startedAt = new Date().toISOString();
	bus.emit("start", job);
	const child = spawn(file, [...prefix, "--json", "--no-color", ...opts.args], {
		cwd: opts.cwd,
		env: jobEnv(edsEnv, opts.env),
		stdio: ["ignore", "pipe", "pipe"],
		shell: false,
	});
	r.child = child;

	readline.createInterface({ input: child.stdout }).on("line", (line) => {
		const trimmed = line.trim();
		if (!trimmed) return;
		let event: EdsEvent;
		try {
			event = JSON.parse(trimmed) as EdsEvent;
		} catch {
			return; // not part of the stream
		}
		job.events.push(event);
		bus.emit("event", event);
		if (event.type === "agent-result")
			recordUsage(opts.projectId, event as Parameters<typeof recordUsage>[1]).catch(() => {});
	});
	readline.createInterface({ input: child.stderr }).on("line", (line) => {
		job.stderr.push(line);
		if (job.stderr.length > MAX_STDERR_LINES) job.stderr.shift();
	});

	const timeout = opts.timeoutMs === undefined ? JOB_TIMEOUT_MS : opts.timeoutMs;
	if (timeout) {
		r.timer = setTimeout(() => {
			job.stderr.push(`Stopped after ${Math.round(timeout / 60000)} minutes.`);
			endProcess(child);
		}, timeout);
	}

	child.on("error", (err) => {
		job.stderr.push(err.message);
		log.error(`eds ${job.kind}: couldn't run: ${err.message}`);
	});
	child.on("close", (code) => {
		clearTimeout(r.timer);
		job.exitCode = code;
		job.endedAt = new Date().toISOString();
		const result = job.events.findLast((e) => e.type === "result");
		if (job.status !== "stopped")
			job.status = result?.ok === true && code === 0 ? "done" : "failed";
		logEnd(job);
		for (const l of r.locks) if (held.get(l) === job.id) held.delete(l);
		drain(); // before "end", so whoever waited on this job sees the next one running
		bus.emit("end", job);
		if (job.number) void saveHistory();
		else setTimeout(() => jobs.delete(job.id), FORGET_AFTER_MS).unref();
	});
}

/** Housekeeping (the preview server, listings) isn't agent work: no number, not kept. */
const HOUSEKEEPING = new Set(["preview", "list", "agents"]);

/** Whoever started a housekeeping job may still read it for a moment after it ends. */
const FORGET_AFTER_MS = 60_000;

/** How many finished runs the history keeps, and how many events of each. */
const HISTORY_SIZE = 200;
const HISTORY_EVENTS = 500;
const historyFile = () => path.join(studioHome(), "jobs.json");
let nextNumber = 1;
let saving = Promise.resolve();

/** Read the runs kept from before (once, when the studio starts), so the Agents tab outlives a restart. */
export async function loadHistory(): Promise<void> {
	try {
		const saved = JSON.parse(await readFile(historyFile(), "utf-8")) as {
			next?: number;
			jobs?: Job[];
		};
		nextNumber = Math.max(nextNumber, saved.next ?? 1);
		for (const job of saved.jobs ?? [])
			if (!jobs.has(job.id))
				jobs.set(job.id, {
					job,
					bus: new EventEmitter(),
					opts: { projectId: job.projectId, cwd: "", kind: job.kind, args: job.args },
					locks: [],
				});
	} catch {
		// No history yet, or unreadable: start a fresh one.
	}
}

/** Keep the next number and the latest finished runs, here and on disk; one write at a time. */
function saveHistory(): Promise<void> {
	saving = saving.then(async () => {
		const ended = [...jobs.values()]
			.map((r) => r.job)
			.filter((j) => j.number && j.status !== "running" && j.status !== "queued")
			.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
		for (const old of ended.splice(HISTORY_SIZE)) jobs.delete(old.id);
		const kept = ended.map((j) => ({ ...j, events: j.events.slice(-HISTORY_EVENTS) }));
		const file = historyFile();
		const tmp = `${file}.tmp`;
		try {
			await mkdir(path.dirname(file), { recursive: true });
			await writeFile(tmp, JSON.stringify({ next: nextNumber, jobs: kept }), { mode: 0o600 });
			await rename(tmp, file);
		} catch (e) {
			log.warn(`Couldn't keep the agents' history: ${(e as Error).message}`);
		}
	});
	return saving;
}

/** One line per finished job: what ran, how it ended and how long it took; why, when it failed. */
function logEnd(job: Job) {
	const secs = Math.round((Date.parse(job.endedAt ?? "") - Date.parse(job.startedAt)) / 1000);
	const what = `eds ${job.args.slice(0, 3).join(" ")} (${job.kind}${job.block ? ` ${job.block}` : ""})`;
	const how = `${job.status} in ${secs}s, exit ${job.exitCode}`;
	if (job.status === "failed") log.warn(`${what} ${how}: ${job.stderr.slice(-3).join(" | ")}`);
	else log.info(`${what} ${how}`);
}

/** Start every queued job whose locks are now free, in order. */
function drain() {
	if (!queue.length) return;
	const eds = lastEds;
	const ahead: string[] = []; // locks of jobs still waiting before this one
	for (let i = 0; i < queue.length; ) {
		const r = queue[i];
		const blocked = r.locks.map((l) => conflict(l, [...held.keys(), ...ahead])).find(Boolean);
		if (blocked || !eds) {
			if (blocked) r.job.waitingFor = describe(blocked);
			ahead.push(...r.locks);
			i++;
			continue;
		}
		queue.splice(i, 1);
		launch(r, eds.file, eds.prefix, eds.env);
	}
}

export function getJob(id: string): Job | undefined {
	return jobs.get(id)?.job;
}

/** Agent work, of one project or all: housekeeping isn't listed. */
export function listJobs(projectId?: string): Job[] {
	return [...jobs.values()]
		.map((r) => r.job)
		.filter((j) => !HOUSEKEEPING.has(j.kind) && (!projectId || j.projectId === projectId));
}

/** What runs or waits to run on a card of the project's board. */
export function liveJobsOn(projectId: string, card: number): Job[] {
	return listJobs(projectId).filter(
		(j) => (j.status === "running" || j.status === "queued") && j.cards?.includes(card),
	);
}

/** Follow a job: replays what already happened, then streams. Returns the unsubscribe. */
export function followJob(
	id: string,
	onEvent: (e: EdsEvent) => void,
	onEnd: (job: Job) => void,
): (() => void) | undefined {
	const r = jobs.get(id);
	if (!r) return undefined;
	for (const e of r.job.events) onEvent(e);
	if (r.job.status !== "running" && r.job.status !== "queued") {
		onEnd(r.job);
		return () => {};
	}
	r.bus.on("event", onEvent);
	r.bus.once("end", onEnd);
	return () => {
		r.bus.off("event", onEvent);
		r.bus.off("end", onEnd);
	};
}

/** Wait until the job ends. */
export function waitForJob(id: string): Promise<Job> {
	return new Promise((resolve, reject) => {
		const off = followJob(
			id,
			() => {},
			(job) => resolve(job),
		);
		if (!off) reject(new Error(`No job ${id}`));
	});
}

/** Wait for the first event of a type (e.g. `preview` with its URL), or the job's end. */
export function waitForEvent(id: string, type: string): Promise<EdsEvent | null> {
	return new Promise((resolve) => {
		// followJob replays past events synchronously, before it returns `off`.
		const sub: { off?: () => void; done: boolean } = { done: false };
		const finish = (v: EdsEvent | null) => {
			if (sub.done) return;
			sub.done = true;
			queueMicrotask(() => sub.off?.());
			resolve(v);
		};
		sub.off = followJob(
			id,
			(e) => e.type === type && finish(e),
			() => finish(null),
		);
		if (!sub.off) finish(null);
	});
}

export function stopJob(id: string): boolean {
	const r = jobs.get(id);
	if (!r) return false;
	if (r.job.status === "queued") {
		queue.splice(queue.indexOf(r), 1);
		r.job.status = "stopped";
		r.job.endedAt = new Date().toISOString();
		r.bus.emit("end", r.job);
		return true;
	}
	if (r.job.status !== "running") return false;
	r.job.status = "stopped";
	if (r.child) endProcess(r.child);
	return true;
}

/** Stop every running and queued job (the studio is shutting down). */
export function stopAll(): void {
	queue.length = 0;
	for (const r of jobs.values()) if (r.job.status === "running" && r.child) endProcess(r.child);
}
