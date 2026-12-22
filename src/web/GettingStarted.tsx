import { FIRST_STEPS, useFirstSteps } from "./firstSteps.js";
import { Icon } from "./Icon.js";
import { startTour } from "./roleTours.js";
import { ROLES, type WorkRole } from "./workRole.js";

/**
 * Getting started, on top of Home: the role's first steps, ticked as the person
 * does them. It goes away once every step is done, or when hidden.
 */
export function GettingStarted(props: { role: WorkRole; projectId: string }) {
	const { done, hidden, hide } = useFirstSteps(props.role);
	const steps = FIRST_STEPS[props.role];
	const left = steps.filter((s) => !done.has(s.id));
	if (hidden || left.length === 0) return null;
	const name = ROLES.find(([r]) => r === props.role)?.[1];
	const next = left[0];
	return (
		<section className="home-box started" data-tour="home-started">
			<div className="started-head">
				<span className="label">Getting started as {name}</span>
				<span className="muted small push-right">
					{steps.length - left.length + 1} of {steps.length + 1}
				</span>
				<button
					type="button"
					className="btn btn-ghost btn-sm"
					onClick={() => startTour(props.role)}
				>
					Show me around
				</button>
				<button type="button" className="btn btn-ghost btn-sm" onClick={hide}>
					Hide
				</button>
			</div>
			<ol className="started-steps">
				<li className="done">
					<span className="started-mark">
						<Icon name="check" size={12} />
					</span>
					<strong>Pick your role</strong>
					<span className="muted small">{name}</span>
				</li>
				{steps.map((s, n) => {
					const isDone = done.has(s.id);
					return (
						<li key={s.id} className={isDone ? "done" : s === next ? "next" : ""}>
							<span className="started-mark">
								{isDone ? <Icon name="check" size={12} /> : n + 2}
							</span>
							{isDone ? (
								<strong>{s.title}</strong>
							) : (
								<a href={s.link(props.projectId)}>{s.title}</a>
							)}
							<span className="muted small">{s.hint}</span>
						</li>
					);
				})}
			</ol>
		</section>
	);
}
