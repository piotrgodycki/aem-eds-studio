import type { MigrationComponent, MigrationHours, MigrationKind, MigrationScan } from "./api.js";

/** The four kinds in the order the screen shows them: the work first, the plain content last but one. */
export const KINDS: Array<{ kind: MigrationKind; label: string; lead: string }> = [
	{
		kind: "agent",
		label: "The agent ports it",
		lead: "Own markup or logic. The agent writes the block, you review it against the old page.",
	},
	{
		kind: "standard",
		label: "A standard block",
		lead: "A Core Component with a block in the block collection. Only the styling is yours.",
	},
	{
		kind: "none",
		label: "Nothing to build",
		lead: "Becomes plain content: a heading, a text, a picture, a section.",
	},
	{
		kind: "decision",
		label: "Needs a decision",
		lead: "Edge Delivery has no direct match. Someone decides before any work starts.",
	},
];

export const PLATFORMS: Record<MigrationScan["platform"], string> = {
	cloud: "AEM as a Cloud Service",
	"6.5": "AEM 6.5",
	unknown: "AEM",
};

/** On a page, or included by a component that is: a cart in the header is in no content. */
export const isUsed = (c: MigrationComponent): boolean => c.uses > 0 || c.includedBy !== undefined;

/** The components in use, by kind. The rest are on no page and stay behind. */
export function inUse(scan: MigrationScan): Record<MigrationKind, MigrationComponent[]> {
	const used = scan.components.filter(isUsed);
	const of = (kind: MigrationKind) => used.filter((c) => c.kind === kind);
	return {
		agent: of("agent"),
		standard: of("standard"),
		none: of("none"),
		decision: of("decision"),
	};
}

/** Hours for the components that take work. Decisions are not counted until someone decides. */
export function estimate(scan: MigrationScan, hours: MigrationHours): number {
	const used = inUse(scan);
	return used.agent.length * hours.agent + used.standard.length * hours.standard;
}

const used = (c: MigrationComponent): string =>
	c.uses
		? `${c.uses} on ${c.pages} ${c.pages === 1 ? "page" : "pages"}`
		: `included by ${c.includedBy}`;

/** The scan as plain text, for an estimate sent to a client or pasted into a ticket. */
export function estimateText(name: string, scan: MigrationScan, hours: MigrationHours): string {
	const groups = inUse(scan);
	const lines = [`Migration of ${name} (${PLATFORMS[scan.platform]}) to Edge Delivery`, ""];
	for (const { kind, label } of KINDS) {
		const list = groups[kind];
		if (!list.length) continue;
		const each = kind === "agent" || kind === "standard" ? hours[kind] : 0;
		lines.push(
			each
				? `${label}: ${list.length} x ${each} h = ${list.length * each} h`
				: `${label}: ${list.length}`,
		);
		for (const c of list)
			lines.push(`- ${c.title} (${used(c)})${kind === "decision" && c.why ? `: ${c.why}` : ""}`);
		lines.push("");
	}
	lines.push(`Components: ${estimate(scan, hours)} h`);
	lines.push(
		`Not in this estimate: ${scan.pages} pages of content, ${scan.templates.editable + scan.templates.static} templates, ${scan.styles} styles, ${scan.redirects} redirects, and the ${groups.decision.length} decisions above.`,
	);
	return lines.join("\n");
}

/** The words that start the chat about one component. */
export function chatRequest(source: string, c: MigrationComponent): string {
	if (c.kind === "decision")
		return `The AEM component ${c.title} (${c.path} in ${source}) has no direct match on Edge Delivery. ${c.why ?? ""} It is used ${used(c)}. What are our options? `;
	return `Migrate the AEM component ${c.title} (${c.path} in ${source}) to a block named ${c.becomes ?? c.name}. Read its HTL, dialog and Sling Model first. `;
}
