import { useCallback, useEffect, useState } from "react";
import {
	api,
	type MigrationComponent,
	type MigrationHours,
	type MigrationKind,
	type Migration as MigrationResult,
	type Project,
	type Status,
} from "./api.js";
import { startMessage } from "./chatAttachments.js";
import { Icon } from "./Icon.js";
import { MigrationStart } from "./MigrationStart.js";
import {
	chatRequest,
	estimate,
	estimateText,
	inUse,
	isUsed,
	KINDS,
	PLATFORMS,
} from "./migrationEstimate.js";
import { RepoSource } from "./RepoSource.js";
import { href } from "./router.js";
import { Refresh } from "./useInventory.js";

/**
 * The Migration screen: the AEM project among the linked repositories, as
 * `eds migrate scan` reads it. What each component becomes, how long it takes
 * by the team's own hours, and the rest of the project.
 */
export function Migration(props: {
	project: Project;
	/** Linking a repository works on the studio's computer. */
	canLink: boolean;
	onSaved: (p: Project) => void;
}) {
	const { project } = props;
	const [result, setResult] = useState<MigrationResult | null>(null);
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);
	const [picked, setPicked] = useState(0);
	const [hours, setHours] = useState<MigrationHours | null>(null);
	const [copied, setCopied] = useState(false);
	const read = useCallback(async () => {
		setBusy(true);
		setError("");
		try {
			const r = await api.migration(project.id);
			setResult(r);
			setHours(r.hours);
		} catch (e) {
			setError((e as Error).message);
		} finally {
			setBusy(false);
		}
	}, [project.id]);
	useEffect(() => {
		void read();
	}, [read]);

	if (!result || !hours) return <p className="muted">{error || "Reading the AEM project…"}</p>;
	const source = result.sources[picked] ?? result.sources[0];
	if (!source)
		return (
			<LinkAemProject
				project={project}
				result={result}
				canLink={props.canLink}
				reading={busy}
				error={error}
				onSaved={props.onSaved}
				onRead={() => void read()}
			/>
		);
	const { scan } = source;
	const groups = inUse(scan);
	const unused = scan.components.filter((c) => !isUsed(c));
	const saveHours = (next: MigrationHours) => {
		setHours(next);
		api.setMigrationHours(project.id, next).catch((e: Error) => setError(e.message));
	};
	const copy = async () => {
		await navigator.clipboard.writeText(estimateText(source.name, scan, hours));
		setCopied(true);
		setTimeout(() => setCopied(false), 2000);
	};
	const ask = (c: MigrationComponent) => {
		startMessage(project.id, chatRequest(source.name, c));
		location.hash = href.project(project.id);
	};
	return (
		<div className="overview migration">
			{error && <p className="error small">{error}</p>}
			<div className="setup-card">
				<div className="setup-card-head">
					<span className="label mig-source">
						<Icon name="folder" size={14} />
						{result.sources.length > 1 ? (
							<select
								aria-label="AEM project"
								value={picked}
								onChange={(e) => setPicked(Number(e.target.value))}
							>
								{result.sources.map((s, i) => (
									<option key={s.name} value={i}>
										{s.name}
									</option>
								))}
							</select>
						) : (
							source.name
						)}
						<span className="muted small">{PLATFORMS[scan.platform]}</span>
					</span>
					<Refresh busy={busy} onClick={() => void read()} />
				</div>
				<dl className="glance mig-glance">
					<Fact
						label="Components in use"
						value={`${scan.components.length - unused.length} of ${scan.components.length}`}
					/>
					<Fact label="Pages" value={scan.pages} />
					<Fact label="Templates" value={scan.templates.editable + scan.templates.static} />
					<Fact label="Experience Fragments" value={scan.fragments} />
					<Fact label="Decisions open" value={groups.decision.length} warn />
					<Fact label="Estimate for the components" value={`${estimate(scan, hours)} h`} />
				</dl>
			</div>

			<div className="setup-card">
				<div className="setup-card-head">
					<span className="label">Components</span>
					<button type="button" className="btn btn-ghost btn-sm" onClick={() => void copy()}>
						<Icon name={copied ? "check" : "copy"} size={14} />{" "}
						{copied ? "Copied" : "Copy as an estimate"}
					</button>
				</div>
				{KINDS.map((k) => (
					<Group
						key={k.kind}
						kind={k.kind}
						label={k.label}
						lead={k.lead}
						list={groups[k.kind]}
						hours={k.kind === "agent" || k.kind === "standard" ? hours[k.kind] : undefined}
						onHours={(h) => saveHours({ ...hours, [k.kind]: h })}
						onAsk={ask}
					/>
				))}
				{unused.length > 0 && (
					<p className="mig-unused muted small">
						{unused.length} {unused.length === 1 ? "component is" : "components are"} on no page and
						can stay behind: {unused.map((c) => c.name).join(", ")}.
					</p>
				)}
			</div>

			<div className="setup-card">
				<div className="setup-card-head">
					<span className="label">The rest of the project</span>
				</div>
				<dl className="setup-rows">
					<Rest label="Templates">
						<strong>{scan.templates.editable + scan.templates.static}</strong>
						<span className="muted small">
							{scan.templates.editable} editable, {scan.templates.static} static, {scan.policies}{" "}
							policies
						</span>
					</Rest>
					<Rest label="Styles">
						<strong>{scan.styles}</strong>
						<span className="muted small">
							styles an author can pick become block variants. {scan.stylesheets} SCSS or LESS files
							to compile.
						</span>
					</Rest>
					<Rest label="Header and footer">
						<strong>{scan.fragments}</strong>
						<span className="muted small">fragments, one per language and variation.</span>
					</Rest>
					<Rest label="Redirects">
						<strong>{scan.redirects}</strong>
						<span className="muted small">rules to move into the redirects sheet.</span>
					</Rest>
					<Rest label="Backend">
						<strong>{scan.backend.slingModels} Sling Models</strong>
						<span
							className={
								scan.backend.servlets + scan.backend.osgiConfigs ? "warn-text small" : "muted small"
							}
						>
							{scan.backend.servlets} servlets and {scan.backend.osgiConfigs} OSGi configurations
							have no place on Edge Delivery
						</span>
					</Rest>
				</dl>
			</div>
		</div>
	);
}

/** No AEM project to show yet: the start screen, with the picker that links one right here. */
function LinkAemProject(props: {
	project: Project;
	result: MigrationResult;
	canLink: boolean;
	reading: boolean;
	/** Why the last read failed. */
	error: string;
	onSaved: (p: Project) => void;
	onRead: () => void;
}) {
	const [status, setStatus] = useState<Status | null>(null);
	const [adding, setAdding] = useState(false);
	useEffect(() => {
		api.status().then(setStatus, () => {});
	}, []);
	const link = async (source: { repo: string } | { path: string }) => {
		// The page keeps the project it was given: without this the next edit of
		// Linked repositories would send the old list and drop the new link.
		props.onSaved(await api.linkRepo(props.project.id, source));
		setAdding(false);
		props.onRead();
	};
	return (
		<MigrationStart
			linked={props.result.linked}
			reason={props.result.error}
			error={props.error}
			reading={props.reading}
			onAdd={props.canLink ? () => setAdding(true) : undefined}
			onRead={props.onRead}
			picker={
				adding && (
					<RepoSource
						status={status}
						onConnected={(github) => setStatus((s) => s && { ...s, github })}
						onClose={() => setAdding(false)}
						onGithub={(repo) => link({ repo })}
						onFolder={(path) => link({ path })}
						action="Link and read"
						folderHint="The folder with the AEM project's pom.xml."
						folderPlaceholder="/Users/you/projects/my-aem-project"
					/>
				)
			}
		/>
	);
}

function Fact(props: { label: string; value: string | number; warn?: boolean }) {
	return (
		<div>
			<dt className="muted small">{props.label}</dt>
			<dd className={props.warn && props.value ? "warn-text" : undefined}>{props.value}</dd>
		</div>
	);
}

function Rest(props: { label: string; children: React.ReactNode }) {
	return (
		<div className="setup-row">
			<dt>{props.label}</dt>
			<dd>{props.children}</dd>
			<span className="setup-row-action" />
		</div>
	);
}

function Group(props: {
	kind: MigrationKind;
	label: string;
	lead: string;
	list: MigrationComponent[];
	/** Hours for one component, for the kinds that take work. */
	hours?: number;
	onHours: (hours: number) => void;
	onAsk: (c: MigrationComponent) => void;
}) {
	const { kind, list, hours } = props;
	const [open, setOpen] = useState(kind === "agent" || kind === "decision");
	if (!list.length) return null;
	return (
		<section className={`mig-group mig-${kind}`}>
			<header>
				<button
					type="button"
					className="mig-fold"
					aria-expanded={open}
					onClick={() => setOpen(!open)}
				>
					<Icon name="chevron" size={14} className={open ? "flip" : undefined} />
					<span className="mig-dot" />
					<strong>{props.label}</strong>
					<span className="overview-count">{list.length}</span>
				</button>
				<span className="muted small mig-lead">{props.lead}</span>
				{hours !== undefined && (
					<label className="mig-hours small">
						<input
							type="number"
							min={0}
							max={1000}
							step={0.5}
							aria-label={`Hours for one component: ${props.label}`}
							value={hours}
							onChange={(e) => props.onHours(Math.max(0, Number(e.target.value) || 0))}
						/>{" "}
						h each · <strong>{list.length * hours} h</strong>
					</label>
				)}
			</header>
			{open && (
				<div className="block-table-wrap">
					<table className="block-table">
						<thead>
							<tr>
								<th>Component</th>
								<th>Built on</th>
								<th className="num">Used</th>
								<th>{kind === "decision" ? "Why" : "Becomes"}</th>
								<th />
							</tr>
						</thead>
						<tbody>
							{list.map((c) => (
								<tr key={c.resourceType}>
									<td>
										{c.title} <span className="muted small mono">{c.name}</span>
									</td>
									<td className="muted">{builtOn(c)}</td>
									<td className="num">
										{c.uses > 0 && `${c.uses} `}
										<span className="muted small">
											{c.uses
												? `on ${c.pages} ${c.pages === 1 ? "page" : "pages"}`
												: `in ${c.includedBy}`}
										</span>
									</td>
									<td className="mig-why">
										{kind === "none" && c.becomes}
										{(kind === "agent" || kind === "standard") && <code>{c.becomes}</code>}
										{kind === "decision" ? c.why : <span className="muted small"> {c.why}</span>}
									</td>
									<td className="num">
										{(kind === "agent" || kind === "decision") && (
											<button
												type="button"
												className="btn btn-ghost btn-sm"
												onClick={() => props.onAsk(c)}
											>
												<Icon name="chat" size={13} />{" "}
												{kind === "agent" ? "Migrate in chat" : "Ask in chat"}
											</button>
										)}
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}
		</section>
	);
}

/** `Core Teaser v2` for `core/wcm/components/teaser/v2/teaser`, else the type as it is. */
function builtOn(c: MigrationComponent): string {
	if (!c.builtOn) return "Own component";
	const core = /^core\/wcm\/components\/(.+?)\/(v\d+)\//.exec(c.builtOn);
	return core ? `Core ${core[1]} ${core[2]}` : c.builtOn;
}
