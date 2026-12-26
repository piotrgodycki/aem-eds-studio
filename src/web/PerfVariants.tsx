// PROTOTYPE: three directions for the Performance tab, picked with ?v=a|b|c. Not for merging.
import type { Inventory, Project, RumResult } from "./api.js";
import { Icon } from "./Icon.js";
import {
	compact,
	FULL_NAME,
	GOOD_UNDER,
	GoLiveCheck,
	LIMITS,
	METRICS,
	type Metric,
	PHASES,
	Pages,
	PhaseStep,
	RATING_LABEL,
	rating,
	SHOW,
	verdict,
} from "./Performance.js";
import { href } from "./router.js";

export function variantAsked(): string {
	return new URLSearchParams(location.search).get("v") ?? "";
}

interface Props {
	v: string;
	rum: RumResult;
	inv: Inventory;
	project: Project;
	device: string;
	link: boolean;
}

export function PerfVariant(props: Props) {
	if (props.v === "a") return <Timeline {...props} />;
	if (props.v === "b") return <FixList {...props} />;
	return <SideBySide {...props} />;
}

/** Where the 75th percentile sits against Google's two thresholds. */
function Scale(props: { metric: Metric; value: number | null }) {
	const [good, poor] = LIMITS[props.metric];
	const max = poor * 1.5;
	const at = props.value === null ? null : Math.min(props.value / max, 1) * 100;
	return (
		<div className="pv-scale" aria-hidden="true">
			<div className="pv-scale-bar">
				<i className="good-bg" style={{ width: `${(good / max) * 100}%` }} />
				<i className="ni-bg" style={{ width: `${((poor - good) / max) * 100}%` }} />
				<i className="poor-bg" style={{ flex: 1 }} />
				{at !== null && <b style={{ left: `${at}%` }} />}
			</div>
			<div className="pv-scale-ticks mono">
				<span style={{ left: `${(good / max) * 100}%` }}>{SHOW[props.metric](good)}</span>
				<span style={{ left: `${(poor / max) * 100}%` }}>{SHOW[props.metric](poor)}</span>
			</div>
		</div>
	);
}

function Steps(props: Props & { phase: "eager" | "lazy" | "delayed" }) {
	return (
		<ul className="pv-steps">
			{(props.inv.phases?.[props.phase] ?? []).map((s) => (
				<li key={s.name}>
					<PhaseStep projectId={props.project.id} step={s} link={props.link} />
				</li>
			))}
		</ul>
	);
}

/* ---------- A: the loading timeline leads ---------- */

function Timeline(props: Props) {
	const { rum } = props;
	const lcpTone = rating("lcp", rum.lcp.p75);
	const AT = {
		eager: "0 s, the page starts",
		lazy: `First paint, LCP ${SHOW.lcp(rum.lcp.p75)}`,
		delayed: "About 3 s later",
	};
	return (
		<>
			<div className="pv-strip">
				{METRICS.map((m) => {
					const tone = rating(m, rum[m].p75);
					return (
						<div key={m} className="pv-stat" title={FULL_NAME[m]}>
							<span className="perf-label">{m.toUpperCase()}</span>
							<strong className={tone}>{SHOW[m](rum[m].p75)}</strong>
							<span className="muted small">
								{Math.round(rum[m].good * 100)}% good, limit {GOOD_UNDER[m]}
							</span>
						</div>
					);
				})}
				<div className="pv-stat">
					<span className="perf-label">PAGE VIEWS</span>
					<strong>{compact(rum.pageViews)}</strong>
					<span className="muted small">
						{props.device}, {rum.days} days
					</span>
				</div>
			</div>
			<section className="perf-section">
				<h3>
					How the page loads{" "}
					<span className="muted small">Pick a function to open it in Code.</span>
				</h3>
				<ol className="pv-rail">
					{PHASES.map(([key, title, when]) => (
						<li key={key} className={`pv-leg${key === "eager" ? ` pv-leg-${lcpTone}` : ""}`}>
							<span className="pv-node" aria-hidden="true" />
							<span className={`pv-at mono${key === "lazy" ? ` ${lcpTone}` : ""}`}>{AT[key]}</span>
							<h4>{title}</h4>
							<p className="muted small">{when}</p>
							<Steps {...props} phase={key} />
						</li>
					))}
				</ol>
			</section>
			{rum.pages.length > 0 && <Pages rum={rum} domain={props.project.rumDomain} />}
			{props.project.rumDomain && (
				<GoLiveCheck projectId={props.project.id} domain={props.project.rumDomain} />
			)}
		</>
	);
}

/* ---------- B: what to fix leads ---------- */

interface Finding {
	tone: string;
	title: string;
	detail: string;
	action?: { label: string; href: string; external?: boolean };
}

function findings(props: Props): Finding[] {
	const { rum, inv } = props;
	const site = props.project.rumDomain;
	const out: Finding[] = [];
	for (const m of METRICS) {
		const tone = rating(m, rum[m].p75);
		if (tone === "good" || tone === "muted") continue;
		const worst = [...rum.pages].sort((a, b) => (b[m] ?? 0) - (a[m] ?? 0))[0];
		out.push({
			tone,
			title: `${m.toUpperCase()} is ${SHOW[m](rum[m].p75)} on ${props.device}`,
			detail: `Good is under ${GOOD_UNDER[m]}.${worst ? ` The slowest page is ${worst.path} at ${SHOW[m](worst[m])}.` : ""}`,
			action:
				worst && site
					? { label: "Open the page", href: `https://${site}${worst.path}`, external: true }
					: undefined,
		});
	}
	for (const [key, title] of PHASES)
		for (const s of inv.phases?.[key] ?? [])
			if (s.warn)
				out.push({
					tone: key === "eager" ? "poor" : "ni",
					title: `${s.name}() runs in ${title}`,
					detail: s.warn,
					action:
						props.link && s.path
							? { label: "Open in Code", href: href.code(props.project.id, s.path, s.line) }
							: undefined,
				});
	for (const p of rum.pages)
		for (const m of METRICS)
			if (rating(m, p[m]) !== "good" && rating(m, rum[m].p75) === "good" && out.length < 5)
				out.push({
					tone: rating(m, p[m]),
					title: `${p.path} has ${m.toUpperCase()} ${SHOW[m](p[m])}`,
					detail: `The site as a whole is good here. Good is under ${GOOD_UNDER[m]}.`,
					action: site
						? { label: "Open the page", href: `https://${site}${p.path}`, external: true }
						: undefined,
				});
	return out;
}

function FixList(props: Props) {
	const { rum } = props;
	const { tone, title } = verdict(rum);
	const list = findings(props);
	return (
		<>
			<div className="pv-hero">
				<div className="pv-hero-say">
					<span className={`perf-chip perf-chip-${tone}`}>{RATING_LABEL[tone]}</span>
					<strong>{title}</strong>
					<span className="muted small">
						{compact(rum.pageViews)} page views on {props.device} in the last {rum.days} days
					</span>
				</div>
				<div className="pv-gauges">
					{METRICS.map((m) => (
						<div key={m} className="pv-gauge" title={FULL_NAME[m]}>
							<span className="perf-label">{m.toUpperCase()}</span>
							<strong className={rating(m, rum[m].p75)}>{SHOW[m](rum[m].p75)}</strong>
							<Scale metric={m} value={rum[m].p75} />
						</div>
					))}
				</div>
			</div>
			<section className="perf-section">
				<h3>
					What to fix <span className="muted small">The biggest win first.</span>
				</h3>
				{list.length === 0 && <p className="muted small">Nothing to fix.</p>}
				<ol className="pv-fixes">
					{list.map((f, i) => (
						<li key={f.title}>
							<span className={`pv-num ${f.tone}`}>{i + 1}</span>
							<div>
								<strong className={f.title.includes("()") ? "mono" : ""}>{f.title}</strong>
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
			<section className="perf-section">
				<h3>
					What runs when{" "}
					<span className="muted small">Pick a function to open it in Code.</span>
				</h3>
				<div className="pv-lanes">
					{PHASES.map(([key, name, when], i) => (
						<div key={key} className="pv-lane">
							<div className="pv-lane-head" title={when}>
								<span className="perf-step">{i + 1}</span>
								<strong>{name}</strong>
							</div>
							<Steps {...props} phase={key} />
						</div>
					))}
				</div>
			</section>
			{rum.pages.length > 0 && <Pages rum={rum} domain={props.project.rumDomain} />}
			{props.project.rumDomain && (
				<GoLiveCheck projectId={props.project.id} domain={props.project.rumDomain} />
			)}
		</>
	);
}

/* ---------- C: numbers on the left, the loading order on the right ---------- */

function SideBySide(props: Props) {
	const { rum } = props;
	const { tone, title } = verdict(rum);
	return (
		<div className="pv-cols">
			<div className="pv-col">
				<section className="perf-section">
					<h3>
						<span className={`perf-dot ${tone}-bg`} aria-hidden="true" /> {title}
						<span className="muted small push-right">{compact(rum.pageViews)} page views</span>
					</h3>
					<div className="pv-rows">
						{METRICS.map((m) => {
							const t = rating(m, rum[m].p75);
							return (
								<div key={m} className="pv-row">
									<div className="pv-row-name">
										<span className="perf-label">{m.toUpperCase()}</span>
										<span className="muted small">{FULL_NAME[m]}</span>
									</div>
									<strong className={t}>{SHOW[m](rum[m].p75)}</strong>
									<Scale metric={m} value={rum[m].p75} />
									<span className="muted small pv-row-share">
										{Math.round(rum[m].good * 100)}% good
									</span>
								</div>
							);
						})}
					</div>
				</section>
				{rum.pages.length > 0 && <Pages rum={rum} domain={props.project.rumDomain} />}
				{props.project.rumDomain && (
					<GoLiveCheck projectId={props.project.id} domain={props.project.rumDomain} />
				)}
			</div>
			<section className="perf-section pv-order">
				<h3>What runs when</h3>
				<p className="muted small">Pick a function to open it in Code.</p>
				<ol className="pv-stepper">
					{PHASES.map(([key, name, when], i) => (
						<li key={key}>
							<span className="perf-step">{i + 1}</span>
							<h4>{name}</h4>
							<p className="muted small">{when}</p>
							<Steps {...props} phase={key} />
						</li>
					))}
				</ol>
			</section>
		</div>
	);
}
