import type { Project } from "./api.js";
import { useContent } from "./ContentLink.js";
import { fontNames } from "./fontNames.js";
import { Icon } from "./Icon.js";
import { href } from "./router.js";
import { Refresh, useInventory } from "./useInventory.js";

/** The Setup screen (SetupPanel.tsx is the studio's own setup): how the project is built, one fact a row, each leading to where it lives. */
export function SiteSetup(props: { project: Project }) {
	const { inv, error, busy, read } = useInventory(props.project.id);
	const content = useContent(props.project);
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
					<Row label="Authoring" hint="How authors edit pages.">
						<strong>{ue ? "Universal Editor" : "Document-based"}</strong>
					</Row>
					<Row
						label="Content"
						hint="Where the pages are kept."
						action={
							content?.link && (
								<a
									className="btn btn-ghost btn-sm"
									href={content.link.url}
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
						hint="The folders in blocks/."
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
						hint="CSS variables in styles/."
						action={
							<a className="btn btn-ghost btn-sm" href={href.code(id, "styles/styles.css")}>
								styles.css <Icon name="forward" size={13} />
							</a>
						}
					>
						<strong>{inv.styles.tokens}</strong>
					</Row>
					<Row label="Fonts" hint="Loaded by the site.">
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
					<Row label="Icons" hint="SVG files in icons/.">
						<strong>{inv.icons}</strong>
					</Row>
				</dl>
			</div>
		</div>
	);
}

function Row(props: {
	label: string;
	hint: string;
	action?: React.ReactNode;
	children: React.ReactNode;
}) {
	return (
		<div className="setup-row">
			<dt>
				{props.label}
				<span className="muted small">{props.hint}</span>
			</dt>
			<dd>{props.children}</dd>
			<span className="setup-row-action">{props.action}</span>
		</div>
	);
}
