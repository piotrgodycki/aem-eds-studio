import { useEffect, useState } from "react";
import { api, type CacheClear, type ClearedPage, type Environment, type Project } from "./api.js";
import { confirmAction } from "./Confirm.js";
import { useEnvironment } from "./environments.js";
import { Icon } from "./Icon.js";
import { useOnComputer } from "./Pairing.js";
import { MARK, TONE } from "./Performance.js";

/** Enough for a menu or a campaign. The whole site isn't cleared from here. */
const MOST = 20;

/** The pages as typed: one a line, as a path or the page's whole address. */
export function pathsIn(text: string): string[] {
	const paths = text
		.split(/\s+/)
		.filter(Boolean)
		.map((line) => line.replace(/^https?:\/\/[^/]+/, "") || "/")
		.map((path) => (path.startsWith("/") ? path : `/${path}`));
	return [...new Set(paths)];
}

const WAYS: Array<{ how: CacheClear; label: string; says: string }> = [
	{
		how: "soft",
		label: "Soft",
		says: "Visitors get the old copy until the new one is there. The gentlest on the site.",
	},
	{
		how: "hard",
		label: "Hard",
		says: "The old copy goes at once. The next visit waits for the site.",
	},
	{
		how: "all",
		label: "Whole site",
		says: "Every page, image and script on the domain. The site is slower until the cache fills again.",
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
	return (await api.clearCache(project.id, how, paths, env?.name)).pages;
}

/** The CDN screen's Clear the cache: for a published change visitors don't see yet. */
export function ClearCache(props: { project: Project; onKey?: () => void }) {
	const { project } = props;
	const env = useEnvironment(project);
	const onComputer = useOnComputer();
	const [text, setText] = useState("");
	const [pages, setPages] = useState<ClearedPage[] | null>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [how, setHow] = useState<CacheClear>("hard");
	/** Adobe's CDN takes the other two only with its purge key. */
	const [hasKey, setHasKey] = useState(false);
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
	const paths = whole ? [] : pathsIn(text);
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
	return (
		<section className="perf-section">
			<h3>
				Clear the cache{" "}
				<span className="muted small">
					{env ? `${env.name}, for` : "For"} a published change that doesn't show yet
				</span>
			</h3>
			{onComputer ? (
				<div className="cache-form">
					<fieldset className="seg">
						<legend className="sr-only">How to clear it</legend>
						{WAYS.map((w) => (
							<button
								key={w.how}
								type="button"
								className={how === w.how ? "on" : ""}
								aria-pressed={how === w.how}
								disabled={w.how !== "hard" && !hasKey}
								onClick={() => {
									setHow(w.how);
									setPages(null);
								}}
							>
								{w.label}
							</button>
						))}
					</fieldset>
					<p className="muted small">{WAYS.find((w) => w.how === how)?.says}</p>
					{!hasKey && (
						<p className="muted small">
							Soft and Whole site need the purge key of Adobe's CDN.{" "}
							{props.onKey && (
								<button type="button" className="link-btn" onClick={props.onKey}>
									Add the key
								</button>
							)}
						</p>
					)}
					{!whole && (
						<textarea
							aria-label="Pages to clear, one a line"
							className="mono"
							rows={Math.max(2, Math.min(6, text.split("\n").length))}
							placeholder={"/products/espresso\n/products/filter"}
							value={text}
							onChange={(e) => setText(e.target.value)}
						/>
					)}
					<div className="cache-actions">
						<span className={paths.length > MOST ? "error small" : "muted small"}>
							{paths.length > MOST
								? `Up to ${MOST} pages at a time.`
								: whole
									? project.rumDomain
									: "One page a line, a path or its full address."}
						</span>
						<button
							type="button"
							className="btn btn-outline btn-sm"
							disabled={busy || (!whole && !paths.length) || paths.length > MOST}
							onClick={() => void clear()}
						>
							<Icon name="redo" size={14} />{" "}
							{busy ? "Clearing…" : whole ? "Clear the whole site" : "Clear cache"}
						</button>
					</div>
				</div>
			) : (
				<p className="muted small">It is done on the studio's computer.</p>
			)}
			{pages && (
				<ul className="cdn-checks cache-result">
					{pages.map((p) => (
						<li key={p.path}>
							<span className={TONE[p.status]} aria-hidden="true">
								{MARK[p.status]}
							</span>
							<span>
								<span className="mono">{p.path}</span>{" "}
								<span className="muted small">{p.detail}</span>
								{p.fix && <span className="muted small cdn-fix">{p.fix}</span>}
							</span>
						</li>
					))}
				</ul>
			)}
			{error && <p className="error small">{error}</p>}
		</section>
	);
}
