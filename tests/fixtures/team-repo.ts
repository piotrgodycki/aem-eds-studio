import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { vi } from "vitest";

export const git = (cwd: string, ...args: string[]) =>
	execFileSync("git", args, { cwd, encoding: "utf-8", stdio: "pipe" }).trim();

/** Each test has its own repository, since the pull requests are kept for a minute. */
let count = 0;

/** A client's repository on GitHub: the person's clone, a teammate's, and the pull requests. */
export async function teamRepo() {
	const tmp = await mkdtemp(path.join(os.tmpdir(), "studio-team-"));
	const root = path.join(tmp, "site");
	const mate = path.join(tmp, "mate");
	const origin = path.join(tmp, "origin.git");
	const repo = `acme/site-${count++}`;
	/** GitHub's open pull requests, by branch. */
	const open: Array<{ number: number; branch: string; body: string }> = [];
	const identify = (dir: string) => {
		git(dir, "config", "user.name", "Test");
		git(dir, "config", "user.email", "test@example.com");
		git(dir, "config", "core.autocrlf", "false");
	};

	git(tmp, "init", "-q", "--bare", "-b", "main", origin);
	git(tmp, "clone", "-q", origin, mate);
	identify(mate);
	await writeFile(path.join(mate, ".gitignore"), "tmp/\n");
	await writeFile(path.join(mate, "head.html"), "");
	git(mate, "add", "-A");
	git(mate, "commit", "-q", "-m", "init");
	git(mate, "push", "-q", "origin", "HEAD:main");
	git(tmp, "clone", "-q", origin, root);
	identify(root);

	vi.stubEnv("GITHUB_TOKEN", "test");
	vi.stubEnv("AEM_EDS_STUDIO_HOME", path.join(tmp, "home"));
	vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
		const at = new URL(url).pathname;
		if (at.endsWith("/pulls") && init?.method === "POST") {
			const { head, body } = JSON.parse(String(init.body));
			open.push({ number: 41 + open.length, branch: head, body });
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

	return {
		root,
		mate,
		repo,
		open,
		/** A teammate's change to main, fetched here. */
		async onMain(change: () => Promise<unknown>) {
			git(mate, "pull", "-q", "origin", "main");
			await change();
			git(mate, "add", "-A");
			git(mate, "commit", "-q", "-m", "change");
			git(mate, "push", "-q", "origin", "HEAD:main");
			git(root, "fetch", "-q", "origin");
		},
		/** The first open pull request is merged. */
		merge() {
			const [pull] = open.splice(0, 1);
			git(mate, "fetch", "-q", "origin");
			git(mate, "merge", "-q", "--no-edit", `origin/${pull.branch}`);
			git(mate, "push", "-q", "origin", "HEAD:main");
			git(root, "fetch", "-q", "origin");
		},
		async close() {
			vi.unstubAllEnvs();
			vi.unstubAllGlobals();
			await rm(tmp, { recursive: true, force: true });
		},
	};
}
export type TeamRepo = Awaited<ReturnType<typeof teamRepo>>;
