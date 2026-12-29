import { readFile } from "node:fs/promises";
import path from "node:path";

/** A file at the app's root, two folders up both from src/server and from dist/server. */
export const studioFile = (name: string) => path.join(import.meta.dirname, "..", "..", name);

export async function studioVersion(): Promise<string> {
	return JSON.parse(await readFile(studioFile("package.json"), "utf-8")).version;
}
