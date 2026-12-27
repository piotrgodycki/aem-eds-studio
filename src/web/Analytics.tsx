import { useEffect, useState } from "react";
import { api, type Found, type Project } from "./api.js";
import { useContent } from "./ContentLink.js";
import { EventsCard, useProjectEvents } from "./Events.js";
import { Icon } from "./Icon.js";
import { PageMetaCard } from "./PageMeta.js";
import { Refresh, useInventory } from "./useInventory.js";

const names = (list: Found[]) => list.map((f) => f.name).join(", ");

/** Analytics: the tags on the site, what every page sends and the events blocks push. */
export function Analytics(props: { project: Project }) {
	const { inv, error, busy, read } = useInventory(props.project.id);
	const [events] = useProjectEvents(props.project.id);
	if (!inv) return <p className="muted">{error || "Reading the project…"}</p>;
	const a = inv.analytics;
	const own = events ? Object.keys(events.defs).length : 0;
	return (
		<div className="overview">
			<div className="overview-head">
				<dl className="glance">
					<Glance
						label="Tag manager"
						value={names(a.ids) || "None found"}
						mono={a.ids.length > 0}
					/>
					<Glance label="Third parties" value={String(inv.thirdParties.length)} />
					<Glance label="Your events" value={String(own)} />
					<Glance label="Events in code" value={String(a.events.length)} />
				</dl>
				<Refresh busy={busy} onClick={() => void read()} />
			</div>
			{error && <p className="error small">{error}</p>}

			<Group title="Tags" hint="What loads from outside the site." />
			{a.gtmSheet && <GtmSheetLine project={props.project} sheet={a.gtmSheet} />}
			<Findings title="Tag IDs" list={a.ids} />
			<Findings title="Third parties" list={inv.thirdParties} />
			{!a.gtmSheet && !a.ids.length && !inv.thirdParties.length && (
				<Empty text="No tags or third parties found in the code." />
			)}

			<Group title="Every page" hint="Sent once when a page opens." />
			<PageMetaCard project={props.project} />
			<Findings title="Page metadata read" list={a.metadata} />

			<Group title="Events" hint="Sent when a visitor does something." />
			<EventsCard project={props.project} />
			<Findings title="Events in code" list={a.events} />
			<Findings title="Data layer" list={a.dataLayer} />
			<Findings title="RUM checkpoints" list={a.rum} />
		</div>
	);
}

function Glance(props: { label: string; value: string; mono?: boolean }) {
	return (
		<div>
			<dt className="muted small">{props.label}</dt>
			<dd className={props.mono ? "mono" : undefined}>{props.value}</dd>
		</div>
	);
}

function Empty(props: { text: string }) {
	return <p className="muted small overview-empty">{props.text}</p>;
}

function Group(props: { title: string; hint: string }) {
	return (
		<h3 className="overview-group">
			{props.title} <span>{props.hint}</span>
		</h3>
	);
}

/** Every card starts folded. What you open or close afterwards is remembered on this computer. */
const OPEN_KEY = "studio.overview.open";

function openCards(): string[] {
	try {
		const saved = JSON.parse(localStorage.getItem(OPEN_KEY) ?? "null");
		return Array.isArray(saved) ? saved : [];
	} catch {
		return [];
	}
}

function remember(title: string, open: boolean) {
	const now = new Set(openCards());
	if (open) now.add(title);
	else now.delete(title);
	try {
		localStorage.setItem(OPEN_KEY, JSON.stringify([...now]));
	} catch {
		// Private mode or no storage: the cards just start as they do the first time.
	}
}

function Section(props: {
	title: string;
	count: number;
	summary: string;
	children: React.ReactNode;
}) {
	return (
		<details
			className="overview-card"
			open={openCards().includes(props.title)}
			onToggle={(e) => remember(props.title, e.currentTarget.open)}
		>
			<summary>
				<Icon name="chevron" size={14} />
				<strong>{props.title}</strong>
				<span className="overview-count">{props.count}</span>
				<span className="muted small overview-summary">{props.summary}</span>
			</summary>
			{props.children}
		</details>
	);
}

/** A list of findings; each one opens to the files it was found in. */
function Findings(props: { title: string; list: Found[] }) {
	if (!props.list.length) return null;
	return (
		<Section
			title={props.title}
			count={props.list.length}
			summary={props.list.map((f) => f.name).join(", ")}
		>
			<ul className="overview-findings">
				{props.list.map((f) => (
					<li key={f.name}>
						<details>
							<summary>
								{f.name}
								<span className="muted small">
									{f.files.length === 1 ? f.files[0] : `${f.files.length} files`}
								</span>
							</summary>
							{f.files.length > 1 && (
								<ul className="overview-files mono small">
									{f.files.map((file) => (
										<li key={file}>{file}</li>
									))}
								</ul>
							)}
						</details>
					</li>
				))}
			</ul>
		</Section>
	);
}

/** Where GTM's container ID comes from: the content sheet, its value on the live site, and where to edit it. */
function GtmSheetLine(props: { project: Project; sheet: string }) {
	const content = useContent(props.project);
	const [gtm, setGtm] = useState<{ url: string | null; id: string | null; error?: string } | null>(
		null,
	);
	useEffect(() => {
		api
			.gtm(props.project.id, props.sheet)
			.then(setGtm, (e: Error) => setGtm({ url: null, id: null, error: e.message }));
	}, [props.project.id, props.sheet]);
	const link = content?.link;
	// DA opens sheets at /sheet#/ where documents are at /edit#/.
	const daSheet =
		link?.source === "da"
			? link.url.replace("/edit#/", "/sheet#/").replace(/\/$/, "") + props.sheet
			: null;
	return (
		<p className="overview-gtm small">
			<strong>GTM</strong>{" "}
			{gtm?.id ? (
				<span className="mono">{gtm.id}</span>
			) : (
				<span className="muted">container ID</span>
			)}{" "}
			<span className="muted">from the sheet</span>{" "}
			{gtm?.url ? (
				<a className="mono" href={gtm.url} target="_blank" rel="noreferrer">
					{props.sheet}
				</a>
			) : (
				<span className="mono">{props.sheet}</span>
			)}
			{daSheet ? (
				<a
					className="btn btn-ghost btn-sm push-right"
					href={daSheet}
					target="_blank"
					rel="noreferrer"
				>
					Edit in DA ↗
				</a>
			) : (
				link?.source === "ue" && <span className="muted push-right">An AEM Sites spreadsheet</span>
			)}
			{gtm?.error && <span className="warn-text overview-gtm-note">{gtm.error}</span>}
		</p>
	);
}
