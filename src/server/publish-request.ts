/**
 * Asking a developer to publish a page: where a site lets only developers put
 * pages live (AEM's publish role), a content author's accepted change waits as
 * a GitHub issue the Releases screen can publish from.
 */

/** The label the work board looks for. */
export const PUBLISH_LABEL = "publish-request";

const TITLE = /^Publish (\/\S*)$/;

/** The issue's title, from which the board reads the page back. */
export function publishTitle(path: string): string {
	return `Publish ${path}`;
}

/** The page a publish request is about, or null when the title isn't one. */
export function pathFromTitle(title: string): string | null {
	return TITLE.exec(title.trim())?.[1] ?? null;
}

/** What the developer reads: the page, its preview, the change and who asked. */
export function publishBody(r: {
	path: string;
	preview?: string | null;
	change?: string;
	by?: string | null;
}): string {
	const lines = [
		`Please publish \`${r.path}\`. It is saved and previewed, but publishing needs the publish role on the site.`,
		"",
	];
	if (r.preview) lines.push(`**Preview:** ${r.preview}`);
	if (r.change) lines.push(`**The change:** ${r.change.replace(/\s+/g, " ").slice(0, 500)}`);
	if (r.by) lines.push(`**Asked by:** @${r.by}`);
	lines.push(
		"",
		"Publish it from the studio's Releases screen, or with `eds publish` and the page's path.",
	);
	return lines.join("\n");
}
