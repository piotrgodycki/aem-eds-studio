import { useSyncExternalStore } from "react";
import { api, type CodeFile, type StageAction } from "./api.js";
import { type editor, modelFor } from "./monaco.js";

/** How long after the last key a file is saved. */
const SAVE_AFTER_MS = 500;

export interface OpenFile {
	path: string;
	/** The editor's text; null for a file that isn't text. */
	model: editor.ITextModel | null;
	/** In the last commit; null when the file is new. */
	head: string | null;
	/** In git's index: what a commit would take. */
	staged: string | null;
	/** The file on disk the text comes from; null when it isn't there (deleted). */
	version: string | null;
	/** conflict: someone else changed the file on disk since. failed: `error` says why. */
	state: "saved" | "unsaved" | "conflict" | "failed";
	error?: string;
}

interface Snapshot {
	tabs: OpenFile[];
	active: OpenFile | null;
	/** Goes up with every save, so git's state is read again. */
	saves: number;
}

/**
 * The files open on the Code screen, saved to disk a moment after each edit. The
 * same files may be open in another editor, so a save names the version it
 * started from, and a file changed elsewhere is read again. It outlives the
 * screen: an edit made just before leaving it is still saved.
 */
class CodeFiles {
	private files = new Map<string, OpenFile>();
	private timers = new Map<string, number>();
	/** Saves on their way, one per file: the next waits for the one before. */
	private saving = new Map<string, Promise<void>>();
	private listeners = new Set<() => void>();
	private snapshot: Snapshot = { tabs: [], active: null, saves: 0 };

	constructor(private projectId: string) {}

	subscribe = (listener: () => void) => {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	};
	read = () => this.snapshot;

	private publish(change: Partial<{ active: string | null; saves: number }> = {}) {
		const active = change.active === undefined ? this.snapshot.active?.path : change.active;
		this.snapshot = {
			tabs: [...this.files.values()],
			active: this.files.get(active ?? "") ?? null,
			saves: change.saves ?? this.snapshot.saves,
		};
		for (const listener of this.listeners) listener();
	}

	private update(path: string, patch: Partial<OpenFile>) {
		const file = this.files.get(path);
		if (!file) return;
		this.files.set(path, { ...file, ...patch });
		this.publish();
	}

	/** Show a file, reading it from disk first: it may have changed there. */
	async open(path: string): Promise<void> {
		if (this.files.has(path)) {
			this.publish({ active: path });
			return this.refresh(path);
		}
		const read = await api.codeFile(this.projectId, path);
		if (!this.files.has(path)) this.files.set(path, this.opened(path, read));
		this.publish({ active: path });
	}

	private opened(path: string, read: CodeFile): OpenFile {
		const model = read.unreadable ? null : modelFor(this.projectId, path, read.text ?? "");
		model?.onDidChangeContent(() => this.edited(path));
		const { head, staged, version } = read;
		return { path, model, head, staged, version, state: "saved" };
	}

	async close(path: string): Promise<void> {
		await this.save(path);
		const file = this.files.get(path);
		// What couldn't be saved stays open, so it isn't lost.
		if (file?.state !== "saved") return;
		this.drop(path);
	}

	private drop(path: string) {
		const file = this.files.get(path);
		const paths = [...this.files.keys()];
		const at = paths.indexOf(path);
		this.files.delete(path);
		const next = paths[at + 1] ?? paths[at - 1] ?? null;
		this.publish(this.snapshot.active?.path === path ? { active: next } : {});
		// After the editor let go of it.
		file?.model?.dispose();
	}

	private edited(path: string) {
		const file = this.files.get(path);
		if (!file || this.applying) return;
		if (file.state === "saved" || file.state === "failed")
			this.update(path, { state: "unsaved", error: undefined });
		window.clearTimeout(this.timers.get(path));
		this.timers.set(
			path,
			window.setTimeout(() => void this.save(path), SAVE_AFTER_MS),
		);
	}

	/** Write the file now, if it has edits the disk doesn't. */
	async save(path: string): Promise<void> {
		window.clearTimeout(this.timers.get(path));
		await this.saving.get(path);
		const file = this.files.get(path);
		if (!file?.model || file.state === "saved" || file.state === "conflict") return;
		const write = this.write(file, file.model);
		this.saving.set(path, write);
		await write;
		this.saving.delete(path);
	}

	private async write(file: OpenFile, model: editor.ITextModel): Promise<void> {
		const { path, version } = file;
		const edit = model.getAlternativeVersionId();
		try {
			const saved = await api.saveCode(
				this.projectId,
				path,
				model.getValue(undefined, true),
				version,
			);
			const more = model.getAlternativeVersionId() !== edit;
			this.update(path, { version: saved.version, state: more ? "unsaved" : "saved" });
			this.publish({ saves: this.snapshot.saves + 1 });
		} catch (e) {
			const { status, message } = e as Error & { status?: number };
			this.update(
				path,
				status === 409 ? { state: "conflict" } : { state: "failed", error: message },
			);
		}
	}

	/** Save every file; true when the disk has all of it. */
	async saveAll(): Promise<boolean> {
		await Promise.all([...this.files.keys()].map((path) => this.save(path)));
		return ![...this.files.keys()].some((path) => this.unsaved(path));
	}

	/** Take what is on disk, unless there are edits here that it doesn't have. */
	async refresh(path: string): Promise<void> {
		if (this.files.get(path)?.state !== "saved") return;
		const read = await api.codeFile(this.projectId, path);
		// An edit made while it was read wins: its save finds out whether they clash.
		if (this.files.get(path)?.state === "saved") this.take(path, read);
	}

	private applying = false;
	private take(path: string, read: CodeFile) {
		const file = this.files.get(path);
		if (!file) return;
		const { head, staged, version } = read;
		if (file.version === version && file.head === head && file.staged === staged) return;
		if (file.version !== version && file.model && !read.unreadable) {
			this.applying = true;
			file.model.setValue(read.text ?? "");
			this.applying = false;
		}
		this.update(path, { head, staged, version, state: "saved", error: undefined });
	}

	/** After a clash: load the file from disk, dropping the edits here. */
	async loadTheirs(path: string): Promise<void> {
		this.take(path, await api.codeFile(this.projectId, path));
	}

	/** After a clash: write the edits here over what is on disk. */
	async keepMine(path: string): Promise<void> {
		const { version, head, staged } = await api.codeFile(this.projectId, path);
		this.update(path, { version, head, staged, state: "unsaved" });
		await this.save(path);
	}

	/** Stage, unstage or discard files, then show what they are now. */
	async changeStaged(action: StageAction, paths: string[]): Promise<void> {
		await Promise.all(paths.map((path) => this.save(path)));
		// Staging takes the file from disk, so the edits here have to be there first.
		if (action === "stage" && paths.some((path) => this.unsaved(path)))
			throw new Error("A file here isn't saved yet. Look at its tab.");
		await api.changeStaged(this.projectId, action, paths);
		for (const path of paths) {
			if (!this.files.has(path)) continue;
			if (action !== "discard") {
				await this.refresh(path);
				continue;
			}
			const read = await api.codeFile(this.projectId, path);
			if (read.version === null) this.drop(path);
			else this.take(path, read);
		}
		this.publish({ saves: this.snapshot.saves + 1 });
	}

	/** Save what is open, switch the branch, then show each file as it is there. */
	async switchBranch(to: Parameters<typeof api.switchBranch>[1]): Promise<void> {
		if (!(await this.saveAll())) throw new Error("A file here isn't saved yet. Look at its tab.");
		await api.switchBranch(this.projectId, to);
		await Promise.all(
			[...this.files.keys()].map(async (path) => {
				const read = await api.codeFile(this.projectId, path).catch(() => null);
				if (!read || read.version === null) this.drop(path);
				else this.take(path, read);
			}),
		);
		this.publish({ saves: this.snapshot.saves + 1 });
	}

	private unsaved(path: string): boolean {
		return (this.files.get(path)?.state ?? "saved") !== "saved";
	}

	async create(path: string): Promise<void> {
		await api.saveCode(this.projectId, path, "", null);
		this.publish({ saves: this.snapshot.saves + 1 });
		await this.open(path);
	}

	async createFolder(path: string): Promise<void> {
		await api.makeFolder(this.projectId, path);
		this.publish({ saves: this.snapshot.saves + 1 });
	}

	/** Move or rename a file or a folder; the tabs open from it follow, in their places. */
	async move(from: string, to: string): Promise<void> {
		const inside = [...this.files.keys()].filter((p) => p === from || p.startsWith(`${from}/`));
		await Promise.all(inside.map((path) => this.save(path)));
		if (inside.some((path) => this.unsaved(path)))
			throw new Error("A file here isn't saved yet. Look at its tab.");
		await api.moveCode(this.projectId, from, to);
		const movedTo = new Map(inside.map((path) => [path, to + path.slice(from.length)]));
		const read = await Promise.all(
			[...movedTo.values()].map((path) => api.codeFile(this.projectId, path)),
		);
		const byPath = new Map(read.map((file) => [file.path, file]));
		const before = [...this.files.values()];
		this.files = new Map(
			before.map((file) => {
				const path = movedTo.get(file.path);
				const now = path && byPath.get(path);
				return now ? [path, this.opened(path, now)] : [file.path, file];
			}),
		);
		const active = this.snapshot.active?.path;
		this.publish({
			active: active && (movedTo.get(active) ?? active),
			saves: this.snapshot.saves + 1,
		});
		// After the editor let go of them.
		for (const file of before) if (movedTo.has(file.path)) file.model?.dispose();
	}
}

const stores = new Map<string, CodeFiles>();

/** The project's open files, and what the page shows of them. */
export function useCodeFiles(projectId: string): [CodeFiles, Snapshot] {
	let store = stores.get(projectId);
	if (!store) {
		store = new CodeFiles(projectId);
		stores.set(projectId, store);
	}
	return [store, useSyncExternalStore(store.subscribe, store.read)];
}
