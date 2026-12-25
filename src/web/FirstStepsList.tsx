import { FIRST_STEPS, useStepsDone } from "./firstSteps.js";
import { Icon } from "./Icon.js";
import type { WorkRole } from "./workRole.js";

/**
 * A role's first steps in Help: what to try, each ticked once the person has
 * done it. It stays out of the way: nothing shows it but opening Help.
 */
export function FirstStepsList(props: { role: WorkRole; projectId: string; onOpen: () => void }) {
	const done = useStepsDone();
	return (
		<ol className="first-steps">
			{FIRST_STEPS[props.role].map((s) => (
				<li key={s.id} className={done.has(s.id) ? "done" : ""}>
					<span className="first-step-mark">
						{done.has(s.id) && <Icon name="check" size={12} />}
					</span>
					<a href={s.link(props.projectId)} onClick={props.onOpen}>
						{s.title}
					</a>
					<span className="muted small">{s.hint}</span>
				</li>
			))}
		</ol>
	);
}
