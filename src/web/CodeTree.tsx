import { useState } from "react";
import type { CodeChange } from "./api.js";
import { FileIcon } from "./FileIcon.js";

/** How a change shows next to a file, as in git status. */
export const CHANGE_LETTER: Record<CodeChange["status"], string> = {
	added: "A",
	changed: "M",
	deleted: "D",
};

export interface Folder {
	name: string;
	path: string;
	folders: Folder[];
	files: Array<{ name: string; path: string }>;
}

/** Paths as a tree: folders first, each sorted by name. */
export function folderTree(paths: string[]): Folder {
	const root: Folder = { name: "", path: "", folders: [], files: [] };
	const folders = new Map([["", root]]);
	const folder = (path: string): Folder => {
		const there = folders.get(path);
		if (there) return there;
		const cut = path.lastIndexOf("/");
		const made: Folder = { name: path.slice(cut + 1), path, folders: [], files: [] };
		folders.set(path, made);
		folder(path.slice(0, Math.max(cut, 0))).folders.push(made);
		return made;
	};
	for (const path of [...paths].sort((a, b) => a.localeCompare(b))) {
		const cut = path.lastIndexOf("/");
		folder(path.slice(0, Math.max(cut, 0))).files.push({ name: path.slice(cut + 1), path });
	}
	for (const f of folders.values()) f.folders.sort((a, b) => a.name.localeCompare(b.name));
	return root;
}

/** The project's files, with what isn't committed marked; a search lists the matching paths. */
export function CodeTree(props: {
	files: string[];
	/** Staged ones first: a file changed again since shows that. */
	changes: CodeChange[];
	active?: string;
	onOpen: (path: string) => void;
}) {
	const [search, setSearch] = useState("");
	const [open, setOpen] = useState<ReadonlySet<string>>(new Set(["blocks"]));
	const wanted = search.trim().toLowerCase();
	const status = new Map(props.changes.map((c) => [c.path, c.status]));
	const toggle = (path: string) => {
		const next = new Set(open);
		if (!next.delete(path)) next.add(path);
		setOpen(next);
	};
	const file = (path: string, label: string, depth: number) => {
		const change = status.get(path);
		return (
			<li key={path}>
				<button
					type="button"
					className={`code-row${path === props.active ? " on" : ""}${change ? " changed" : ""}`}
					style={{ paddingLeft: 24 + depth * 14 }}
					title={path}
					aria-current={path === props.active ? "true" : undefined}
					onClick={() => props.onOpen(path)}
				>
					<FileIcon path={path} />
					<span className="code-name">{label}</span>
					{change && <span className="code-status">{CHANGE_LETTER[change]}</span>}
				</button>
			</li>
		);
	};
	const branch = (folder: Folder, depth: number) => (
		<>
			{folder.folders.map((f) => {
				// The open file's folders are open too, so it is always in view.
				const isOpen = open.has(f.path) || !!props.active?.startsWith(`${f.path}/`);
				const changed = props.changes.some((c) => c.path.startsWith(`${f.path}/`));
				return (
					<li key={f.path}>
						<button
							type="button"
							className={`code-row code-folder${isOpen ? " open" : ""}${changed ? " changed" : ""}`}
							style={{ paddingLeft: 10 + depth * 14 }}
							aria-expanded={isOpen}
							onClick={() => toggle(f.path)}
						>
							<span className="code-name">{f.name}</span>
						</button>
						{isOpen && <ul>{branch(f, depth + 1)}</ul>}
					</li>
				);
			})}
			{folder.files.map((f) => file(f.path, f.name, depth))}
		</>
	);
	const matching = wanted ? props.files.filter((p) => p.toLowerCase().includes(wanted)) : [];
	return (
		<>
			<input
				type="search"
				className="code-search"
				aria-label="Find a file"
				placeholder="Find a file"
				value={search}
				onChange={(e) => setSearch(e.target.value)}
			/>
			<ul className="code-tree">
				{wanted
					? matching.slice(0, 200).map((p) => file(p, p, 0))
					: branch(folderTree(props.files), 0)}
			</ul>
			{wanted && !matching.length && <p className="muted small code-note">No file like that.</p>}
		</>
	);
}
