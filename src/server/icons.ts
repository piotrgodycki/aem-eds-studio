import { lstat, readdir, readFile } from "node:fs/promises";
import path from "node:path";

/** The pictures a project keeps in icons/, by the type the page is told. */
const ICON_TYPES: Record<string, string> = {
	".svg": "image/svg+xml",
	".png": "image/png",
	".jpg": "image/jpeg",
	".jpeg": "image/jpeg",
	".webp": "image/webp",
	".gif": "image/gif",
	".avif": "image/avif",
};

const typeOf = (name: string) => ICON_TYPES[path.extname(name).toLowerCase()];

/** The names of the pictures in icons/, sorted. Folders and links are left out. */
export async function listIcons(root: string): Promise<string[]> {
	const entries = await readdir(path.join(root, "icons"), { withFileTypes: true }).catch(() => []);
	return entries
		.filter((e) => e.isFile() && typeOf(e.name))
		.map((e) => e.name)
		.sort((a, b) => a.localeCompare(b));
}

/** One picture from icons/, or null when the name isn't a picture there. */
export async function readIcon(
	root: string,
	name: string,
): Promise<{ bytes: Buffer; type: string } | null> {
	const type = typeOf(name);
	// A bare file name only, so nothing outside icons/ can be asked for.
	if (!type || name !== path.basename(name) || name.startsWith(".")) return null;
	const file = path.join(root, "icons", name);
	const there = await lstat(file).catch(() => null);
	if (!there?.isFile()) return null;
	return { bytes: await readFile(file), type };
}
