import { useCallback, useEffect, useState } from "react";
import {
	api,
	type CdnCheck,
	type Inventory,
	type Project,
	type RumResult,
	type RumSite,
} from "./api.js";
import { Icon } from "./Icon.js";
import { useOnComputer } from "./Pairing.js";
import {
	explorerLink,
	type Finding,
	FULL_NAME,
	findings,
	LIMITS,
	METRICS,
	type Metric,
	PHASES,
	type Phases,
	rating,
	SHOW,
	type Step,
	stepLink,
	TONE_LABEL,
	verdict,
} from "./vitals.js";

/**
 * The Performance tab: Core Web Vitals from the site's RUM data (eds rum), what to
 * fix first, what runs in each loading phase (eds inspect) and the pages to look at.
 */
export function Performance(props: { project: Project; onSaved: (p: Project) => void }) {
	const id = props.project.id;
	const [device, setDevice] = useState<"mobile" | "desktop">("mobile");
	const [days, setDays] = useState(7);
	const [rum, setRum] = useState<RumResult | null>(null);
	const [rumError, setRumError] = useState("");
	const [busy, setBusy] = useState(false);
	const [keyState, setKeyState] = useState<{
		saved: boolean;
		env: boolean;
		canSave: boolean;
	} | null>(null);
	const [inv, setInv] = useState<Inventory | null>(null);
	const onComputer = useOnComputer();
	const ready = !!props.project.rumDomain && !!(keyState?.saved || keyState?.env);
	const fixes = findings({
		rum: ready ? rum : null,
		phases: inv?.phases,
		projectId: id,
		site: props.project.rumDomain,
		codeLinks: onComputer,
	});
	const [showSetup, setShowSetup] = useState(false);

	useEffect(() => {
		api.rumKey(id).then(setKeyState, () => setKeyState(null));
		api.inventory(id).then(setInv, () => setInv(null));
	}, [id]);
	const read = useCallback(async () => {
		setBusy(true);
		setRumError("");
		try {
			setRum(await api.rum(id, days, device));
		} catch (e) {
			setRumError((e as Error).message);
		} finally {
			setBusy(false);
		}
	}, [id, days, device]);
	useEffect(() => {
		if (ready) void read();
	}, [ready, read]);

	return (
		<div className="perf">
			<div className="perf-bar">
				<span className="muted small">
					{props.project.rumDomain
						? `Real visits to ${props.project.rumDomain}, 75th percentile`
						: "Real visits, from the site's RUM data"}
				</span>
				{props.project.rumDomain && (
					<a
						className="btn btn-ghost btn-sm"
						href={explorerLink(props.project.rumDomain)}
						target="_blank"
						rel="noreferrer"
						title="The same data on Adobe's own dashboard. It asks for the domain key."
					>
						<Icon name="external" size={14} /> RUM Explorer
					</a>
				)}
				<fieldset className="seg push-right">
					<legend className="sr-only">Device</legend>
					{(["mobile", "desktop"] as const).map((d) => (
						<button
							key={d}
							type="button"
							className={device === d ? "on" : ""}
							aria-pressed={device === d}
							onClick={() => setDevice(d)}
						>
							<Icon name={d === "mobile" ? "phone" : "desktop"} size={14} />
							{d === "mobile" ? "Mobile" : "Desktop"}
						</button>
					))}
				</fieldset>
				<fieldset className="seg">
					<legend className="sr-only">Period</legend>
					{[7, 30].map((n) => (
						<button
							key={n}
							type="button"
							className={days === n ? "on" : ""}
							aria-pressed={days === n}
							onClick={() => setDays(n)}
						>
							{n} days
						</button>
					))}
				</fieldset>
				{ready && (
					<button
						type="button"
						className="icon-btn"
						aria-expanded={showSetup}
						title="The RUM domain and key"
						onClick={() => setShowSetup(!showSetup)}
					>
						<Icon name="settings" size={16} label="RUM settings" />
					</button>
				)}
			</div>
			{(!ready || showSetup) && keyState && (
				<RumSetup
					project={props.project}
					keyState={keyState}
					onKey={setKeyState}
					onSaved={props.onSaved}
				/>
			)}
			{ready && busy && !rum && <p className="muted">Reading the RUM data…</p>}
			{rumError && <p className="error small">{rumError}</p>}
			{ready && rum && (
				<div className={`perf-data${busy ? " perf-busy" : ""}`}>
					<Verdict rum={rum} />
				</div>
			)}
			{(fixes.length > 0 || (ready && rum)) && <FixList fixes={fixes} />}
			<section className="perf-section">
				<h3>
					What runs when{" "}
					<span className="muted small">
						{onComputer
							? "Pick a function to open it in Code."
							: "read from scripts/scripts.js and scripts/delayed.js"}
					</span>
				</h3>
				{!inv && <p className="muted small">Reading the project…</p>}
				{inv && !inv.phases && (
					<p className="muted small">
						No loadEager, loadLazy or loadDelayed in scripts/scripts.js.
					</p>
				)}
				{inv?.phases && <PhaseColumns projectId={id} phases={inv.phases} link={onComputer} />}
			</section>
			{ready && rum && rum.pages.length > 0 && <Pages rum={rum} domain={props.project.rumDomain} />}
			{props.project.rumDomain && <GoLiveCheck projectId={id} domain={props.project.rumDomain} />}
		</div>
	);
}

/** The site's verdict, and each vital on a scale against its two thresholds. */
function Verdict(props: { rum: RumResult }) {
	const { rum } = props;
	const { tone, title } = verdict(rum);
	return (
		<div className="perf-hero">
			<div className="perf-say">
				<span className={`perf-chip perf-chip-${tone}`}>{TONE_LABEL[tone]}</span>
				<strong>{title}</strong>
				<span className="muted small">
					{compact(rum.pageViews)} page views on {rum.device} in the last {rum.days} days
				</span>
			</div>
			<div className="perf-gauges">
				{METRICS.map((m) => (
					<div key={m} className="perf-gauge" title={FULL_NAME[m]}>
						<span className="perf-label">{m.toUpperCase()}</span>
						<strong className={rating(m, rum[m].p75)}>{SHOW[m](rum[m].p75)}</strong>
						<Scale metric={m} value={rum[m].p75} />
						<span className="muted small">{Math.round(rum[m].good * 100)}% of visits good</span>
					</div>
				))}
			</div>
		</div>
	);
}

/** How far past the poor threshold the scale goes, so a poor value still has room. */
const SCALE_END = 1.5;

/** Where the 75th percentile sits against the good and poor thresholds. */
function Scale(props: { metric: Metric; value: number | null }) {
	const [good, poor] = LIMITS[props.metric];
	const share = (v: number) => `${Math.min(v / (poor * SCALE_END), 1) * 100}%`;
	return (
		<div className="perf-scale" aria-hidden="true">
			<div className="perf-scale-bar">
				<i className="good-bg" style={{ width: share(good) }} />
				<i className="ni-bg" style={{ width: share(poor - good) }} />
				<i className="poor-bg" />
				{props.value !== null && <b style={{ left: share(props.value) }} />}
			</div>
			<div className="perf-scale-ticks mono">
				<span style={{ left: share(good) }}>{SHOW[props.metric](good)}</span>
				<span style={{ left: share(poor) }}>{SHOW[props.metric](poor)}</span>
			</div>
		</div>
	);
}

function FixList(props: { fixes: Finding[] }) {
	return (
		<section className="perf-section">
			<h3>
				What to fix <span className="muted small">The biggest win first.</span>
			</h3>
			{props.fixes.length === 0 && <p className="muted small">Nothing to fix.</p>}
			<ol className="perf-fixes">
				{props.fixes.map((f, i) => (
					<li key={f.title}>
						<span className={`perf-num ${f.tone}`}>{i + 1}</span>
						<div>
							<strong className={f.code ? "mono" : ""}>{f.title}</strong>
							<span className="muted small">{f.detail}</span>
						</div>
						{f.action && (
							<a
								className="btn btn-outline btn-sm"
								href={f.action.href}
								{...(f.action.external ? { target: "_blank", rel: "noreferrer" } : {})}
							>
								<Icon name={f.action.external ? "external" : "code"} size={14} /> {f.action.label}
							</a>
						)}
					</li>
				))}
			</ol>
		</section>
	);
}

/** The three loading phases side by side. A function with a known place opens there in Code. */
function PhaseColumns(props: { projectId: string; phases: Phases; link: boolean }) {
	return (
		<div className="perf-phases">
			{PHASES.map(([key, title, when], i) => {
				const steps = props.phases[key] ?? [];
				const warn = steps.find((s) => s.warn)?.warn;
				return (
					<div key={key} className="perf-phase">
						<h4>
							{i + 1}. {title}
						</h4>
						<span className="muted small">{when}</span>
						<ul>
							{steps.map((s) => (
								<li key={s.name}>
									<PhaseStep
										step={s}
										link={props.link ? stepLink(props.projectId, s) : undefined}
									/>
								</li>
							))}
						</ul>
						{warn && <p className="warn-text small">{warn}</p>}
					</div>
				);
			})}
		</div>
	);
}

function PhaseStep(props: { step: Step; link?: string }) {
	const { step, link } = props;
	const body = (
		<>
			<span className="mono perf-fn-name">
				{step.warn ? "⚠ " : ""}
				{step.name}
			</span>
			<span className="muted mono perf-fn-file">{step.file}</span>
		</>
	);
	const cls = `perf-fn${step.warn ? " perf-fn-warn" : ""}`;
	if (!link) return <span className={cls}>{body}</span>;
	return (
		<a className={cls} href={link} title={`Open ${step.name} in Code, ${step.path}:${step.line}`}>
			{body}
		</a>
	);
}

/** The pages with the worst vitals, each opening on the live site. */
function Pages(props: { rum: RumResult; domain?: string }) {
	const most = Math.max(...props.rum.pages.map((p) => p.views), 1);
	return (
		<section className="perf-section">
			<h3>
				Pages to look at <span className="muted small">The worst first.</span>
			</h3>
			<table className="perf-table">
				<thead>
					<tr>
						<th>Page</th>
						<th>LCP</th>
						<th>INP</th>
						<th>CLS</th>
						<th className="perf-wide">Views</th>
					</tr>
				</thead>
				<tbody>
					{props.rum.pages.map((p) => (
						<tr key={p.path}>
							<td className="mono">
								{props.domain ? (
									<a href={`https://${props.domain}${p.path}`} target="_blank" rel="noreferrer">
										{p.path}
									</a>
								) : (
									p.path
								)}
							</td>
							{METRICS.map((m) => (
								<td key={m}>
									<span className={`perf-chip perf-chip-${rating(m, p[m])}`}>{SHOW[m](p[m])}</span>
								</td>
							))}
							<td className="perf-wide">
								<span className="perf-views">
									{compact(p.views)}
									<i style={{ width: `${(p.views / most) * 100}%` }} />
								</span>
							</td>
						</tr>
					))}
				</tbody>
			</table>
		</section>
	);
}

function compact(n: number): string {
	return n >= 10_000 ? `${(n / 1000).toFixed(1)}k` : String(Math.round(n));
}

const OTHER = "other";

/** The site's domain and its RUM domain key (kept in the keychain), before there is data. */
function RumSetup(props: {
	project: Project;
	keyState: { saved: boolean; env: boolean; canSave: boolean };
	onKey: (s: { saved: boolean; env: boolean; canSave: boolean }) => void;
	onSaved: (p: Project) => void;
}) {
	const onComputer = useOnComputer();
	const [domain, setDomain] = useState(props.project.rumDomain ?? "");
	const [key, setKey] = useState("");
	const [error, setError] = useState("");
	const [saved, setSaved] = useState(false);
	const [sites, setSites] = useState<RumSite[]>([]);
	/** The domain is typed, not picked: it isn't one the project is known by. */
	const [typed, setTyped] = useState(false);
	const savedDomain = props.project.rumDomain ?? "";
	useEffect(() => {
		api.rumSites(props.project.id).then(
			(found) => {
				setSites(found);
				setTyped(!!savedDomain && !found.some((site) => site.host === savedDomain));
			},
			() => setSites([]),
		);
	}, [props.project.id, savedDomain]);
	if (!onComputer)
		return <p className="muted small">The RUM domain and key are set on the studio's computer.</p>;
	return (
		<form
			className="perf-setup"
			onSubmit={async (e) => {
				e.preventDefault();
				setError("");
				setSaved(false);
				try {
					if (domain !== (props.project.rumDomain ?? ""))
						props.onSaved(await api.setRumDomain(props.project.id, domain));
					if (key) {
						props.onKey(await api.saveRumKey(props.project.id, key));
						setKey("");
					}
					setSaved(true);
				} catch (err) {
					setError((err as Error).message);
				}
			}}
		>
			<strong>Connect the site's speed data</strong>
			<p className="small muted">
				LCP, INP, CLS and the slowest pages come from RUM, Adobe's measurements of real visits. Pick
				the site and enter the RUM domain key Adobe issued for its domain. The key stays in this
				computer's keychain.{" "}
				<a href={explorerLink(domain)} target="_blank" rel="noreferrer">
					Open Adobe's RUM Explorer
				</a>
			</p>
			<div className="row perf-setup-fields">
				{sites.length > 0 && (
					<label>
						<span className="small muted">Site</span>
						<select
							className="mono"
							value={typed ? OTHER : domain}
							onChange={(e) => {
								setTyped(e.target.value === OTHER);
								setDomain(e.target.value === OTHER ? "" : e.target.value);
							}}
						>
							<option value="" disabled>
								Pick the site
							</option>
							{sites.map((site) => (
								<option key={site.host} value={site.host}>
									{site.host} ({site.from})
								</option>
							))}
							<option value={OTHER}>Another domain…</option>
						</select>
					</label>
				)}
				{(typed || sites.length === 0) && (
					<label>
						<span className="small muted">Domain</span>
						<input
							className="mono"
							placeholder="www.example.com"
							value={domain}
							onChange={(e) => setDomain(e.target.value.trim())}
							autoComplete="off"
						/>
					</label>
				)}
				{props.keyState.canSave ? (
					<div className="perf-field">
						<span className="small muted">RUM domain key</span>
						<Hidden
							label="RUM domain key"
							placeholder={props.keyState.saved ? "Key saved" : "Domain key"}
							value={key}
							onChange={setKey}
						/>
					</div>
				) : (
					<span className="muted small">
						{props.keyState.env ? "Key from EDS_RUM_DOMAINKEY." : "Set EDS_RUM_DOMAINKEY."}
					</span>
				)}
				<button type="submit" className="btn btn-accent" disabled={!domain}>
					Save
				</button>
			</div>
			{saved && !error && <p className="muted small">Saved.</p>}
			{error && <p className="error small">{error}</p>}
		</form>
	);
}

/** A field shown as dots, with a closed eye that shows what was typed. A saved key never comes back to the page. */
export function Hidden(props: {
	label: string;
	placeholder: string;
	value: string;
	onChange: (v: string) => void;
}) {
	const [shown, setShown] = useState(false);
	return (
		<span className="hidden-field">
			<input
				type={shown ? "text" : "password"}
				className="mono"
				aria-label={props.label}
				placeholder={props.placeholder}
				value={props.value}
				onChange={(e) => props.onChange(e.target.value.trim())}
				autoComplete="off"
			/>
			<button
				type="button"
				className="icon-btn"
				aria-pressed={shown}
				title={shown ? "Hide" : "Show"}
				onClick={() => setShown(!shown)}
			>
				<Icon name={shown ? "eye" : "eyeOff"} size={15} label={shown ? "Hide" : "Show"} />
			</button>
		</span>
	);
}

/** A check's mark and colour, shared by the go-live check and Project settings' Who can merge. */
export const MARK = { pass: "✓", fail: "✗", warn: "!" } as const;
export const TONE = { pass: "good", fail: "poor", warn: "ni" } as const;

/** The site's domain against Adobe's BYO CDN and go-live guides, run when asked. */
function GoLiveCheck(props: { projectId: string; domain: string }) {
	const [checks, setChecks] = useState<CdnCheck[] | null>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const failed = checks?.filter((c) => c.status === "fail").length ?? 0;
	return (
		<section className="perf-section">
			<h3>
				Go-live check{" "}
				<span className="muted small">{props.domain}, against Adobe's CDN guides</span>
				<button
					type="button"
					className="btn btn-outline btn-sm push-right"
					disabled={busy}
					onClick={async () => {
						setBusy(true);
						setError("");
						try {
							setChecks((await api.cdnCheck(props.projectId)).checks);
						} catch (e) {
							setError((e as Error).message);
						} finally {
							setBusy(false);
						}
					}}
				>
					{busy ? <span className="spinner spinner-sm" aria-hidden="true" /> : null} Check the CDN
				</button>
			</h3>
			{!checks && !error && (
				<p className="muted small">
					Checks redirects, headers, robots.txt, the sitemap and more. To set up the CDN, run{" "}
					<code>
						eds cdn setup &lt;cloudflare|fastly|akamai|cloudfront&gt; --host {props.domain}
					</code>
					.
				</p>
			)}
			{checks && (
				<>
					<p className={`small ${failed ? "poor" : "good"}`}>
						{failed ? `${failed} to fix before go-live` : "Nothing blocks go-live"}
					</p>
					<ul className="cdn-checks">
						{checks.map((c) => (
							<li key={c.id}>
								<span className={TONE[c.status]} aria-hidden="true">
									{MARK[c.status]}
								</span>
								<span>
									<span className="sr-only">{c.status}: </span>
									{c.what} <span className="muted small">{c.detail}</span>
									{c.fix && <span className="muted small cdn-fix">{c.fix}</span>}
								</span>
							</li>
						))}
					</ul>
				</>
			)}
			{error && <p className="error small">{error}</p>}
		</section>
	);
}
