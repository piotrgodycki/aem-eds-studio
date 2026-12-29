import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { defaultRef, fetchCode, readGit } from "./code.js";
import type { OpenedPull } from "./github.js";
import {
	fileAt,
	forgetPulls,
	freeBranch,
	openTeamPull,
	pushFile,
	type TeamPull,
	teamPulls,
} from "./team-files.js";
import {
	deleteTemplate,
	listTemplates,
	saveTemplate,
	specText,
	templatesDir,
} from "./templates.js";
import { InputError, type TemplateSpec, templateSpec } from "./validate.js";

/**
 * The team's templates: files in the client's repository, read from its default
 * branch whatever branch is checked out. Each is copied next to the person's own
 * specs, where the builder and `eds` work on it, and every change to the
 * repository goes by pull request, committed without touching the working files.
 */

const TEAM_DIR = ".studio/templates";
const teamFile = (name: string) => `${TEAM_DIR}/${name}.json`;
const BRANCHES = "studio/template/";
const branchPrefix = (name: string) => `${BRANCHES}${name}/`;

/** How a template on this computer stands against the team's. */
export interface TemplateShare {
	/** Only here, the same as the team's, changed here, or waiting in its pull request. */
	state: "local" | "team" | "changed" | "review";
	/** The team has a version on the default branch. */
	onMain: boolean;
	pull?: OpenedPull;
}

/** A spec from a file someone else may have written, checked, or null. */
function parse(name: string, text: string): TemplateSpec | null {
	try {
		return templateSpec({ ...JSON.parse(text), name });
	} catch {
		return null;
	}
}

/** The template at a commit or branch, or null when it isn't there or can't be read. */
async function specAt(root: string, ref: string, name: string): Promise<TemplateSpec | null> {
	const text = await fileAt(root, ref, teamFile(name));
	return text === null ? null : parse(name, text);
}

/** The templates on the default branch, or null when there is no copy of it to read. */
async function teamSpecs(root: string): Promise<Map<string, TemplateSpec> | null> {
	const ref = await defaultRef(root);
	if (!ref) return null;
	const files = await readGit(root, ["ls-tree", "-z", "--name-only", ref, `${TEAM_DIR}/`]);
	const names = files
		.split("\0")
		.map((f) => path.posix.basename(f))
		.filter((f) => f.endsWith(".json"))
		.map((f) => f.slice(0, -5));
	const specs = await Promise.all(names.map((name) => specAt(root, ref, name)));
	return new Map(specs.filter((s) => s !== null).map((s) => [s.name, s]));
}

/** The team's version this computer last copied, to tell the person's change from the team's. */
const copiedFile = (root: string, name: string) =>
	path.join(templatesDir(root), "team", `${name}.json`);

async function keepCopied(root: string, spec: TemplateSpec) {
	const file = copiedFile(root, spec.name);
	await mkdir(path.dirname(file), { recursive: true });
	await writeFile(file, specText(spec));
}

/** A spec here as text, in the form the team's are compared in. */
async function textHere(root: string, name: string): Promise<string | null> {
	const text = await readFile(path.join(templatesDir(root), `${name}.json`), "utf-8").catch(
		() => null,
	);
	const spec = text === null ? null : parse(name, text);
	return spec && specText(spec);
}

const copiedText = (root: string, name: string) =>
	readFile(copiedFile(root, name), "utf-8").catch(() => null);

/**
 * Copies the team's templates here: new and changed ones come in and removed ones
 * go, except where the person changed theirs, which stays as it is.
 */
export async function syncTeam(root: string): Promise<void> {
	const team = await teamSpecs(root);
	if (!team) return;
	for (const [name, spec] of team) {
		const theirs = specText(spec);
		const [here, copied] = await Promise.all([textHere(root, name), copiedText(root, name)]);
		if (here !== theirs && (here === null || here === copied)) await saveTemplate(root, spec);
		if (copied !== theirs && (here === null || here === copied || here === theirs))
			await keepCopied(root, spec);
	}
	for (const { name } of await listTemplates(root)) {
		const copied = team.has(name) ? null : await copiedText(root, name);
		if (copied === null) continue;
		if ((await textHere(root, name)) === copied) await deleteTemplate(root, name);
		await rm(copiedFile(root, name), { force: true });
	}
}

/** The open pull requests that share a template. */
export const sharePulls = (repo: string | null) => teamPulls(repo, BRANCHES);

const pullOf = (pulls: TeamPull[], name: string) =>
	pulls.find((p) => p.branch.startsWith(branchPrefix(name)));

export async function shareOf(
	root: string,
	name: string,
	pulls: TeamPull[],
): Promise<TemplateShare> {
	const ref = await defaultRef(root);
	const [here, team] = await Promise.all([textHere(root, name), ref && specAt(root, ref, name)]);
	const found = pullOf(pulls, name);
	const pull = found && { number: found.number, url: found.url };
	const share = { onMain: !!team, ...(pull ? { pull } : {}) };
	if (found) {
		const asked = await specAt(root, `refs/remotes/origin/${found.branch}`, name);
		// Without the file, the pull request removes the template.
		if (!asked || specText(asked) === here) return { ...share, state: "review" };
	}
	if (team) return { ...share, state: specText(team) === here ? "team" : "changed" };
	return { ...share, state: pull ? "changed" : "local" };
}

/** Commits the template, or its removal, to a branch and opens its pull request, or adds to the open one. */
async function propose(root: string, repo: string, name: string, spec: TemplateSpec | null) {
	await fetchCode(root);
	forgetPulls(repo);
	const base = await defaultRef(root);
	if (!base) throw new InputError("The repository has no main branch on GitHub yet.");
	const team = await specAt(root, base, name);
	const open = pullOf(await sharePulls(repo), name);
	const openRef = open && `refs/remotes/origin/${open.branch}`;
	const asked = openRef ? await specAt(root, openRef, name) : null;
	if (open && (!spec || !asked))
		throw new InputError(
			`Pull request #${open.number} is open for this template. Finish it first.`,
		);
	const title = spec?.title ?? team?.title ?? name;
	const current = asked ?? team;
	if (spec && current && specText(current) === specText(spec))
		throw new InputError(
			open
				? `Pull request #${open.number} has this version already.`
				: "The team has this version already.",
		);
	const what = !spec ? "Remove" : team ? "Update" : "Add";
	const message = `${what} the ${title} page template`;
	const branch = open?.branch ?? (await freeBranch(root, branchPrefix(name)));
	await pushFile(root, {
		parent: openRef ?? base,
		branch,
		file: teamFile(name),
		text: spec && specText(spec),
		message,
	});
	const blocks = [...new Set(spec?.sections.flatMap((s) => s.blocks.map((b) => b.name)))];
	const pull = await openTeamPull(
		repo,
		branch,
		message,
		[
			spec
				? `Once merged, everyone who opens this project in aem-eds-studio can start pages from **${title}**.`
				: `Once merged, **${title}** is no longer among the team's templates in aem-eds-studio. Pages made from it stay.`,
			...(blocks.length ? [`**Blocks:** ${blocks.map((b) => `\`${b}\``).join(", ")}`] : []),
			`The template is \`${teamFile(name)}\`. It isn't part of the site, so no page changes.`,
		].join("\n\n"),
	);
	return pull;
}

export async function shareTemplate(root: string, repo: string, name: string): Promise<OpenedPull> {
	const spec = (await listTemplates(root)).find((t) => t.name === name);
	if (!spec) throw new InputError("There is no such template.");
	return propose(root, repo, name, templateSpec(spec));
}

/** Asks to remove the team's template. The copy here goes once that is merged. */
export const unshareTemplate = (root: string, repo: string, name: string): Promise<OpenedPull> =>
	propose(root, repo, name, null);

/** Drops the person's changes: the template is again as the team has it. */
export async function revertTemplate(root: string, name: string): Promise<TemplateSpec> {
	const ref = await defaultRef(root);
	const spec = ref && (await specAt(root, ref, name));
	if (!spec) throw new InputError("The team has no version of this template.");
	await saveTemplate(root, spec);
	await keepCopied(root, spec);
	return spec;
}
