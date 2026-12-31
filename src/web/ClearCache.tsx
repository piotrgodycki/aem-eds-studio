import { useEffect, useState } from "react";
import {
	api,
	type CacheClear,
	type CacheSite,
	type ClearedPage,
	type Environment,
	type Project,
} from "./api.js";
import { confirmAction } from "./Confirm.js";
import { lockedBecause, type Outcome, outcome, type Pasted, pathsIn, summary } from "./cache.js";
import { useEnvironment } from "./environments.js";
import { Icon } from "./Icon.js";
import { useOnComputer } from "./Pairing.js";
import { MARK, TONE } from "./Performance.js";

/** Enough for a menu or a campaign. The server takes no more either. */
const MOST = 20;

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
	const { pages } = await api.clearCache(project.id, {
		how,
		environment: env?.name,
		...(how === "all" ? { domain: project.rumDomain } : { paths }),
	});
	return pages;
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
	/** Why the ways of Adobe's CDN can't be picked. Null when they can. */
	locked: ReturnType<typeof lockedBecause>;
	busy: boolean;
	/** It isn't known yet which ways work. */
	reading: boolean;
	onPick: (how: CacheClear) => void;
	onKey?: () => void;
}) {
	const { reading, locked: why } = props;
	return (
		<>
			<fieldset className="cache-ways" disabled={props.busy}>
				<legend className="sr-only">How to clear it</legend>
				{WAYS.map((w) => {
					const locked = w.how !== "hard" && (reading || !!why);
					return (
						<label key={w.how} className={`cache-way cache-way-${w.how}`}>
							<input
								type="radio"
								name="cache-way"
								className="sr-only"
								checked={props.how === w.how}
								disabled={locked}
								aria-describedby={locked && why ? "cache-key" : undefined}
								onChange={() => props.onPick(w.how)}
							/>
							<span className="cache-way-top">
								<Risk level={w.level} />
								<span className="cache-way-risk">{w.risk}</span>
								{locked && why && <span className="pill">{why.pill}</span>}
							</span>
							<strong>{w.label}</strong>
							<span className="muted small">{w.says}</span>
						</label>
					);
				})}
			</fieldset>
			{why && (
				<p id="cache-key" className="cache-key small">
					<span>{why.text}</span>
					{why.inSettings && props.onKey && (
						<button type="button" className="btn btn-outline btn-sm" onClick={props.onKey}>
							Open settings
						</button>
					)}
				</p>
			)}
		</>
	);
}

function LeftOut(props: { why: string; what: string[] }) {
	return (
		<p className="cache-foreign small">
			<span className="ni" aria-hidden="true">
				{MARK.warn}
			</span>
			<span>
				Left out, {props.why}: <span className="mono">{props.what.join(", ")}</span>
			</span>
		</p>
	);
}

/** What will be cleared, as it is typed: the pages, and the links that are left out. */
function Preview(props: { pasted: Pasted; domain: string | null }) {
	const { paths, foreign, wrong } = props.pasted;
	if (!paths.length && !foreign.length && !wrong.length) return null;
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
				<LeftOut
					why={foreign.length === 1 ? "it is another site" : "these are other sites"}
					what={foreign}
				/>
			)}
			{wrong.length > 0 && (
				<LeftOut why={wrong.length === 1 ? "it isn't a page" : "these aren't pages"} what={wrong} />
			)}
		</div>
	);
}

/** How it went: one line for all of it, then every page with what to do about it. */
function Result(props: { cleared: Cleared }) {
	const { how, domain } = props.cleared;
	const pages = props.cleared.pages.map((page) => ({
		path: page.path,
		outcome: outcome(page, how, domain),
	}));
	const labels = [...new Set(pages.map((p) => p.outcome.label))];
	const worst = (["fail", "warn"] as const).find((s) => pages.some((p) => p.outcome.status === s));
	const status = worst ?? "pass";
	return (
		<div className="cache-result" role="status">
			<p className={`cache-summary cache-summary-${status}`}>
				<span className={TONE[status]} aria-hidden="true">
					{MARK[status]}
				</span>
				<strong>{summary(pages, how)}</strong>
				{worst &&
					pages.length > 1 &&
					labels.map((label) => {
						const some = pages.filter((p) => p.outcome.label === label);
						return (
							some[0].outcome.status !== "pass" && (
								<span key={label} className={`perf-chip perf-chip-${TONE[some[0].outcome.status]}`}>
									{some.length} {label.toLowerCase()}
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
							<span className={`perf-chip perf-chip-${TONE[p.outcome.status]}`}>
								{p.outcome.label}
							</span>
							{p.outcome.status !== "pass" && <Trouble outcome={p.outcome} />}
						</li>
					))}
				</ul>
			)}
			{pages.length === 1 && <Trouble outcome={pages[0].outcome} always />}
		</div>
	);
}

/** What the CDN said about a page, and the way out when there is one. */
function Trouble(props: { outcome: Outcome; always?: boolean }) {
	const { detail, fix } = props.outcome;
	return (
		<span className={`cache-trouble small${props.always ? " cache-trouble-only" : ""}`}>
			<span className="ck-text">{detail}</span>
			{fix && <span className="muted">{fix}</span>}
		</span>
	);
}

const NO_SITE: CacheSite = { site: null, domain: null, hasKey: false };

interface Cleared {
	pages: ClearedPage[];
	how: CacheClear;
	domain: string | null;
}

/** The site in this environment, read again when Project settings closes, where the key is saved. */
function useCacheSite(project: Project, env: Environment | undefined, settingsClosed: number) {
	const [site, setSite] = useState<CacheSite | null>(null);
	const [error, setError] = useState("");
	const name = env?.name;
	const { id, rumDomain } = project;
	const onComputer = useOnComputer();
	// biome-ignore lint/correctness/useExhaustiveDependencies: the settings may have changed the domain or the key.
	useEffect(() => {
		if (!onComputer) return;
		let old = false;
		setSite(null);
		setError("");
		api.cacheSite(id, name).then(
			(read) => !old && setSite(read),
			(e: Error) => !old && setError(e.message),
		);
		return () => {
			old = true;
		};
	}, [id, name, rumDomain, settingsClosed, onComputer]);
	return { site, error };
}

interface Props {
	project: Project;
	/** Changes when Project settings closes. */
	settingsClosed: number;
	onKey?: () => void;
}

/** The CDN screen's Clear the cache: for a published change visitors don't see yet. */
export function ClearCache(props: Props) {
	const env = useEnvironment(props.project);
	// A new environment starts afresh: another one's result, or its Whole site, must not stay picked.
	return <ClearIn key={env?.name} {...props} env={env} />;
}

function ClearIn(props: Props & { env: Environment | undefined }) {
	const { project, env } = props;
	const onComputer = useOnComputer();
	const { site, error: siteError } = useCacheSite(project, env, props.settingsClosed);
	const [text, setText] = useState("");
	const [cleared, setCleared] = useState<Cleared | null>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	/** The way the person picked. Until then it is the gentlest one that works. */
	const [picked, setPicked] = useState<CacheClear | null>(null);
	const locked = site && lockedBecause(site, !!env && !env.live);
	const how = !site || locked ? "hard" : (picked ?? "soft");
	const domain = site?.domain ?? null;
	const whole = how === "all";
	const pasted = pathsIn(site && !whole ? text : "", site ?? NO_SITE);
	const { paths } = pasted;
	const tooMany = paths.length > MOST;
	const clear = async () => {
		setBusy(true);
		setError("");
		setCleared(null);
		try {
			const pages = await clearCache(project, env, paths, how);
			if (pages) setCleared({ pages, how, domain });
		} catch (e) {
			setError((e as Error).message);
		} finally {
			setBusy(false);
		}
	};
	const example = domain ?? "www.example.com";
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
						locked={locked}
						reading={!site}
						busy={busy}
						onKey={props.onKey}
						onPick={(way) => {
							setPicked(way);
							setCleared(null);
							setError("");
						}}
					/>
					{whole ? (
						<div className="cache-whole">
							<Icon name="globe" size={18} />
							<p>
								<strong>Everything on {domain}</strong>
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
								placeholder={`https://${example}/products/espresso\nhttps://${example}/products/filter`}
								spellCheck={false}
								aria-invalid={tooMany}
								value={text}
								onChange={(e) => setText(e.target.value)}
							/>
							<Preview pasted={pasted} domain={domain} />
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
			{cleared && <Result cleared={cleared} />}
			{(error || siteError) && <p className="error small cache-error">{error || siteError}</p>}
		</section>
	);
}
