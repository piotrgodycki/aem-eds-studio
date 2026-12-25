import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api, type Inventory, type Project, type TemplateSpec } from "./api.js";
import { confirmAction } from "./Confirm.js";
import { Icon, type IconName } from "./Icon.js";
import { useOutside } from "./useOutside.js";

type Section = TemplateSpec["sections"][number];
type Block = Section["blocks"][number];
/** Where a block sits: its section and its place in it. */
type At = [section: number, block: number];

/** header and footer come from the site's /nav and /footer, not from the template. */
const CHROME = new Set(["header", "footer"]);

/** A template's name from its title: "Product detail" is product-detail. */
const slug = (text: string) =>
	text
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^[^a-z]+|-+$/g, "");

const names = (text: string) =>
	text
		.split(/[\s,]+/)
		.map((s) => s.trim().toLowerCase())
		.filter((s) => /^[a-z][a-z0-9-]*$/.test(s));

/**
 * The Templates tab: the project's templates with a picture of each one's page, and
 * the builder for the open one. `naming` shows the dialog that asks a new
 * template's name; its button is by the screen's title.
 */
export function Templates(props: { project: Project; naming: boolean; onNamed: () => void }) {
	const { project } = props;
	const [list, setList] = useState<TemplateSpec[] | null>(null);
	const [open, setOpen] = useState<TemplateSpec | null>(null);
	const [renaming, setRenaming] = useState<TemplateSpec | null>(null);
	const [error, setError] = useState("");
	// Read again when the builder closes: it may have changed a template.
	useEffect(() => {
		if (!open) api.templates(project.id).then(setList, (e: Error) => setError(e.message));
	}, [project.id, open]);

	const create = async (spec: TemplateSpec) => {
		await api.saveTemplate(project.id, spec);
		setList([...(list ?? []), spec]);
		setOpen(spec);
		props.onNamed();
	};
	const taken = (list ?? []).map((t) => t.name);
	const duplicate = async (t: TemplateSpec) => {
		// "Campaign copy", then "Campaign copy 2", whichever name is free.
		let title = `${t.title} copy`;
		for (let n = 2; taken.includes(slug(title)); n++) title = `${t.title} copy ${n}`;
		await create({ ...structuredClone(t), name: slug(title), title });
	};
	const rename = async (t: TemplateSpec, name: string, title: string) => {
		const next = { ...t, name, title };
		await api.saveTemplate(project.id, next);
		if (name !== t.name) await api.deleteTemplate(project.id, t.name);
		setList((list ?? []).map((x) => (x.name === t.name ? next : x)));
		if (open) setOpen(next);
		setRenaming(null);
	};
	const remove = async (t: TemplateSpec) => {
		const ok = await confirmAction({
			title: "Delete this template?",
			item: t.title,
			detail: "The template and its starting content are removed. Pages already made from it stay.",
			action: "Delete",
		});
		if (!ok) return;
		await api.deleteTemplate(project.id, t.name);
		setList((list ?? []).filter((x) => x.name !== t.name));
		setOpen(null);
	};
	const act = (run: Promise<void>) => run.catch((e: Error) => setError(e.message));

	return (
		<>
			{open ? (
				<Builder
					key={open.name}
					project={project}
					start={open}
					onBack={() => setOpen(null)}
					onRename={() => setRenaming(open)}
					onDuplicate={() => act(duplicate(open))}
					onDelete={() => act(remove(open))}
				/>
			) : (
				<TemplateList
					project={project}
					list={list}
					error={error}
					onOpen={setOpen}
					onRename={setRenaming}
					onDuplicate={(t) => act(duplicate(t))}
					onDelete={(t) => act(remove(t))}
				/>
			)}
			{props.naming && list && (
				<NameDialog
					taken={taken}
					onClose={props.onNamed}
					onSave={(name, title) => create({ name, title, sections: [{ style: [], blocks: [] }] })}
				/>
			)}
			{renaming && (
				<NameDialog
					rename={renaming}
					taken={taken.filter((n) => n !== renaming.name)}
					onClose={() => setRenaming(null)}
					onSave={(name, title) => rename(renaming, name, title)}
				/>
			)}
		</>
	);
}

const hasBlocks = (t: TemplateSpec) => t.sections.some((s) => s.blocks.length > 0);

function TemplateList(props: {
	project: Project;
	list: TemplateSpec[] | null;
	error: string;
	onOpen: (t: TemplateSpec) => void;
	onRename: (t: TemplateSpec) => void;
	onDuplicate: (t: TemplateSpec) => void;
	onDelete: (t: TemplateSpec) => void;
}) {
	const { project, list } = props;
	// A new picture takes a few seconds, so they are asked for one at a time: many
	// at once would use up the browser's connections to the studio.
	const [visit] = useState(() => Date.now());
	const [settled, setSettled] = useState<string[]>([]);
	if (props.error) return <p className="error small">{props.error}</p>;
	if (!list) return <p className="muted small">Loading…</p>;
	if (!list.length)
		return (
			<div className="template-empty">
				<Icon name="copy" size={22} />
				<strong>No templates yet</strong>
				<p className="muted small">
					Put the site's blocks in order once, and authors start new pages from it.
				</p>
			</div>
		);
	const next = list.find((t) => hasBlocks(t) && !settled.includes(t.name));
	return (
		<ul className="list-rows template-rows">
			{list.map((t) => (
				<TemplateRow
					key={t.name}
					spec={t}
					picture={
						t === next || settled.includes(t.name)
							? api.templatePicture(project.id, t.name, visit)
							: null
					}
					onSettled={() => setSettled((names) => [...names, t.name])}
					onOpen={() => props.onOpen(t)}
					onRename={() => props.onRename(t)}
					onDuplicate={() => props.onDuplicate(t)}
					onDelete={() => props.onDelete(t)}
				/>
			))}
		</ul>
	);
}

function TemplateRow(props: {
	spec: TemplateSpec;
	/** The picture's address, or null while it waits its turn or there is nothing to show. */
	picture: string | null;
	onSettled: () => void;
	onOpen: () => void;
	onRename: () => void;
	onDuplicate: () => void;
	onDelete: () => void;
}) {
	const { spec } = props;
	const [state, setState] = useState<"loading" | "shown" | "failed">("loading");
	const settle = (to: "shown" | "failed") => {
		setState(to);
		props.onSettled();
	};
	const blocks = spec.sections.flatMap((s) => s.blocks.map((b) => b.name));
	return (
		<li>
			<button type="button" className="template-open" onClick={props.onOpen}>
				<span className="template-thumb">
					{state !== "shown" && <Icon name="copy" size={24} />}
					{props.picture && state !== "failed" && (
						<img
							src={props.picture}
							alt=""
							hidden={state === "loading"}
							onLoad={() => settle("shown")}
							onError={() => settle("failed")}
						/>
					)}
				</span>
				<span className="template-text">
					<strong>{spec.title}</strong>
					<span className="muted small">{blocks.join(" · ") || "Empty, add the first block"}</span>
				</span>
				<span className="template-path mono muted small">/templates/{spec.name}</span>
			</button>
			<TemplateMenu
				label={`More for ${spec.title}`}
				onRename={props.onRename}
				onDuplicate={props.onDuplicate}
				onDelete={props.onDelete}
			/>
		</li>
	);
}

/** Asks a template's name: a new one's, or another for the one in `rename`. */
function NameDialog(props: {
	rename?: TemplateSpec;
	taken: string[];
	onClose: () => void;
	onSave: (name: string, title: string) => Promise<void>;
}) {
	const { onClose } = props;
	const [title, setTitle] = useState(props.rename?.title ?? "");
	const [error, setError] = useState("");
	const input = useRef<HTMLInputElement>(null);
	useEffect(() => {
		input.current?.focus();
		const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [onClose]);
	const name = slug(title);
	const problem = props.taken.includes(name) ? "A template with this name exists." : error;
	return createPortal(
		<div className="dialog-backdrop">
			<dialog open className="dialog panel" aria-modal="true" aria-labelledby="template-name">
				<h2 id="template-name">{props.rename ? "Rename the template" : "New template"}</h2>
				<form
					className="template-name"
					onSubmit={(e) => {
						e.preventDefault();
						props.onSave(name, title.trim()).catch((err: Error) => setError(err.message));
					}}
				>
					<label className="small">
						<span className="muted">Name</span>
						<input
							ref={input}
							placeholder="Product detail"
							value={title}
							onChange={(e) => setTitle(e.target.value)}
						/>
					</label>
					<p className={problem ? "error small" : "muted small"}>
						{problem || `Saved as /templates/${name || "…"}`}
					</p>
					<div className="row template-name-actions">
						<button type="button" className="btn btn-ghost" onClick={onClose}>
							Cancel
						</button>
						<button
							type="submit"
							className="btn btn-accent"
							disabled={!name || props.taken.includes(name)}
						>
							{props.rename ? "Rename" : "Create"}
						</button>
					</div>
				</form>
			</dialog>
		</div>,
		document.body,
	);
}

/** A step back or forward in the builder. Changes with the same `merge` key, like typing in one field, count as one step. */
function useSteps<T>(start: T) {
	const [steps, setSteps] = useState({ past: [] as T[], now: start, next: [] as T[] });
	const last = useRef<{ key: string; at: number } | null>(null);
	const set = (now: T, merge?: string) =>
		setSteps((s) => {
			const same = merge && last.current?.key === merge && Date.now() - last.current.at < 1500;
			last.current = merge ? { key: merge, at: Date.now() } : null;
			return { past: same ? s.past : [...s.past, s.now].slice(-100), now, next: [] };
		});
	const undo = () => {
		last.current = null;
		setSteps((s) => {
			const before = s.past.at(-1);
			return before === undefined
				? s
				: { past: s.past.slice(0, -1), now: before, next: [s.now, ...s.next] };
		});
	};
	const redo = () =>
		setSteps((s) =>
			s.next.length ? { past: [...s.past, s.now], now: s.next[0], next: s.next.slice(1) } : s,
		);
	return {
		now: steps.now,
		set,
		undo,
		redo,
		canUndo: steps.past.length > 0,
		canRedo: steps.next.length > 0,
	};
}

/** Blocks that share a first word, like commerce-cart and commerce-checkout, listed under it. */
function grouped(blocks: string[]): Array<{ group: string; blocks: string[] }> {
	const first = (n: string) => n.split("-")[0];
	const count = new Map<string, number>();
	for (const b of blocks) count.set(first(b), (count.get(first(b)) ?? 0) + 1);
	const groups = new Map<string, string[]>();
	for (const b of blocks) {
		const group = b.includes("-") && (count.get(first(b)) ?? 0) >= 3 ? first(b) : "";
		groups.set(group, [...(groups.get(group) ?? []), b]);
	}
	return [...groups].map(([group, list]) => ({ group, blocks: list }));
}

function Builder(props: {
	project: Project;
	start: TemplateSpec;
	onBack: () => void;
	onRename: () => void;
	onDuplicate: () => void;
	onDelete: () => void;
}) {
	const { project } = props;
	const steps = useSteps(props.start);
	const spec = steps.now;
	const [picked, setPicked] = useState<At | null>(null);
	// The section a click on a block in the list adds to: the one last touched.
	const [target, setTarget] = useState(0);
	const [width, setWidth] = useState<"desktop" | "phone">("desktop");
	const [preview, setPreview] = useState<string | null>(null);
	// Bumped after each save to reload the preview: the project's CSP may block the kit's own reload.
	const [saved, setSaved] = useState(0);
	const [saving, setSaving] = useState(false);
	const [inv, setInv] = useState<Inventory | null>(null);
	const [find, setFind] = useState("");
	const [error, setError] = useState("");
	const drag = useRef<{ from?: At; block?: string } | null>(null);

	useEffect(() => {
		api.inventory(project.id).then(setInv, () => setInv(null));
	}, [project.id]);

	// Saved a moment after the last change. The preview starts after the first save
	// and reloads after each one.
	useEffect(() => {
		setSaving(true);
		const t = setTimeout(async () => {
			try {
				await api.saveTemplate(project.id, spec);
				setError("");
				setSaved((n) => n + 1);
				if (!preview) {
					setPreview((await api.templatePreview(project.id, spec.name)).url);
					// A start this one replaced reports that it was stopped.
					setError("");
				}
			} catch (e) {
				setError((e as Error).message);
			}
			setSaving(false);
		}, 400);
		return () => clearTimeout(t);
	}, [spec, project.id, preview]);

	const { undo, redo } = steps;
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z") return;
			// A text field keeps its own undo while the cursor is in it.
			if (e.target instanceof HTMLInputElement) return;
			e.preventDefault();
			if (e.shiftKey) redo();
			else undo();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [undo, redo]);

	const change = (fn: (sections: Section[]) => void, merge?: string) => {
		const sections = structuredClone(spec.sections);
		fn(sections);
		steps.set({ ...spec, sections }, merge);
	};
	const add = (name: string, to: At) => {
		change((s) => s[to[0]].blocks.splice(to[1], 0, { name, variant: [], fields: {} }));
		setPicked(to);
		setTarget(to[0]);
	};
	const move = (from: At, to: At) => {
		setPicked(null);
		change((s) => {
			const [b] = s[from[0]].blocks.splice(from[1], 1);
			const at = from[0] === to[0] && from[1] < to[1] ? to[1] - 1 : to[1];
			s[to[0]].blocks.splice(at, 0, b);
		});
	};
	const drop = (to: At) => {
		const d = drag.current;
		drag.current = null;
		if (d?.block) add(d.block, to);
		else if (d?.from) move(d.from, to);
	};
	const into = Math.min(target, spec.sections.length - 1);
	const all = (inv?.blocks ?? []).map((b) => b.name).filter((n) => !CHROME.has(n));
	const palette = all.filter((n) => n.includes(find.trim().toLowerCase()));

	return (
		<div className="tpl">
			<div className="tpl-head">
				<button type="button" className="btn btn-ghost btn-sm" onClick={props.onBack}>
					<Icon name="back" size={14} /> Templates
				</button>
				<div className="tpl-title">
					<strong>{spec.title}</strong>
					<button
						type="button"
						className="icon-btn icon-btn-sm"
						aria-label="Rename the template"
						title="Rename"
						onClick={props.onRename}
					>
						<Icon name="pencil" size={13} />
					</button>
					<span className="mono muted small">/templates/{spec.name}</span>
				</div>
				<span className={`tpl-saved muted small${error ? " error" : ""}`} aria-live="polite">
					{error ? "Not saved" : saving ? "Saving…" : "All changes saved"}
				</span>
				<div className="tpl-tools">
					<button
						type="button"
						className="btn btn-ghost btn-sm"
						disabled={!steps.canUndo}
						onClick={undo}
						title="Undo (Ctrl+Z)"
					>
						<Icon name="undo" size={14} /> Undo
					</button>
					<button
						type="button"
						className="btn btn-ghost btn-sm"
						disabled={!steps.canRedo}
						onClick={redo}
						title="Redo (Ctrl+Shift+Z)"
					>
						<Icon name="redo" size={14} /> Redo
					</button>
					<TemplateMenu
						label={`More for ${spec.title}`}
						onDuplicate={props.onDuplicate}
						onDelete={props.onDelete}
					/>
				</div>
			</div>
			{error && <p className="error small">{error}</p>}
			<div className="tpl-cols">
				<section className="panel tpl-palette">
					<span className="label">Blocks</span>
					<label className="tpl-find">
						<Icon name="search" size={14} />
						<input
							type="search"
							aria-label="Find a block"
							placeholder={`Find in ${all.length} blocks`}
							value={find}
							onChange={(e) => setFind(e.target.value)}
						/>
					</label>
					<div className="tpl-chips">
						{grouped(palette).map((g) => (
							<div key={g.group} className="tpl-group">
								{g.group && <span className="tpl-group-name">{g.group}</span>}
								{g.blocks.map((n) => (
									<button
										key={n}
										type="button"
										className="tpl-chip"
										draggable
										onDragStart={() => {
											drag.current = { block: n };
										}}
										onClick={() => add(n, [into, spec.sections[into].blocks.length])}
										title={`${n}. Drag into a section, or click to add to section ${into + 1}`}
									>
										<Icon name="menu" size={12} className="grip" />
										<span>{g.group ? n.slice(g.group.length + 1) : n}</span>
										<Icon name="plus" size={14} className="add" />
									</button>
								))}
							</div>
						))}
						{inv && !all.length && <p className="muted small">The project has no blocks yet.</p>}
						{all.length > 0 && !palette.length && (
							<p className="muted small">No block is called that.</p>
						)}
					</div>
				</section>

				<section className="tpl-sections">
					{spec.sections.map((s, si) => (
						// biome-ignore lint/a11y/noStaticElementInteractions: a drop target, the buttons inside do the work
						// biome-ignore lint/a11y/useKeyWithClickEvents: the click only marks where the next block goes
						<div
							// biome-ignore lint/suspicious/noArrayIndexKey: sections have no id of their own
							key={si}
							className={`panel tpl-section${si === into ? " on" : ""}`}
							onClick={() => setTarget(si)}
							onDragOver={(e) => e.preventDefault()}
							onDrop={() => drop([si, s.blocks.length])}
						>
							<div className="tpl-section-head">
								<span className="label">Section {si + 1}</span>
								<input
									// Remounted when undo changes the value under it.
									key={s.style.join(",")}
									className="push-right"
									aria-label={`Section ${si + 1}'s style`}
									placeholder="Style, like highlight"
									defaultValue={s.style.join(", ")}
									onBlur={(e) => {
										const style = names(e.target.value);
										if (style.join() !== s.style.join()) change((x) => (x[si].style = style));
									}}
								/>
								{spec.sections.length > 1 && (
									<button
										type="button"
										className="icon-btn icon-btn-sm"
										aria-label={`Remove section ${si + 1}`}
										title="Remove the section"
										onClick={() => {
											setPicked(null);
											change((x) => x.splice(si, 1));
										}}
									>
										<Icon name="trash" size={13} />
									</button>
								)}
							</div>
							{s.blocks.map((b, bi) => {
								const on = picked?.[0] === si && picked[1] === bi;
								return (
									<BlockRow
										// biome-ignore lint/suspicious/noArrayIndexKey: a block may repeat, its place is its identity
										key={`${si}-${bi}`}
										project={project}
										block={b}
										on={on}
										first={si === 0 && bi === 0}
										last={si === spec.sections.length - 1 && bi === s.blocks.length - 1}
										onPick={() => setPicked(on ? null : [si, bi])}
										onDragStart={() => {
											drag.current = { from: [si, bi] };
										}}
										onDrop={() => drop([si, bi])}
										onUp={() =>
											move(
												[si, bi],
												bi > 0 ? [si, bi - 1] : [si - 1, spec.sections[si - 1].blocks.length],
											)
										}
										onDown={() =>
											bi < s.blocks.length - 1
												? move([si, bi], [si, bi + 2])
												: move([si, bi], [si + 1, 0])
										}
										onVariant={(variant) => change((x) => (x[si].blocks[bi].variant = variant))}
										onFields={(fields) =>
											change((x) => (x[si].blocks[bi].fields = fields), `fields-${si}-${bi}`)
										}
										onRemove={() => {
											setPicked(null);
											change((x) => x[si].blocks.splice(bi, 1));
										}}
									/>
								);
							})}
							{!s.blocks.length && (
								<p className="tpl-drop muted small">Drag a block here, or click one in the list.</p>
							)}
						</div>
					))}
					<button
						type="button"
						className="tpl-add"
						onClick={() => {
							setTarget(spec.sections.length);
							change((s) => s.push({ style: [], blocks: [] }));
						}}
					>
						<Icon name="plus" size={14} /> Add a section
					</button>
				</section>

				<section className="panel tpl-side">
					<div className="row">
						<span className="label">Preview</span>
						<fieldset className="seg seg-sm push-right">
							<legend className="sr-only">Width</legend>
							<button
								type="button"
								className={width === "desktop" ? "on" : ""}
								onClick={() => setWidth("desktop")}
							>
								<Icon name="desktop" size={13} /> Desktop
							</button>
							<button
								type="button"
								className={width === "phone" ? "on" : ""}
								onClick={() => setWidth("phone")}
							>
								<Icon name="phone" size={13} /> Phone
							</button>
						</fieldset>
					</div>
					{preview ? (
						<PreviewFrame
							key={width}
							width={width}
							title={`${spec.title}, preview`}
							src={preview}
							reload={saved}
						/>
					) : (
						<p className="muted small">Starting the preview…</p>
					)}
					<p className="muted small">
						The header and footer come from the site's /nav and /footer. Empty blocks show their own
						sample.
					</p>
				</section>
			</div>
		</div>
	);
}

/** The width a desktop page is laid out at, whatever room the panel has. */
const DESKTOP = 1280;

/** The page in a frame. A desktop one is laid out 1280px wide and scaled down to fit, so it never falls back to the phone layout. */
function PreviewFrame(props: {
	width: "desktop" | "phone";
	title: string;
	src: string;
	reload: number;
}) {
	const frame = useRef<HTMLDivElement>(null);
	const [size, setSize] = useState<{ w: number; h: number } | null>(null);
	useEffect(() => {
		const el = frame.current;
		if (!el) return;
		const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
		measure();
		const watch = new ResizeObserver(measure);
		watch.observe(el);
		return () => watch.disconnect();
	}, []);
	const scale = props.width === "desktop" && size ? Math.min(1, size.w / DESKTOP) : 1;
	return (
		<div ref={frame} className={`tpl-frame ${props.width}`}>
			{size && (
				<iframe
					key={props.reload}
					title={props.title}
					src={props.src}
					style={
						props.width === "desktop"
							? { width: DESKTOP, height: size.h / scale, transform: `scale(${scale})` }
							: undefined
					}
				/>
			)}
		</div>
	);
}

/** Duplicate and delete behind a three-dot button, on a template's row and in the builder. */
function TemplateMenu(props: {
	label: string;
	onRename?: () => void;
	onDuplicate: () => void;
	onDelete: () => void;
}) {
	const [open, setOpen] = useState(false);
	const box = useRef<HTMLDivElement>(null);
	useOutside(box, open, () => setOpen(false));
	const item = (label: string, icon: IconName, run: () => void, bad = false) => (
		<button
			type="button"
			role="menuitem"
			className={bad ? "bad" : ""}
			onClick={() => {
				setOpen(false);
				run();
			}}
		>
			<Icon name={icon} size={15} /> {label}
		</button>
	);
	return (
		<div ref={box} className="tpl-menu">
			<button
				type="button"
				className="icon-btn icon-btn-sm"
				aria-label={props.label}
				aria-haspopup="menu"
				aria-expanded={open}
				onClick={() => setOpen(!open)}
			>
				<Icon name="more" size={16} />
			</button>
			{open && (
				<div role="menu">
					{props.onRename && item("Rename", "pencil", props.onRename)}
					{item("Duplicate", "copy", props.onDuplicate)}
					{item("Delete", "trash", props.onDelete, true)}
				</div>
			)}
		</div>
	);
}

function BlockRow(props: {
	project: Project;
	block: Block;
	on: boolean;
	first: boolean;
	last: boolean;
	onPick: () => void;
	onDragStart: () => void;
	onDrop: () => void;
	onUp: () => void;
	onDown: () => void;
	onVariant: (variant: string[]) => void;
	onFields: (fields: Record<string, string>) => void;
	onRemove: () => void;
}) {
	const { block } = props;
	const filled = Object.keys(block.fields).length;
	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: a drop target, the buttons inside do the work
		<div
			className={`tpl-block${props.on ? " on" : ""}`}
			onDragOver={(e) => e.preventDefault()}
			onDrop={(e) => {
				e.stopPropagation();
				props.onDrop();
			}}
		>
			{/* biome-ignore lint/a11y/noStaticElementInteractions: dragging is the extra, the arrows move it too */}
			<div className="tpl-block-row" draggable onDragStart={props.onDragStart}>
				<Icon name="menu" size={13} className="grip" />
				<button
					type="button"
					className="tpl-block-name"
					aria-expanded={props.on}
					onClick={props.onPick}
				>
					<strong>{block.name}</strong>
					{block.variant.map((v) => (
						<span key={v} className="tpl-tag">
							{v}
						</span>
					))}
					{filled > 0 && !props.on && (
						<span className="muted small">
							{filled} {filled === 1 ? "field" : "fields"} filled
						</span>
					)}
				</button>
				<span className="tpl-block-tools">
					<button
						type="button"
						className="icon-btn icon-btn-sm"
						aria-label={`Move ${block.name} up`}
						disabled={props.first}
						onClick={props.onUp}
					>
						<Icon name="chevron" size={12} className="up" />
					</button>
					<button
						type="button"
						className="icon-btn icon-btn-sm"
						aria-label={`Move ${block.name} down`}
						disabled={props.last}
						onClick={props.onDown}
					>
						<Icon name="chevron" size={12} className="down" />
					</button>
					<button
						type="button"
						className="icon-btn icon-btn-sm"
						aria-label={`Remove ${block.name}`}
						onClick={props.onRemove}
					>
						<Icon name="trash" size={13} />
					</button>
				</span>
			</div>
			{props.on && (
				<BlockContent
					project={props.project}
					block={block}
					onVariant={props.onVariant}
					onChange={props.onFields}
				/>
			)}
		</div>
	);
}

/** The picked block's variant and starting content, one field per row of its UE model. */
function BlockContent(props: {
	project: Project;
	block: Block;
	onVariant: (variant: string[]) => void;
	onChange: (fields: Record<string, string>) => void;
}) {
	const { block } = props;
	const [fields, setFields] = useState<Array<{ name: string; label: string }> | null>(null);
	useEffect(() => {
		api.blockFields(props.project.id, block.name).then(setFields, () => setFields([]));
	}, [props.project.id, block.name]);
	if (!fields) return <p className="muted small tpl-fields">Reading the block's fields…</p>;
	// A block without a model gets one free text field.
	const list = fields.length ? fields : [{ name: "content", label: "Content" }];
	return (
		<div className="tpl-fields">
			<span className="muted small">
				Starting content. What you leave empty, the author fills in.
			</span>
			{list.map((f) => (
				<label key={f.name} className="small">
					<span>{f.label}</span>
					<input
						value={block.fields[f.name] ?? ""}
						onChange={(e) => {
							const next = { ...block.fields, [f.name]: e.target.value };
							if (!e.target.value) delete next[f.name];
							props.onChange(next);
						}}
					/>
				</label>
			))}
			<label className="small">
				<span>Variant</span>
				<input
					key={block.variant.join(",")}
					placeholder="None"
					defaultValue={block.variant.join(", ")}
					onBlur={(e) => {
						const variant = names(e.target.value);
						if (variant.join() !== block.variant.join()) props.onVariant(variant);
					}}
				/>
			</label>
		</div>
	);
}
