import { type ReactNode, useCallback, useEffect, useState } from "react";
import { api, type Environment, type Project, type SiteChecks } from "./api.js";
import { MetaCheck } from "./CheckMeta.js";
import { RedirectsCheck } from "./CheckRedirects.js";
import { SitemapCheck } from "./CheckSitemap.js";
import { daysAgo } from "./drafts.js";
import { useEnvironment } from "./environments.js";
import { Icon } from "./Icon.js";
import { href, type ProjectTab } from "./router.js";

const POLL_MS = 1500;

/** What each of the three screens gets. */
export interface CheckProps {
	project: Project;
	env: Environment | undefined;
	check: NonNullable<SiteChecks["check"]>;
	old: string[];
	editors: SiteChecks["editors"];
	/** Null while a crawl runs: there is one at a time. */
	crawl: ((old?: string) => void) | null;
	reload: () => void;
}

/** Redirects, Meta and Sitemap: three views of one crawl, which only a person starts. */
export function Checks(props: { project: Project; tab: ProjectTab }) {
	const env = useEnvironment(props.project);
	return <ChecksOf key={env?.name ?? ""} {...props} env={env} />;
}

function ChecksOf(props: { project: Project; tab: ProjectTab; env: Environment | undefined }) {
	const { project, env, tab } = props;
	const [checks, setChecks] = useState<SiteChecks | null>(null);
	const [picked, setPicked] = useState("");
	const [error, setError] = useState("");
	const read = useCallback(
		() =>
			api.checks(project.id, env?.name).then(
				(c) => {
					setChecks(c);
					setError("");
				},
				(e) => setError((e as Error).message),
			),
		[project.id, env?.name],
	);
	useEffect(() => {
		void read();
	}, [read]);
	const running = checks?.running;
	const waiting = !!running;
	useEffect(() => {
		if (!waiting) return;
		const timer = setInterval(read, POLL_MS);
		return () => clearInterval(timer);
	}, [waiting, read]);

	if (!checks)
		return error ? <p className="error small">{error}</p> : <p className="muted">Loading…</p>;
	const { check, hosts } = checks;
	const last = check && new URL(check.audit.origin).host;
	const host = picked || (last && hosts.includes(last) ? last : hosts[0]);
	const crawl = (old?: string) => {
		setError("");
		api
			.crawl(project.id, { environment: env?.name, host, old })
			.then(read, (e) => setError((e as Error).message));
	};
	const which = hosts.length > 1 && (
		<select
			aria-label="Address to crawl"
			className="ck-host"
			value={host}
			onChange={(e) => setPicked(e.target.value)}
		>
			{hosts.map((h) => (
				<option key={h} value={h}>
					{h.match(/aem\.(?:live|page)$/)?.[0] ?? h}
				</option>
			))}
		</select>
	);
	const failed = error || checks.error;
	const shown = {
		project,
		env,
		old: checks.old,
		editors: checks.editors,
		crawl: running ? null : crawl,
		reload: read,
	};
	return (
		<div className="overview">
			{running ? (
				<Progress {...running} host={host} onStopped={read} />
			) : (
				check && (
					<div className="overview-head">
						<dl className="glance">
							<Fact label="Crawled">{daysAgo(check.at)}</Fact>
							<Fact label="Pages">{check.audit.pages.length}</Fact>
							<Fact label="Other addresses">
								{check.audit.addresses.length - check.audit.pages.length}
							</Fact>
							<Fact label="Site">{last}</Fact>
						</dl>
						<div className="ck-again">
							{which}
							<button type="button" className="btn btn-outline btn-sm" onClick={() => crawl()}>
								<Icon name="history" size={14} /> Crawl again
							</button>
						</div>
					</div>
				)
			)}
			{failed && <p className="error small">{failed}</p>}
			{check?.audit.more && (
				<p className="ck-warn small">
					The site has more addresses than one crawl opens, so what is here is a part of it.
				</p>
			)}
			{!check && !running && (
				<Empty project={project} known={checks.editors} which={which} onStart={() => crawl()} />
			)}
			{check && tab === "redirects" && <RedirectsCheck {...shown} check={check} />}
			{check && tab === "meta" && <MetaCheck {...shown} check={check} />}
			{check && tab === "sitemap" && <SitemapCheck {...shown} check={check} />}
		</div>
	);
}

function Fact(props: { label: string; children: ReactNode }) {
	return (
		<div>
			<dt className="muted small">{props.label}</dt>
			<dd>{props.children}</dd>
		</div>
	);
}

function Progress(props: {
	job: string | null;
	done: number;
	found: number;
	host: string;
	onStopped: () => void;
}) {
	const { job, done, found } = props;
	return (
		<div className="home-box ck-progress" role="status">
			<span>
				<strong>Crawling {props.host}</strong>{" "}
				<span className="muted">
					{found ? `${done} of ${found} addresses so far` : "Opening the first pages…"}
				</span>
			</span>
			<button
				type="button"
				className="btn btn-outline btn-sm"
				disabled={!job}
				onClick={() => job && void api.stopJob(job).then(props.onStopped, props.onStopped)}
			>
				<Icon name="stop" size={14} /> Stop
			</button>
			<progress max={found || 1} value={done} />
		</div>
	);
}

function Empty(props: {
	project: Project;
	known: SiteChecks["editors"];
	which: ReactNode;
	onStart: () => void;
}) {
	return (
		<div className="ck-empty">
			<Icon name="search" size={26} />
			<strong>No crawl yet</strong>
			<p className="muted">
				A crawl opens every published page, the links on them, the redirects and the sitemap. It
				fills Redirects, Meta and Sitemap at once. It only reads, and it runs only when you start
				it.
			</p>
			<div className="ck-again">
				{props.which}
				<button type="button" className="btn btn-accent" onClick={props.onStart}>
					<Icon name="play" size={14} /> Start a crawl
				</button>
			</div>
			{!props.known && (
				<p className="muted small">
					Open <a href={href.sites(props.project.id)}>Sites</a> once before it, so the crawl also
					knows the pages nothing links to.
				</p>
			)}
		</div>
	);
}
