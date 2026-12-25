import type { Settings } from "./api.js";

/**
 * What the studio remembers about the person: the role, the tours taken and the
 * first steps done. The page's own storage is not enough, since the desktop app's
 * page gets a new port (and so a new, empty storage) on every launch. So on the
 * computer these also go to the studio's settings, and come back from there at
 * the start. A paired device keeps its own in its browser.
 */
const STORAGE_KEYS = {
	workRole: "studio.workRole",
	toursSeen: "studio.toursSeen",
	firstSteps: "studio.firstSteps",
} as const;
type ListName = "toursSeen" | "firstSteps";

/** Fired when a kept value changes, so every open part of the page reads it again. */
export const KEPT_EVENT = "studio-kept";

/** Saves to the studio's settings. Set once they were read on the computer itself, null on a paired device. */
let saveOnComputer: ((patch: Partial<Settings>) => void) | null = null;

function read(key: string): string | null {
	try {
		return localStorage.getItem(key);
	} catch {
		return null;
	}
}

function write(key: string, value: string): void {
	try {
		localStorage.setItem(key, value);
	} catch {
		// Storage closed (a private window): the value holds until the page reloads, or in the settings.
	}
}

export const keptRole = (): string | null => read(STORAGE_KEYS.workRole);

export function keptList(name: ListName): string[] {
	try {
		const v = JSON.parse(read(STORAGE_KEYS[name]) ?? "[]");
		return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
	} catch {
		return [];
	}
}

export function keepRole(role: string): void {
	write(STORAGE_KEYS.workRole, role);
	saveOnComputer?.({ workRole: role });
	window.dispatchEvent(new Event(KEPT_EVENT));
}

/** Add a value to a kept list. Nothing happens when it is already there. */
export function keepInList(name: ListName, value: string): void {
	const list = keptList(name);
	if (list.includes(value)) return;
	const next = [...list, value];
	write(STORAGE_KEYS[name], JSON.stringify(next));
	saveOnComputer?.({ [name]: next });
	window.dispatchEvent(new Event(KEPT_EVENT));
}

/**
 * At the start, on the computer: bring back what the settings hold, and hand
 * them anything only this page's storage knows (a browser that kept its port).
 */
export function restoreKept(settings: Settings, save: (patch: Partial<Settings>) => void): void {
	saveOnComputer = save;
	const missing: Partial<Settings> = {};
	if (settings.workRole) write(STORAGE_KEYS.workRole, settings.workRole);
	else if (keptRole()) missing.workRole = keptRole() ?? undefined;
	for (const name of ["toursSeen", "firstSteps"] as const) {
		const here = keptList(name);
		const all = [...new Set([...(settings[name] ?? []), ...here])];
		write(STORAGE_KEYS[name], JSON.stringify(all));
		if (all.length > (settings[name]?.length ?? 0)) missing[name] = all;
	}
	if (Object.keys(missing).length) save(missing);
	window.dispatchEvent(new Event(KEPT_EVENT));
}
