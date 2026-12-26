import { existsSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { oneAtATime } from "./one-at-a-time.js";
import { studioHome } from "./paths.js";
import { previewPort } from "./validate.js";

/**
 * App-wide settings, kept in the studio's home rather than the page's storage:
 * the desktop app's page gets a new port (and so a new origin) on every launch.
 */
export interface Settings {
	/** The first-run tutorial was finished or skipped. */
	tutorialDone?: boolean;
	/**
	 * What the studio remembers about the person at the computer: the role, the roles
	 * whose tour was shown and the first steps done.
	 */
	workRole?: WorkRole;
	toursSeen?: WorkRole[];
	firstSteps?: string[];
	/** The side menu folded to icons. */
	sidebarCollapsed?: boolean;
	/** The switches in Settings: each is on unless turned off. */
	autoUpdates?: boolean;
	github?: boolean;
	/** Paired devices may reach the studio over the network. Off unless turned on. */
	networkAccess?: boolean;
	/** The port the review's preview asks for first; any free port when unset. */
	previewPort?: number;
	/** Where the desktop app shows the agents palette on the desktop, or off. */
	desktopPalette?: PaletteCorner;
}

const WORK_ROLES = ["manager", "qa", "devops", "developer", "content"] as const;
type WorkRole = (typeof WORK_ROLES)[number];
const isRole = (v: unknown): v is WorkRole => WORK_ROLES.some((r) => r === v);
/** A first step's id, as the page names them: lower case words joined by hyphens. */
const isStep = (v: unknown): v is string => typeof v === "string" && /^[a-z-]{1,40}$/.test(v);

/** The valid, distinct values of a list from the page; undefined when it sent no list. */
function listOf<T>(value: unknown, valid: (v: unknown) => v is T): T[] | undefined {
	if (!Array.isArray(value)) return undefined;
	return [...new Set(value.filter(valid))].slice(0, 50);
}

const PALETTE_CORNERS = ["bottom-right", "bottom-left", "top-right", "top-left", "off"] as const;
type PaletteCorner = (typeof PALETTE_CORNERS)[number];

type Switch = "autoUpdates" | "github";
const FLAGS = [
	"tutorialDone",
	"sidebarCollapsed",
	"autoUpdates",
	"github",
	"networkAccess",
] as const;

const file = () => path.join(studioHome(), "settings.json");

export async function readSettings(): Promise<Settings> {
	if (!existsSync(file())) return {};
	try {
		return JSON.parse(await readFile(file(), "utf-8")) as Settings;
	} catch {
		return {};
	}
}

const inTurn = oneAtATime();

export const updateSettings = (patch: unknown): Promise<Settings> =>
	inTurn(() => saveSettings(patch));

async function saveSettings(patch: unknown): Promise<Settings> {
	const next = { ...(await readSettings()) };
	const p = (patch && typeof patch === "object" ? patch : {}) as Record<string, unknown>;
	for (const key of FLAGS) if (typeof p[key] === "boolean") next[key] = p[key];
	if (isRole(p.workRole)) next.workRole = p.workRole;
	next.toursSeen = listOf(p.toursSeen, isRole) ?? next.toursSeen;
	next.firstSteps = listOf(p.firstSteps, isStep) ?? next.firstSteps;
	const corner = PALETTE_CORNERS.find((c) => c === p.desktopPalette);
	if (corner) next.desktopPalette = corner;
	if ("previewPort" in p) {
		const port = previewPort(p.previewPort);
		if (port) next.previewPort = port;
		else delete next.previewPort;
	}
	await mkdir(studioHome(), { recursive: true });
	const tmp = `${file()}.${process.pid}.tmp`;
	await writeFile(tmp, `${JSON.stringify(next, null, 2)}\n`);
	await rename(tmp, file());
	return next;
}

/** Whether a switch in Settings is on (they all start on). */
export async function isOn(name: Switch): Promise<boolean> {
	return (await readSettings())[name] !== false;
}
