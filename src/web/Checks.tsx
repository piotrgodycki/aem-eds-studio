import { useState } from "react";
import type { Project } from "./api.js";
import { Icon } from "./Icon.js";
import { LINKS, PAGES } from "./proto/scan.js";
import { href, type ProjectTab } from "./router.js";

/** Mockup only. ?crawled in the address shows the screens after a crawl. */
const crawled = () => new URLSearchParams(location.search).has("crawled");
const PARTS = ["/nav", "/footer", "/mini-cart"];

export function Checks(props: { project: Project; tab: ProjectTab }) {
	const [done, setDone] = useState(crawled);
	if (!done) return <Empty onStart={() => setDone(true)} />;
	return (
		<div className="overview">
			<div className="overview-head">
				<dl className="glance">
					<Fact label="Crawled" value="Today, 09:42" />
					<Fact label="Site" value="Stage" />
					<Fact label="Pages" value={String(PAGES.length)} />
					<Fact label="Other addresses" value="9" />
				</dl>
				<button type="button" className="btn btn-outline btn-sm">
					<Icon name="history" size={14} /> Crawl again
				</button>
			</div>
			{props.tab === "redirects" && <Redirects />}
			{props.tab === "meta" && <Meta />}
			{props.tab === "sitemap" && <Sitemap project={props.project} />}
		</div>
	);
}

function Fact(props: { label: string; value: string }) {
	return (
		<div>
			<dt className="muted small">{props.label}</dt>
			<dd>{props.value}</dd>
		</div>
	);
}

function Empty(props: { onStart: () => void }) {
	return (
		<div className="ck-empty">
			<Icon name="search" size={26} />
			<strong>No crawl yet</strong>
			<p className="muted">
				A crawl opens every published page, the links on them, the redirects and the sitemap. It
				fills Redirects, Meta and Sitemap at once. It only reads, and it runs only when you start
				it.
			</p>
			<button type="button" className="btn btn-accent" onClick={props.onStart}>
				<Icon name="play" size={14} /> Crawl Stage
			</button>
			<span className="muted small">38 published pages</span>
		</div>
	);
}

function Tools(props: { find: string; tabs: Array<[string, number | null, string?]> }) {
	return (
		<div className="sites-tools">
			<label className="tpl-find">
				<Icon name="search" size={14} />
				<input type="search" aria-label="Find" placeholder={props.find} />
			</label>
			<fieldset className="seg">
				{props.tabs.map(([label, n, tone], i) => (
					<button key={label} type="button" className={i === 0 ? "on" : ""}>
						{label} {n !== null && <span className={tone}>{n}</span>}
					</button>
				))}
			</fieldset>
			<button type="button" className="btn btn-outline btn-sm">
				<Icon name="download" size={14} /> CSV
			</button>
		</div>
	);
}

interface Row {
	path: string;
	status: number;
	note: string;
	from?: string;
	act: string;
}
const SAMPLE: Row[] = [
	{
		path: "/checkout/status",
		status: 500,
		note: "The server failed, twice in a row",
		from: "/signup",
		act: "Report",
	},
];
const MOVED: Row[] = [
	{
		path: "/our-story",
		status: 301,
		note: "→ /about-us → /sustainability, two steps",
		from: "redirects",
		act: "Edit redirects",
	},
	{ path: "/coffee-machines", status: 301, note: "→ /machines", from: "redirects", act: "" },
	{ path: "/shop", status: 301, note: "→ /products", from: "redirects", act: "" },
	{
		path: "/winter-offer",
		status: 302,
		note: "→ /subscription, temporary, set in the CDN",
		from: "/",
		act: "",
	},
];
const short = (p: string) => (p.length > 46 ? `…${p.slice(-44)}` : p);

function Redirects() {
	const broken: Row[] = LINKS.map((l) => ({
		path: l.path,
		status: l.status,
		note: "No page here",
		from: l.frm.length > 1 ? `${l.frm[0]} and ${l.frm.length - 1} more` : l.frm[0],
		act: "Fix",
	}));
	const rows = [...SAMPLE, ...broken, ...MOVED];
	return (
		<section>
			<Tools
				find={`Find in ${PAGES.length + rows.length} addresses`}
				tabs={[
					["To look at", rows.length],
					["500", 1, "poor"],
					["404", broken.length, "poor"],
					["302", 1, "ck-warn"],
					["301", 3],
					["200", PAGES.length],
				]}
			/>
			<div className="ck-table ck-redirects">
				<div className="ck-row ck-head">
					<span>Status</span>
					<span>Address</span>
					<span>What happens</span>
					<span>Linked from</span>
					<span />
				</div>
				{rows.map((r) => (
					<div className="ck-row" key={r.path}>
						<span className={`ck-code s${String(r.status)[0]} c${r.status}`}>{r.status}</span>
						<span className="mono" title={r.path}>
							{short(r.path)}
						</span>
						<span className={r.note.includes("two steps") ? "ck-warn" : "ck-text"}>{r.note}</span>
						<span className="mono muted">{r.from}</span>
						<span>
							{r.act && (
								<button type="button" className="btn btn-outline btn-sm">
									{r.act}
								</button>
							)}
						</span>
					</div>
				))}
			</div>
		</section>
	);
}

type Cell = [tone: "good" | "ck-warn" | "poor", text: string];
const pages = PAGES.filter((p) => !PARTS.includes(p.path));
const twins = (t: string) => pages.filter((p) => p.title === t).length;
function cells(p: (typeof PAGES)[number]): Cell[] {
	return [
		!p.title
			? ["poor", "Missing"]
			: twins(p.title) > 1
				? ["ck-warn", `On ${twins(p.title)} pages`]
				: p.title.length > 60
					? ["ck-warn", `${p.title.length} characters`]
					: ["good", "OK"],
		!p.desc
			? ["poor", "Missing"]
			: p.desc.length > 160
				? ["ck-warn", `${p.desc.length} characters`]
				: ["good", "OK"],
		p.image.includes("default-meta-image")
			? ["ck-warn", "Default"]
			: p.image
				? ["good", "OK"]
				: ["poor", "Missing"],
		p.canonical === p.path ? ["good", "OK"] : ["poor", "Other page"],
		p.robots.includes("noindex") ? ["ck-warn", "noindex"] : ["good", "Yes"],
	];
}
const COLUMNS = ["Title", "Description", "Share image", "Canonical", "In search"];
const MARKS = { good: "✓", "ck-warn": "!", poor: "✕" } as const;

function Meta() {
	const all = pages.map((p) => ({ p, c: cells(p) }));
	const bad = all.filter((x) => x.c.some(([t]) => t !== "good"));
	const score = (c: Cell[]) =>
		c.reduce((n, [t]) => n + (t === "poor" ? 3 : t === "ck-warn" ? 1 : 0), 0);
	bad.sort((a, b) => score(b.c) - score(a.c) || a.p.path.localeCompare(b.p.path));
	const count = (i: number) => all.filter((x) => x.c[i][0] !== "good").length;
	return (
		<section>
			<Tools
				find={`Find in ${pages.length} pages`}
				tabs={[
					["To fix", bad.length],
					["Title", count(0), "ck-warn"],
					["Description", count(1), "poor"],
					["Image", count(2), "ck-warn"],
					["All", pages.length],
				]}
			/>
			<div className="ck-table ck-meta">
				<div className="ck-row ck-head">
					<span>Page</span>
					<span>Title</span>
					<span>Description</span>
					<span>Share image</span>
					<span>Canonical</span>
					<span>In search</span>
					<span />
				</div>
				{bad.map(({ p, c }) => (
					<div className="ck-row" key={p.path}>
						<span className="ck-page">
							<span>{p.title}</span>
							<span className="mono muted">{p.path}</span>
						</span>
						{c.map(([tone, text], i) => (
							<span
								key={COLUMNS[i]}
								className={tone === "good" ? "ck-ok" : tone}
								data-label={COLUMNS[i]}
							>
								{MARKS[tone]} {tone === "good" ? "" : text}
							</span>
						))}
						<span>
							<button type="button" className="btn btn-outline btn-sm">
								Fix
							</button>
						</span>
					</div>
				))}
			</div>
		</section>
	);
}

const YAML = `sitemaps:
  default:
    source: /query-index.json
    destination: /sitemap.xml
    lastmod: YYYY-MM-DD`;

function Sitemap(props: { project: Project }) {
	return (
		<>
			<section className="home-box ck-list">
				<div className="ck-line">
					<strong>/sitemap.xml</strong>
					<span className="muted small">36 addresses, made by AEM from every published page</span>
					<span className="push-right small poor">6 to fix</span>
				</div>
				<Group tone="poor" title="In the sitemap, but not pages for visitors" fix="Leave out">
					{["/nav", "/footer", "/mini-cart"]}
				</Group>
				<Group tone="poor" title="Published, but not in the sitemap" fix="Add">
					{["/products", "/products/default"]}
				</Group>
				<Group tone="poor" title="/sitemap-index.xml points to another domain" fix="Fix">
					{["frescopa.coffee/sitemap-content.xml"]}
				</Group>
				<Group tone="good" title="Every address in it answers with 200" />
				<Group tone="good" title="No page with noindex is in it" />
			</section>
			<section className="home-box ck-write">
				<div>
					<strong>Write the sitemap's settings</strong>
					<p className="muted small">
						The studio writes helix-query.yaml and helix-sitemap.yaml with these fixes and opens a
						pull request. After the merge the pages are indexed again, then crawl to check.
					</p>
					<a className="btn btn-accent btn-sm" href={href.sitemap(props.project.id)}>
						<Icon name="branch" size={14} /> Open a pull request
					</a>
				</div>
				<pre className="mono small">{YAML}</pre>
			</section>
		</>
	);
}

function Group(props: { tone: "good" | "poor"; title: string; fix?: string; children?: string[] }) {
	return (
		<div className="ck-line">
			<span className={props.tone}>{MARKS[props.tone]}</span>
			<span>
				{props.title}
				{props.children && <span className="mono muted ck-paths">{props.children.join("  ")}</span>}
			</span>
			{props.fix && (
				<button type="button" className="btn btn-outline btn-sm push-right">
					{props.fix}
				</button>
			)}
		</div>
	);
}
