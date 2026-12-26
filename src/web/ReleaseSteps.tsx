import type { ReactNode } from "react";
import type { Release, ReleaseStep } from "./api.js";
import { Icon } from "./Icon.js";

const TONE: Record<ReleaseStep["status"], string> = {
	waiting: "",
	running: "",
	done: "good",
	warn: "ni",
	failed: "poor",
	skipped: "",
};
const SAID: Record<ReleaseStep["status"], string> = {
	waiting: "Waiting",
	running: "Running",
	done: "Done",
	warn: "Look at this",
	failed: "Failed",
	skipped: "Not done",
};
const TIME = new Intl.DateTimeFormat(undefined, { timeStyle: "short" });

function mark(status: ReleaseStep["status"], place: number): ReactNode {
	if (status === "running") return <span className="spinner" />;
	if (status === "done") return <Icon name="check" size={13} />;
	if (status === "warn") return "!";
	if (status === "failed") return <Icon name="close" size={13} />;
	return status === "skipped" ? "–" : place;
}

/** A release's steps in order, each with how it went. */
export function ReleaseSteps(props: { steps: ReleaseStep[] }) {
	return (
		<ol className="release-steps">
			{props.steps.map((s, i) => (
				<li key={s.title}>
					<span className={`release-mark ${TONE[s.status]}`} aria-hidden="true">
						{mark(s.status, i + 1)}
					</span>
					<span className="release-main">
						<span>
							<span className="sr-only">{SAID[s.status]}: </span>
							{s.title}
						</span>
						{s.detail && <span className="muted small">{s.detail}</span>}
					</span>
					{s.at && (
						<time className="muted small" dateTime={s.at}>
							{TIME.format(new Date(s.at))}
						</time>
					)}
				</li>
			))}
		</ol>
	);
}

const DATE = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

/** When a release went out, by whom and with what. */
export const releaseLine = (r: Release) =>
	[
		DATE.format(new Date(r.at)),
		r.by,
		[...r.pulls.map((p) => `#${p.number}`), ...r.pages].join(", "),
	]
		.filter(Boolean)
		.join(" · ");
