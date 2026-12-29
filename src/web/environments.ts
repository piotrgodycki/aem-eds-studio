import { useSyncExternalStore } from "react";
import type { ContentLink, Environment, Project } from "./api.js";

/** The AEM author in a Universal Editor link. */
export const authorOf = (link: ContentLink): string | null =>
	link.url.match(/author-[a-z0-9-]+\.adobeaemcloud\.com/i)?.[0] ?? null;

/**
 * The environment picked in each project, by name. It is kept only while the page
 * is open: a new start is back on one visitors don't see, so nobody goes on
 * editing Production because of last week.
 */
const picked = new Map<string, string>();
const listeners = new Set<() => void>();

export function pickEnvironment(projectId: string, name: string): void {
	picked.set(projectId, name);
	for (const listener of listeners) listener();
}

/** The environment to work on: the one picked, else the first visitors don't see. */
export function currentEnvironment(
	project: Pick<Project, "id" | "environments"> | null,
): Environment | undefined {
	const list = project?.environments ?? [];
	const name = project && picked.get(project.id);
	return list.find((e) => e.name === name) ?? list.find((e) => !e.live) ?? list[0];
}

function listen(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

export function useEnvironment(
	project: Pick<Project, "id" | "environments"> | null,
): Environment | undefined {
	return useSyncExternalStore(listen, () => currentEnvironment(project));
}

/** The first environments of a project that had one link: it becomes the live one, until the person says otherwise. */
export function firstEnvironments(project: Project, link: ContentLink): Environment[] {
	const site = project.source.type === "github" ? project.source.repo.split("/")[1] : "";
	return [
		{ name: "Stage", content: { source: "ue", url: "" }, site: "", live: false },
		{ name: "Production", content: link, site: site.toLowerCase(), live: true },
	];
}

/** The list without one of them. The last one left is the live one: there always is one. */
export function withoutEnvironment(list: Environment[], index: number): Environment[] {
	const rest = list.filter((_, i) => i !== index);
	return rest.some((e) => e.live) ? rest : rest.map((e, i) => ({ ...e, live: i === 0 }));
}
