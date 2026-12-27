/**
 * What lets a developer judge an accepted draft on one screen of its pull
 * request: the checks, the design next to the block, and how it was made.
 */

import { AGENT_AUTH } from "./agent-auth.js";
import type { EdsEvent } from "./eds.js";

/** The `draft-check` event of `eds draft check`. */
export interface DraftCheck {
	findings: Array<{ level: "error" | "warn"; rule: string; detail: string }>;
	lint: Array<{ tool: string; ok: boolean; output: string }>;
}

export interface Design {
	/** The design's page, or the file it was exported to. */
	ref: string;
	/** The design's picture and the block's at the same width, when there is one. */
	images?: { design: string; block: string; width: number };
}

export interface MadeBy {
	/** The agent's name, e.g. Claude Code. */
	agent?: string;
	models: string[];
	versions: number;
	/** At API prices, as the agent reports it. */
	costUsd?: number;
	/** Some of the runs aren't known here or reported no cost, so it cost more. */
	partial: boolean;
}

/** One line for a code span: what a page or a design is called can't break the Markdown. */
const code = (text: string) => `\`${text.replace(/[`\s]+/g, " ").trim()}\``;

const count = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;

const MAX_FINDINGS = 20;

export function checksSection(check: DraftCheck | undefined): string {
	if (!check) return "## Checks\n\n- ⚠️ Not run for this pull request.";
	const { findings, lint } = check;
	const errors = findings.filter((f) => f.level === "error").length;
	const warnings = findings.length - errors;
	const problems = [
		...(errors ? [count(errors, "error")] : []),
		...(warnings ? [count(warnings, "warning")] : []),
	].join(", ");
	const lines = [
		`- ${errors ? "❌" : warnings ? "⚠️" : "✅"} \`eds block check\`: ${problems || "no problems"}`,
		...findings
			.slice(0, MAX_FINDINGS)
			.map(
				(f) =>
					`  - ${f.level === "error" ? "Error" : "Warning"} ${code(f.rule)}: ${code(f.detail)}`,
			),
	];
	if (findings.length > MAX_FINDINGS) lines.push(`  - and ${findings.length - MAX_FINDINGS} more`);
	if (!lint.length) lines.push("- ⚠️ Project lint: not run, no stylelint or eslint is set up here");
	for (const { tool, ok, output } of lint) {
		lines.push(`- ${ok ? "✅" : "❌"} ${tool}: ${ok ? "no problems" : "problems"}`);
		// The linter's own list, in a fence its text can't close.
		if (!ok)
			lines.push(
				"",
				...["```text", ...output.replaceAll("```", "'''").split("\n"), "```"].map((l) => `  ${l}`),
				"",
			);
	}
	return `## Checks\n\n${lines.join("\n").trim()}`;
}

export function designSection({ ref, images }: Design, name: string, version: number): string {
	const link = /^https?:\/\/[^\s<>]+$/.test(ref) ? `<${ref}>` : code(ref);
	if (!images)
		return `## Design\n\nDesign: ${link}. There is no picture of it to show next to the block.`;
	return [
		"## Design and block",
		"",
		`Design: ${link}`,
		"",
		`| Design | Block, v${version} at ${images.width}px |`,
		"| --- | --- |",
		`| ![Design of ${name}](${images.design}) | ![${name} at ${images.width}px](${images.block}) |`,
	].join("\n");
}

export function madeBySection(made: MadeBy): string {
	const who = [made.agent, ...made.models.map(code), count(made.versions, "version")]
		.filter(Boolean)
		.join(", ");
	const cost =
		made.costUsd === undefined
			? "The cost isn't known."
			: `Cost: ${made.partial ? "at least " : ""}$${made.costUsd.toFixed(2)} at API prices.`;
	return `## How it was made\n\n${who}. ${cost}`;
}

interface MadeDraft {
	name: string;
	source?: { agent?: string; model?: string };
	versions: Array<{ version: number; createdAt: string }>;
}

interface AgentRun {
	kind: string;
	block?: string;
	startedAt: string;
	endedAt?: string;
	events: EdsEvent[];
}

/** The runs that make a version, not the ones that describe or check it. */
const MAKING = new Set(["new draft", "change"]);

/**
 * The agent, its models and the cost, from the studio's runs on this draft.
 * An earlier draft of the same name ended its runs before this one's first version.
 */
export function madeBy(draft: MadeDraft, version: number, jobs: AgentRun[]): MadeBy {
	const first = Date.parse(draft.versions[0]?.createdAt ?? "");
	const runs = jobs.filter(
		(j) =>
			MAKING.has(j.kind) &&
			j.block === draft.name &&
			j.endedAt !== undefined &&
			Date.parse(j.endedAt) >= first,
	);
	const results = runs.flatMap((j) => j.events.filter((e) => e.type === "agent-result"));
	const costs = results.map((e) => e.costUsd).filter((c): c is number => typeof c === "number");
	const models = new Set(
		results.flatMap((e) => (Array.isArray(e.models) ? e.models.map(String) : [])),
	);
	if (!models.size && draft.source?.model) models.add(draft.source.model);
	const agent = draft.source?.agent;
	return {
		...(agent ? { agent: AGENT_AUTH[agent]?.name ?? agent } : {}),
		models: [...models],
		versions: draft.versions.filter((v) => v.version <= version).length,
		...(costs.length ? { costUsd: costs.reduce((sum, c) => sum + c, 0) } : {}),
		partial: costs.length < results.length || !runs.some((j) => Date.parse(j.startedAt) <= first),
	};
}
