import { useEffect, useState } from "react";
import { api, type CdnSettings, type Project } from "./api.js";
import { Icon } from "./Icon.js";
import { useOnComputer } from "./Pairing.js";
import { GoLiveCheck } from "./Performance.js";

const CDNS = [
	["managed", "Adobe-managed"],
	["cloudflare", "Cloudflare"],
	["fastly", "Fastly"],
	["akamai", "Akamai"],
	["cloudfront", "CloudFront"],
] as const;

/**
 * The CDN screen: the live domain against Adobe's guides, and the CDN's settings,
 * read from this repository or from a linked one.
 */
export function Cdn(props: { project: Project; onLink: () => void }) {
	const { project } = props;
	const [cdn, setCdn] = useState<CdnSettings | null>(null);
	const [error, setError] = useState("");
	useEffect(() => {
		api.cdn(project.id).then(setCdn, (e: Error) => setError(e.message));
	}, [project.id]);
	if (!cdn) return <p className="muted">{error || "Reading the CDN settings…"}</p>;
	const { source } = cdn;
	return (
		<div className="overview">
			{source && (
				<dl className="glance">
					<Fact label="Domain" value={cdn.host} />
					<Fact label="CDN" value={cdn.name} />
					<Fact label="Origin" value={cdn.origin} />
					<Fact label="Settings from" value={source.name} />
				</dl>
			)}
			{project.rumDomain && <GoLiveCheck projectId={project.id} domain={project.rumDomain} />}
			{source ? <Settings cdn={cdn} source={source} /> : <NoSettings onLink={props.onLink} />}
		</div>
	);
}

function Fact(props: { label: string; value: string }) {
	return (
		<div>
			<dt className="muted small">{props.label}</dt>
			<dd className="cdn-value">{props.value}</dd>
		</div>
	);
}

function Settings(props: { cdn: CdnSettings; source: NonNullable<CdnSettings["source"]> }) {
	const { cdn, source } = props;
	return (
		<>
			<div className="cdn-source">
				<div>
					<strong>Settings</strong>
					<span className="muted small">
						{source.linked
							? `Read from the linked repository ${source.name}. The studio doesn't change it.`
							: "Read from this repository."}
					</span>
				</div>
				{source.url && (
					<a className="btn btn-outline btn-sm" href={source.url} target="_blank" rel="noreferrer">
						<Icon name="github" size={14} /> Open on GitHub
					</a>
				)}
			</div>
			{cdn.groups.map((g, i) => (
				<details key={g.title} className="overview-card" open={i === 0}>
					<summary>
						<Icon name="chevron" size={14} />
						<strong>{g.title}</strong>
						<span className="overview-count">{g.rules.length}</span>
						<span className="muted small overview-summary">{g.hint}</span>
					</summary>
					<ul className="cdn-rules">
						{g.rules.map((r) => (
							<li key={r.name}>
								<span className="mono">{r.what}</span>
								<span className="mono">{r.result}</span>
								<span className="muted small mono">
									{r.file}:{r.line}
								</span>
							</li>
						))}
					</ul>
				</details>
			))}
		</>
	);
}

/** Before there are settings: they are in another repository, or the studio writes the first ones. */
function NoSettings(props: { onLink: () => void }) {
	const [type, setType] = useState<string>("managed");
	const onComputer = useOnComputer();
	return (
		<div className="setup-card cdn-none">
			<div className="setup-card-head">
				<span className="label">No CDN settings in this repository</span>
			</div>
			<div className="cdn-choice">
				<div>
					<strong>They are in another repository</strong>
					<p className="muted small">Link it. The studio reads the settings from there.</p>
				</div>
				<button
					type="button"
					className="btn btn-accent btn-sm"
					disabled={!onComputer}
					onClick={props.onLink}
				>
					<Icon name="plus" size={14} /> Link a repository
				</button>
			</div>
			<div className="cdn-choice">
				<div>
					<strong>There are none yet</strong>
					<p className="muted small">
						Write them from Adobe's guide into this repository, with the steps to follow.
					</p>
				</div>
				<div className="row">
					<select aria-label="CDN" value={type} onChange={(e) => setType(e.target.value)}>
						{CDNS.map(([id, label]) => (
							<option key={id} value={id}>
								{label}
							</option>
						))}
					</select>
					<button type="button" className="btn btn-outline btn-sm">
						Create settings
					</button>
				</div>
			</div>
		</div>
	);
}
