import {
	type CSSProperties,
	type ReactNode,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { AemAccounts } from "./AemAccount.js";
import { api, type Environment, type Project, type SitePage, type SitePages } from "./api.js";
import { clearCache } from "./ClearCache.js";
import { confirmAction } from "./Confirm.js";
import { outcome } from "./cache.js";
import { startMessage } from "./chatAttachments.js";
import { daysAgo } from "./drafts.js";
import { useEnvironment } from "./environments.js";
import { Icon } from "./Icon.js";
import { useOnComputer } from "./Pairing.js";
import { href } from "./router.js";
import {
	foldersOf,
	homePage,
	isPart,
	lastName,
	pageName,
	pageUrl,
	siteTree,
	type TreeNode,
} from "./siteTree.js";
import { Refresh } from "./useInventory.js";

const STATES = {
	live: "Published",
	changed: "Changed since publishing",
	new: "Not published",
	unknown: "Not known",
} as const;
type Filter = "all" | "changed" | "new";

function PageState(props: { page: SitePage; short?: boolean }) {
	const state = props.page.state ?? "unknown";
	return (
		<span className={`sites-state ${state}`} title={STATES[state]}>
			<i aria-hidden="true" />
			<span>{props.short && state === "changed" ? "Changed" : STATES[state]}</span>
		</span>
	);
}

/**
 * The site's pages as a tree, like Sites in AEM but only to look, edit and
 * publish. In a project with environments it is the one picked, read on its own.
 */
export function Sites(props: { project: Project }) {
	const env = useEnvironment(props.project);
	return <SiteOf key={env?.name ?? ""} project={props.project} env={env} />;
}

function SiteOf(props: { project: Project; env: Environment | undefined }) {
	const { project, env } = props;
	const [site, setSite] = useState<SitePages | null>(null);
	const [reading, setReading] = useState(false);
	const [error, setError] = useState("");
	const [signIn, setSignIn] = useState(false);
	const read = useCallback(
		async (fresh: boolean) => {
			setReading(true);
			setError("");
			setSignIn(false);
			try {
				setSite(await api.pages(project.id, env?.name, fresh));
			} catch (e) {
				setError((e as Error).message);
				setSignIn(!!(e as { signIn?: boolean }).signIn);
			} finally {
				setReading(false);
			}
		},
		[project.id, env?.name],
	);
	useEffect(() => {
		void read(false);
	}, [read]);

	const problem = error && (
		<div className="sites-problem">
			<p className={signIn ? "small" : "error small"}>{error}</p>
			{signIn && <AemAccounts />}
		</div>
	);
	if (!site)
		return (
			<>
				{problem}
				{reading ? (
					<p className="muted">
						Reading the site's pages… In AEM your agent reads them, so the first time takes longer.
					</p>
				) : (
					<button type="button" className="btn btn-outline btn-sm" onClick={() => void read(false)}>
						Try again
					</button>
				)}
			</>
		);
	return (
		<PageBrowser
			project={project}
			env={env}
			site={site}
			onPublished={() => void read(false)}
			foot={
				<>
					<p className="muted small sites-read">
						<span title={new Date(site.readAt).toLocaleString()}>
							Read from {site.source === "aem" ? "AEM" : "DA"} {daysAgo(site.readAt)}
						</span>
						<Refresh busy={reading} onClick={() => void read(true)} />
					</p>
					{site.more && (
						<p className="muted small sites-read">
							The site has more pages. These are the first {site.pages.length}.
						</p>
					)}
					{problem}
				</>
			}
		/>
	);
}

function PageBrowser(props: {
	project: Project;
	env: Environment | undefined;
	site: SitePages;
	foot: ReactNode;
	onPublished: () => void;
}) {
	const { pages } = props.site;
	const tree = useMemo(() => siteTree(pages), [pages]);
	const [open, setOpen] = useState<ReadonlySet<string>>(
		() => new Set(foldersOf(homePage(pages)?.at ?? "")),
	);
	// Where the details take the list's place, it starts with the list.
	const [picked, setPicked] = useState<string | undefined>(() =>
		window.matchMedia("(min-width: 1001px)").matches ? homePage(pages)?.at : undefined,
	);
	const [find, setFind] = useState("");
	const [filter, setFilter] = useState<Filter>("all");
	const page = pages.find((p) => p.at === picked);
	const wanted = find.trim().toLowerCase();
	const flat = wanted !== "" || filter !== "all";
	const found = pages.filter(
		(p) =>
			(filter === "all" || p.state === filter) &&
			`${p.title ?? ""} ${p.path ?? p.at}`.toLowerCase().includes(wanted),
	);
	const count = (state: Filter) => pages.filter((p) => p.state === state).length;
	const toggle = (at: string) => {
		const next = new Set(open);
		if (!next.delete(at)) next.add(at);
		setOpen(next);
	};

	const pageRow = (p: SitePage, inside: number) => (
		<button type="button" className="sites-page" onClick={() => setPicked(p.at)}>
			<span className={`sites-title${isPart(p.at) ? " muted" : ""}`}>{pageName(p)}</span>
			<span className="mono muted sites-name">
				{flat ? (p.path ?? p.at) : `/${lastName(p.at)}`}
			</span>
			{inside > 0 && <span className="muted small">{inside}</span>}
			<PageState page={p} short />
		</button>
	);
	const branch = (node: TreeNode, depth: number): ReactNode => {
		const isOpen = open.has(node.at);
		const inside = isOpen ? 0 : node.inside;
		return (
			<li key={node.at}>
				<div
					className={`sites-row${node.page && node.at === picked ? " on" : ""}`}
					style={{ "--depth": depth } as CSSProperties}
				>
					{node.children.length > 0 ? (
						<button
							type="button"
							className={`sites-fold${isOpen ? " open" : ""}`}
							aria-expanded={isOpen}
							aria-label={`Pages under ${node.page ? pageName(node.page) : lastName(node.at)}`}
							onClick={() => toggle(node.at)}
						>
							<Icon name="chevron" size={14} />
						</button>
					) : (
						<span className="sites-fold" />
					)}
					{node.page ? (
						pageRow(node.page, inside)
					) : (
						<button type="button" className="sites-page" onClick={() => toggle(node.at)}>
							<span className="sites-title muted">{lastName(node.at)}</span>
							{inside > 0 && <span className="muted small">{inside}</span>}
						</button>
					)}
				</div>
				{isOpen && node.children.length > 0 && (
					<ul>{node.children.map((c) => branch(c, depth + 1))}</ul>
				)}
			</li>
		);
	};

	return (
		<div className={`sites${page ? " picked" : ""}`}>
			<section className="sites-list">
				<div className="sites-tools">
					<label className="tpl-find">
						<Icon name="search" size={14} />
						<input
							type="search"
							aria-label="Find a page"
							placeholder={`Find in ${pages.length} pages`}
							value={find}
							onChange={(e) => setFind(e.target.value)}
						/>
					</label>
					<fieldset className="seg">
						<legend className="sr-only">Which pages</legend>
						{(
							[
								["all", "All"],
								["changed", `Changed ${count("changed")}`],
								["new", `Not published ${count("new")}`],
							] as const
						).map(([id, label]) => (
							<button
								key={id}
								type="button"
								className={filter === id ? "on" : ""}
								aria-pressed={filter === id}
								onClick={() => setFilter(id)}
							>
								{label}
							</button>
						))}
					</fieldset>
				</div>
				<ul className="sites-tree">
					{flat
						? found.map((p) => (
								<li key={p.at}>
									<div className={`sites-row${p.at === picked ? " on" : ""}`}>
										<span className="sites-fold" />
										{pageRow(p, 0)}
									</div>
								</li>
							))
						: tree.map((node) => branch(node, 0))}
				</ul>
				{(flat ? found : pages).length === 0 && <p className="muted small">No pages here.</p>}
				{props.foot}
			</section>
			{page && (
				<PageDetails
					// What was said about one page is not about the next.
					key={page.at}
					project={props.project}
					env={props.env}
					site={props.site}
					page={page}
					onClose={() => setPicked(undefined)}
					onPublished={props.onPublished}
				/>
			)}
		</div>
	);
}

function PageDetails(props: {
	project: Project;
	env: Environment | undefined;
	site: SitePages;
	page: SitePage;
	onClose: () => void;
	onPublished: () => void;
}) {
	const { project, env, site, page } = props;
	const { path } = page;
	const preview = site.preview && path && pageUrl(site.preview, path);
	const live = site.live && path && page.published && pageUrl(site.live, path);
	const ask = () => {
		startMessage(project.id, `On the page ${path}, change `);
		location.hash = href.project(project.id);
	};
	return (
		<aside className="panel sites-details">
			<button type="button" className="btn btn-ghost btn-sm sites-back" onClick={props.onClose}>
				<Icon name="back" size={14} /> All pages
			</button>
			<PagePicture
				// Publishing or a change makes the picture old.
				key={`${page.modified} ${page.published}`}
				project={project}
				env={env}
				path={path}
				url={preview}
			/>
			<div>
				<h3>{pageName(page)}</h3>
				<span className="mono muted small">{path ?? page.at}</span>
			</div>
			<dl className="sites-facts small">
				<dt>Status</dt>
				<dd>
					<PageState page={page} />
				</dd>
				{page.modified && (
					<>
						<dt>Changed</dt>
						<dd title={new Date(page.modified).toLocaleString()}>
							{daysAgo(page.modified)}
							{page.modifiedBy && `, ${page.modifiedBy}`}
						</dd>
					</>
				)}
				{page.published && (
					<>
						<dt>Published</dt>
						<dd title={new Date(page.published).toLocaleString()}>{daysAgo(page.published)}</dd>
					</>
				)}
			</dl>
			<div className="sites-actions">
				{path && (
					<button type="button" className="btn btn-accent btn-sm" onClick={ask}>
						<Icon name="chat" size={14} /> Change it in the chat
					</button>
				)}
				<PageLink icon="pencil" url={page.editor}>
					Edit in {site.source === "aem" ? "UE" : "DA"}
				</PageLink>
				{preview && (
					<PageLink icon="eye" url={preview}>
						Preview
					</PageLink>
				)}
				{live && (
					<PageLink icon="globe" url={live}>
						Live page
					</PageLink>
				)}
				{live && path && <Clear project={project} env={env} path={path} />}
				{path && site.live && page.state !== "live" && (
					<Publish
						project={project}
						env={env}
						path={path}
						preview={preview}
						onPublished={props.onPublished}
					/>
				)}
			</div>
		</aside>
	);
}

function PageLink(props: { icon: "pencil" | "eye" | "globe"; url: string; children: ReactNode }) {
	return (
		<a className="btn btn-outline btn-sm" href={props.url} target="_blank" rel="noreferrer">
			<Icon name={props.icon} size={14} /> {props.children} ↗
		</a>
	);
}

/** The width the preview is drawn at before it is made small, as on a laptop. */
const DRAWN_AT = 1280;

/** The page as its preview shows it, small and not to be clicked. */
function PagePicture(props: {
	project: Project;
	env: Environment | undefined;
	path: string | null;
	url: string | null;
}) {
	const { path } = props;
	const [found, setFound] = useState<boolean | null>(null);
	const [scale, setScale] = useState(0);
	const box = useRef<HTMLDivElement>(null);
	useEffect(() => {
		if (!path) return;
		let gone = false;
		api.pagePreview(props.project.id, path, props.env?.name).then(
			(r) => !gone && setFound(r.found),
			() => !gone && setFound(false),
		);
		return () => {
			gone = true;
		};
	}, [props.project.id, path, props.env?.name]);
	useEffect(() => {
		if (!box.current) return;
		const watch = new ResizeObserver(([e]) => setScale(e.contentRect.width / DRAWN_AT));
		watch.observe(box.current);
		return () => watch.disconnect();
	}, []);
	const none = !path
		? "Part of the site's structure, not a page of its own."
		: found === false && "No preview to show yet.";
	return (
		<div className="sites-picture" ref={box}>
			{none && <p className="muted small">{none}</p>}
			{props.url && found && (
				<iframe
					title="The page's preview"
					src={props.url}
					sandbox="allow-scripts allow-same-origin"
					tabIndex={-1}
					style={{ width: DRAWN_AT, scale: String(scale) }}
				/>
			)}
		</div>
	);
}

/** Publishes the page after a yes. When the person's role doesn't allow it, asks a developer instead. */
function Publish(props: {
	project: Project;
	env: Environment | undefined;
	path: string;
	preview: string | null;
	onPublished: () => void;
}) {
	const { project, env, path } = props;
	const onComputer = useOnComputer();
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [signIn, setSignIn] = useState(false);
	const [refused, setRefused] = useState(false);
	const [asked, setAsked] = useState<{ number: number; url: string } | null>(null);
	// A paired phone reads and chats. What reaches visitors is done on the computer.
	if (!onComputer) return null;
	const run = async (what: () => Promise<void>) => {
		setBusy(true);
		setError("");
		setSignIn(false);
		try {
			await what();
		} catch (e) {
			setError((e as Error).message);
			if ((e as { refused?: boolean }).refused) setRefused(true);
			setSignIn(!!(e as { signIn?: boolean }).signIn);
		} finally {
			setBusy(false);
		}
	};
	const publish = async () => {
		const sure = await confirmAction({
			title: env ? `Publish on ${env.name}?` : "Publish this page?",
			item: path,
			detail:
				env && !env.live
					? "The page goes out as it is now."
					: "Visitors see the page as it is now, right away.",
			action: "Publish",
			icon: "rocket",
		});
		if (!sure) return;
		await run(async () => {
			await api.publishContent(project.id, path, env?.name, { latest: true });
			props.onPublished();
		});
	};
	const askDeveloper = () =>
		run(async () =>
			setAsked(await api.requestPublish(project.id, path, props.preview, "", env?.name)),
		);
	return (
		<>
			{asked ? (
				<a className="btn btn-outline btn-sm" href={asked.url} target="_blank" rel="noreferrer">
					A developer was asked in #{asked.number} ↗
				</a>
			) : refused && (!env || env.live) ? (
				<button
					type="button"
					className="btn btn-outline btn-sm"
					disabled={busy}
					onClick={() => void askDeveloper()}
				>
					{busy ? "Asking…" : "Ask a developer to publish"}
				</button>
			) : (
				<button
					type="button"
					className="btn btn-outline btn-sm"
					disabled={busy}
					onClick={() => void publish()}
				>
					<Icon name="rocket" size={14} /> {busy ? "Publishing…" : "Publish"}
				</button>
			)}
			{error && <p className={signIn ? "small" : "error small"}>{error}</p>}
			{signIn && <AemAccounts />}
		</>
	);
}

/** Clears the CDN's copy of the page, when a published change doesn't show yet. */
function Clear(props: { project: Project; env: Environment | undefined; path: string }) {
	const onComputer = useOnComputer();
	const [busy, setBusy] = useState(false);
	const [said, setSaid] = useState<{ text: string; ok: boolean } | null>(null);
	if (!onComputer) return null;
	const clear = async () => {
		setBusy(true);
		setSaid(null);
		try {
			const pages = await clearCache(props.project, props.env, [props.path]);
			if (!pages) return;
			const domain = !props.env || props.env.live ? props.project.rumDomain : undefined;
			const { status, detail, fix } = outcome(pages[0], "hard", domain ?? null);
			setSaid({ text: fix ? `${detail} ${fix}` : detail, ok: status === "pass" });
		} catch (e) {
			setSaid({ text: (e as Error).message, ok: false });
		} finally {
			setBusy(false);
		}
	};
	return (
		<>
			<button
				type="button"
				className="btn btn-outline btn-sm"
				disabled={busy}
				onClick={() => void clear()}
			>
				<Icon name="redo" size={14} /> {busy ? "Clearing…" : "Clear cache"}
			</button>
			{said && <p className={`small ${said.ok ? "good" : "error"}`}>{said.text}</p>}
		</>
	);
}
