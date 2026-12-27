import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
	api,
	type Inventory,
	type Project,
	type SharedTemplate,
	type TemplateShare,
	type TemplateSpec,
} from "./api.js";
import { confirmAction } from "./Confirm.js";
import { Icon, type IconName } from "./Icon.js";
import { NewPageDialog } from "./NewPage.js";
import { slug } from "./pageAddress.js";
import { ShareDialog, ShareTag, TeamBar } from "./TemplateTeam.js";
import { grouped, redo, type Steps, step, undo, variantChoices } from "./templateSteps.js";
import { useOutside } from "./useOutside.js";

type Section = TemplateSpec["sections"][number];
type Block = Section["blocks"][number];
/** Where a block sits: its section and its place in it. */
type At = [section: number, block: number];

/** header and footer come from the site's /nav and /footer, not from the template. */
const CHROME = new Set(["header", "footer"]);

/** A template's name from its title. A block's folder and this follow one rule: it starts with a letter. */
const templateName = (title: string) => slug(title).replace(/^[^a-z]+/, "");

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
	const [list, setList] = useState<SharedTemplate[] | null>(null);
	const [open, setOpen] = useState<SharedTemplate | null>(null);
	// Counts the times the open template was replaced from outside the builder, which then starts over.
	const [replaced, setReplaced] = useState(0);
	const [renaming, setRenaming] = useState<SharedTemplate | null>(null);
	const [sharing, setSharing] = useState<{ template: SharedTemplate; remove?: boolean } | null>(
		null,
	);
	const [paging, setPaging] = useState<TemplateSpec | null>(null);
	const [error, setError] = useState("");
	// Read again when the builder closes: it may have changed a template.
	useEffect(() => {
		if (!open) api.templates(project.id).then(setList, (e: Error) => setError(e.message));
	}, [project.id, open]);

	const create = async (spec: TemplateSpec) => {
		const saved = await api.saveTemplate(project.id, spec);
		setList([...(list ?? []), saved]);
		setOpen(saved);
		props.onNamed();
	};
	const taken = (list ?? []).map((t) => t.name);
	const duplicate = async (t: TemplateSpec) => {
		// "Campaign copy", then "Campaign copy 2", whichever name is free.
		let title = `${t.title} copy`;
		for (let n = 2; taken.includes(templateName(title)); n++) title = `${t.title} copy ${n}`;
		await create({ name: templateName(title), title, sections: structuredClone(t.sections) });
	};
	const replaceOpen = (next: SharedTemplate) => {
		setReplaced((n) => n + 1);
		setOpen(next);
	};
	const rename = async (t: TemplateSpec, name: string, title: string) => {
		const next = await api.saveTemplate(project.id, { ...t, name, title });
		if (name !== t.name) await api.deleteTemplate(project.id, t.name);
		setList((list ?? []).map((x) => (x.name === t.name ? next : x)));
		if (open) replaceOpen(next);
		setRenaming(null);
	};
	const revert = async (t: SharedTemplate) =>
		replaceOpen(await api.revertTemplate(project.id, t.name));
	const remove = async (t: SharedTemplate) => {
		if (t.share.onMain) return setSharing({ template: t, remove: true });
		const ok = await confirmAction({
			title: "Delete this template?",
			item: t.title,
			detail: "Deletes its starting content too. Pages made from it stay.",
			action: "Delete",
		});
		if (!ok) return;
		await api.deleteTemplate(project.id, t.name);
		setList((list ?? []).filter((x) => x.name !== t.name));
		setOpen(null);
	};
	const act = (run: Promise<void>) => run.catch((e: Error) => setError(e.message));

	const shared = (asked: boolean) => {
		setSharing(null);
		if (!asked) return;
		void act(
			api.templates(project.id).then((now) => {
				setList(now);
				const next = open && now.find((t) => t.name === open.name);
				if (next) replaceOpen(next);
			}),
		);
	};

	return (
		<>
			{sharing && <ShareDialog project={project} {...sharing} onClose={shared} />}
			{paging && (
				<NewPageDialog project={project} template={paging} onClose={() => setPaging(null)} />
			)}
			{open ? (
				<Builder
					key={`${open.name}:${replaced}`}
					project={project}
					start={open}
					onBack={() => setOpen(null)}
					onPage={setPaging}
					onShare={(template) => setSharing({ template })}
					onRevert={(now) => act(revert(now))}
					onRename={setRenaming}
					onDuplicate={(now) => act(duplicate(now))}
					onDelete={(now) => act(remove(now))}
				/>
			) : (
				<TemplateList
					project={project}
					list={list}
					error={error}
					onOpen={setOpen}
					onPage={setPaging}
					onShare={(template) => setSharing({ template })}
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
	list: SharedTemplate[] | null;
	error: string;
	onOpen: (t: SharedTemplate) => void;
	onPage: (t: SharedTemplate) => void;
	onShare: (t: SharedTemplate) => void;
	onRename: (t: SharedTemplate) => void;
	onDuplicate: (t: SharedTemplate) => void;
	onDelete: (t: SharedTemplate) => void;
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
				<p className="muted small">Put the site's blocks in order and see the page.</p>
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
					onPage={() => props.onPage(t)}
					onShare={() => props.onShare(t)}
					onRename={() => props.onRename(t)}
					onDuplicate={() => props.onDuplicate(t)}
					onDelete={() => props.onDelete(t)}
				/>
			))}
		</ul>
	);
}

function TemplateRow(props: {
	spec: SharedTemplate;
	/** The picture's address, or null while it waits its turn or there is nothing to show. */
	picture: string | null;
	onSettled: () => void;
	onOpen: () => void;
	onPage: () => void;
	onShare: () => void;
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
					<strong>
						{spec.title} <ShareTag share={spec.share} />
					</strong>
					<span className="muted small">{blocks.join(" · ") || "Empty, add the first block"}</span>
				</span>
			</button>
			{blocks.length > 0 && (
				<button type="button" className="btn btn-outline btn-sm" onClick={props.onPage}>
					<Icon name="plus" size={14} /> New page
				</button>
			)}
			<TemplateMenu
				label={`More for ${spec.title}`}
				share={spec.share}
				onShare={props.onShare}
				onRename={props.onRename}
				onDuplicate={props.onDuplicate}
				onDelete={props.onDelete}
			/>
		</li>
	);
}

/** Asks a template's name: a new one's, or another for the one in `rename`. One the team knows changes only its title. */
function NameDialog(props: {
	rename?: SharedTemplate;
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
	const kept = props.rename && props.rename.share.state !== "local" && title.trim();
	const name = kept ? (props.rename?.name ?? "") : templateName(title);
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

function Builder(props: {
	project: Project;
	start: SharedTemplate;
	onBack: () => void;
	onPage: (now: TemplateSpec) => void;
	onShare: (now: SharedTemplate) => void;
	onRevert: (now: SharedTemplate) => void;
	/** Each gets the template as it is now, with the changes made since it was opened. */
	onRename: (now: SharedTemplate) => void;
	onDuplicate: (now: SharedTemplate) => void;
	onDelete: (now: SharedTemplate) => void;
}) {
	const { project } = props;
	const [steps, setSteps] = useState({
		past: [],
		now: props.start,
		next: [],
	} as Steps<TemplateSpec>);
	const spec = steps.now;
	const [share, setShare] = useState<TemplateShare>(props.start.share);
	const now = { ...spec, share };
	const [picked, setPicked] = useState<At | null>(null);
	// The section a click on a block in the list adds to: the one last touched.
	const [target, setTarget] = useState(0);
	const [width, setWidth] = useState<Width>("desktop");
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
				setShare((await api.saveTemplate(project.id, spec)).share);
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

	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z") return;
			// A text field keeps its own undo while the cursor is in it.
			if (e.target instanceof HTMLInputElement) return;
			e.preventDefault();
			setSteps(e.shiftKey ? redo : undo);
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, []);

	const change = (fn: (sections: Section[]) => void, merge?: string) => {
		const sections = structuredClone(spec.sections);
		fn(sections);
		setSteps((s) => step(s, { ...spec, sections }, merge));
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
						onClick={() => props.onRename(now)}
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
						disabled={!steps.past.length}
						onClick={() => setSteps(undo)}
						title="Undo (Ctrl+Z)"
					>
						<Icon name="undo" size={14} /> Undo
					</button>
					<button
						type="button"
						className="btn btn-ghost btn-sm"
						disabled={!steps.next.length}
						onClick={() => setSteps(redo)}
						title="Redo (Ctrl+Shift+Z)"
					>
						<Icon name="redo" size={14} /> Redo
					</button>
					{hasBlocks(spec) && (
						<button
							type="button"
							className="btn btn-outline btn-sm"
							onClick={() => props.onPage(spec)}
						>
							<Icon name="plus" size={14} /> New page
						</button>
					)}
					<TemplateMenu
						label={`More for ${spec.title}`}
						share={share}
						onShare={() => props.onShare(now)}
						onDuplicate={() => props.onDuplicate(now)}
						onDelete={() => props.onDelete(now)}
					/>
				</div>
			</div>
			{error && <p className="error small">{error}</p>}
			<TeamBar
				share={share}
				onShare={() => props.onShare(now)}
				onRevert={() => props.onRevert(now)}
			/>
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
									placeholder="Style"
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
										variants={inv?.blocks.find((x) => x.name === b.name)?.variants ?? []}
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
								className={width === "tablet" ? "on" : ""}
								onClick={() => setWidth("tablet")}
							>
								<Icon name="tablet" size={13} /> Tablet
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
						The header and footer are the site's own. Empty blocks show a sample.
					</p>
				</section>
			</div>
		</div>
	);
}

/** The width a page is laid out at, whatever room the panel has. */
const LAYOUT = { desktop: 1280, tablet: 768, phone: 390 };
type Width = keyof typeof LAYOUT;

/** The page in a frame, laid out at its device's width and scaled down to fit, so a narrow panel never changes the layout. */
function PreviewFrame(props: { width: Width; title: string; src: string; reload: number }) {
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
	const scale = size ? Math.min(1, size.w / LAYOUT[props.width]) : 1;
	return (
		<div ref={frame} className={`tpl-frame ${props.width}`}>
			{size && (
				<iframe
					key={props.reload}
					title={props.title}
					src={props.src}
					style={{
						width: LAYOUT[props.width],
						height: size.h / scale,
						transform: `scale(${scale})`,
					}}
				/>
			)}
		</div>
	);
}

/** Share, duplicate and delete behind a three-dot button, on a template's row and in the builder. */
function TemplateMenu(props: {
	label: string;
	share: TemplateShare;
	onShare: () => void;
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
					{props.share.state === "local" && item("Share with the team", "send", props.onShare)}
					{props.share.state === "changed" && item("Update for the team", "send", props.onShare)}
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
	/** The variants the block offers. */
	variants: string[];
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
					variants={props.variants}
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
	/** The variants the block offers. */
	variants: string[];
	onVariant: (variant: string[]) => void;
	onChange: (fields: Record<string, string>) => void;
}) {
	const { block } = props;
	const choices = variantChoices(props.variants, block.variant);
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
				<select
					value={block.variant.join(" ")}
					disabled={!choices.length}
					onChange={(e) => props.onVariant(e.target.value ? e.target.value.split(" ") : [])}
				>
					<option value="">{choices.length ? "Default" : "No variants"}</option>
					{choices.map((v) => (
						<option key={v} value={v}>
							{v}
						</option>
					))}
				</select>
			</label>
		</div>
	);
}
