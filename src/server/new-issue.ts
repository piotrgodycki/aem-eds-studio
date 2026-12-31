/**
 * A Manager's new issue from the Report. The person writes into the template of
 * its kind, the agent improves the text on request (eds issue write), and only
 * Create opens it: a GitHub issue in Markdown, a Jira issue in its wiki markup,
 * an Azure DevOps work item in HTML, and a message in Slack, one or several.
 */

import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { TicketFile } from "./tracker.js";
import { blockName, InputError, issueFiles } from "./validate.js";

export const ISSUE_KINDS = ["epic", "feature", "bug", "task"] as const;
export type IssueKind = (typeof ISSUE_KINDS)[number];

/** The tracker's own type for each kind (tracker.ts tries other names where a project lacks one). */
export const TICKET_TYPE = { epic: "Epic", feature: "Feature", bug: "Bug", task: "Task" } as const;

/** GitHub has no issue types of its own here, so an epic is an issue with this label. */
export const githubLabels = (kind: IssueKind): string[] => (kind === "epic" ? ["epic"] : []);

export const kindOf = (v: unknown): IssueKind => {
	const kind = ISSUE_KINDS.find((k) => k === v);
	if (!kind) throw new InputError("Pick Epic, Feature, Bug or Task.");
	return kind;
};

/** A kind's template: the headings in order with a hint under each, and rules for the agent. */
export interface IssueTemplate {
	sections: string;
	rules?: string;
}
/** The templates a project changed. A kind it left alone uses the default. */
export type IssueTemplates = Partial<Record<IssueKind, IssueTemplate>>;

export const DEFAULT_TEMPLATES: Record<IssueKind, IssueTemplate> = {
	epic: {
		sections: [
			"## Goal",
			"Why it matters, and for whom.",
			"",
			"## In scope",
			"- What it includes.",
			"",
			"## Out of scope",
			"- What it leaves out.",
			"",
			"## Done when",
			"- [ ] How we know it is finished.",
		].join("\n"),
	},
	feature: {
		sections: [
			"## Goal",
			"Who needs it and why.",
			"",
			"## What to build",
			"What the visitor or the author gets.",
			"",
			"## Acceptance criteria",
			"- [ ] What QA can check.",
		].join("\n"),
	},
	bug: {
		sections: [
			"## What happens",
			"What the visitor sees now.",
			"",
			"## Expected",
			"What they should see instead.",
			"",
			"## Steps to reproduce",
			"1. How to see it.",
			"",
			"## Where",
			"Page, device and browser.",
		].join("\n"),
	},
	task: {
		sections: [
			"## What to do",
			"The job, in a sentence or two.",
			"",
			"## Done when",
			"- [ ] How we know it is finished.",
		].join("\n"),
	},
};

/** A template as the Manager saved it: it needs at least one heading for the agent to follow. */
export function issueTemplate(v: unknown): IssueTemplate {
	const b = (v ?? {}) as Record<string, unknown>;
	const sections = typeof b.sections === "string" ? b.sections.trim().slice(0, 4000) : "";
	if (!/^#{1,6}\s+\S/m.test(sections))
		throw new InputError("A template needs at least one heading.");
	const rules = typeof b.rules === "string" ? b.rules.trim().slice(0, 2000) : "";
	return { sections, ...(rules ? { rules } : {}) };
}

/** A template that says what the default does is not kept as the project's own. */
export const isDefaultTemplate = (kind: IssueKind, t: IssueTemplate): boolean =>
	!t.rules && t.sections === DEFAULT_TEMPLATES[kind].sections;

/** The template a kind is written with: the project's own, else the default. */
export const templateFor = (own: IssueTemplates | undefined, kind: IssueKind): IssueTemplate =>
	own?.[kind] ?? DEFAULT_TEMPLATES[kind];

/** Every kind's template for the page, with whether the project changed it. */
export const templatesFor = (own: IssueTemplates | undefined) =>
	Object.fromEntries(
		ISSUE_KINDS.map((k) => [k, { rules: "", ...templateFor(own, k), edited: !!own?.[k] }]),
	) as Record<IssueKind, Required<IssueTemplate> & { edited: boolean }>;

/** Where an accepted issue can go: GitHub, the project's tracker and Slack. */
export const ISSUE_TARGETS = ["github", "tracker", "slack"] as const;
export type IssueTarget = (typeof ISSUE_TARGETS)[number];

/** The places the person ticked. None given means the old rule: the tracker, else GitHub. */
export function issueTargets(v: unknown, hasTracker: boolean): IssueTarget[] {
	if (v === undefined) return [hasTracker ? "tracker" : "github"];
	const picked = Array.isArray(v) ? ISSUE_TARGETS.filter((t) => v.includes(t)) : [];
	if (!picked.length) throw new InputError("Pick where the issue goes.");
	return picked;
}

const slackEscape = (v: string) =>
	v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * The Slack message for a new issue: its kind and title, then the links to what
 * was opened. With nothing opened (Slack alone) the text itself goes instead.
 */
export function slackText(
	issue: { kind: IssueKind; title: string; body: string },
	opened: Array<{ label: string; url: string }>,
): string {
	const head = `*New ${issue.kind}: ${slackEscape(issue.title)}*`;
	if (opened.length)
		return [head, ...opened.map((o) => `<${o.url}|${slackEscape(o.label)}>`)].join("\n");
	const text = issue.body
		.replace(/^#{1,6}\s+(.*)$/gm, "*$1*")
		.replace(/\*\*([^*\n]+)\*\*/g, "*$1*");
	return `${head}\n${slackEscape(text).slice(0, 2500)}`;
}

/** Post a message through the project's Slack incoming webhook. */
export async function postToSlack(
	webhook: string,
	text: string,
	f: typeof fetch = fetch,
): Promise<void> {
	const res = await f(webhook, {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ text }),
	});
	if (!res.ok) throw new Error(`Slack refused the message (${res.status}). Check the webhook.`);
}

const titleOf = (v: unknown): string => {
	const title = typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 200) : "";
	if (!title) throw new InputError("Give the issue a title.");
	return title;
};

/** The notes the agent writes from: a kind, a title, plain-text notes and maybe a block. */
export function issueNotes(v: unknown) {
	const b = (v ?? {}) as Record<string, unknown>;
	return {
		kind: kindOf(b.kind),
		title: titleOf(b.title),
		notes: typeof b.details === "string" ? b.details.trim().slice(0, 5000) : "",
		...(b.block ? { block: blockName(b.block) } : {}),
		...changeOf(b),
	};
}

/** A change to an issue already written: the text so far and what the person asks. */
function changeOf(b: Record<string, unknown>) {
	const current = b.current as { title?: unknown; body?: unknown } | undefined;
	const change = typeof b.change === "string" ? b.change.trim().slice(0, 2000) : "";
	if (!change || typeof current?.title !== "string" || typeof current.body !== "string") return {};
	return {
		current: { title: current.title.slice(0, 200), body: current.body.slice(0, 20000) },
		change,
	};
}

/** The text the person accepted: a kind, a title and the Markdown body. */
export function acceptedIssue(v: unknown) {
	const b = (v ?? {}) as Record<string, unknown>;
	const body = typeof b.body === "string" ? b.body.trim().slice(0, 20000) : "";
	if (!body) throw new InputError("The issue has no text yet. Write it first.");
	return { kind: kindOf(b.kind), title: titleOf(b.title), body };
}

/** For an issue a crawl wrote, with no agent and no notes. */
const FOUND_FOOTER = "Found by a crawl in EDSX Studio.";
const FOOTER = "Written with EDSX Studio's agent from the Manager's notes, and accepted by them.";
const footer = (found: boolean) => (found ? FOUND_FOOTER : FOOTER);

export const githubBody = (markdown: string, found = false) =>
	`${markdown}\n\n---\n_${footer(found)}_`;

/** The Markdown agents write (headings, lists, checklists, bold, code), in Jira's wiki markup. */
export function jiraBody(markdown: string, found = false): string {
	const inline = (s: string) =>
		s
			.replace(/[{}[\]|]/g, " ")
			.replace(/`([^`]+)`/g, "{{$1}}")
			.replace(/\*\*([^*]+)\*\*/g, "*$1*");
	const lines = markdown.split("\n").map((line) => {
		const heading = /^(#{1,6})\s+(.*)$/.exec(line);
		if (heading) return `h${Math.min(heading[1].length + 1, 6)}. ${inline(heading[2])}`;
		const check = /^\s*[-*]\s+\[( |x)\]\s+(.*)$/i.exec(line);
		if (check) return `* ${check[1].trim() ? "(/)" : "(x)"} ${inline(check[2])}`;
		const bullet = /^\s*[-*]\s+(.*)$/.exec(line);
		if (bullet) return `* ${inline(bullet[1])}`;
		const numbered = /^\s*\d+\.\s+(.*)$/.exec(line);
		if (numbered) return `# ${inline(numbered[1])}`;
		return inline(line);
	});
	return `${lines.join("\n")}\n\n_${footer(found)}_`;
}

const escapeHtml = (v: string) =>
	v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The same Markdown as HTML for Azure DevOps, the person's text escaped first. */
export function htmlBody(markdown: string, found = false): string {
	const inline = (s: string) =>
		escapeHtml(s)
			.replace(/`([^`]+)`/g, "<code>$1</code>")
			.replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");
	const out: string[] = [];
	let list: "ul" | "ol" | null = null;
	const close = () => {
		if (list) out.push(`</${list}>`);
		list = null;
	};
	const item = (kind: "ul" | "ol", html: string) => {
		if (list !== kind) {
			close();
			out.push(`<${kind}>`);
			list = kind;
		}
		out.push(`<li>${html}</li>`);
	};
	for (const line of markdown.split("\n")) {
		const heading = /^(#{1,6})\s+(.*)$/.exec(line);
		const check = /^\s*[-*]\s+\[( |x)\]\s+(.*)$/i.exec(line);
		const bullet = /^\s*[-*]\s+(.*)$/.exec(line);
		const numbered = /^\s*\d+\.\s+(.*)$/.exec(line);
		if (heading) {
			close();
			out.push(
				`<h${Math.min(heading[1].length + 1, 6)}>${inline(heading[2])}</h${Math.min(heading[1].length + 1, 6)}>`,
			);
		} else if (check) item("ul", `${check[1].trim() ? "☑" : "☐"} ${inline(check[2])}`);
		else if (bullet) item("ul", inline(bullet[1]));
		else if (numbered) item("ol", inline(numbered[1]));
		else if (line.trim()) {
			close();
			out.push(`<p>${inline(line)}</p>`);
		} else close();
	}
	close();
	out.push(`<p><i>${footer(found)}</i></p>`);
	return out.join("");
}

/** A new issue's files live in the project, where the agent may read them, until Create. */
export const issueFilesDir = (id: string) => path.join("tmp", "eds-cli", "issues", id);

const TYPES: Record<string, string> = {
	".png": "image/png",
	".jpg": "image/jpeg",
	".jpeg": "image/jpeg",
	".webp": "image/webp",
	".gif": "image/gif",
	".svg": "image/svg+xml",
	".pdf": "application/pdf",
};
const typeOf = (name: string) => TYPES[path.extname(name).toLowerCase()] ?? "text/plain";

/** The files the page sent as a tracker takes them, numbered so two with one name stay apart. */
export const ticketFiles = (raw: unknown): TicketFile[] =>
	issueFiles(raw).map((f, i) => {
		const name = `${i + 1}-${f.name.replace(/[^\w.-]/g, "-")}`;
		return { name, bytes: f.bytes, type: typeOf(name) };
	});

/** Save the files the page sent; their folder's id and their paths for the agent. */
export async function saveIssueFiles(
	projectPath: string,
	raw: unknown,
): Promise<{ id: string; paths: string[] } | null> {
	const files = issueFiles(raw);
	if (!files.length) return null;
	const id = `${Date.now()}-${randomBytes(3).toString("hex")}`;
	const dir = issueFilesDir(id);
	await mkdir(path.join(projectPath, dir), { recursive: true });
	const paths: string[] = [];
	for (const [i, f] of files.entries()) {
		// A number first keeps two files with the same name apart.
		const name = `${i + 1}-${f.name.replace(/[^\w.-]/g, "-")}`;
		await writeFile(path.join(projectPath, dir, name), f.bytes);
		paths.push(path.join(dir, name).split(path.sep).join("/"));
	}
	return { id, paths };
}

/** The saved files of an issue, for Create. */
export async function readIssueFiles(projectPath: string, id: string): Promise<TicketFile[]> {
	const dir = path.join(projectPath, issueFilesDir(id));
	if (!existsSync(dir)) return [];
	const names = (await readdir(dir)).sort();
	return Promise.all(
		names.map(async (name) => ({
			name,
			bytes: await readFile(path.join(dir, name)),
			type: typeOf(name),
		})),
	);
}

/** The files under a GitHub issue's text: images shown, other files linked. */
export function githubFiles(files: Array<{ name: string; url: string; type: string }>): string {
	if (!files.length) return "";
	const line = (f: { name: string; url: string; type: string }) => {
		const label = f.name.replace(/[[\]()]/g, "");
		return f.type.startsWith("image/") ? `![${label}](${f.url})` : `- [${label}](${f.url})`;
	};
	return `\n\n## Attachments\n\n${files.map(line).join("\n")}`;
}
