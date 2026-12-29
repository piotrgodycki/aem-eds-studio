import type { Project } from "./projects.js";
import { InputError } from "./validate.js";

/** The CDNs `eds cdn setup` writes settings for. */
const SETUP_TYPES = ["managed", "cloudflare", "fastly", "akamai", "cloudfront"];

/** What the studio reads of the kit's `cdn-config` event to pick a repository. The page gets all of it. */
export interface CdnConfig {
	files: string[];
	setups: unknown[];
	problems: unknown[];
}

/** One repository the settings may be in. */
export interface CdnPlace {
	/** The linked repository's name. The project itself has none. */
	linked?: string;
	/** owner/name, when the studio has it from GitHub. */
	repo?: string;
	path: string;
}

export const cdnPlaces = (p: Project, linked: NonNullable<Project["linked"]>): CdnPlace[] => [
	{ path: p.path },
	...linked.map(({ name, repo, path }) => ({ linked: name, repo, path })),
];

/** Rules count more than a folder `eds cdn setup` wrote, and the project itself more than a linked repository. */
export function pickCdn<T extends { config: CdnConfig }>(read: T[]): T | null {
	const has = (key: keyof CdnConfig) => read.find((r) => r.config[key].length > 0);
	return has("files") ?? has("setups") ?? has("problems") ?? null;
}

export function setupType(v: unknown): string {
	if (typeof v !== "string" || !SETUP_TYPES.includes(v)) throw new InputError("Pick the CDN.");
	return v;
}
