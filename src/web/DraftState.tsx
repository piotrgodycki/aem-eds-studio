import type { Draft } from "./api.js";

/** Where an open draft stands: in review, and whether its last version has issues or its branch is behind. */
export function DraftState(props: { draft: Draft }) {
	const { draft } = props;
	if (draft.status === "accepted") return null;
	const last = draft.versions.at(-1);
	return (
		<>
			<span className="tag">in review</span>
			{last && !last.ok && <span className="tag warn">issues</span>}
			{!!draft.behind && (
				<span className="tag" title={`${draft.branch} is behind the default branch`}>
					{draft.behind} behind main
				</span>
			)}
		</>
	);
}
