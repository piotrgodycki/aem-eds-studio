import type { IssueKind } from "./api.js";
import { Icon } from "./Icon.js";

/** The four kinds of issue, in the order the form and the templates show them. */
export const ISSUE_KINDS: Array<{ kind: IssueKind; name: string; hint: string }> = [
	{ kind: "epic", name: "Epic", hint: "A big goal, many issues" },
	{ kind: "feature", name: "Feature", hint: "Something new" },
	{ kind: "bug", name: "Bug", hint: "Something is broken" },
	{ kind: "task", name: "Task", hint: "A job to do" },
];

/** A kind's icon on its own colour, the same wherever the kind shows. */
export function KindIcon(props: { kind: IssueKind; small?: boolean }) {
	return (
		<span className={`kind-icon kind-${props.kind}${props.small ? " kind-icon-sm" : ""}`}>
			<Icon name={props.kind} size={props.small ? 12 : 16} />
		</span>
	);
}
