import { useEffect } from "react";
import { createPortal } from "react-dom";
import { FirstStepsList } from "./FirstStepsList.js";
import { Icon } from "./Icon.js";
import { startTour } from "./roleTours.js";
import { href } from "./router.js";
import { ROLES, useWorkRole, type WorkRole } from "./workRole.js";

/**
 * Help: every role's tour, to open again or to see how a colleague works, the
 * studio's setup guide, and the first steps of the person's own role. A tour runs on a project's Home, so it needs a project.
 */
export function HelpDialog(props: {
	/** The project on screen, else the first one, else none yet. */
	projectId?: string;
	onSetup: () => void;
	onClose: () => void;
}) {
	const [role, setRole] = useWorkRole();
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => e.key === "Escape" && props.onClose();
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [props.onClose]);
	const run = (r: WorkRole) => {
		if (!props.projectId) return;
		// The tour points at the role's own Home, so the studio switches to that role.
		setRole(r);
		location.hash = href.home(props.projectId);
		props.onClose();
		startTour(r);
	};
	return createPortal(
		<div className="dialog-backdrop">
			<dialog open className="dialog panel help" aria-modal="true" aria-labelledby="help-title">
				<span className="eyebrow">
					<Icon name="help" size={13} /> Help
				</span>
				<h2 id="help-title">Tours of the studio</h2>
				<p className="muted">
					A tour takes a minute and points at the screen as it goes. Each role has its own.
				</p>
				<ul className="help-list">
					{ROLES.map(([r, name]) => (
						<li key={r}>
							<button type="button" disabled={!props.projectId} onClick={() => run(r)}>
								<strong>{name} tour</strong>
								<span className="muted small">
									{r === role ? "Your role" : `Switches the studio to ${name}`}
								</span>
							</button>
						</li>
					))}
					<li>
						<button type="button" onClick={props.onSetup}>
							<strong>Set up the studio</strong>
							<span className="muted small">The agent and your first project</span>
						</button>
					</li>
				</ul>
				{!props.projectId && <p className="muted small">Add a project to take a role's tour.</p>}
				{props.projectId && role && (
					<>
						<h3>Your first steps</h3>
						<FirstStepsList role={role} projectId={props.projectId} onOpen={props.onClose} />
					</>
				)}
				<button type="button" className="btn btn-ghost dialog-close" onClick={props.onClose}>
					Close
				</button>
			</dialog>
		</div>,
		document.body,
	);
}
