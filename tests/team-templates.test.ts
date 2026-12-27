import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	revertTemplate,
	shareOf,
	sharePulls,
	shareTemplate,
	syncTeam,
	unshareTemplate,
} from "../src/server/team-templates.js";
import { listTemplates, saveTemplate, specText } from "../src/server/templates.js";
import type { TemplateSpec } from "../src/server/validate.js";

const FILE = ".studio/templates/campaign.json";
const campaign = (title = "Campaign"): TemplateSpec => ({
	name: "campaign",
	title,
	sections: [{ style: [], blocks: [{ name: "hero", variant: [], fields: { title: "Hi" } }] }],
});

let tmp = "";
let root = "";
let mate = "";
/** GitHub's open pull requests, by branch. */
let open: Array<{ number: number; branch: string }>;
/** Each test has its own repository, since the pull requests are kept for a minute. */
let repo = "";
let count = 0;

const git = (cwd: string, ...args: string[]) =>
	execFileSync("git", args, { cwd, encoding: "utf-8", stdio: "pipe" }).trim();

/** A teammate's change to main. */
async function onMain(change: () => Promise<unknown>) {
	git(mate, "pull", "-q", "origin", "main");
	await change();
	git(mate, "add", "-A");
	git(mate, "commit", "-q", "-m", "change");
	git(mate, "push", "-q", "origin", "HEAD:main");
	git(root, "fetch", "-q", "origin");
}
const teamHas = (spec: TemplateSpec) =>
	onMain(async () => {
		await mkdir(path.join(mate, ".studio/templates"), { recursive: true });
		await writeFile(path.join(mate, FILE), specText(spec));
	});
const state = async () => (await shareOf(root, "campaign", await sharePulls(repo))).state;
const titles = async () => (await listTemplates(root)).map((t) => t.title);

describe("the team's templates", { timeout: 30_000 }, () => {
	beforeEach(async () => {
		tmp = await mkdtemp(path.join(os.tmpdir(), "studio-team-"));
		root = path.join(tmp, "site");
		mate = path.join(tmp, "mate");
		const origin = path.join(tmp, "origin.git");
		git(tmp, "init", "-q", "--bare", "-b", "main", origin);
		git(tmp, "clone", "-q", origin, mate);
		git(mate, "config", "user.name", "Test");
		git(mate, "config", "user.email", "test@example.com");
		git(mate, "config", "core.autocrlf", "false");
		await writeFile(path.join(mate, ".gitignore"), "tmp/\n");
		git(mate, "add", "-A");
		git(mate, "commit", "-q", "-m", "init");
		git(mate, "push", "-q", "origin", "HEAD:main");
		git(tmp, "clone", "-q", origin, root);
		git(root, "config", "user.name", "Test");
		git(root, "config", "user.email", "test@example.com");

		open = [];
		repo = `acme/site-${count++}`;
		vi.stubEnv("GITHUB_TOKEN", "test");
		vi.stubEnv("AEM_EDS_STUDIO_HOME", path.join(tmp, "home"));
		vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
			const at = new URL(url).pathname;
			if (at.endsWith("/pulls") && init?.method === "POST") {
				const branch = JSON.parse(String(init.body)).head;
				open.push({ number: 41 + open.length, branch });
				return Response.json({ number: open.at(-1)?.number, html_url: "https://github.com/pr" });
			}
			if (at.endsWith("/pulls"))
				return Response.json(
					open.map((p) => ({
						number: p.number,
						html_url: "https://github.com/pr",
						head: { ref: p.branch, repo: { full_name: repo } },
					})),
				);
			return Response.json({ default_branch: "main", login: "ola" });
		});
	});
	afterEach(async () => {
		vi.unstubAllEnvs();
		vi.unstubAllGlobals();
		await rm(tmp, { recursive: true, force: true });
	});

	it("come in, change and go with the main branch", async () => {
		await teamHas(campaign());
		await syncTeam(root);
		expect(await titles()).toEqual(["Campaign"]);
		expect(await state()).toBe("team");

		await teamHas(campaign("Campaign 2"));
		await syncTeam(root);
		expect(await titles()).toEqual(["Campaign 2"]);

		await onMain(() => rm(path.join(mate, FILE)));
		await syncTeam(root);
		expect(await titles()).toEqual([]);
	});

	it("never replace what the person changed", async () => {
		await teamHas(campaign());
		await syncTeam(root);
		await saveTemplate(root, campaign("Mine"));
		await teamHas(campaign("Theirs"));
		await syncTeam(root);
		await syncTeam(root);
		expect(await titles()).toEqual(["Mine"]);
		expect(await state()).toBe("changed");

		await revertTemplate(root, "campaign");
		expect(await titles()).toEqual(["Theirs"]);
		expect(await state()).toBe("team");
	});

	it("stay when the person changed one the team removed", async () => {
		await teamHas(campaign());
		await syncTeam(root);
		await saveTemplate(root, campaign("Mine"));
		await onMain(() => rm(path.join(mate, FILE)));
		await syncTeam(root);
		await syncTeam(root);
		expect(await titles()).toEqual(["Mine"]);
		expect(await state()).toBe("local");
	});

	it("leave out a file that isn't a template", async () => {
		await onMain(async () => {
			await mkdir(path.join(mate, ".studio/templates"), { recursive: true });
			await writeFile(path.join(mate, FILE), '{"title":"x","sections":"no"}');
		});
		await syncTeam(root);
		expect(await titles()).toEqual([]);
	});

	it("are shared by a pull request, without touching the person's files or branch", async () => {
		await saveTemplate(root, campaign());
		await writeFile(path.join(root, "work.css"), "a {}\n");
		git(root, "add", "work.css");
		expect(await state()).toBe("local");

		expect((await shareTemplate(root, repo, "campaign")).number).toBe(41);
		expect(await state()).toBe("review");
		expect(git(root, "status", "--short")).toBe("A  work.css");
		expect(git(root, "branch", "--show-current")).toBe("main");
		const branch = "origin/studio/template/campaign/1";
		expect(git(root, "diff", "--name-only", "origin/main", branch)).toBe(FILE);

		// A later change goes to the same pull request.
		await saveTemplate(root, campaign("Better"));
		expect(await state()).toBe("changed");
		await shareTemplate(root, repo, "campaign");
		expect(open).toHaveLength(1);
		expect(await state()).toBe("review");
		expect(git(root, "rev-list", "--count", `origin/main..${branch}`)).toBe("2");
		await expect(shareTemplate(root, repo, "campaign")).rejects.toThrow("has this version already");
	});

	it("are removed by a pull request, on a branch of its own", async () => {
		await saveTemplate(root, campaign());
		await shareTemplate(root, repo, "campaign");
		git(mate, "fetch", "-q", "origin");
		git(mate, "merge", "-q", "--no-edit", "origin/studio/template/campaign/1");
		git(mate, "push", "-q", "origin", "HEAD:main");
		git(root, "fetch", "-q", "origin");
		open = [];
		await syncTeam(root);

		await unshareTemplate(root, repo, "campaign");
		expect(open[0].branch).toBe("studio/template/campaign/2");
		expect(git(root, "diff", "--name-status", "origin/main", `origin/${open[0].branch}`)).toBe(
			`D\t${FILE}`,
		);
		expect(await state()).toBe("review");
		expect(await titles()).toEqual(["Campaign"]);
	});
});
