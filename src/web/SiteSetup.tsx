import { useEffect, useState } from "react";
import { api, type Project } from "./api.js";
import { useContent } from "./ContentLink.js";
import { useEnvironment } from "./environments.js";
import { fontNames } from "./fontNames.js";
import { Icon } from "./Icon.js";
import { href } from "./router.js";
import { Refresh, useInventory } from "./useInventory.js";

/** The Setup screen (SetupPanel.tsx is the studio's own setup): how the project is built, one fact a row, each leading to where it lives. */
export function SiteSetup(props: { project: Project }) {
	const { inv, error, busy, read } = useInventory(props.project.id);
	const content = useContent(props.project);
	const link = useEnvironment(props.project)?.content ?? content?.link;
	if (!inv) return <p className="muted">{error || "Reading the project…"}</p>;
	const id = props.project.id;
	const ue = inv.kind === "universal-editor";
	const noPreview = inv.blocks.filter((b) => !b.preview).length;
	const withVariants = inv.blocks.filter((b) => b.variants.length > 0).length;
	const fonts = fontNames(inv.styles.fonts);
	return (
		<div className="overview">
			{error && <p className="error small">{error}</p>}
			<div className="setup-card">
				<div className="setup-card-head">
					<span className="label">From the repository</span>
					<Refresh busy={busy} onClick={() => void read()} />
				</div>
				<dl className="setup-rows">
					<Row
						label="Content"
						action={
							link && (
								<a
									className="btn btn-ghost btn-sm"
									href={link.url}
									target="_blank"
									rel="noreferrer"
								>
									Open <Icon name="external" size={13} />
								</a>
							)
						}
					>
						<strong>{inv.content?.source ?? "No fstab.yaml"}</strong>
						{inv.content?.url && (
							<span className="muted small mono setup-url">{inv.content.url}</span>
						)}
					</Row>
					<Row
						label="Blocks"
						action={
							<a className="btn btn-ghost btn-sm" href={href.blocks(id)}>
								Blocks <Icon name="forward" size={13} />
							</a>
						}
					>
						<strong>{inv.blocks.length}</strong>
						<span className="muted small">
							{withVariants} with variants
							{noPreview > 0 && <span className="warn-text"> · {noPreview} without a preview</span>}
						</span>
					</Row>
					{ue && (
						<Row label="Universal Editor" hint="What an author can add and edit.">
							<strong>{inv.components.definitions} components</strong>
							<span className="muted small">
								{inv.components.models} models · {inv.components.filters} filters
							</span>
						</Row>
					)}
					<Row
						label="Design tokens"
						action={
							<a className="btn btn-ghost btn-sm" href={href.code(id, "styles/styles.css")}>
								styles.css <Icon name="forward" size={13} />
							</a>
						}
					>
						<strong>{inv.styles.tokens}</strong>
					</Row>
					<Row label="Fonts">
						{fonts.shown.length ? (
							<span className="setup-chips">
								{fonts.shown.map((f) => (
									<span key={f} className="setup-chip">
										{f}
									</span>
								))}
								{fonts.fallbacks > 0 && (
									<span className="muted small">
										+ {fonts.fallbacks} fallback {fonts.fallbacks === 1 ? "face" : "faces"}
									</span>
								)}
							</span>
						) : (
							<span className="muted">System fonts only</span>
						)}
					</Row>
					<IconsRow projectId={id} count={inv.icons} />
				</dl>
			</div>
		</div>
	);
}

function Row(props: {
	label: string;
	/** Only where the value alone does not say what the row is. */
	hint?: string;
	action?: React.ReactNode;
	children: React.ReactNode;
}) {
	return (
		<div className="setup-row">
			<dt>
				{props.label}
				{props.hint && <span className="muted small">{props.hint}</span>}
			</dt>
			<dd>{props.children}</dd>
			<span className="setup-row-action">{props.action}</span>
		</div>
	);
}

/** Icons folds open to every picture in icons/, on a light or a dark tile, with its name under it. */
function IconsRow(props: { projectId: string; count: number }) {
	const [open, setOpen] = useState(false);
	const [icons, setIcons] = useState<string[] | null>(null);
	const [error, setError] = useState("");
	const [find, setFind] = useState("");
	const [dark, setDark] = useState(false);
	useEffect(() => {
		if (!open) return;
		api.icons(props.projectId).then(setIcons, (e: Error) => setError(e.message));
	}, [open, props.projectId]);
	const count = icons?.length ?? props.count;
	const shown = (icons ?? []).filter((n) => n.toLowerCase().includes(find.trim().toLowerCase()));
	return (
		<>
			<Row
				label="Icons"
				action={
					count > 0 && (
						<button
							type="button"
							className="btn btn-ghost btn-sm"
							aria-expanded={open}
							onClick={() => setOpen(!open)}
						>
							{open ? "Hide" : "Show"}{" "}
							<Icon name="chevron" size={13} className={open ? "flip" : undefined} />
						</button>
					)
				}
			>
				<strong>{count}</strong>
			</Row>
			{open && (
				<div className="setup-icons">
					{error && <p className="error small">{error}</p>}
					{icons && (
						<div className="setup-icons-bar">
							<input
								type="search"
								placeholder="Find an icon"
								aria-label="Find an icon"
								value={find}
								onChange={(e) => setFind(e.target.value)}
							/>
							<fieldset className="seg">
								<legend className="sr-only">Background</legend>
								<button
									type="button"
									className={dark ? undefined : "on"}
									aria-pressed={!dark}
									onClick={() => setDark(false)}
								>
									Light
								</button>
								<button
									type="button"
									className={dark ? "on" : undefined}
									aria-pressed={dark}
									onClick={() => setDark(true)}
								>
									Dark
								</button>
							</fieldset>
						</div>
					)}
					{!icons && !error && <p className="muted small">Reading icons/…</p>}
					{icons && !shown.length && <p className="muted small">No icon has that in its name.</p>}
					<ul className={dark ? "setup-icon-grid on-dark" : "setup-icon-grid"}>
						{shown.map((name) => (
							<li key={name}>
								<a href={href.code(props.projectId, `icons/${name}`)} title={`icons/${name}`}>
									<span className="setup-icon-tile">
										<img src={api.iconImage(props.projectId, name)} alt="" loading="lazy" />
									</span>
									<span className="small setup-icon-name">{name}</span>
								</a>
							</li>
						))}
					</ul>
				</div>
			)}
		</>
	);
}
