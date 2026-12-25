export interface DiffLine {
	kind: "add" | "del" | "hunk" | "same";
	text: string;
}

/**
 * A unified diff as lines per file, in the diff's order (git lists the files in
 * the same one). The headers git puts before the first hunk are left out.
 */
export function diffByFile(diff: string): DiffLine[][] {
	const files: DiffLine[][] = [];
	let inHunk = false;
	for (const line of diff.split("\n")) {
		if (line.startsWith("diff --git ")) {
			files.push([]);
			inHunk = false;
		} else if (line.startsWith("@@")) {
			inHunk = true;
			files.at(-1)?.push({ kind: "hunk", text: line.replace(/^(@@.*?@@).*/, "$1") });
		} else if (inHunk && !line.startsWith("\\")) {
			const kind = line[0] === "+" ? "add" : line[0] === "-" ? "del" : "same";
			files.at(-1)?.push({ kind, text: line });
		}
	}
	return files;
}
