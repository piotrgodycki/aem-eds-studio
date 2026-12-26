import type { OpenedPull } from "./api.js";

/** The link to a pull request the studio opened, with what GitHub refused about it. */
export function PullLink(props: { pull: OpenedPull }) {
	const { number, url, warning } = props.pull;
	return (
		<>
			<a href={url} target="_blank" rel="noreferrer">
				Pull request #{number} ↗
			</a>
			{warning && <span className="warn-text"> {warning.replace(/\.?$/, ".")}</span>}
		</>
	);
}
