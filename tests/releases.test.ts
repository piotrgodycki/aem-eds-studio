import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	type CheckedPage,
	compareChecks,
	listReleases,
	type Release,
	type ReleaseTools,
	releaseTitle,
	releaseUnderWay,
	startRelease,
} from "../src/server/release-run.js";
import {
	pullsBehindPage,
	type RawReleasable,
	type ReleasePage,
	type ReleasePull,
	sortReleasable,
} from "../src/server/releases.js";
import { releasePick } from "../src/server/validate.js";
import { firstNotes, pageNote, releaseSize, releaseState } from "../src/web/releaseList.js";

type RawPull = RawReleasable["pullRequests"]["nodes"][number];
const SHA = "a".repeat(40);

const rawPull = (over: Partial<RawPull> = {}): RawPull => ({
	number: 58,
	title: "STUDIO-41: Pricing table",
	url: "https://github.com/acme/site/pull/58",
	isDraft: false,
	reviewDecision: "APPROVED",
	mergeable: "MERGEABLE",
	headRefName: "feature/STUDIO-41",
	headRefOid: SHA,
	baseRefName: "main",
	author: { login: "tom" },
	labels: { nodes: [] },
	latestOpinionatedReviews: { nodes: [{ state: "APPROVED", author: { login: "anna" } }] },
	files: {
		nodes: [
			{ path: "blocks/pricing-table/pricing-table.js", changeType: "ADDED" },
			{ path: "blocks/pricing-table/old.css", changeType: "DELETED" },
			{ path: "README.md", changeType: "MODIFIED" },
		],
	},
	commits: { nodes: [{ commit: { statusCheckRollup: { state: "SUCCESS" } } }] },
	...over,
});
const sorted = (
	pulls: RawPull[],
	issues: RawReleasable["issues"]["nodes"] = [],
	site = "acme/site",
) =>
	sortReleasable("acme/site", site, {
		defaultBranchRef: { name: "main" },
		pullRequests: { nodes: pulls },
		issues: { nodes: issues },
	});
const label = (name: string) => ({ nodes: [{ name }] });

describe("what can be released", () => {
	it("is a pull request nothing holds back, with its blocks and code", () => {
		expect(sorted([rawPull()]).pulls[0]).toMatchObject({
			waitsFor: null,
			approvedBy: ["anna"],
			ci: "success",
			blocks: ["pricing-table"],
			code: ["blocks/pricing-table/pricing-table.js"],
			preview: "https://feature-studio-41--site--acme.aem.page/",
		});
	});

	it("says what holds a pull request back", () => {
		const why = (over: Partial<RawPull>) => sorted([rawPull(over)]).pulls[0].waitsFor;
		const checks = (state: string) => ({
			nodes: [{ commit: { statusCheckRollup: { state } } }],
		});
		expect(why({ reviewDecision: "CHANGES_REQUESTED" })).toBe("Changes requested");
		expect(why({ reviewDecision: "REVIEW_REQUIRED" })).toBe("Waits for approval");
		expect(why({ mergeable: "CONFLICTING" })).toBe("Conflicts with main");
		expect(why({ commits: checks("FAILURE") })).toBe("Checks failed");
		expect(why({ commits: checks("PENDING") })).toBe("Checks running");
		expect(why({ labels: label("qa") })).toBe("Waits for QA");
		expect(why({ labels: { nodes: [{ name: "qa" }, { name: "qa-passed" }] } })).toBeNull();
	});

	it("doesn't demand a review the repository's rules don't ask for", () => {
		const pull = sorted([rawPull({ reviewDecision: null, latestOpinionatedReviews: null })]);
		expect(pull.pulls[0]).toMatchObject({ waitsFor: null, approvedBy: [] });
	});

	it("holds a pull request back when a review asks for changes and no rule needs one", () => {
		const reviews = {
			nodes: [
				{ state: "APPROVED", author: { login: "anna" } },
				{ state: "CHANGES_REQUESTED", author: { login: "tom" } },
			],
		};
		const why = (reviewDecision: RawPull["reviewDecision"]) =>
			sorted([rawPull({ reviewDecision, latestOpinionatedReviews: reviews })]).pulls[0].waitsFor;
		expect(why(null)).toBe("Changes requested");
		// Where a rule needs a review, GitHub knows whose counts.
		expect(why("APPROVED")).toBeNull();
	});

	it("leaves out drafts and pull requests into another branch", () => {
		expect(sorted([rawPull({ isDraft: true }), rawPull({ baseRefName: "next" })]).pulls).toEqual(
			[],
		);
	});

	it("reads the page, who asked and the change from a publish request", () => {
		const issue = {
			number: 7,
			title: "Publish /pricing",
			url: "https://github.com/acme/site/issues/7",
			body: "Please publish.\n\n**The change:** New prices\n**Asked by:** @maria",
			author: { login: "maria" },
			labels: label("publish-request"),
		};
		const [onProd] = sorted([], [issue], "acme/site-prod").pages;
		expect(onProd.preview).toBe("https://main--site-prod--acme.aem.page/pricing");
		const { pages } = sorted([], [issue, { ...issue, title: "Publish the prices" }]);
		expect(pages).toEqual([
			{
				path: "/pricing",
				issue: 7,
				url: issue.url,
				askedBy: "maria",
				change: "New prices",
				preview: "https://main--site--acme.aem.page/pricing",
				uses: [],
			},
		]);
	});

	it("finds the pull requests that change a block on a page", () => {
		const { pulls } = sorted([rawPull()]);
		expect(pullsBehindPage('<div class="pricing-table wide">', pulls)).toEqual([
			{ pull: 58, block: "pricing-table" },
		]);
		expect(pullsBehindPage('<div class="hero">', pulls)).toEqual([]);
	});

	it("takes only pull requests at a known commit and publish requests", () => {
		expect(releasePick({ pulls: [{ number: 58, sha: SHA }], pages: [7], notes: " x " })).toEqual({
			pulls: [{ number: 58, sha: SHA }],
			pages: [7],
			notes: "x",
		});
		expect(() => releasePick({})).toThrow(/Pick what goes out/);
		expect(() => releasePick({ pulls: [{ number: 58, sha: "main" }] })).toThrow();
		expect(() => releasePick({ pages: ["/pricing"] })).toThrow();
	});
});

describe("the check after a release", () => {
	const page = (over: Partial<CheckedPage> = {}): CheckedPage => ({
		path: "/",
		problems: [],
		lcp: 2100,
		...over,
	});

	it("names only what got worse", () => {
		const old = { detail: "The map block doesn't load" };
		const fresh = { detail: "The hero block doesn't load" };
		expect(compareChecks([page({ problems: [old] })], [page({ problems: [old] })])).toEqual([]);
		const [step] = compareChecks([page({ problems: [old] })], [page({ problems: [old, fresh] })]);
		expect(step).toMatchObject({ status: "warn", detail: fresh.detail });
	});

	it("calls a page slower only past what two measurements differ anyway", () => {
		expect(compareChecks([page()], [page({ lcp: 2350 })])).toEqual([]);
		expect(compareChecks([page()], [page({ lcp: 2900 })])[0].detail).toContain("2.9 s");
	});

	it("still reports problems when there was no measurement before", () => {
		expect(compareChecks(null, [page({ problems: [{ detail: "x" }], lcp: 9000 })])).toHaveLength(1);
	});
});

describe("a release", () => {
	let home: string;
	/** What reached GitHub and the tools, in order. */
	let calls: string[];
	let refuseMerge: number | null;
	let codeUrl = "";

	beforeEach(async () => {
		home = await mkdtemp(path.join(os.tmpdir(), "studio-releases-"));
		vi.stubEnv("AEM_EDS_STUDIO_HOME", home);
		vi.stubEnv("GITHUB_TOKEN", "test");
		calls = [];
		refuseMerge = null;
		vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
			const merge = /pulls\/(\d+)\/merge$/.exec(url);
			if (merge) {
				calls.push(`merge ${merge[1]} at ${JSON.parse(String(init?.body)).sha.slice(0, 3)}`);
				if (refuseMerge === Number(merge[1]))
					return Response.json({ message: "Head branch was modified" }, { status: 409 });
				return Response.json({ merged: true });
			}
			if (url.includes("/contents/"))
				return Response.json({ content: Buffer.from("new code").toString("base64") });
			if (url.includes(".aem.live/")) {
				calls.push("live code");
				codeUrl = url;
				return new Response("new code");
			}
			return Response.json({ allow_merge_commit: true });
		});
	});
	afterEach(async () => {
		vi.unstubAllGlobals();
		vi.unstubAllEnvs();
		await rm(home, { recursive: true, force: true });
	});

	const [pull] = sorted([rawPull()]).pulls;
	const second: ReleasePull = { ...pull, number: 61, title: "Header", blocks: [], code: [] };
	const page: ReleasePage = {
		path: "/pricing",
		issue: 7,
		url: "",
		askedBy: "maria",
		change: null,
		preview: "",
		uses: [],
	};
	const tools: ReleaseTools = {
		checkLive: async (pages) => {
			calls.push("check");
			return pages.map((p) => ({ path: p, problems: [], lcp: 1000 }));
		},
		publish: async (p) => {
			calls.push(`publish ${p.path}`);
			return undefined;
		},
	};
	const plan = {
		projectId: "site",
		repo: "acme/site",
		site: "acme/site-prod",
		by: "tom",
		notes: "",
		pulls: [pull, second],
		pages: [page],
	};
	const ended = () =>
		vi.waitFor(async () => {
			const [r] = await listReleases("site");
			expect(r.status).not.toBe("running");
			return r;
		});
	const status = (r: Release) => r.steps.map((s) => s.status);

	it("merges the code, waits for it, publishes the pages and checks before and after", async () => {
		await startRelease(plan, tools);
		const r = await ended();
		expect(calls).toEqual([
			"check",
			"merge 58 at aaa",
			"merge 61 at aaa",
			"live code",
			"publish /pricing",
			"check",
		]);
		expect(r).toMatchObject({ status: "done", by: "tom", pages: ["/pricing"] });
		expect(new Set(status(r))).toEqual(new Set(["done"]));
		// The code is looked for on the live environment's site, not on the repository's.
		expect(codeUrl).toBe(
			"https://main--site-prod--acme.aem.live/blocks/pricing-table/pricing-table.js",
		);
	});

	it("stops at the first step that fails, so no page goes live without its code", async () => {
		refuseMerge = 61;
		await startRelease(plan, tools);
		const r = await ended();
		expect(r.status).toBe("failed");
		expect(status(r)).toEqual(["done", "done", "failed", "skipped", "skipped", "skipped"]);
		expect(calls).not.toContain("publish /pricing");
	});

	it("goes on when the live site can't be measured, and says so", async () => {
		await startRelease(plan, {
			...tools,
			checkLive: async () => {
				throw new Error("No Chromium");
			},
		});
		const r = await ended();
		expect(r.status).toBe("done");
		expect(r.steps[0]).toMatchObject({ status: "warn", detail: "No Chromium" });
		expect(releaseState(r).tone).toBe("warn");
	});

	it("goes on when a page is live but its request can't be closed, and says so", async () => {
		await startRelease(
			{ ...plan, pages: [page, { ...page, path: "/about" }] },
			{
				...tools,
				publish: async (p) => {
					calls.push(`publish ${p.path}`);
					return p.path === "/pricing" ? "Its request is still open" : undefined;
				},
			},
		);
		const r = await ended();
		expect(r.status).toBe("done");
		expect(calls).toContain("publish /about");
		expect(r.steps.find((s) => s.title === "Publish /pricing")).toMatchObject({
			status: "warn",
			detail: "Its request is still open",
		});
	});

	it("runs one at a time in a project", async () => {
		await startRelease(plan, tools);
		await expect(startRelease(plan, tools)).rejects.toThrow(/already under way/);
		await ended();
	});

	it("is under way until its record is saved, so the app can ask before it quits", async () => {
		expect(releaseUnderWay()).toBe(false);
		await startRelease(plan, tools);
		expect(releaseUnderWay()).toBe(true);
		await vi.waitFor(() => expect(releaseUnderWay()).toBe(false));
		expect((await listReleases("site"))[0].status).toBe("done");
	});
});

describe("a release on the page", () => {
	const { pulls } = sorted([rawPull()]);
	const page: ReleasePage = {
		path: "/pricing",
		issue: 7,
		url: "",
		askedBy: "maria",
		change: "New prices",
		preview: "",
		uses: [{ pull: 58, block: "pricing-table" }],
	};

	it("names its size and starts the notes from what is in it", () => {
		expect(releaseSize(2, 1)).toBe("2 pull requests and 1 page");
		expect(releaseSize(0, 2)).toBe("2 pages");
		expect(firstNotes(pulls, [page])).toBe("Pricing table\n/pricing: New prices");
		expect(releaseTitle(pulls, ["/pricing"])).toBe("Pricing table, /pricing");
	});

	it("warns when a page needs a pull request that isn't picked", () => {
		expect(pageNote(page, [])).toContain("isn't in this release");
		expect(pageNote(page, [58])).toContain("goes live after it");
		expect(pageNote(page, null)).toBe("#58 changes the pricing-table block on this page");
		expect(pageNote({ ...page, uses: [] }, [])).toBeNull();
	});
});
