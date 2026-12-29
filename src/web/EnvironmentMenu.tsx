import { useCallback, useRef, useState } from "react";
import type { Environment, Project } from "./api.js";
import { authorOf, pickEnvironment, useEnvironment } from "./environments.js";
import { Icon } from "./Icon.js";
import { useOutside } from "./useOutside.js";

/** An environment's name with its dot, yellow for the live one, so it is never taken for another. */
export function EnvironmentTag(props: { env: Environment }) {
	return (
		<span className={`env-tag${props.env.live ? " live" : ""}`}>
			<i aria-hidden="true" />
			<span className="env-name">{props.env.name}</span>
		</span>
	);
}

/** Which AEM the project's pages are edited in, and the way to another. Nothing with a single one. */
export function EnvironmentMenu(props: {
	project: Project;
	/** The screen is about what visitors get, so there is nothing to pick. */
	liveOnly: boolean;
	/** Opens the environments in Project settings, where they can be changed. */
	onEdit?: () => void;
}) {
	const { project } = props;
	const env = useEnvironment(project);
	const [open, setOpen] = useState(false);
	const box = useRef<HTMLDivElement>(null);
	const close = useCallback(() => setOpen(false), []);
	useOutside(box, open, close);
	const list = project.environments ?? [];
	const live = list.find((e) => e.live);
	if (!env || list.length < 2) return null;
	if (props.liveOnly && live)
		return (
			<span className="env-fixed small" title="This screen is always about the live site">
				<EnvironmentTag env={live} />
			</span>
		);
	return (
		<div className="env-menu" ref={box}>
			<button
				type="button"
				className={`btn btn-outline btn-sm env-btn${env.live ? " live" : ""}`}
				aria-expanded={open}
				title="The AEM environment you edit"
				onClick={() => setOpen(!open)}
			>
				<EnvironmentTag env={env} />
				<Icon name="chevron" size={13} />
			</button>
			{open && (
				<div className="branch-pop env-pop">
					<h3>Content environment</h3>
					{list.map((e) => (
						<button
							key={e.name}
							type="button"
							className={`env-row${e === env ? " on" : ""}`}
							aria-current={e === env || undefined}
							onClick={() => {
								pickEnvironment(project.id, e.name);
								close();
							}}
						>
							<span className="branch-check">{e === env && <Icon name="check" size={13} />}</span>
							<span className="env-where">
								<EnvironmentTag env={e} />
								<span className="mono muted">{authorOf(e.content)}</span>
							</span>
						</button>
					))}
					<p className="muted small env-note">
						Pages and texts differ. The code is the same: <code>main</code> runs on all of them.
					</p>
					{props.onEdit && (
						<button
							type="button"
							className="btn btn-ghost btn-sm branch-new"
							onClick={() => {
								close();
								props.onEdit?.();
							}}
						>
							<Icon name="settings" size={14} /> Edit environments
						</button>
					)}
				</div>
			)}
		</div>
	);
}
