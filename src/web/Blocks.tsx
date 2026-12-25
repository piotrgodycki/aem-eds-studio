import { useEffect, useState } from "react";
import { api, type BlockUsageResult, type Draft, type Inventory, type Project } from "./api.js";
import { BlockAnalytics } from "./BlockAnalytics.js";
import { count, notesFor } from "./blockNotes.js";
import { useProjectEvents } from "./Events.js";
import { Icon } from "./Icon.js";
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

/**
 * The Blocks screen's list: the blocks in blocks/, the ones that need a look first
 * with the reason, then the rest, and every block's numbers folded below. The
 * names show at once. Reading the site's pages and RUM takes a while, so the
 * notes arrive after them.
 */
export function Blocks(props: { project: Project; drafts: Draft[] | null }) {
	const { project } = props;
	const [names, setNames] = useState<string[] | null>(null);
	const [usage, setUsage] = useState<BlockUsageResult | null>(null);
	const [inventory, setInventory] = useState<Inventory | null>(null);
	const [usageError, setUsageError] = useState("");
	const [tracking, setTracking] = useState<string | null>(null);
	const [projectEvents] = useProjectEvents(project.id);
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
	const look = names.filter((n) => notes(n).length > 0);
	const fine = names.filter((n) => notes(n).length === 0);
	const row = (name: string) => (
		<BlockRow
			key={name}
			project={project}
			name={name}
			notes={notes(name)}
			draft={props.drafts?.some((d) => d.name === name && d.status === "open") ?? false}
			onAnalytics={() => setTracking(name)}
		/>
	);

	return (
		<section className="project-blocks">
			<UsageNote project={project} usage={usage} error={usageError} checked={checked} />
			{look.length > 0 && (
				<>
					<span className="eyebrow">
						Need a look<span className="count">{look.length}</span>
					</span>
					<ul className="list-rows">{look.map(row)}</ul>
				</>
			)}
			<span className="eyebrow">
				{checked ? "Need nothing" : "In blocks/"}
				<span className="count">{fine.length}</span>
			</span>
			<ul className="list-rows">{fine.map(row)}</ul>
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
						The site's pages couldn't be read.{" "}
						{project.rumDomain
							? "Check the site's domain and add the RUM key"
							: "Set the site's domain and RUM key"}{" "}
						to see which blocks are unused, rarely clicked or send no events.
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

function BlockRow(props: {
	project: Project;
	name: string;
	notes: ReturnType<typeof notesFor>;
	draft: boolean;
	onAnalytics: () => void;
}) {
	const { name, notes } = props;
	return (
		<li>
			<Icon name="design" size={14} />
			<strong className="mono">{name}</strong>
			{notes.length > 0 ? (
				<span className={`block-note small ${notes[0].kind === "unused" ? "poor" : ""}`}>
					{notes.map((n) => n.text).join(" · ")}
				</span>
			) : (
				<span className="muted small">blocks/{name}/</span>
			)}
			<span className="block-row-end">
				{props.draft && (
					<a className="small" href={href.draft(props.project.id, name)}>
						A draft waits for review
					</a>
				)}
				<button type="button" className="btn btn-ghost btn-sm" onClick={props.onAnalytics}>
					<Icon name="usage" size={13} />{" "}
					{notes.some((n) => n.kind === "blind") ? "Add analytics" : "Analytics"}
				</button>
			</span>
		</li>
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
