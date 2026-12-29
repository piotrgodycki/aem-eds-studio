import { aemConnections, SERVER } from "./aem-connection.js";
import { aemSite } from "./content-link.js";
import type { Environment } from "./environments.js";
import type { Project } from "./projects.js";
import { InputError } from "./validate.js";

/** The page's change waits for the person's Adobe sign-in, which the card then offers. */
export class AemSignInNeeded extends InputError {}

/**
 * What eds content needs for a page in AEM: the author, and an agent signed in
 * with the person's Adobe ID. `env` is the environment to work on, for a project that has
 * several. Null for a site whose pages are in DA. The
 * project's own agent goes first, with its model, else the other one signed in. Only a
 * command where the agent writes takes the model.
 */
export async function aemFlags(
	p: Project,
	env?: Environment,
): Promise<{ author: string[]; agent: string[]; model: string[] } | null> {
	const site = await aemSite(p.path, env?.content ?? p.content);
	if (!site) return null;
	if (!site.author)
		throw new InputError(
			"Add the Universal Editor link in Project settings first, so the studio knows your AEM author.",
		);
	const accounts = await aemConnections();
	if (accounts.length === 0)
		throw new InputError(
			"Adobe accepts Claude Code and Codex, on macOS for now. With another agent, change the page in the Universal Editor.",
		);
	const signedIn = accounts.filter((a) => a.status === "signed-in").map((a) => a.agent);
	if (signedIn.length === 0)
		throw new AemSignInNeeded("Sign in with your Adobe ID to change pages in AEM.");
	const own = signedIn.find((a) => a === p.model?.agent);
	const model = own && p.model?.model ? ["--model", p.model.model] : [];
	return {
		author: ["--author", site.author],
		agent: ["--connection", SERVER.name, "--agent", own ?? signedIn[0]],
		model,
	};
}
