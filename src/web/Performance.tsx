import { useCallback, useEffect, useState } from "react";
import {
	api,
	type CdnCheck,
	type Inventory,
	type Project,
	type RumResult,
	type Vital,
} from "./api.js";
import { Icon } from "./Icon.js";
import { useOnComputer } from "./Pairing.js";
import { PerfVariant, variantAsked } from "./PerfVariants.js";
import { href } from "./router.js";

/** Google's thresholds: good up to the first number, poor above the second. */
export const LIMITS = { lcp: [2500, 4000], inp: [200, 500], cls: [0.1, 0.25] } as const;
export type Metric = keyof typeof LIMITS;

export const SHOW: Record<Metric, (v: number | null) => string> = {
	lcp: (v) => (v === null ? "–" : `${(v / 1000).toFixed(1)} s`),
	inp: (v) => (v === null ? "–" : `${Math.round(v)} ms`),
	cls: (v) => (v === null ? "–" : v.toFixed(2)),
};

export const METRICS = ["lcp", "inp", "cls"] as const;
export const GOOD_UNDER: Record<Metric, string> = { lcp: "2.5 s", inp: "200 ms", cls: "0.1" };
export const FULL_NAME: Record<Metric, string> = {
	lcp: "Largest Contentful Paint",
	inp: "Interaction to Next Paint",
	cls: "Cumulative Layout Shift",
};
export const RATING_LABEL: Record<string, string> = {
	good: "Good",
	ni: "Needs work",
	poor: "Poor",
	muted: "No data",
};

export function rating(m: Metric, v: number | null): string {
	if (v === null) return "muted";
	return v <= LIMITS[m][0] ? "good" : v <= LIMITS[m][1] ? "ni" : "poor";
}

/** The site as a whole: its worst vital decides, as in Google's own assessment. */
export function verdict(rum: RumResult): { tone: string; title: string } {
	const named = (r: string) =>
		METRICS.filter((m) => rating(m, rum[m].p75) === r)
			.map((m) => m.toUpperCase())
			.join(" and ");
	if (METRICS.every((m) => rum[m].p75 === null))
		return { tone: "muted", title: "Not enough data yet" };
	if (named("poor")) return { tone: "poor", title: `${named("poor")} is poor` };
	if (named("ni")) return { tone: "ni", title: `${named("ni")} needs work` };
	return { tone: "good", title: "Passes Core Web Vitals" };
}

export const PHASES = [
	["eager", "Eager", "before the first paint, decides LCP"],
	["lazy", "Lazy", "right after, the rest of the page"],
	["delayed", "Delayed", "about 3 s after load: martech, tag managers, chat"],
] as const;

/**
 * The Performance tab: Core Web Vitals from the site's RUM data (eds rum), the
 * pages to look at, and what runs in each loading phase (eds inspect).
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
			{variantAsked() && ready && rum && inv ? (
				<PerfVariant
					v={variantAsked()}
					rum={rum}
					inv={inv}
					project={props.project}
					device={device}
					link={onComputer}
				/>
			) : (
				<>
			{ready && rum && (
				<div className={`perf-data${busy ? " perf-busy" : ""}`}>
					<Verdict rum={rum} device={device} />
					<div className="perf-cards">
						{METRICS.map((m) => (
							<VitalCard key={m} metric={m} vital={rum[m]} />
						))}
					</div>
					{rum.pages.length > 0 && <Pages rum={rum} domain={props.project.rumDomain} />}
				</div>
			)}
			<section className="perf-section">
				<h3>
					What runs when{" "}
					<span className="muted small">
						{onComputer ? "Pick a function to open it in Code." : "Read from scripts/scripts.js."}
					</span>
				</h3>
				{!inv && <p className="muted small">Reading the project…</p>}
				{inv && !inv.phases && (
					<p className="muted small">
						No loadEager, loadLazy or loadDelayed in scripts/scripts.js.
					</p>
				)}
				{inv?.phases && <Phases projectId={id} phases={inv.phases} link={onComputer} />}
			</section>
			{props.project.rumDomain && <GoLiveCheck projectId={id} domain={props.project.rumDomain} />}
				</>
			)}
		</div>
	);
}

type Step = NonNullable<Inventory["phases"]>["eager"][number];

/** The three loading phases side by side. A function with a known place opens there in Code. */
export function Phases(props: {
	projectId: string;
	phases: NonNullable<Inventory["phases"]>;
	link: boolean;
}) {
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
									<PhaseStep projectId={props.projectId} step={s} link={props.link} />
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

export function PhaseStep(props: { projectId: string; step: Step; link: boolean }) {
	const { step } = props;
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
	return props.link && step.path ? (
		<a
			className={cls}
			href={href.code(props.projectId, step.path, step.line)}
			title={`Open ${step.name} in Code, ${step.path}${step.line ? ` line ${step.line}` : ""}`}
		>
			{body}
		</a>
	) : (
		<span className={cls}>{body}</span>
	);
}

function Verdict(props: { rum: RumResult; device: string }) {
	const { tone, title } = verdict(props.rum);
	return (
		<div className={`perf-verdict perf-verdict-${tone}`}>
			<span className={`perf-dot ${tone}-bg`} aria-hidden="true" />
			<div>
				<strong>{title}</strong>
				<span className="muted small">
					{compact(props.rum.pageViews)} page views on {props.device} in the last {props.rum.days}{" "}
					days
				</span>
			</div>
		</div>
	);
}

/** The pages with the worst vitals, each opening on the live site. */
export function Pages(props: { rum: RumResult; domain?: string }) {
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

export function compact(n: number): string {
	return n >= 10_000 ? `${(n / 1000).toFixed(1)}k` : String(Math.round(n));
}

function VitalCard(props: { metric: Metric; vital: Vital }) {
	const { metric, vital } = props;
	const tone = rating(metric, vital.p75);
	const shares = [
		["good", vital.good],
		["ni", vital.ni],
		["poor", vital.poor],
	] as const;
	return (
		<div className="perf-card">
			<div className="perf-card-head">
				<span className="perf-label">{metric.toUpperCase()}</span>
				<span className="muted small">
					{FULL_NAME[metric]}, good under {GOOD_UNDER[metric]}
				</span>
			</div>
			<div className="perf-card-value">
				<span className={`perf-value ${tone}`}>{SHOW[metric](vital.p75)}</span>
				<span className={`perf-chip perf-chip-${tone}`}>{RATING_LABEL[tone]}</span>
			</div>
			<div className="perf-split" aria-hidden="true">
				{shares.map(([name, share]) => (
					<i key={name} className={`${name}-bg`} style={{ width: `${share * 100}%` }} />
				))}
			</div>
			<ul className="perf-shares small">
				{shares.map(([name, share]) => (
					<li key={name}>
						<span className={name}>{Math.round(share * 100)}%</span>{" "}
						<span className="muted">{RATING_LABEL[name].toLowerCase()}</span>
					</li>
				))}
			</ul>
		</div>
	);
}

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
				LCP, INP, CLS and the slowest pages come from RUM, Adobe's measurements of real visits.
				Enter the site's domain and the RUM domain key Adobe issued for it. The key stays in this
				computer's keychain.
			</p>
			<div className="row perf-setup-fields">
				<label>
					<span className="small muted">Site domain</span>
					<input
						className="mono"
						placeholder="www.example.com"
						value={domain}
						onChange={(e) => setDomain(e.target.value.trim())}
						autoComplete="off"
					/>
				</label>
				{props.keyState.canSave ? (
					<label>
						<span className="small muted">RUM domain key</span>
						<Hidden
							label="RUM domain key"
							placeholder={props.keyState.saved ? "Key saved" : "Domain key"}
							value={key}
							onChange={setKey}
						/>
					</label>
				) : (
					<span className="muted small">
						{props.keyState.env ? "Key from EDS_RUM_DOMAINKEY." : "Set EDS_RUM_DOMAINKEY."}
					</span>
				)}
				<button type="submit" className="btn btn-accent btn-sm" disabled={!domain}>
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
export function GoLiveCheck(props: { projectId: string; domain: string }) {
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
