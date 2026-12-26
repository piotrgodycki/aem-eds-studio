import type { Job } from "./api.js";

/**
 * The project on screen, kept for the desktop's agents palette: a window of its
 * own that can't see the main window's route. None while the list of projects is
 * open, where every name shows anyway.
 */
const KEY = "studio.openProject";

export function keepOpenProject(id: string | undefined) {
	try {
		if (id) localStorage.setItem(KEY, id);
		else localStorage.removeItem(KEY);
	} catch {}
}

export function keptOpenProject(): string | undefined {
	try {
		return localStorage.getItem(KEY) ?? undefined;
	} catch {
		return undefined;
	}
}

/** Work in a project that isn't the open one: it may be another client's, so it isn't named. */
export const isElsewhere = (job: Pick<Job, "projectId">, openProject: string | undefined) =>
	!!openProject && job.projectId !== openProject;
