import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { chmod, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/server/app.js";
import {
	changeStaged,
	codeBranches,
	codeSources,
	codeState,
	commitCode,
	FileChanged,
	makeFolder,
	moveCode,
	pushCode,
	readCode,
	switchBranch,
	writeCode,
} from "../src/server/code.js";
import { folderTree, moveTarget } from "../src/web/CodeTree.js";

let tmp = "";
let root = "";
let origin = "";
const git = (...args: string[]) =>
	execFileSync("git", args, { cwd: root, encoding: "utf-8" }).trim();
const put = async (file: string, text: string | Buffer) => {
	await mkdir(path.dirname(path.join(root, file)), { recursive: true });
	await writeFile(path.join(root, file), text);
};
const onDisk = (file: string) => readFile(path.join(root, file), "utf-8");

// Real git work on a temporary repository: slower than vitest's 5s default on Windows runners.
describe("the Code screen's files and git", { timeout: 30_000 }, () => {
	beforeEach(async () => {
		tmp = await mkdtemp(path.join(os.tmpdir(), "studio-code-"));
		root = path.join(tmp, "site");
		origin = path.join(tmp, "origin.git");
		execFileSync("git", ["init", "-q", "--bare", "-b", "main", origin]);
		await mkdir(root);
		git("init", "-q", "-b", "main");
		git("config", "user.name", "Test");
		git("config", "user.email", "test@example.com");
		git("config", "core.autocrlf", "false");
		git("remote", "add", "origin", origin);
		await put(".gitignore", ".env\ntmp/\n");
		await put("blocks/cards/cards.js", "export default () => {};\n");
		await put("styles/styles.css", ":root { --link-color: blue; }\n");
		await put("old.css", "a {}\n");
		git("add", ".");
		git("commit", "-q", "-m", "init");
		await put(".env", "SECRET=1\n");
	});
	afterEach(() => rm(tmp, { recursive: true, force: true }));

	it("lists the files, what is staged and what isn't", async () => {
		await put("blocks/cards/cards.js", "export default () => 1;\n");
		await put("blocks/new/new.js", "");
		await put("staged.css", "b {}\n");
		git("add", "staged.css");
		await put("staged.css", "c {}\n");
		await rm(path.join(root, "old.css"));
		const state = await codeState(root);
		expect(state).toMatchObject({ branch: "main", onDefault: true });
		expect(state.files).toEqual([
			".gitignore",
			"blocks/cards/cards.js",
			"blocks/new/new.js",
			"staged.css",
			"styles/styles.css",
		]);
		expect(state.changes).toEqual([
			{ path: "blocks/cards/cards.js", status: "changed" },
			{ path: "blocks/new/new.js", status: "added" },
			{ path: "old.css", status: "deleted" },
			{ path: "staged.css", status: "changed" },
		]);
		expect(state.staged).toEqual([{ path: "staged.css", status: "added" }]);
		expect(await readCode(root, "staged.css")).toMatchObject({
			head: null,
			staged: "b {}\n",
			text: "c {}\n",
		});
	});

	it("leaves the studio's working files out, in a project that doesn't ignore tmp/", async () => {
		await put(".gitignore", ".env\n");
		await put("tmp/eds-cli/drafts/hero/draft.json", "{}");
		await put("tmp/notes.txt", "");
		const state = await codeState(root);
		expect(state.changes.map((c) => c.path)).toEqual([".gitignore", "tmp/notes.txt"]);
		expect(state.files).not.toContain("tmp/eds-cli/drafts/hero/draft.json");
		git("switch", "--create", "feature/STUDIO-1");
		await commitCode(root, { message: "Notes", take: "all" });
		expect(git("status", "--porcelain").trim()).toBe("?? tmp/eds-cli/");
	});

	it("stages, unstages and discards files", async () => {
		await put("old.css", "staged {}\n");
		await put("new.css", "");
		await rm(path.join(root, "styles/styles.css"));
		const act = (action: string, ...paths: string[]) => changeStaged(root, { action, paths });
		await act("stage", "old.css", "styles/styles.css");
		expect((await codeState(root)).staged).toEqual([
			{ path: "old.css", status: "changed" },
			{ path: "styles/styles.css", status: "deleted" },
		]);
		await act("unstage", "styles/styles.css");
		await put("old.css", "later {}\n");
		await act("discard", "old.css", "styles/styles.css", "new.css");
		// Back to what is staged, not to the last commit.
		expect(await onDisk("old.css")).toBe("staged {}\n");
		expect(await onDisk("styles/styles.css")).toContain("--link-color");
		expect(existsSync(path.join(root, "new.css"))).toBe(false);
		expect(await codeState(root)).toMatchObject({
			staged: [{ path: "old.css", status: "changed" }],
			changes: [],
		});
		for (const file of [".env", "../site/old.css", "old.css"])
			await expect(act("discard", file)).rejects.toThrow("no such changes");
		expect(existsSync(path.join(root, ".env"))).toBe(true);
	});

	it("unstages before the first commit", async () => {
		await rm(path.join(root, ".git"), { recursive: true, force: true });
		git("init", "-q", "-b", "main");
		git("add", "old.css");
		await changeStaged(root, { action: "unstage", paths: ["old.css"] });
		expect((await codeState(root)).staged).toEqual([]);
		expect(existsSync(path.join(root, "old.css"))).toBe(true);
	});

	it("doesn't commit a merge's conflicts, nor files staged outside the project", async () => {
		git("switch", "-q", "-c", "feature/STUDIO-3");
		await put("old.css", "ours {}\n");
		git("commit", "-q", "-a", "-m", "ours");
		git("switch", "-q", "-c", "other", "main");
		await put("old.css", "theirs {}\n");
		git("commit", "-q", "-a", "-m", "theirs");
		expect(() => execFileSync("git", ["merge", "feature/STUDIO-3"], { cwd: root })).toThrow();
		expect(await codeState(root)).toMatchObject({
			staged: [],
			changes: [{ path: "old.css", status: "changed" }],
		});
		expect(await readCode(root, "old.css")).toMatchObject({ staged: "theirs {}\n" });
		await expect(commitCode(root, { message: "x", take: "all" })).rejects.toThrow("conflicts");

		git("merge", "--abort");
		await put("old.css", "outside {}\n");
		git("add", "old.css");
		await expect(
			commitCode(path.join(root, "blocks"), { message: "x", take: "all" }),
		).rejects.toThrow("outside this project");
	});

	it("saves into the project's folder, and never over newer text", async () => {
		const file = "blocks/cards/cards.js";
		const read = await readCode(root, file);
		const saved = await writeCode(root, { path: file, text: "mine\n", version: read.version });
		expect(await onDisk(file)).toBe("mine\n");
		expect(await readCode(root, file)).toEqual({
			path: file,
			text: "mine\n",
			head: "export default () => {};\n",
			staged: "export default () => {};\n",
			version: saved.version,
		});
		await put(file, "from another editor\n");
		await expect(
			writeCode(root, { path: file, text: "mine again\n", version: saved.version }),
		).rejects.toThrow(FileChanged);
		expect(await onDisk(file)).toBe("from another editor\n");
		// A new file must not land on one that is there already.
		await expect(writeCode(root, { path: file, text: "", version: null })).rejects.toThrow(
			FileChanged,
		);
	});

	it("makes a new file with its folders, and deletes one", async () => {
		const { version } = await writeCode(root, { path: "blocks/a/b.js", text: "1", version: null });
		expect(await onDisk("blocks/a/b.js")).toBe("1");
		await writeCode(root, { path: "blocks/a/b.js", text: null, version });
		expect(existsSync(path.join(root, "blocks/a/b.js"))).toBe(false);
	});

	it("makes folders, and lists the empty ones git doesn't know", async () => {
		await makeFolder(root, "blocks/hero/icons");
		await makeFolder(root, "blocks/cards/img");
		await put("new/a.js", "");
		await makeFolder(root, "new/empty");
		await mkdir(path.join(root, "tmp/ignored"), { recursive: true });
		await mkdir(path.join(root, "tmp/eds-cli/drafts"), { recursive: true });
		expect((await codeState(root)).emptyFolders).toEqual([
			"blocks/cards/img",
			"blocks/hero/icons",
			"new/empty",
		]);
		await expect(makeFolder(root, "blocks/cards")).rejects.toThrow("there already");
		for (const folder of ["tmp", "tmp/x"])
			await expect(makeFolder(root, folder)).rejects.toThrow("ignores");
		await expect(makeFolder(root, "../out")).rejects.toThrow("can't be edited here");
	});

	it("moves and renames files and folders, never over another", async () => {
		await moveCode(root, { from: "old.css", to: "styles/new.css" });
		await moveCode(root, { from: "blocks/cards", to: "blocks/tiles" });
		expect(await onDisk("styles/new.css")).toBe("a {}\n");
		const state = await codeState(root);
		expect(state.files).toEqual([
			".gitignore",
			"blocks/tiles/cards.js",
			"styles/new.css",
			"styles/styles.css",
		]);
		const move = (from: string, to: string) => moveCode(root, { from, to });
		await expect(move("styles/new.css", "styles/styles.css")).rejects.toThrow("there already");
		await expect(move("blocks", "blocks/tiles/blocks")).rejects.toThrow("into itself");
		await expect(move("gone.css", "a.css")).rejects.toThrow("any more");
		await expect(move("blocks", "tmp")).rejects.toThrow("ignores");
		await expect(move("styles", "../styles")).rejects.toThrow("can't be edited here");
		await expect(move(".env", "env.txt")).rejects.toThrow("ignores");
		expect(await onDisk("styles/styles.css")).toContain("--link-color");
	});

	it("stays inside the project, and out of git's own and ignored files", async () => {
		await writeFile(path.join(tmp, "secret.txt"), "secret");
		for (const file of ["../secret.txt", "/etc/passwd", ".git/config", "a/../../secret.txt", ""])
			await expect(readCode(root, file)).rejects.toThrow("can't be edited here");
		await expect(readCode(root, ".env")).rejects.toThrow("ignores");
		await expect(writeCode(root, { path: "tmp/x", text: "", version: null })).rejects.toThrow(
			"ignores",
		);
	});

	it.skipIf(process.platform === "win32")("doesn't follow links", async () => {
		await symlink(tmp, path.join(root, "out"));
		await symlink(path.join(tmp, "secret.txt"), path.join(root, "link.txt"));
		for (const file of ["out/secret.txt", "out/new.txt", "link.txt"])
			await expect(writeCode(root, { path: file, text: "x", version: null })).rejects.toThrow(
				"can't be edited here",
			);
	});

	it("says when a file isn't text", async () => {
		await put("logo.png", Buffer.from([0x89, 0, 1]));
		expect(await readCode(root, "logo.png")).toMatchObject({ unreadable: true, text: null });
	});

	it("gives completions the scripts and styles", async () => {
		expect((await codeSources(root)).map((s) => s.path)).toEqual([
			"blocks/cards/cards.js",
			"old.css",
			"styles/styles.css",
		]);
	});

	it("commits only what is staged, on a branch of their own, and pushes it", async () => {
		await put("blocks/cards/cards.js", "picked\n");
		await put("styles/styles.css", "left out\n");
		await changeStaged(root, { action: "stage", paths: ["blocks/cards/cards.js"] });
		await put("blocks/cards/cards.js", "edited after staging\n");
		const take = "staged";
		await expect(commitCode(root, { message: "Cards", take })).rejects.toThrow("branch of its own");
		const branch = await commitCode(root, {
			message: "-- Cards\n\nWhy.",
			take,
			branch: "feature/STUDIO-1",
		});
		expect(branch).toBe("feature/STUDIO-1");
		expect(git("log", "-1", "--format=%B").trim()).toBe("-- Cards\n\nWhy.");
		expect(git("show", "--name-only", "--format=", "HEAD")).toBe("blocks/cards/cards.js");
		expect(git("show", "HEAD:blocks/cards/cards.js")).toBe("picked");
		await expect(commitCode(root, { message: "Again", take })).rejects.toThrow("Nothing is staged");
		expect(await codeState(root)).toMatchObject({
			branch: "feature/STUDIO-1",
			onDefault: false,
			staged: [],
			changes: [
				{ path: "blocks/cards/cards.js", status: "changed" },
				{ path: "styles/styles.css", status: "changed" },
			],
		});
		await pushCode(root, branch);
		expect(git("ls-remote", "--heads", origin)).toContain("refs/heads/feature/STUDIO-1");
	});

	it.skipIf(process.platform === "win32")("shows what a git hook refused", async () => {
		await put(".git/hooks/pre-commit", "#!/bin/sh\necho 'lint: missing semicolon' >&2\nexit 1\n");
		await chmod(path.join(root, ".git/hooks/pre-commit"), 0o755);
		await put("old.css", "b {}\n");
		await expect(
			commitCode(root, { message: "Old", take: "all", branch: "bug/STUDIO-2" }),
		).rejects.toThrow("missing semicolon");
	});

	it("commits on main in a project that has no origin", async () => {
		git("remote", "remove", "origin");
		await put("old.css", "b {}\n");
		expect(await commitCode(root, { message: "Old", take: "all" })).toBe("main");
	});

	describe("branches", () => {
		/** A branch from main whose one commit writes `file`. */
		const branchWith = async (name: string, file: string, text: string) => {
			git("switch", "-q", "-c", name, "main");
			await put(file, text);
			git("add", file);
			git("commit", "-q", "-m", name);
			git("switch", "-q", "main");
		};

		it("lists the ones here and the ones only on origin", async () => {
			await branchWith("feature/STUDIO-1", "a.css", "");
			await branchWith("feature/STUDIO-2", "b.css", "");
			git("push", "-q", "origin", "main", "feature/STUDIO-1", "feature/STUDIO-2");
			git("branch", "-q", "-D", "feature/STUDIO-2");
			git("remote", "set-head", "origin", "main");
			const { branches, base } = await codeBranches(root);
			expect(base).toBe("main");
			expect(new Map(branches.map((b) => [b.name, b.remote]))).toEqual(
				new Map([
					["main", undefined],
					["feature/STUDIO-1", undefined],
					["feature/STUDIO-2", true],
				]),
			);
			await switchBranch(root, { branch: "feature/STUDIO-2" });
			expect(git("rev-parse", "--abbrev-ref", "@{upstream}")).toBe("origin/feature/STUDIO-2");
		});

		it("takes uncommitted files along, and never writes over one", async () => {
			await branchWith("feature/STUDIO-1", "a.css", "");
			await branchWith("bug/STUDIO-2", "old.css", "theirs {}\n");
			await put("old.css", "mine {}\n");
			await switchBranch(root, { branch: "feature/STUDIO-1" });
			expect(await onDisk("old.css")).toBe("mine {}\n");
			await expect(switchBranch(root, { branch: "bug/STUDIO-2" })).rejects.toThrow(
				"old.css would be overwritten",
			);
			expect((await codeState(root)).branch).toBe("feature/STUDIO-1");
			expect(await onDisk("old.css")).toBe("mine {}\n");
		});

		it("starts one from origin's newer main, or from where the project is", async () => {
			await put("newer.css", "");
			git("add", "newer.css");
			git("commit", "-q", "-m", "newer");
			const newer = git("rev-parse", "HEAD");
			git("push", "-q", "origin", "main");
			git("reset", "-q", "--hard", "HEAD~1");
			const older = git("rev-parse", "HEAD");
			await switchBranch(root, { branch: "feature/STUDIO-1", create: true });
			expect(git("rev-parse", "HEAD")).toBe(older);
			await switchBranch(root, { branch: "feature/STUDIO-2", create: true, from: "main" });
			expect(git("rev-parse", "HEAD")).toBe(newer);
			const again = { branch: "feature/STUDIO-1", create: true };
			await expect(switchBranch(root, again)).rejects.toThrow("already");
			const nowhere = { branch: "feature/STUDIO-3", create: true, from: "gone" };
			await expect(switchBranch(root, nowhere)).rejects.toThrow("no branch gone");
		});
	});

	it("isn't there for a paired device", async () => {
		const res = await createApp({ key: null }).request(
			"http://studio.local/api/projects/x/code/file?path=a",
			{},
			{ remote: true },
		);
		expect([401, 403]).toContain(res.status);
	});
});

describe("the file tree", () => {
	it("nests folders, before files", () => {
		const tree = folderTree(["head.html", "blocks/cards/cards.js", "blocks/a.md"]);
		expect(tree.folders.map((f) => f.path)).toEqual(["blocks"]);
		expect(tree.files.map((f) => f.name)).toEqual(["head.html"]);
		expect(tree.folders[0].folders[0].files).toEqual([
			{ name: "cards.js", path: "blocks/cards/cards.js" },
		]);
		expect(tree.folders[0].files[0].name).toBe("a.md");
	});
	it("shows empty folders, and knows where a dragged entry lands", () => {
		const tree = folderTree(["blocks/cards/cards.js"], ["blocks/hero"]);
		expect(tree.folders[0].folders.map((f) => f.name)).toEqual(["cards", "hero"]);
		expect(moveTarget("blocks/cards/cards.js", "blocks/hero")).toBe("blocks/hero/cards.js");
		expect(moveTarget("blocks/cards", "")).toBe("cards");
		expect(moveTarget("blocks/cards", "blocks")).toBeNull();
		expect(moveTarget("blocks/cards", "blocks/cards/img")).toBeNull();
	});
});
