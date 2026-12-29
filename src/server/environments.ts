import { authorIn, type ContentLink, contentLink } from "./content-link.js";
import type { Project } from "./projects.js";
import { InputError } from "./validate.js";

/**
 * One place the site's pages live: its own AEM author and its own Edge Delivery
 * site, on the same code as the others. A project has none while it has a single
 * author: its content link says it all.
 */
export interface Environment {
	/** How the team calls it, e.g. Stage. It names the environment in every request. */
	name: string;
	/** A page of it open in the Universal Editor: the AEM author is read from it. */
	content: ContentLink;
	/** The Edge Delivery site it publishes to, e.g. site-prod. */
	site: string;
	/** The one visitors see. There is exactly one. */
	live: boolean;
}

const MAX_ENVIRONMENTS = 10;

function environment(v: unknown): Environment {
	const e = (v ?? {}) as Record<string, unknown>;
	const name = typeof e.name === "string" ? e.name.trim() : "";
	if (!name || name.length > 30)
		throw new InputError("Name each environment, in up to 30 characters.");
	const link = (e.content ?? {}) as Record<string, unknown>;
	const content = link.url ? contentLink(link) : undefined;
	if (!content) throw new InputError(`Paste the Universal Editor link of ${name}.`);
	if (content.source !== "ue" || !authorIn(content.url))
		throw new InputError(
			`The link of ${name} has no AEM author in it (author-….adobeaemcloud.com). Copy it from a page open in the Universal Editor.`,
		);
	const site = typeof e.site === "string" ? e.site.trim().toLowerCase() : "";
	if (!/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(site))
		throw new InputError(
			`Give the Edge Delivery site of ${name}: letters, digits and hyphens, e.g. site-prod.`,
		);
	return { name, content, site, live: e.live === true };
}

function onePerValue(list: Environment[], value: (e: Environment) => string, what: string) {
	const seen = new Map<string, string>();
	for (const e of list) {
		const other = seen.get(value(e));
		if (other !== undefined)
			throw new InputError(`${other} and ${e.name} have the same ${what}. Each needs its own.`);
		seen.set(value(e), e.name);
	}
}

/** The project's environments as the page or a settings file gives them; undefined for none. */
export function environments(v: unknown): Environment[] | undefined {
	if (v === undefined || v === null) return undefined;
	if (!Array.isArray(v) || v.length > MAX_ENVIRONMENTS)
		throw new InputError(`Environments are a list of up to ${MAX_ENVIRONMENTS}.`);
	if (v.length === 0) return undefined;
	const list = v.map(environment);
	onePerValue(list, (e) => e.name.toLowerCase(), "name");
	onePerValue(list, (e) => authorIn(e.content.url) ?? "", "AEM author");
	onePerValue(list, (e) => e.site, "Edge Delivery site");
	if (list.filter((e) => e.live).length !== 1)
		throw new InputError("Mark the one environment visitors see.");
	return list;
}

/**
 * The environment a request names. One that names none is refused, not guessed:
 * a change meant for Stage must never land on Production. Undefined for a
 * project without environments.
 */
export function pickEnvironment(p: Project, name: unknown): Environment | undefined {
	const named = typeof name === "string" && name;
	// A name with no environments left is a change made for one of them: its link may be another author's now.
	if (!p.environments && !named) return undefined;
	const found = p.environments?.find((e) => e.name === name);
	if (!found)
		throw new InputError(
			named
				? `The project has no environment called ${name} any more. Ask for the change again.`
				: "Pick the environment first, beside the project's name.",
		);
	return found;
}

/** The environment visitors see; undefined for a project without environments. */
export const liveEnvironment = (p: Project): Environment | undefined =>
	p.environments?.find((e) => e.live);

/** The link a project with environments opens by default: one visitors don't see, when there is one. */
export const defaultContent = (list: Environment[]): ContentLink =>
	(list.find((e) => !e.live) ?? list[0]).content;

/** owner/site for the site's addresses: the environment's own site, else the repository's name. */
export const siteOf = (repo: string, env: Environment | undefined): string =>
	env ? `${repo.split("/")[0]}/${env.site}` : repo;
