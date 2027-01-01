import type { ReactNode } from "react";
import { Icon } from "./Icon.js";
import { KINDS } from "./migrationEstimate.js";

/**
 * Why the linked repositories gave no scan. One repository says its own reason,
 * which may be something else than not being an AEM project. Several say only
 * that none fits, because the reason that came back is the last one's alone.
 */
export function noScanNote(linked: number, reason?: string): string {
	if (linked === 1) return reason || "The linked repository is not an AEM project.";
	return `None of the ${linked} linked repositories is an AEM project.`;
}

/**
 * The Migration screen before it has an AEM project: what it will give, and
 * the way to link one here, so nobody has to find Linked repositories first.
 */
export function MigrationStart(props: {
	/** How many repositories the project links, none of them an AEM project. */
	linked: number;
	/** The CLI's reason why a linked repository is no AEM project. */
	reason?: string;
	/** Why the last read failed, which is not a scan's answer. */
	error?: string;
	/** The linked repositories are being read. */
	reading?: boolean;
	/** Opens the picker. Missing away from the studio's computer, where nothing can be linked. */
	onAdd?: () => void;
	/** Reads the linked repositories again, after one was fixed or changed. */
	onRead?: () => void;
	/** The open picker, which takes the buttons' place. */
	picker?: ReactNode;
}) {
	const { linked, picker, reading } = props;
	return (
		<div className="overview migration">
			<div className="setup-card">
				<div className="mig-start-lead">
					<h2>See what the AEM project becomes on Edge Delivery</h2>
					<p className="muted">
						Link the AEM 6.5 or AEM as a Cloud Service project. The studio reads its code in a few
						seconds, with no agent, and changes nothing in it.
					</p>
					{reading ? (
						<p className="muted" role="status">
							Reading the AEM project…
						</p>
					) : (
						<>
							{props.error ? (
								<p className="error small">{props.error}</p>
							) : (
								linked > 0 && <p className="warn-text small">{noScanNote(linked, props.reason)}</p>
							)}
							{!props.onAdd && (
								<p className="muted small">Linking a repository works on the studio's computer.</p>
							)}
							{!picker && (
								<div className="row">
									{props.onAdd && (
										<button type="button" className="btn btn-accent" onClick={props.onAdd}>
											<Icon name="plus" size={14} /> Link the AEM project
										</button>
									)}
									{(linked > 0 || props.error) && props.onRead && (
										<button type="button" className="btn btn-ghost" onClick={props.onRead}>
											<Icon name="history" size={14} /> Read again
										</button>
									)}
								</div>
							)}
						</>
					)}
				</div>
				{picker && <div className="mig-start-pick">{picker}</div>}
				<ul className="mig-start-steps" aria-label="What you get">
					<li>
						<strong>Every component, sorted</strong>
						<ul className="mig-legend">
							{KINDS.map((k) => (
								<li key={k.kind} className={`mig-${k.kind}`}>
									<span className="mig-dot" /> {k.label}
								</li>
							))}
						</ul>
					</li>
					<li>
						<strong>An estimate in your own hours</strong>
						<span className="muted small">
							Set the hours for one component, copy the result into a quote.
						</span>
					</li>
					<li>
						<strong>The rest of the project</strong>
						<span className="muted small">
							Pages, templates, styles, redirects and the backend code that has no place on Edge
							Delivery.
						</span>
					</li>
				</ul>
			</div>
		</div>
	);
}
