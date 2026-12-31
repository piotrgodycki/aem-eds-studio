import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { api, type CdnCheck, type CdnRule, type CdnSource, type Project } from "./api.js";
import { ClearCache } from "./ClearCache.js";
import { Icon } from "./Icon.js";
import { MARK, TONE } from "./Performance.js";
import { href } from "./router.js";
import { Refresh } from "./useInventory.js";

/** The CDNs `eds cdn setup` writes settings for. */
const CDN_NAMES: Record<string, string> = {
	managed: "Adobe-managed",
	cloudflare: "Cloudflare",
	fastly: "Fastly",
	akamai: "Akamai",
	cloudfront: "CloudFront",
};

const GROUPS = [
	["redirects", "Redirects"],
	["origins", "Origins"],
	["traffic", "Traffic rules"],
	["changes", "Headers and paths"],
] as const;

/** Opens Project settings. Missing on a paired phone, which can't. */
type OpenSettings = ((pane: "linked" | "performance") => void) | undefined;

/**
 * The CDN screen: the live domain against Adobe's guides, and the CDN's settings,
 * read from this repository or from a linked one.
 */
export function Cdn(props: {
	project: Project;
	/** Changes when Project settings closes, where the CDN's purge key is saved. */
	settingsClosed: number;
	onSettings: OpenSettings;
}) {
	const { id, linked, rumDomain } = props.project;
	const [source, setSource] = useState<CdnSource | null>(null);
	const [state, setState] = useState<"reading" | "read" | "failed">("reading");
	const [error, setError] = useState("");
	/** The newest read. An older one that answers later is dropped. */
	const latest = useRef(0);
	const read = useCallback(async () => {
		const turn = ++latest.current;
		setState("reading");
		setError("");
		try {
			const answer = await api.cdn(id);
			if (turn !== latest.current) return;
			setSource(answer.source);
			setState("read");
		} catch (e) {
			if (turn !== latest.current) return;
			setError((e as Error).message);
			setState("failed");
		}
	}, [id]);
	// biome-ignore lint/correctness/useExhaustiveDependencies: a repository linked in Project settings may have the CDN's settings.
	useEffect(() => {
		void read();
	}, [read, linked]);
	return (
		<div className="overview">
			<div className="overview-head">
				<dl className="glance">
					<Fact label="Domain">{rumDomain ?? "Not set"}</Fact>
					<Fact label="CDN">{cdnName(source)}</Fact>
					{source?.config.origin && <Fact label="Origin">{source.config.origin}</Fact>}
					{source && <Fact label="Settings from">{source.linked ?? "This repository"}</Fact>}
				</dl>
				<Refresh busy={state === "reading"} onClick={() => void read()} />
			</div>
			{rumDomain ? (
				<GoLiveCheck key={rumDomain} projectId={id} domain={rumDomain} />
			) : (
				<NoDomain onSettings={props.onSettings} />
			)}
			<ClearCache
				project={props.project}
				settingsClosed={props.settingsClosed}
				onKey={props.onSettings && (() => props.onSettings?.("performance"))}
			/>
			{error && <p className="error small">{error}</p>}
			{state === "reading" && !source && <p className="muted">Reading the CDN settings…</p>}
			{source && <Settings project={props.project} source={source} code={!!props.onSettings} />}
			{state === "read" && !source && (
				<NoSettings project={props.project} onSettings={props.onSettings} onCreated={read} />
			)}
		</div>
	);
}

function cdnName(source: CdnSource | null): string {
	if (!source) return "Not known";
	const { files, setups } = source.config;
	if (files.length || !setups.length) return CDN_NAMES.managed;
	return setups.map((s) => CDN_NAMES[s.type] ?? s.type).join(", ");
}

function Fact(props: { label: string; children: ReactNode }) {
	return (
		<div>
			<dt className="muted small">{props.label}</dt>
			<dd className="cdn-value">{props.children}</dd>
		</div>
	);
}

function NoDomain(props: { onSettings: OpenSettings }) {
	return (
		<section className="perf-section cdn-choice">
			<div>
				<strong>Set the site's domain to check it</strong>
				<p className="muted small">It is in Project settings, under Performance.</p>
			</div>
			{props.onSettings && (
				<button
					type="button"
					className="btn btn-outline btn-sm"
					onClick={() => props.onSettings?.("performance")}
				>
					<Icon name="settings" size={14} /> Set the domain
				</button>
			)}
		</section>
	);
}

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
				<p className="muted small">Checks redirects, headers, robots.txt, the sitemap and more.</p>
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

/** `code`: the Code screen is there, on the studio's computer. */
function Settings(props: { project: Project; source: CdnSource; code: boolean }) {
	const { config, linked, repo } = props.source;
	const link = (file: string, line?: number) => {
		if (linked)
			return (
				repo && `https://github.com/${repo}/blob/HEAD/${encodeURI(file)}${line ? `#L${line}` : ""}`
			);
		return props.code ? href.code(props.project.id, file, line) : undefined;
	};
	const groups = GROUPS.filter(([key]) => config[key].length > 0);
	return (
		<>
			<div>
				<strong>Settings</strong>
				<p className="muted small cdn-lead">
					{linked
						? `Read from the linked repository ${linked}. The studio doesn't change it.`
						: "Read from this repository."}
				</p>
			</div>
			{config.problems.map((p) => (
				<p key={p.file} className="error small">
					{p.file}: {p.message}
				</p>
			))}
			{groups.map(([key, title], i) => (
				<Group key={key} title={title} rules={config[key]} link={link} open={i === 0} />
			))}
			{config.setups.map((s) => {
				const steps = `cdn/${s.type}/README.md`;
				return (
					<div key={s.type} className="perf-section cdn-choice">
						<div>
							<strong>{CDN_NAMES[s.type] ?? s.type}</strong>
							<p className="muted small">
								The settings to enter in the CDN and the steps to follow, from Adobe's guide.
							</p>
						</div>
						<RuleLink to={link(steps)}>{steps}</RuleLink>
					</div>
				);
			})}
		</>
	);
}

function Group(props: {
	title: string;
	rules: CdnRule[];
	link: (file: string, line: number) => string | undefined;
	open: boolean;
}) {
	return (
		<details className="overview-card" open={props.open}>
			<summary>
				<Icon name="chevron" size={14} />
				<strong>{props.title}</strong>
				<span className="overview-count">{props.rules.length}</span>
				<span className="muted small overview-summary">
					{props.rules.map((r) => r.name).join(", ")}
				</span>
			</summary>
			<ul className="cdn-rules">
				{props.rules.map((r) => (
					<li key={`${r.file}:${r.line}`}>
						<span className="mono">{r.when}</span>
						<span className="mono">{r.does}</span>
						<span className="small">
							<RuleLink to={props.link(r.file, r.line)}>
								{r.file}:{r.line}
							</RuleLink>
							{r.env && <span className="muted"> {r.env.join(", ")} only</span>}
						</span>
					</li>
				))}
			</ul>
		</details>
	);
}

/** Where a setting is written: a link to GitHub or to the Code screen, or only its place. */
function RuleLink(props: { to?: string; children: ReactNode }) {
	if (!props.to) return <span className="muted small mono">{props.children}</span>;
	const outside = props.to.startsWith("https:");
	return (
		<a
			className="small mono"
			href={props.to}
			{...(outside ? { target: "_blank", rel: "noreferrer" } : {})}
		>
			{props.children}
		</a>
	);
}

/** Before there are settings: they are in another repository, or the studio writes the first ones. */
function NoSettings(props: {
	project: Project;
	onSettings: OpenSettings;
	onCreated: () => Promise<void>;
}) {
	const { project, onSettings } = props;
	const [type, setType] = useState("managed");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const create = async () => {
		setBusy(true);
		setError("");
		try {
			await api.setUpCdn(project.id, type);
			await props.onCreated();
		} catch (e) {
			setError((e as Error).message);
			setBusy(false);
		}
	};
	return (
		<div className="setup-card">
			<div className="setup-card-head">
				<span className="label">
					{project.linked?.length
						? "No CDN settings in this repository or the linked ones"
						: "No CDN settings in this repository"}
				</span>
			</div>
			<div className="cdn-choice">
				<div>
					<strong>They are in another repository</strong>
					<p className="muted small">Link it. The studio reads the settings from there.</p>
				</div>
				{onSettings && (
					<button
						type="button"
						className="btn btn-accent btn-sm"
						onClick={() => onSettings("linked")}
					>
						<Icon name="plus" size={14} /> Link a repository
					</button>
				)}
			</div>
			<div className="cdn-choice">
				<div>
					<strong>There are none yet</strong>
					<p className="muted small">
						Write them from Adobe's guide into this repository, with the steps to follow.
					</p>
				</div>
				{onSettings && (
					<div className="cdn-create">
						<select aria-label="CDN" value={type} onChange={(e) => setType(e.target.value)}>
							{Object.entries(CDN_NAMES).map(([value, name]) => (
								<option key={value} value={value}>
									{name}
								</option>
							))}
						</select>
						<button
							type="button"
							className="btn btn-outline btn-sm"
							disabled={busy || !project.rumDomain}
							onClick={() => void create()}
						>
							{busy ? "Creating…" : "Create settings"}
						</button>
					</div>
				)}
			</div>
			{!onSettings && (
				<p className="muted small cdn-choice">Both are done on the studio's computer.</p>
			)}
			{error && <p className="error small cdn-choice">{error}</p>}
		</div>
	);
}
