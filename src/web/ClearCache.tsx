import { useEffect, useState } from "react";
import { api, type CacheClear, type ClearedPage, type Environment, type Project } from "./api.js";
import { confirmAction } from "./Confirm.js";
import { useEnvironment } from "./environments.js";
import { Icon } from "./Icon.js";
import { useOnComputer } from "./Pairing.js";
import { MARK, TONE } from "./Performance.js";

/** Enough for a menu or a campaign. The whole site isn't cleared from here. */
const MOST = 20;

/** The addresses Adobe gives every site, next to its own domain. */
const ADOBE_HOSTS = /\.aem\.(page|live)$/;

const bare = (host: string) => host.toLowerCase().replace(/^www\./, "");

/** With no domain set there is nothing to compare a link with, so every link counts as the site's. */
function isOwnHost(host: string, domain: string | undefined): boolean {
	return !domain || ADOBE_HOSTS.test(host.toLowerCase()) || bare(host) === bare(domain);
}

/**
 * The pages as pasted: one a line, as a link from the browser or a path.
 * Query strings and anchors don't name a cached page, so they are dropped.
 * Links to another site are left out and handed back to be pointed out.
 */
export function pathsIn(text: string, domain?: string): { paths: string[]; foreign: string[] } {
	const paths = new Set<string>();
	const foreign = new Set<string>();
	for (const line of text.split(/\s+/).filter(Boolean)) {
		const link = /^https?:\/\/([^/?#]+)(.*)$/i.exec(line);
		if (link && !isOwnHost(link[1], domain)) {
			foreign.add(link[1].toLowerCase());
			continue;
		}
		const path = (link ? link[2] : line).replace(/[?#].*$/, "");
		paths.add(path.startsWith("/") ? path : `/${path}`);
	}
	return { paths: [...paths], foreign: [...foreign] };
}

/** The three ways, from the gentlest to the one that can hurt a live site. */
const WAYS: Array<{
	how: CacheClear;
	label: string;
	risk: string;
	level: 1 | 2 | 3;
	says: string;
}> = [
	{
		how: "soft",
		label: "Soft",
		risk: "Gentle",
		level: 1,
		says: "Visitors get the old copy until the new one is there.",
	},
	{
		how: "hard",
		label: "Hard",
		risk: "Firm",
		level: 2,
		says: "The old copy goes at once. The next visit waits for the site.",
	},
	{
		how: "all",
		label: "Whole site",
		risk: "Dangerous",
		level: 3,
		says: "Every page, image and script on the domain, at once.",
	},
];

/** How a page ended, in two words, next to its path. */
const OUTCOME = { pass: "New version", warn: "Still older", fail: "Refused" } as const;

const pagesText = (n: number) => (n === 1 ? "1 page" : `${n} pages`);

/** Asks first where visitors are, then clears. Null when the answer was no. */
export async function clearCache(
	project: Project,
	env: Environment | undefined,
	paths: string[],
	how: CacheClear = "hard",
): Promise<ClearedPage[] | null> {
	if (how === "all") {
		const sure = await confirmAction({
			title: "Clear the cache of the whole site?",
			detail:
				"All traffic goes to the site until the cache fills again. Adobe warns that this can take a busy site down.",
			action: "Clear everything",
			icon: "globe",
			typed: project.rumDomain,
		});
		if (!sure) return null;
	} else if (!env || env.live) {
		const sure = await confirmAction({
			title: `Clear the cache of ${pagesText(paths.length)}?`,
			item: paths.length === 1 ? paths[0] : undefined,
			detail: "The next visit loads from the site again. The content doesn't change.",
			action: "Clear cache",
			icon: "redo",
		});
		if (!sure) return null;
	}
	return (await api.clearCache(project.id, how, paths, env?.name)).pages;
}

/** The risk of a way as one, two or three bars, so it reads before the text does. */
function Risk(props: { level: number }) {
	return (
		<span className="cache-risk" aria-hidden="true">
			{[1, 2, 3].map((n) => (
				<i key={n} className={n <= props.level ? "on" : ""} />
			))}
		</span>
	);
}

function Ways(props: {
	how: CacheClear;
	hasKey: boolean | null;
	onPick: (how: CacheClear) => void;
	onKey?: () => void;
}) {
	return (
		<>
			<fieldset className="cache-ways">
				<legend className="sr-only">How to clear it</legend>
				{WAYS.map((w) => {
					const locked = w.how !== "hard" && !props.hasKey;
					return (
						<label key={w.how} className={`cache-way cache-way-${w.how}`}>
							<input
								type="radio"
								name="cache-way"
								className="sr-only"
								checked={props.how === w.how}
								disabled={locked}
								aria-describedby={locked ? "cache-key" : undefined}
								onChange={() => props.onPick(w.how)}
							/>
							<span className="cache-way-top">
								<Risk level={w.level} />
								<span className="cache-way-risk">{w.risk}</span>
								{locked && props.hasKey === false && <span className="pill">Needs the key</span>}
							</span>
							<strong>{w.label}</strong>
							<span className="muted small">{w.says}</span>
						</label>
					);
				})}
			</fieldset>
			{props.hasKey === false && (
				<p id="cache-key" className="cache-key small">
					<span>Soft and Whole site need the purge key of Adobe's CDN. Hard works without it.</span>
					{props.onKey && (
						<button type="button" className="btn btn-outline btn-sm" onClick={props.onKey}>
							Add the key
						</button>
					)}
				</p>
			)}
		</>
	);
}

/** What will be cleared, as it is typed: the pages, and the links that are left out. */
function Preview(props: { paths: string[]; foreign: string[]; domain?: string }) {
	const { paths, foreign } = props;
	if (!paths.length && !foreign.length) return null;
	return (
		<div className="cache-preview" aria-live="polite">
			{paths.length > 0 && (
				<>
					<p className="muted small">
						{paths.length === 1 ? "This page" : `These ${paths.length} pages`}
						{props.domain ? ` on ${props.domain}` : ""} will be cleared
					</p>
					<ul className="cache-chips">
						{paths.map((path) => (
							<li key={path} className="mono">
								{path}
							</li>
						))}
					</ul>
				</>
			)}
			{foreign.length > 0 && (
				<p className="cache-foreign small">
					<span className="ni" aria-hidden="true">
						{MARK.warn}
					</span>
					<span>
						Left out, {foreign.length === 1 ? "it is another site" : "these are other sites"}:{" "}
						<span className="mono">{foreign.join(", ")}</span>
					</span>
				</p>
			)}
		</div>
	);
}

function summary(pages: ClearedPage[]): string {
	const fresh = pages.filter((p) => p.status === "pass").length;
	if (pages.length === 1) return `${OUTCOME[pages[0].status]}: ${pages[0].path}`;
	if (fresh === pages.length) return `All ${pages.length} pages serve the new version.`;
	return `${fresh} of ${pages.length} pages serve the new version.`;
}

/** How it went: one line for all of it, then every page with what to do about it. */
function Result(props: { pages: ClearedPage[] }) {
	const { pages } = props;
	const worst = pages.some((p) => p.status === "fail")
		? "fail"
		: pages.some((p) => p.status === "warn")
			? "warn"
			: "pass";
	return (
		<div className="cache-result" role="status">
			<p className={`cache-summary cache-summary-${worst}`}>
				<span className={TONE[worst]} aria-hidden="true">
					{MARK[worst]}
				</span>
				<strong>{summary(pages)}</strong>
				{(["warn", "fail"] as const).map((status) => {
					const n = pages.filter((p) => p.status === status).length;
					return (
						n > 0 &&
						pages.length > 1 && (
							<span key={status} className={`perf-chip perf-chip-${TONE[status]}`}>
								{n} {OUTCOME[status].toLowerCase()}
							</span>
						)
					);
				})}
			</p>
			{pages.length > 1 && (
				<ul className="cache-pages">
					{pages.map((p) => (
						<li key={p.path}>
							<span className="mono">{p.path}</span>
							<span className={`perf-chip perf-chip-${TONE[p.status]}`}>{OUTCOME[p.status]}</span>
							{p.status !== "pass" && <Trouble page={p} />}
						</li>
					))}
				</ul>
			)}
			{pages.length === 1 && <Trouble page={pages[0]} always />}
		</div>
	);
}

/** What the CDN said about a page, and the way out when there is one. */
function Trouble(props: { page: ClearedPage; always?: boolean }) {
	const { detail, fix } = props.page;
	return (
		<span className={`cache-trouble small${props.always ? " cache-trouble-only" : ""}`}>
			<span className="ck-text">{detail}</span>
			{fix && <span className="muted">{fix}</span>}
		</span>
	);
}

/** The CDN screen's Clear the cache: for a published change visitors don't see yet. */
export function ClearCache(props: { project: Project; onKey?: () => void }) {
	const { project } = props;
	const domain = project.rumDomain;
	const env = useEnvironment(project);
	const onComputer = useOnComputer();
	const [text, setText] = useState("");
	const [pages, setPages] = useState<ClearedPage[] | null>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [how, setHow] = useState<CacheClear>("hard");
	/** Adobe's CDN takes the other two only with its purge key. Null until it is known. */
	const [hasKey, setHasKey] = useState<boolean | null>(null);
	useEffect(() => {
		api.purgeKey(project.id).then(
			(k) => {
				const has = k.saved || k.env;
				setHasKey(has);
				if (has) setHow("soft");
			},
			() => setHasKey(false),
		);
	}, [project.id]);
	const whole = how === "all";
	const { paths, foreign } = whole ? { paths: [], foreign: [] } : pathsIn(text, domain);
	const tooMany = paths.length > MOST;
	const clear = async () => {
		setBusy(true);
		setError("");
		try {
			const cleared = await clearCache(project, env, paths, how);
			if (cleared) setPages(cleared);
		} catch (e) {
			setError((e as Error).message);
		} finally {
			setBusy(false);
		}
	};
	const site = domain ?? "www.example.com";
	return (
		<section className="perf-section cache">
			<h3>
				Clear the cache{" "}
				<span className="muted small">
					{env ? `${env.name}, for` : "For"} a published change that doesn't show yet
				</span>
			</h3>
			{onComputer ? (
				<div className="cache-form">
					<Ways
						how={how}
						hasKey={hasKey}
						onKey={props.onKey}
						onPick={(picked) => {
							setHow(picked);
							setPages(null);
						}}
					/>
					{whole ? (
						<div className="cache-whole">
							<Icon name="globe" size={18} />
							<p>
								<strong>Everything on {domain ?? "the site"}</strong>
								<span className="small">
									All traffic goes to the site until the cache fills again. It asks you to type the
									domain first.
								</span>
							</p>
							<button
								type="button"
								className="btn btn-bad"
								disabled={busy}
								onClick={() => void clear()}
							>
								{busy ? "Clearing…" : "Clear the whole site"}
							</button>
						</div>
					) : (
						<>
							<div className="cache-pages-head">
								<label htmlFor="cache-links">Pages</label>
								<span className={tooMany ? "error small" : "muted small"}>
									{tooMany
										? `${paths.length} pages, up to ${MOST} at a time`
										: "Paste the links from the browser, one a line"}
								</span>
							</div>
							<textarea
								id="cache-links"
								className="mono"
								rows={Math.max(3, Math.min(8, text.split("\n").length))}
								placeholder={`https://${site}/products/espresso\nhttps://${site}/products/filter`}
								spellCheck={false}
								aria-invalid={tooMany}
								value={text}
								onChange={(e) => setText(e.target.value)}
							/>
							<Preview paths={paths} foreign={foreign} domain={domain} />
							<div className="cache-actions">
								<button
									type="button"
									className="btn btn-outline"
									disabled={busy || !paths.length || tooMany}
									onClick={() => void clear()}
								>
									<Icon name="redo" size={15} />
									{busy
										? "Clearing…"
										: paths.length > 1 && !tooMany
											? `Clear ${paths.length} pages`
											: "Clear cache"}
								</button>
							</div>
						</>
					)}
				</div>
			) : (
				<p className="muted small">It is done on the studio's computer.</p>
			)}
			{pages && <Result pages={pages} />}
			{error && <p className="error small cache-error">{error}</p>}
		</section>
	);
}
