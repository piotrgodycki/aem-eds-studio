import { useCallback, useEffect, useState } from "react";
import {
	api,
	type MigrationComponent,
	type MigrationHours,
	type MigrationKind,
	type Migration as MigrationResult,
	type Project,
} from "./api.js";
import { startMessage } from "./chatAttachments.js";
import { Icon } from "./Icon.js";
import {
	chatRequest,
	estimate,
	estimateText,
	inUse,
	isUsed,
	KINDS,
	PLATFORMS,
} from "./migrationEstimate.js";
import { href } from "./router.js";
import { Refresh } from "./useInventory.js";

/**
 * The Migration screen: the AEM project among the linked repositories, as
 * `eds migrate scan` reads it. What each component becomes, how long it takes
 * by the team's own hours, and the rest of the project.
 */
export function Migration(props: { project: Project; onLink?: () => void }) {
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
	if (!source) return <NoSource result={result} onLink={props.onLink} />;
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
					<Rest label="Templates" hint="Each becomes a page template.">
						<strong>{scan.templates.editable + scan.templates.static}</strong>
						<span className="muted small">
							{scan.templates.editable} editable, {scan.templates.static} static, {scan.policies}{" "}
							policies
						</span>
					</Rest>
					<Rest label="Styles" hint="Style System and stylesheets.">
						<strong>{scan.styles}</strong>
						<span className="muted small">
							styles an author can pick become block variants. {scan.stylesheets} SCSS or LESS files
							to compile.
						</span>
					</Rest>
					<Rest label="Header and footer" hint="Kept in Experience Fragments.">
						<strong>{scan.fragments}</strong>
						<span className="muted small">fragments, one per language and variation.</span>
					</Rest>
					<Rest label="Redirects" hint="Dispatcher rules.">
						<strong>{scan.redirects}</strong>
						<span className="muted small">rules to move into the redirects sheet.</span>
					</Rest>
					<Rest label="Backend" hint="Java that runs in AEM.">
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

/** No AEM project to show: nothing linked, or nothing linked is one. */
function NoSource(props: { result: MigrationResult; onLink?: () => void }) {
	const { linked, error } = props.result;
	return (
		<div className="empty">
			<strong>
				{linked ? "None of the linked repositories is an AEM project" : "Link the AEM project"}
			</strong>
			<p className="muted">
				The studio reads the AEM project's code: its components, templates, content and dispatcher
				rules. Add its repository or folder under Linked repositories.
			</p>
			{linked > 0 && error && <p className="muted small">{error}</p>}
			{props.onLink && (
				<p>
					<button type="button" className="btn" onClick={props.onLink}>
						Open Linked repositories
					</button>
				</p>
			)}
		</div>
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

function Rest(props: { label: string; hint: string; children: React.ReactNode }) {
	return (
		<div className="setup-row">
			<dt>
				{props.label}
				<span className="muted small">{props.hint}</span>
			</dt>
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
