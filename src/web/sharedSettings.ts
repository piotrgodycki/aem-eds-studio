import type { SharedField, SharedSettings } from "./api.js";
import type { IconName } from "./Icon.js";
import { ISSUE_KINDS } from "./issueKinds.js";
import { AGENTS } from "./ModelPicker.js";

/** The settings a team shares, in the order Project settings lists them. */
export const SHARED: Array<{ field: SharedField; icon: IconName; label: string }> = [
	{ field: "model", icon: "agent", label: "Default agent" },
	{ field: "ticketKey", icon: "board", label: "Ticket key" },
	{ field: "tracker", icon: "bug", label: "Tracker" },
	{ field: "issueTemplates", icon: "draft", label: "Issue templates" },
	{ field: "content", icon: "globe", label: "Content link" },
	{ field: "environments", icon: "globe", label: "Environments" },
	{ field: "rumDomain", icon: "gauge", label: "RUM domain" },
	{ field: "linked", icon: "branch", label: "Linked repositories" },
	{ field: "migrationHours", icon: "history", label: "Migration hours" },
];

export const labels = (fields: SharedField[]): string =>
	SHARED.filter((s) => fields.includes(s.field))
		.map((s) => s.label)
		.join(", ");

const host = (url: string) => new URL(url).host;

function text(s: SharedSettings, field: SharedField): string | undefined {
	switch (field) {
		case "model":
			return (
				s.model &&
				[AGENTS.find((a) => a.id === s.model?.agent)?.label, s.model.model]
					.filter(Boolean)
					.join(", ")
			);
		case "tracker":
			if (!s.tracker) return undefined;
			return s.tracker.kind === "jira"
				? `Jira at ${host(s.tracker.site)}`
				: `Azure DevOps, ${s.tracker.project}`;
		case "issueTemplates": {
			const own = ISSUE_KINDS.filter((k) => s.issueTemplates?.[k.kind]).map((k) => k.name);
			return own.length ? `${own.join(", ")} changed` : undefined;
		}
		case "content":
			return s.content && (s.content.source === "da" ? "Document Authoring" : host(s.content.url));
		case "environments":
			return s.environments?.map((e) => e.name).join(", ");
		case "linked":
			return s.linked?.map((l) => l.repo).join(", ");
		case "migrationHours":
			return (
				s.migrationHours &&
				`Agent ${s.migrationHours.agent} h, standard block ${s.migrationHours.standard} h`
			);
		default:
			return s[field];
	}
}

/** A setting in a few words, for a list. */
export const inWords = (s: SharedSettings, field: SharedField): string =>
	text(s, field) ?? (field === "tracker" ? "GitHub Issues" : "Not set");

/** What a file brings, next to what is here. Two values that read the same differ in their details. */
export function changeInWords(now: SharedSettings, next: SharedSettings, field: SharedField) {
	const [before, after] = [inWords(now, field), inWords(next, field)];
	return { before, after: before === after ? `${after}, with other details` : after };
}
