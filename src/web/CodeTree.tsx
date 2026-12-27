import { type DragEvent, type ReactNode, useCallback, useRef, useState } from "react";
import type { CodeChange } from "./api.js";
import { FileIcon } from "./FileIcon.js";
import { Icon, type IconName } from "./Icon.js";
import { useOutside } from "./useOutside.js";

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

export const folderOf = (path: string) => path.slice(0, Math.max(path.lastIndexOf("/"), 0));
const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);
const inFolder = (folder: string, name: string) => (folder ? `${folder}/${name}` : name);

/** Where a file or folder lands in another folder; null when it is there already or can't go there. */
export function moveTarget(from: string, folder: string): string | null {
	if (folderOf(from) === folder || folder === from || folder.startsWith(`${from}/`)) return null;
	return inFolder(folder, nameOf(from));
}

/** Paths as a tree: folders first, each sorted by name. */
export function folderTree(paths: string[], emptyFolders: string[] = []): Folder {
	const root: Folder = { name: "", path: "", folders: [], files: [] };
	const folders = new Map([["", root]]);
	const folder = (path: string): Folder => {
		const there = folders.get(path);
		if (there) return there;
		const made: Folder = { name: nameOf(path), path, folders: [], files: [] };
		folders.set(path, made);
		folder(folderOf(path)).folders.push(made);
		return made;
	};
	for (const path of [...paths].sort((a, b) => a.localeCompare(b))) {
		folder(folderOf(path)).files.push({ name: nameOf(path), path });
	}
	for (const path of emptyFolders) folder(path);
	for (const f of folders.values()) f.folders.sort((a, b) => a.name.localeCompare(b.name));
	return root;
}

/** All folders of a tree, by path; the project's own is "". */
const allFolders = (folder: Folder): string[] => [
	folder.path,
	...folder.folders.flatMap(allFolders),
];

type Kind = "file" | "folder";
interface Entry {
	path: string;
	kind: Kind;
}
/** What a name is being typed for: something new in a folder, or an entry's other name. */
type Naming = { kind: Kind; folder: string } | { kind: Kind; rename: string };
/** How long a closed folder is dragged over before it opens. */
const OPEN_AFTER_MS = 600;

/**
 * The project's files, with what isn't committed marked; a search lists the matching
 * paths. Files and folders are made, renamed and moved here, by dragging or from
 * their menu.
 */
export function CodeTree(props: {
	files: string[];
	emptyFolders: string[];
	/** Staged ones first: a file changed again since shows that. */
	changes: CodeChange[];
	active?: string;
	onOpen: (path: string) => void;
	onCreate: (kind: Kind, path: string) => Promise<void>;
	onMove: (from: string, to: string) => Promise<void>;
}) {
	const [search, setSearch] = useState("");
	const [open, setOpen] = useState<ReadonlySet<string>>(new Set(["blocks"]));
	/** The folder last clicked, or the clicked file's: something new goes there. */
	const [picked, setPicked] = useState("");
	const [naming, setNaming] = useState<Naming | null>(null);
	const [menu, setMenu] = useState<{ entry: Entry; x: number; y: number } | null>(null);
	const [dragged, setDragged] = useState<string | null>(null);
	/** The folder the dragged entry would land in. */
	const [over, setOver] = useState<string | null>(null);
	const [moved, setMoved] = useState<{ from: string; to: string } | null>(null);
	const [error, setError] = useState("");
	const opening = useRef<{ folder: string; timer: number } | null>(null);
	const closeMenu = useCallback(() => setMenu(null), []);

	const tree = folderTree(props.files, props.emptyFolders);
	const folders = allFolders(tree);
	const wanted = search.trim().toLowerCase();
	const status = new Map(props.changes.map((c) => [c.path, c.status]));
	const show = (folder: string) => setOpen((old) => new Set(old).add(folder));
	const toggle = (path: string) => {
		const next = new Set(open);
		if (!next.delete(path)) next.add(path);
		setOpen(next);
	};

	const startNew = (kind: Kind, folder: string) => {
		setSearch("");
		// Every folder above it opens too, so the field is in view.
		const above = folder.split("/").map((_, i, parts) => parts.slice(0, i + 1).join("/"));
		setOpen((old) => new Set([...old, ...above]));
		setNaming({ kind, folder });
	};
	const move = async (from: string, to: string) => {
		await props.onMove(from, to);
		// Undo is only for the last move: an earlier one's paths may be gone.
		setMoved(null);
		// A folder that was open stays open under its new path.
		setOpen(
			(old) =>
				new Set(
					[...old].map((f) =>
						f === from || f.startsWith(`${from}/`) ? to + f.slice(from.length) : f,
					),
				),
		);
		show(folderOf(to));
		setPicked(folderOf(to));
	};
	const moveInto = (from: string, folder: string) => {
		const to = moveTarget(from, folder);
		if (to === null) return;
		setError("");
		move(from, to).then(
			() => setMoved({ from, to }),
			(e: Error) => setError(e.message),
		);
	};
	const undo = () => {
		if (!moved) return;
		setMoved(null);
		move(moved.to, moved.from).catch((e: Error) => setError(e.message));
	};

	const stopOpening = () => {
		window.clearTimeout(opening.current?.timer);
		opening.current = null;
	};
	const endDrag = () => {
		stopOpening();
		setDragged(null);
		setOver(null);
	};
	/** What makes an element take what is dragged onto it, into this folder. */
	const dropInto = (folder: string) => ({
		onDragOver: (e: DragEvent) => {
			if (dragged === null) return;
			e.stopPropagation();
			if (opening.current?.folder !== folder) {
				stopOpening();
				const timer = window.setTimeout(() => show(folder), OPEN_AFTER_MS);
				opening.current = { folder, timer };
			}
			const fits = moveTarget(dragged, folder) !== null;
			if (fits) e.preventDefault();
			setOver(fits ? folder : null);
		},
		onDrop: (e: DragEvent) => {
			if (dragged === null) return;
			e.preventDefault();
			e.stopPropagation();
			moveInto(dragged, folder);
			endDrag();
		},
	});

	const nameField = (now: Naming, depth: number) => (
		<NameField
			kind={now.kind}
			name={"rename" in now ? nameOf(now.rename) : ""}
			depth={depth}
			onCancel={() => setNaming(null)}
			onName={async (name) => {
				if ("rename" in now) {
					const to = inFolder(folderOf(now.rename), name);
					if (to !== now.rename) await move(now.rename, to);
				} else {
					const path = inFolder(now.folder, name);
					await props.onCreate(now.kind, path);
					if (now.kind === "folder") {
						show(path);
						setPicked(path);
					}
				}
				setNaming(null);
			}}
		/>
	);
	/** A row with its menu, on the three dots or a right click. */
	const entry = (at: Entry, depth: number, row: ReactNode) => {
		if (naming && "rename" in naming && naming.rename === at.path) return nameField(naming, depth);
		const isOpen = menu?.entry.path === at.path;
		return (
			// biome-ignore lint/a11y/noStaticElementInteractions: dragging is the extra, the menu moves it too
			<div
				className={`code-entry${dragged === at.path ? " code-dragged" : ""}`}
				draggable
				onDragStart={(e) => {
					e.dataTransfer.effectAllowed = "move";
					e.dataTransfer.setData("text/plain", at.path);
					setDragged(at.path);
				}}
				onDragEnd={endDrag}
				onContextMenu={(e) => {
					e.preventDefault();
					setMenu({ entry: at, x: e.clientX, y: e.clientY });
				}}
			>
				{row}
				<button
					type="button"
					className="icon-btn icon-btn-sm"
					aria-label={`More for ${at.path}`}
					aria-haspopup="menu"
					aria-expanded={isOpen}
					onClick={(e) => {
						const box = e.currentTarget.getBoundingClientRect();
						setMenu({ entry: at, x: box.left, y: box.bottom + 4 });
					}}
				>
					<Icon name="more" size={14} />
				</button>
			</div>
		);
	};
	const file = (path: string, label: string, depth: number) => {
		const change = status.get(path);
		return (
			<li key={path}>
				{entry(
					{ path, kind: "file" },
					depth,
					<button
						type="button"
						className={`code-row${path === props.active ? " on" : ""}${change ? " changed" : ""}`}
						style={{ paddingLeft: 24 + depth * 14 }}
						title={path}
						aria-current={path === props.active ? "true" : undefined}
						onClick={() => {
							setPicked(folderOf(path));
							props.onOpen(path);
						}}
					>
						<FileIcon path={path} />
						<span className="code-name">{label}</span>
						{change && <span className="code-status">{CHANGE_LETTER[change]}</span>}
					</button>,
				)}
			</li>
		);
	};
	const branch = (folder: Folder, depth: number) => (
		<>
			{naming && "folder" in naming && naming.folder === folder.path && (
				<li>{nameField(naming, depth)}</li>
			)}
			{folder.folders.map((f) => {
				// The open file's folders are open too, so it is always in view.
				const isOpen = open.has(f.path) || !!props.active?.startsWith(`${f.path}/`);
				const changed = props.changes.some((c) => c.path.startsWith(`${f.path}/`));
				return (
					<li key={f.path} className={over === f.path ? "code-drop" : ""} {...dropInto(f.path)}>
						{entry(
							{ path: f.path, kind: "folder" },
							depth,
							<button
								type="button"
								className={`code-row code-folder${isOpen ? " open" : ""}${changed ? " changed" : ""}`}
								style={{ paddingLeft: 10 + depth * 14 }}
								aria-expanded={isOpen}
								onClick={() => {
									setPicked(f.path);
									toggle(f.path);
								}}
							>
								<span className="code-name">{f.name}</span>
							</button>,
						)}
						{isOpen && <ul>{branch(f, depth + 1)}</ul>}
					</li>
				);
			})}
			{folder.files.map((f) => file(f.path, f.name, depth))}
		</>
	);
	const matching = wanted ? props.files.filter((p) => p.toLowerCase().includes(wanted)) : [];
	// The picked folder may be gone since, moved or deleted in another editor.
	const newIn = folders.includes(picked) ? picked : "";
	const newButton = (kind: Kind, icon: IconName) => (
		<button
			type="button"
			className="icon-btn icon-btn-sm"
			aria-label={`New ${kind}`}
			title={`New ${kind}${newIn && ` in ${newIn}`}`}
			onClick={() => startNew(kind, newIn)}
		>
			<Icon name={icon} size={16} />
		</button>
	);
	return (
		<>
			<div className="code-side-head">
				<input
					type="search"
					className="code-search"
					aria-label="Find a file"
					placeholder="Find a file"
					value={search}
					onChange={(e) => setSearch(e.target.value)}
				/>
				{newButton("file", "filePlus")}
				{newButton("folder", "folderPlus")}
			</div>
			<ul
				className={`code-tree${dragged === null ? "" : " dragging"}${over === "" ? " code-drop" : ""}`}
				{...dropInto("")}
			>
				{wanted ? matching.slice(0, 200).map((p) => file(p, p, 0)) : branch(tree, 0)}
			</ul>
			{wanted && !matching.length && <p className="muted small code-note">No file like that.</p>}
			{error && (
				<p className="error small code-note" role="alert">
					{error}
				</p>
			)}
			{/* Away while dragging: it would cover the rows to drop on. */}
			{moved && dragged === null && (
				<p className="code-moved" role="status">
					<span>
						Moved {nameOf(moved.to)} to {folderOf(moved.to) || "the project's folder"}
					</span>
					<button type="button" className="btn btn-ghost btn-sm" onClick={undo}>
						Undo
					</button>
					<button
						type="button"
						className="icon-btn icon-btn-sm"
						aria-label="Dismiss"
						onClick={() => setMoved(null)}
					>
						<Icon name="close" size={12} />
					</button>
				</p>
			)}
			{menu && (
				<EntryMenu
					key={menu.entry.path}
					{...menu}
					folders={folders.filter((f) => moveTarget(menu.entry.path, f) !== null)}
					onClose={closeMenu}
					onNew={(kind) => startNew(kind, menu.entry.path)}
					onRename={() => setNaming({ kind: menu.entry.kind, rename: menu.entry.path })}
					onMove={(folder) => moveInto(menu.entry.path, folder)}
				/>
			)}
		</>
	);
}

/** A name typed in the tree, where the file or folder will be. Enter takes it, Escape leaves it. */
function NameField(props: {
	kind: Kind;
	name: string;
	depth: number;
	onName: (name: string) => Promise<void>;
	onCancel: () => void;
}) {
	const [name, setName] = useState(props.name);
	const [error, setError] = useState("");
	return (
		<form
			onSubmit={(e) => {
				e.preventDefault();
				if (name.trim()) props.onName(name.trim()).catch((err: Error) => setError(err.message));
			}}
		>
			<div className="code-naming" style={{ marginLeft: props.depth * 14 }}>
				{props.kind === "file" ? (
					<FileIcon path={name} />
				) : (
					<Icon name="folder" size={15} className="muted" />
				)}
				<input
					aria-label={props.name ? `New name of ${props.name}` : `Name of the new ${props.kind}`}
					value={name}
					onChange={(e) => {
						setName(e.target.value);
						setError("");
					}}
					onKeyDown={(e) => e.key === "Escape" && props.onCancel()}
					// A field that says what is wrong stays, so the name isn't lost.
					onBlur={() => !error && props.onCancel()}
					onFocus={(e) => {
						// The name without its extension, which mostly stays.
						const dot = props.kind === "file" ? name.lastIndexOf(".") : -1;
						e.target.setSelectionRange(0, dot > 0 ? dot : name.length);
					}}
					// biome-ignore lint/a11y/noAutofocus: the field opens because a name was just asked for
					autoFocus
				/>
			</div>
			{error && (
				<p className="error code-naming-error" role="alert">
					{error}
				</p>
			)}
		</form>
	);
}

const MENU_WIDTH = 232;
const MENU_HEIGHT = 300;

/** What can be done with a file or folder. Move to lists the folders it can go to. */
function EntryMenu(props: {
	entry: Entry;
	x: number;
	y: number;
	folders: string[];
	onClose: () => void;
	onNew: (kind: Kind) => void;
	onRename: () => void;
	onMove: (folder: string) => void;
}) {
	const box = useRef<HTMLDivElement>(null);
	const [moving, setMoving] = useState(false);
	const [search, setSearch] = useState("");
	useOutside(box, true, props.onClose);
	const run = (action: () => void) => () => {
		props.onClose();
		action();
	};
	const item = (label: string, icon: IconName, onClick: () => void) => (
		<button type="button" role="menuitem" onClick={onClick}>
			<Icon name={icon} size={15} /> {label}
		</button>
	);
	const place = {
		left: Math.max(8, Math.min(props.x, window.innerWidth - MENU_WIDTH - 8)),
		top: Math.max(8, Math.min(props.y, window.innerHeight - MENU_HEIGHT - 8)),
	};
	if (!moving)
		return (
			<div ref={box} className="code-menu" role="menu" style={place}>
				{props.entry.kind === "folder" && (
					<>
						{item(
							"New file",
							"filePlus",
							run(() => props.onNew("file")),
						)}
						{item(
							"New folder",
							"folderPlus",
							run(() => props.onNew("folder")),
						)}
					</>
				)}
				{item("Rename", "pencil", run(props.onRename))}
				{item("Move to…", "folder", () => setMoving(true))}
			</div>
		);
	const wanted = search.trim().toLowerCase();
	const found = props.folders.filter((f) => f.toLowerCase().includes(wanted));
	return (
		<div ref={box} className="code-menu" style={place}>
			<input
				type="search"
				aria-label={`Move ${nameOf(props.entry.path)} to`}
				placeholder={`Move ${nameOf(props.entry.path)} to`}
				value={search}
				onChange={(e) => setSearch(e.target.value)}
				onKeyDown={(e) => {
					if (e.key === "Enter" && found[0] !== undefined) run(() => props.onMove(found[0]))();
				}}
				// biome-ignore lint/a11y/noAutofocus: the list opens because Move to was just pressed
				autoFocus
			/>
			<ul>
				{found.map((f) => (
					<li key={f}>
						<button type="button" onClick={run(() => props.onMove(f))}>
							<Icon name="folder" size={14} /> {f || "The project's folder"}
						</button>
					</li>
				))}
			</ul>
			{!found.length && <p className="muted small code-note">No folder like that.</p>}
		</div>
	);
}
