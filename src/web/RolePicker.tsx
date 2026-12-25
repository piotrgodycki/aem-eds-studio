import { startTour } from "./roleTours.js";
import { href } from "./router.js";
import { ROLES, useWorkRole, type WorkRole } from "./workRole.js";

/**
 * The role in the side menu's foot: the role of the person at this device. Picking
 * one opens that role's Home of the project on screen, if any, with the role's tour
 * the first time. Nothing is locked by it.
 */
export function RolePicker(props: { projectId?: string }) {
	const [role, setRole] = useWorkRole();
	return (
		<select
			className="role-picker"
			aria-label="You work as"
			title="You work as"
			value={role ?? ""}
			onChange={(e) => {
				const r = e.target.value as WorkRole;
				setRole(r);
				if (!props.projectId) return;
				location.hash = href.home(props.projectId);
				startTour(r, true);
			}}
		>
			{!role && <option value="">Pick your role</option>}
			{ROLES.map(([r, label]) => (
				<option key={r} value={r}>
					{label}
				</option>
			))}
		</select>
	);
}
