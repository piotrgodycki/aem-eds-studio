import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { chmod, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/server/app.js";
import {
	codeSources,
	codeState,
	commitCode,
	FileChanged,
	pushCode,
	readCode,
	writeCode,
} from "../src/server/code.js";
import { folderTree } from "../src/web/CodeTree.js";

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

	it("lists the files and every change since the last commit, staged or not", async () => {
		await put("blocks/cards/cards.js", "export default () => 1;\n");
		await put("blocks/new/new.js", "");
		await put("staged.css", "b {}\n");
		git("add", "staged.css");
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
			{ path: "staged.css", status: "added" },
		]);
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

	it("commits only the picked files, on a branch of their own, and pushes it", async () => {
		await put("blocks/cards/cards.js", "picked\n");
		await put("styles/styles.css", "left out\n");
		git("add", "styles/styles.css");
		const paths = ["blocks/cards/cards.js"];
		await expect(commitCode(root, { message: "Cards", paths })).rejects.toThrow(
			"branch of its own",
		);
		const branch = await commitCode(root, {
			message: "-- Cards\n\nWhy.",
			paths,
			branch: "feature/STUDIO-1",
		});
		expect(branch).toBe("feature/STUDIO-1");
		expect(git("log", "-1", "--format=%B").trim()).toBe("-- Cards\n\nWhy.");
		expect(git("show", "--name-only", "--format=", "HEAD")).toBe("blocks/cards/cards.js");
		expect(await codeState(root)).toMatchObject({
			branch: "feature/STUDIO-1",
			onDefault: false,
			changes: [{ path: "styles/styles.css", status: "changed" }],
		});
		await pushCode(root, branch);
		expect(git("ls-remote", "--heads", origin)).toContain("refs/heads/feature/STUDIO-1");
	});

	it.skipIf(process.platform === "win32")("shows what a git hook refused", async () => {
		await put(".git/hooks/pre-commit", "#!/bin/sh\necho 'lint: missing semicolon' >&2\nexit 1\n");
		await chmod(path.join(root, ".git/hooks/pre-commit"), 0o755);
		await put("old.css", "b {}\n");
		await expect(
			commitCode(root, { message: "Old", paths: ["old.css"], branch: "bug/STUDIO-2" }),
		).rejects.toThrow("missing semicolon");
	});

	it("commits on main in a project that has no origin", async () => {
		git("remote", "remove", "origin");
		await put("old.css", "b {}\n");
		expect(await commitCode(root, { message: "Old", paths: ["old.css"] })).toBe("main");
	});

	it("isn't there for a paired device", async () => {
		const res = await createApp().request(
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
});
