/**
 * A kind's issue template as the New issue form uses it. The template is Markdown:
 * headings in order, each with a line below it that says what belongs there.
 */

const HEADING = /^#{1,6}\s+(.*)$/;

/** The hint under each heading, by the heading's text, without its list marker. */
export function templateHints(sections: string): Record<string, string> {
	const hints: Record<string, string> = {};
	let heading = "";
	for (const line of sections.split("\n")) {
		const h = HEADING.exec(line);
		if (h) heading = h[1].trim();
		else if (heading && line.trim() && !hints[heading])
			hints[heading] = line.trim().replace(/^(?:[-*]\s+(?:\[[ x]\]\s+)?|\d+[.)]\s+)/i, "");
	}
	return hints;
}

/** The template's headings alone: what a new issue's text starts as. */
export const templateSkeleton = (sections: string): string =>
	sections
		.split("\n")
		.filter((line) => HEADING.test(line))
		.map((line) => `## ${HEADING.exec(line)?.[1].trim()}`)
		.join("\n\n");

/** Whether the text says more than the template's headings do. */
export const hasOwnText = (body: string): boolean =>
	body.split("\n").some((line) => line.trim() && !HEADING.test(line));
