import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { previewUrl } from "./board.js";
import { defaultBranchFile, mergePull } from "./github.js";
import { log } from "./log.js";
import { studioHome } from "./paths.js";
import type { ReleasePage, ReleasePull } from "./releases.js";
import { InputError } from "./validate.js";

/**
 * A release, step by step: measure the live site, merge the pull requests, wait
 * for the live site to have their code, publish the pages, and check the live site
 * again. It stops at the first step that fails, so the record always says what is
 * live. Kept per project in ~/.aem-eds-studio/releases/.
 */

type StepStatus = "waiting" | "running" | "done" | "warn" | "failed" | "skipped";

export interface ReleaseStep {
	title: string;
	status: StepStatus;
	detail?: string;
	/** When it ended. */
	at?: string;
}

export interface Release {
	id: string;
	title: string;
	notes: string;
	by: string | null;
	at: string;
	status: "running" | "done" | "failed";
	pulls: Array<{ number: number; title: string; url: string }>;
	pages: string[];
	steps: ReleaseStep[];
}

/** One page of `eds audit live`, as far as the comparison reads it. */
export interface CheckedPage {
	path: string;
	problems: Array<{ detail: string }>;
	lcp: number | null;
}

/** What a release needs from the rest of the studio. */
export interface ReleaseTools {
	/** `eds audit live`; throws when the check itself can't run. */
	checkLive: (pages: string[], blocks: string[]) => Promise<CheckedPage[]>;
	/**
	 * Puts a page live and closes its request. Throws with the reason when the page
	 * isn't live, and answers a warning when it is but its request stays open.
	 */
	publish: (page: ReleasePage) => Promise<string | undefined>;
}

// ── the record ──

const KEPT = 50;
const file = (projectId: string) => path.join(studioHome(), "releases", `${projectId}.json`);
/** The release under way in each project; one at a time, so two never merge at once. */
const running = new Map<string, Release>();

/** Whether a release is under way in any project: stopping the studio now would cut it off. */
export const releaseUnderWay = () => running.size > 0;

async function readKept(projectId: string): Promise<Release[]> {
	if (!existsSync(file(projectId))) return [];
	try {
		return JSON.parse(await readFile(file(projectId), "utf-8")) as Release[];
	} catch {
		return [];
	}
}

async function keep(projectId: string, release: Release): Promise<void> {
	const others = (await readKept(projectId)).filter((r) => r.id !== release.id);
	await mkdir(path.dirname(file(projectId)), { recursive: true });
	const tmp = `${file(projectId)}.${process.pid}.tmp`;
	await writeFile(tmp, `${JSON.stringify([release, ...others].slice(0, KEPT), null, 2)}\n`);
	await rename(tmp, file(projectId));
}

/** A release that was running when the studio closed: its record says where it stopped. */
function interrupted(release: Release): Release {
	return {
		...release,
		status: "failed",
		steps: release.steps.map((s) =>
			s.status === "running"
				? {
						...s,
						status: "failed",
						detail: "The studio was closed during this step. Look on GitHub and the live site.",
					}
				: s.status === "waiting"
					? { ...s, status: "skipped" }
					: s,
		),
	};
}

/** The project's releases, newest first. */
export async function listReleases(projectId: string): Promise<Release[]> {
	const now = running.get(projectId);
	return (await readKept(projectId)).map((r) =>
		r.id === now?.id ? now : r.status === "running" ? interrupted(r) : r,
	);
}

// ── the live site ──

/** Slower by less than this is within what two measurements differ anyway. */
const SLOWER_MS = 300;
const SLOWER_RATIO = 1.2;
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

/** What the release changed for the worse. A problem the page had before is not the release's. */
export function compareChecks(before: CheckedPage[] | null, after: CheckedPage[]): ReleaseStep[] {
	const steps: ReleaseStep[] = [];
	for (const page of after) {
		const was = before?.find((p) => p.path === page.path);
		const fresh = page.problems.filter((p) => !was?.problems.some((q) => q.detail === p.detail));
		if (fresh.length)
			steps.push({
				title: `${page.path} has a problem`,
				status: "warn",
				detail: fresh.map((p) => p.detail).join(". "),
			});
		if (!was?.lcp || !page.lcp || was.problems.length) continue;
		if (page.lcp - was.lcp >= SLOWER_MS && page.lcp >= was.lcp * SLOWER_RATIO)
			steps.push({
				title: `${page.path} is slower on phones`,
				status: "warn",
				detail: `The largest element shows after ${seconds(page.lcp)} in the test, ${seconds(was.lcp)} before the release`,
			});
	}
	return steps;
}

const POLL_MS = 5000;
const LIVE_WITHIN_MS = 3 * 60_000;

/**
 * Waits until the live site serves the merged code, by one of its files. Returns
 * false when the site doesn't let the studio look.
 */
async function waitForCode(repo: string, codeFile: string): Promise<boolean> {
	const url = `${previewUrl(repo, "main").replace(".aem.page", ".aem.live")}${codeFile}`;
	const until = Date.now() + LIVE_WITHIN_MS;
	while (Date.now() < until) {
		const res = await fetch(url, { signal: AbortSignal.timeout(15_000) }).catch(() => null);
		if (res?.status === 401 || res?.status === 403) return false;
		if (res?.ok && (await res.text()) === (await defaultBranchFile(repo, codeFile))) return true;
		await new Promise((r) => setTimeout(r, POLL_MS));
	}
	throw new Error(
		"The live site doesn't have the merged code after 3 minutes. Check that AEM Code Sync is installed on the repository.",
	);
}

// ── the run ──

/** A release's name: what is in it, short enough for a list. */
export function releaseTitle(pulls: Array<{ title: string }>, pages: string[]): string {
	const names = pulls.map((p) => p.title.replace(/^[A-Z][A-Z0-9]*-\d+:\s*/, ""));
	return [...names, ...pages].join(", ").slice(0, 200);
}

interface ReleasePlan {
	projectId: string;
	repo: string;
	by: string | null;
	notes: string;
	pulls: ReleasePull[];
	pages: ReleasePage[];
}

/** Starts a release and answers right away; `listReleases` shows how it goes. */
export async function startRelease(plan: ReleasePlan, tools: ReleaseTools): Promise<Release> {
	const { projectId, repo, pulls, pages } = plan;
	if (running.has(projectId)) throw new InputError("A release is already under way.");
	const paths = pages.map((p) => p.path);
	const blocks = [...new Set(pulls.flatMap((p) => p.blocks))];
	// The last merge that brought code is the last one the live site gets.
	const codeFile = pulls.findLast((p) => p.code.length)?.code[0];
	let before: CheckedPage[] | null = null;

	/** Each step does its work and may answer a detail, a warning, or steps of its own to show after it. */
	const work: Array<{
		title: string;
		/** The release goes on when it fails. */
		optional?: true;
		run: () => Promise<string | { warning: string } | ReleaseStep[] | undefined>;
	}> = [
		{
			title: "Measure the live site before the release",
			optional: true,
			run: async () => {
				before = await tools.checkLive(paths, blocks);
				return undefined;
			},
		},
		...pulls.map((pr) => ({
			title: `Merge #${pr.number}: ${pr.title}`,
			run: async () => {
				await mergePull(repo, pr.number, pr.sha);
				return undefined;
			},
		})),
		...(codeFile
			? [
					{
						title: "Wait for the code on the live site",
						run: async () =>
							(await waitForCode(repo, codeFile))
								? undefined
								: "The live site asks for a sign-in, so this couldn't be checked",
					},
				]
			: []),
		...pages.map((page) => ({
			title: `Publish ${page.path}`,
			run: async () => {
				const warning = await tools.publish(page);
				return warning ? { warning } : undefined;
			},
		})),
		{
			title: "Check the live site",
			optional: true,
			run: async () => {
				const after = await tools.checkLive(paths, blocks);
				const worse = compareChecks(before, after);
				const checked = `${after.length} page${after.length === 1 ? "" : "s"} checked`;
				return worse.length ? worse : `${checked}, nothing got worse`;
			},
		},
	];

	const release: Release = {
		id: randomUUID(),
		title: releaseTitle(pulls, paths),
		notes: plan.notes,
		by: plan.by,
		at: new Date().toISOString(),
		status: "running",
		pulls: pulls.map(({ number, title, url }) => ({ number, title, url })),
		pages: paths,
		steps: work.map((w) => ({ title: w.title, status: "waiting" })),
	};
	running.set(projectId, release);

	const go = async () => {
		const steps = [...release.steps];
		for (const [i, { run, optional }] of work.entries()) {
			const step = steps[i];
			step.status = "running";
			await keep(projectId, release);
			try {
				const result = await run();
				step.status = "done";
				if (typeof result === "string") step.detail = result;
				else if (Array.isArray(result)) release.steps.push(...result);
				else if (result) {
					step.detail = result.warning;
					step.status = "warn";
				}
			} catch (e) {
				step.detail = (e as Error).message;
				step.status = optional ? "warn" : "failed";
			}
			step.at = new Date().toISOString();
			if (step.status === "failed") {
				for (const later of steps.slice(i + 1)) later.status = "skipped";
				release.status = "failed";
				return;
			}
		}
		release.status = "done";
	};
	try {
		await keep(projectId, release);
	} catch (e) {
		running.delete(projectId);
		throw e;
	}
	void go()
		.catch((e: Error) => {
			release.status = "failed";
			log.error(`Release ${release.id}: ${e.stack ?? e.message}`);
		})
		.then(() => keep(projectId, release))
		.catch((e: Error) => log.error(`Release ${release.id} wasn't saved: ${e.message}`))
		.finally(() => running.delete(projectId));
	return release;
}
