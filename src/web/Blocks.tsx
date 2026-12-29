import { useEffect, useRef, useState } from "react";
import {
	api,
	type BlockGallery,
	type BlockUsageResult,
	type Draft,
	type Inventory,
	type Project,
} from "./api.js";
import { BlockAnalytics } from "./BlockAnalytics.js";
import { BlockDocs } from "./BlockDocs.js";
import { BlockPreview } from "./BlockPreview.js";
import { count, notesFor } from "./blockNotes.js";
import { useStored } from "./DraftView.js";
import { useProjectEvents } from "./Events.js";
import { Icon } from "./Icon.js";
import { useOnComputer } from "./Pairing.js";
import { usePhone } from "./phone.js";
import { href } from "./router.js";

type Usage = BlockUsageResult["blocks"][number];

/** The events each block sends: the project's own events, and those found in its code. */
function eventsByBlock(
	uses: Record<string, string[]>,
	found: Inventory["analytics"]["events"],
): Map<string, string[]> {
	const out = new Map<string, string[]>();
	const add = (block: string, event: string) =>
		out.set(block, [...new Set([...(out.get(block) ?? []), event])]);
	for (const [event, blocks] of Object.entries(uses)) for (const b of blocks) add(b, event);
	for (const f of found)
		for (const file of f.files) {
			const block = /^blocks\/([^/]+)\//.exec(file)?.[1];
			if (block) add(block, f.name);
		}
	return out;
}

function since(iso: string | null): string {
	if (!iso) return "–";
	const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
	if (days < 1) return "today";
	if (days < 14) return `${days} ${days === 1 ? "day" : "days"} ago`;
	if (days < 60) return `${Math.round(days / 7)} weeks ago`;
	return `${Math.round(days / 30)} months ago`;
}

/** Starts the preview of the project's blocks once per visit. It runs on this computer, for this computer. */
function useGallery(projectId: string, onComputer: boolean) {
	const [gallery, setGallery] = useState<BlockGallery | null>(null);
	const [error, setError] = useState("");
	useEffect(() => {
		if (!onComputer) return;
		api.previewBlocks(projectId).then(setGallery, (e: Error) => setError(e.message));
	}, [projectId, onComputer]);
	return { gallery, error };
}

/**
 * The Blocks screen: the blocks in blocks/ on the left, the ones that need a look
 * first, and the one picked on the right in every variant. Every block's numbers fold
 * below. The names show at once. Reading the site's pages and RUM takes a while, so
 * the notes arrive after them.
 */
export function Blocks(props: { project: Project; drafts: Draft[] | null; block?: string }) {
	const { project } = props;
	const phone = usePhone();
	const [names, setNames] = useState<string[] | null>(null);
	const [usage, setUsage] = useState<BlockUsageResult | null>(null);
	const [inventory, setInventory] = useState<Inventory | null>(null);
	const [usageError, setUsageError] = useState("");
	const [tracking, setTracking] = useState<string | null>(null);
	const [find, setFind] = useState("");
	const [projectEvents] = useProjectEvents(project.id);
	const preview = useGallery(project.id, useOnComputer());
	useEffect(() => {
		api.blocks(project.id).then(setNames, () => setNames([]));
		api.inventory(project.id).then(setInventory, () => {});
		api.blockUsage(project.id).then(setUsage, (e: Error) => setUsageError(e.message));
	}, [project.id]);

	if (!names) return <p className="muted small">Loading…</p>;
	if (names.length === 0)
		return <p className="muted small">No blocks yet. The first one you accept lands here.</p>;

	const events = eventsByBlock(projectEvents?.uses ?? {}, inventory?.analytics.events ?? []);
	const usageOf = new Map(usage?.blocks.map((u) => [u.name, u]));
	// Without pages or RUM no block was checked, so none can be called fine.
	const checked = !!usage && (usage.site !== null || usage.days !== null);
	const notes = (name: string) => {
		const u = usageOf.get(name);
		return checked && usage && u ? notesFor(u, usage.pagesRead, events.get(name) ?? []) : [];
	};
	// A phone has room for the list or a block, so there it opens on the list.
	const picked = props.block ?? (phone ? undefined : names[0]);
	const found = names.filter((n) => n.includes(find.trim().toLowerCase()));
	const look = found.filter((n) => notes(n).length > 0);
	const fine = found.filter((n) => notes(n).length === 0);
	const links = (list: string[]) =>
		list.map((name) => (
			<a
				key={name}
				href={href.block(project.id, name)}
				className={name === picked ? "on" : ""}
				aria-current={name === picked ? "true" : undefined}
			>
				{name}
			</a>
		));

	return (
		<section className="project-blocks">
			<UsageNote project={project} usage={usage} error={usageError} checked={checked} />
			<div className="block-browser">
				{!(phone && picked) && (
					<nav className="block-list" aria-label="Blocks">
						<input
							type="search"
							placeholder="Find a block"
							aria-label="Find a block"
							value={find}
							onChange={(e) => setFind(e.target.value)}
						/>
						<div className="block-names">
							{look.length > 0 && (
								<span className="eyebrow">
									Need a look<span className="count">{look.length}</span>
								</span>
							)}
							{links(look)}
							{fine.length > 0 && (
								<span className="eyebrow">
									{checked ? "Need nothing" : "In blocks/"}
									<span className="count">{fine.length}</span>
								</span>
							)}
							{links(fine)}
							{found.length === 0 && <p className="muted small">No block has that in its name.</p>}
						</div>
					</nav>
				)}
				{picked && (
					<BlockPane
						key={picked}
						project={project}
						name={picked}
						usage={usage}
						notes={notes(picked)}
						code={inventory?.blocks.find((b) => b.name === picked)}
						draft={props.drafts?.some((d) => d.name === picked && d.status === "open") ?? false}
						preview={preview}
						onAnalytics={() => setTracking(picked)}
					/>
				)}
			</div>
			{usage && (
				<details className="block-all">
					<summary className="muted small">
						The numbers for all {usage.blocks.length} blocks
					</summary>
					<UsageTable usage={usage} events={events} />
				</details>
			)}
			{tracking && (
				<BlockAnalytics project={project} block={tracking} onClose={() => setTracking(null)} />
			)}
		</section>
	);
}

/** What the notes are based on, or why there are none yet. */
function UsageNote(props: {
	project: Project;
	usage: BlockUsageResult | null;
	error: string;
	checked: boolean;
}) {
	const { project, usage } = props;
	if (props.error) return <p className="error small">{props.error}</p>;
	if (!usage) return <p className="muted small">Reading the site's pages and RUM data…</p>;
	if (!props.checked)
		return (
			<div className="block-unchecked">
				<div>
					<strong>Blocks not checked yet</strong>
					<p className="muted small">
						Couldn't read the site's pages.{" "}
						{project.rumDomain
							? "Check the site's domain and add the RUM key"
							: "Set the site's domain and RUM key"}{" "}
						to see how blocks are used.
					</p>
				</div>
				<a className="btn btn-outline btn-sm push-right" href={href.performance(project.id)}>
					Open Performance
				</a>
			</div>
		);
	return (
		<p className="muted small">
			{usage.site ? `${usage.pagesRead} pages read` : "The site's pages couldn't be read"}
			{usage.days
				? `, RUM for the last ${usage.days} days (sampled, so views are an estimate).`
				: project.rumDomain
					? ". Add the RUM key in Performance for views and clicks."
					: ". Set the site's domain and RUM key in Performance for views and clicks."}
		</p>
	);
}

/** The picked block: what to know about it, what to do with it, and its preview. */
function BlockPane(props: {
	project: Project;
	name: string;
	usage: BlockUsageResult | null;
	notes: ReturnType<typeof notesFor>;
	code?: Inventory["blocks"][number];
	draft: boolean;
	preview: { gallery: BlockGallery | null; error: string };
	onAnalytics: () => void;
}) {
	const { project, name, usage, notes, code } = props;
	const phone = usePhone();
	const onComputer = useOnComputer();
	const { gallery, error } = props.preview;
	const [view, setView] = useStored("studio.blockView", "preview", ["preview", "docs"]);
	const block = gallery?.blocks.find((b) => b.name === name);
	// Picked while the window was scrolled down a tall block: start at the new one's top.
	const head = useRef<HTMLElement>(null);
	useEffect(() => {
		head.current?.scrollIntoView({ block: "nearest" });
	}, []);
	const used = usage?.blocks.find((u) => u.name === name);
	const file = code?.js ? `${name}.js` : code?.css ? `${name}.css` : null;
	return (
		<div className="block-pane">
			<header className="block-head" ref={head}>
				{phone && (
					<a className="icon-btn" aria-label="All blocks" href={href.blocks(project.id)}>
						<Icon name="back" />
					</a>
				)}
				<h3 className="mono">{name}</h3>
				{notes.length > 0 ? (
					<span className={`block-note small ${notes[0].kind === "unused" ? "poor" : ""}`}>
						{notes.map((n) => n.text).join(" · ")}
					</span>
				) : (
					<span className="block-note muted small">
						{used?.pages ? `on ${used.pages} ${used.pages === 1 ? "page" : "pages"}` : ""}
					</span>
				)}
				{props.draft && (
					<a className="small" href={href.draft(project.id, name)}>
						A draft waits for review
					</a>
				)}
				<fieldset className="seg">
					<legend className="sr-only">View</legend>
					{(["preview", "docs"] as const).map((v) => (
						<button
							key={v}
							type="button"
							aria-pressed={view === v}
							className={view === v ? "on" : ""}
							onClick={() => setView(v)}
						>
							{v === "preview" ? "Preview" : "Docs"}
						</button>
					))}
				</fieldset>
				<div className="block-actions">
					<button type="button" className="btn btn-ghost btn-sm" onClick={props.onAnalytics}>
						<Icon name="usage" size={13} />{" "}
						{notes.some((n) => n.kind === "blind") ? "Add analytics" : "Analytics"}
					</button>
					{onComputer && file && (
						<a
							className="btn btn-ghost btn-sm"
							href={href.code(project.id, `blocks/${name}/${file}`)}
						>
							<Icon name="code" size={13} /> Code
						</a>
					)}
					{gallery && block && !block.needs && (
						<a
							className="btn btn-ghost btn-sm"
							href={gallery.url.replace(/\/$/, "") + block.page}
							target="_blank"
							rel="noreferrer"
						>
							<Icon name="external" size={13} /> New window
						</a>
					)}
				</div>
			</header>
			{view === "docs" ? (
				<BlockDocs project={project} name={name} />
			) : gallery && block ? (
				<BlockPreview
					projectId={project.id}
					gallery={gallery}
					block={block}
					page={usage?.site && used?.page ? usage.site + used.page : null}
				/>
			) : (
				<div className="block-stage">
					<p className={`block-problem ${error ? "error" : "muted"}`}>
						{!onComputer
							? "The preview shows only on the studio's computer."
							: error ||
								(gallery
									? `blocks/${name}/ has no ${name}.js or ${name}.css to show.`
									: "Starting the preview…")}
					</p>
				</div>
			)}
		</div>
	);
}

function UsageTable(props: { usage: BlockUsageResult; events: Map<string, string[]> }) {
	const { usage } = props;
	const rows = [...usage.blocks].sort(
		(a: Usage, b: Usage) => (b.views ?? 0) - (a.views ?? 0) || (b.pages ?? 0) - (a.pages ?? 0),
	);
	return (
		<div className="block-table-wrap">
			<table className="block-table">
				<thead>
					<tr>
						<th>Block</th>
						{usage.site && <th className="num">Pages</th>}
						{usage.days && <th className="num">Views</th>}
						{usage.days && <th className="num">Click rate</th>}
						<th>Event</th>
						<th>Last change</th>
					</tr>
				</thead>
				<tbody>
					{rows.map((u) => (
						<tr key={u.name}>
							<td>
								<code>{u.name}</code>
							</td>
							{usage.site && <td className="num">{u.pages ?? "–"}</td>}
							{usage.days && <td className="num">{u.views === null ? "–" : count(u.views)}</td>}
							{usage.days && (
								<td className="num">
									{u.clickRate === null ? "–" : `${(u.clickRate * 100).toFixed(1)}%`}
								</td>
							)}
							<td className="mono small">{props.events.get(u.name)?.join(", ") || "–"}</td>
							<td className="muted small">{since(u.lastChange)}</td>
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
}
