import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { log } from "./log.js";

const sameShape = (value: unknown, empty: unknown) =>
	typeof value === "object" && value !== null && Array.isArray(value) === Array.isArray(empty);

/**
 * The file's content, or `empty` when there is no file. A file that isn't the
 * JSON expected is moved aside first: the next save would otherwise write over it.
 */
export async function readJson<T extends object>(file: string, empty: T): Promise<T> {
	let text: string;
	try {
		text = await readFile(file, "utf-8");
	} catch {
		return empty;
	}
	try {
		const value: unknown = JSON.parse(text);
		if (sameShape(value, empty)) return value as T;
	} catch {
		// Not JSON: handled below, like JSON of another shape.
	}
	const aside = `${file}.unreadable-${Date.now()}`;
	log.warn(`${file} isn't what the studio wrote, kept as ${path.basename(aside)}.`);
	await rename(file, aside).catch(() => {});
	return empty;
}

interface WriteOptions {
	/** Owner-only, for a file that holds something to protect. */
	mode?: number;
	/** One line, for a large file nobody reads by hand. */
	compact?: boolean;
}

/** Written beside the file and renamed over it, so a crash never leaves half a file. */
export async function writeJson(file: string, value: unknown, options: WriteOptions = {}) {
	await mkdir(path.dirname(file), { recursive: true });
	const tmp = `${file}.${process.pid}.tmp`;
	const text = options.compact ? JSON.stringify(value) : `${JSON.stringify(value, null, 2)}\n`;
	await writeFile(tmp, text, { mode: options.mode });
	await rename(tmp, file);
}
