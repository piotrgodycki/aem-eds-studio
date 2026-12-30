import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, session, shell } from "electron";
import { resolveEds } from "../server/eds.js";
import { setFigmaStores } from "../server/figma-auth.js";
import { setTokenStore } from "../server/github-auth.js";
import { listJobs, startJob, waitForJob } from "../server/jobs.js";
import { KEY_COOKIE } from "../server/local-key.js";
import { log, logDir } from "../server/log.js";
import { setProjectSecretStores } from "../server/project-secrets.js";
import { releaseUnderWay } from "../server/release-run.js";
import { type RunningStudio, startStudio } from "../server/start.js";
import { studioFile } from "../server/studio-version.js";
import { setTrackerTokenStores } from "../server/tracker.js";
import { adoptShellEnv } from "./env.js";
import { type Palette, startPalette } from "./palette.js";
import { allowPermission } from "./permissions.js";
import { isSignedBuild } from "./release.js";
import { keychainTokenStore } from "./token-store.js";
import { startUpdates } from "./updates.js";

// The bundled eds CLI runs with this app's own runtime (Electron acting as
// Node, see server/eds.ts), so Node doesn't have to be installed. Agents, git
// and gh come from the user's shell: its PATH and the agents' own settings.
adoptShellEnv();
// Whatever slips through still ends up in the studio's log, not only a console nobody
// sees. A monitor only watches: the app still crashes or reports as it would without it.
process.on("uncaughtExceptionMonitor", (err) =>
	log.error(`Desktop app: ${err.stack ?? err.message}`),
);

const APP_NAME = "EDSX Studio";

const signed = isSignedBuild(readFileSync(path.join(app.getAppPath(), "package.json"), "utf-8"));
if (process.platform === "darwin" && signed) makeOwnKeychainKey();

/**
 * Electron names its keychain entry after the app. The unsigned versions made
 * "aem-eds-studio Safe Storage", which macOS lets only them read, so a signed app
 * that opens it asks for the login password. Under this name it makes an entry of
 * its own, which later signed versions may read too. It has to be set before the
 * app is ready; the app's data folder stays where it was.
 */
function makeOwnKeychainKey() {
	const userData = app.getPath("userData");
	// The studio's name before EDSX Studio. It stays, or the saved sign-ins couldn't be read.
	app.setName("AEM EDS Studio");
	app.setPath("userData", userData);
}

/** Electron's own app menu, whose words would say the name kept for the keychain. */
function appMenu(): Electron.MenuItemConstructorOptions {
	return {
		label: APP_NAME,
		submenu: [
			{ role: "about", label: `About ${APP_NAME}` },
			{ type: "separator" },
			{ role: "services" },
			{ type: "separator" },
			{ role: "hide", label: `Hide ${APP_NAME}` },
			{ role: "hideOthers" },
			{ role: "unhide" },
			{ type: "separator" },
			{ role: "quit", label: `Quit ${APP_NAME}` },
		],
	};
}

/** STUDIO_SMOKE=<file>: start, write a status report, quit. Used by the release builds' smoke test. */
const smoke = process.env.STUDIO_SMOKE;

let studio: RunningStudio | undefined;
let win: BrowserWindow | null = null;
let palette: Palette | undefined;
/** The person already said that quitting may stop a release. */
let quitConfirmed = false;

if (!app.requestSingleInstanceLock()) {
	app.quit();
} else {
	app.on("second-instance", () => showStudio());
	app.whenReady().then(start).catch(fail);
}

function fail(err: unknown) {
	console.error(err);
	log.error(
		`Desktop app couldn't start: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`,
	);
	if (smoke) writeFileSync(smoke, JSON.stringify({ ok: false, error: String(err) }));
	app.exit(1);
}

async function start() {
	// safeStorage works only once the app is ready.
	setTokenStore(keychainTokenStore("github"));
	setFigmaStores({ access: keychainTokenStore("figma"), app: keychainTokenStore("figma-app") });
	setProjectSecretStores(keychainTokenStore);
	setTrackerTokenStores(keychainTokenStore);
	try {
		studio = await startStudio({ port: 0 });
		log.info(`Desktop app ${app.getVersion()} (Electron ${process.versions.electron})`);
	} catch (err) {
		return fail(err);
	}
	const origin = new URL(studio.url).origin;
	// The app's windows share this session, so the page and the palette both have the key.
	await session.defaultSession.cookies.set({
		url: studio.url,
		name: KEY_COOKIE,
		value: studio.key.value,
		httpOnly: true,
		sameSite: "strict",
	});
	session.defaultSession.setPermissionRequestHandler((_wc, permission, done, details) =>
		done(allowPermission(permission, details.requestingUrl, origin)),
	);
	session.defaultSession.setPermissionCheckHandler((_wc, permission, requestingOrigin) =>
		allowPermission(permission, requestingOrigin, origin),
	);

	// Copy and paste: the Edit menu gives ⌘C / Ctrl+C, the right-click menu the rest.
	Menu.setApplicationMenu(
		Menu.buildFromTemplate([
			...(process.platform === "darwin" ? [appMenu()] : []),
			{ role: "editMenu" },
			{
				label: "View",
				submenu: [
					{ role: "reload" },
					{ type: "separator" },
					{ role: "resetZoom" },
					{ role: "zoomIn" },
					{ role: "zoomOut" },
					{ type: "separator" },
					{ role: "togglefullscreen" },
				],
			},
			{ role: "windowMenu" },
		]),
	);
	// The page's only bridge to the app (preload.cts); it answers the studio's own origin only.
	const fromStudio = (event: Electron.IpcMainInvokeEvent) =>
		!!win && new URL(event.senderFrame?.url ?? "about:blank").origin === origin;
	ipcMain.handle("studio:pick-folder", async (event) => {
		if (!win || !fromStudio(event)) return null;
		const r = await dialog.showOpenDialog(win, {
			title: "Choose an Edge Delivery project folder",
			buttonLabel: "Open project",
			properties: ["openDirectory"],
		});
		return r.canceled ? null : (r.filePaths[0] ?? null);
	});
	if (!smoke) {
		const updates = startUpdates(() => win, signed);
		ipcMain.handle("studio:update-state", (e) => (fromStudio(e) ? updates.state() : null));
		ipcMain.handle("studio:update-check", (e) => (fromStudio(e) ? updates.check() : undefined));
		ipcMain.handle("studio:update-install", (e) => {
			if (!fromStudio(e)) return;
			// The page asked before it restarts (UpdatePill.tsx).
			quitConfirmed = updates.state().state === "ready";
			updates.install();
		});
		ipcMain.handle("studio:show-logs", (e) => fromStudio(e) && shell.openPath(logDir()));
	}
	await openWindow();
	palette = startPalette({
		url: studio.url,
		openStudio: showStudio,
		studioAway: () => !win || win.isMinimized() || !win.isVisible() || !win.isFocused(),
		onEmpty: quitIfClosed,
		quit: () => app.quit(),
	});
	// The palette must not take the app out of the Dock, which hides its window too (macOS only).
	const inDock = app.dock?.isVisible() ?? true;

	if (smoke) {
		const status = await fetch(`${studio.url}api/status`, {
			headers: { host: new URL(studio.url).host, cookie: `${KEY_COOKIE}=${studio.key.value}` },
		}).then((r) => r.json());
		// The window has the key, and a program without it is kept out.
		const page = await win?.webContents.executeJavaScript(
			'fetch("/api/settings").then((r) => r.status)',
		);
		const stranger = (await fetch(`${studio.url}api/settings`)).status;
		const key = page === 200 && stranger === 401;
		const title = await win?.webContents.executeJavaScript("document.title");
		const eds = await resolveEds().then(
			(e) => ({ ok: true, version: e.version }),
			(e: Error) => ({ ok: false, error: e.message }),
		);
		// Run a real command, so a CLI that only answers --version doesn't pass.
		const dir = mkdtempSync(path.join(os.tmpdir(), "studio-smoke-"));
		writeFileSync(path.join(dir, "fstab.yaml"), "mountpoints: {}\n");
		const job = await waitForJob(
			(await startJob({ projectId: "smoke", cwd: dir, kind: "list", args: ["draft", "list"] })).id,
		);
		const list = { ok: job.events.some((e) => e.type === "drafts"), stderr: job.stderr.slice(-3) };
		const keychain = await savesTokens();
		// The note after an update reads it, and only the packaged app can miss it.
		const changelog = existsSync(studioFile("CHANGELOG.md"));
		const ok = eds.ok && list.ok && keychain && key && inDock && changelog && title === APP_NAME;
		writeFileSync(
			smoke,
			JSON.stringify({ ok, title, eds, list, keychain, key, inDock, changelog, status }),
		);
		await studio.close();
		app.exit(ok ? 0 : 1);
	}
}

/** Smoke mode: a saved token can be read back. A keychain question would hang here. */
async function savesTokens(): Promise<boolean> {
	const saved = keychainTokenStore("smoke");
	await saved.write("token");
	const read = await keychainTokenStore("smoke").read();
	await saved.clear();
	return read === "token";
}

/** The studio's main window, at a route of its page (e.g. #/p/<id>/agents/<job>). */
async function openWindow(hash = "") {
	if (!studio) return;
	const origin = new URL(studio.url).origin;
	const w = new BrowserWindow({
		width: 1360,
		height: 900,
		minWidth: 380,
		minHeight: 560,
		title: APP_NAME,
		backgroundColor: "#0d0d0c",
		show: !smoke,
		webPreferences: {
			contextIsolation: true,
			nodeIntegration: false,
			sandbox: true,
			preload: path.join(import.meta.dirname, "preload.cjs"),
		},
	});
	// The studio's own pages stay in the window; everything else (a design
	// link, "open the preview in a new tab") goes to the system browser.
	w.webContents.setWindowOpenHandler(({ url }) => {
		if (/^https?:\/\//.test(url)) void shell.openExternal(url);
		return { action: "deny" };
	});
	w.webContents.on("will-navigate", (event, url) => {
		if (new URL(url).origin !== origin) {
			event.preventDefault();
			if (/^https?:\/\//.test(url)) void shell.openExternal(url);
		}
	});
	w.webContents.on("context-menu", (_e, p) => {
		const items: Electron.MenuItemConstructorOptions[] = p.isEditable
			? [
					{ role: "cut" },
					{ role: "copy" },
					{ role: "paste" },
					{ type: "separator" },
					{ role: "selectAll" },
				]
			: [{ role: "copy", enabled: !!p.selectionText }, { role: "selectAll" }];
		if (p.linkURL && /^https?:/.test(p.linkURL))
			items.push(
				{ type: "separator" },
				{ label: "Copy link", click: () => clipboard.writeText(p.linkURL) },
			);
		Menu.buildFromTemplate(items).popup({ window: w });
	});

	// The desktop palette stands in for the window only while it's out of sight.
	const refreshPalette = () => palette?.refresh();
	w.on("minimize", refreshPalette);
	w.on("restore", refreshPalette);
	w.on("hide", refreshPalette);
	w.on("show", refreshPalette);
	w.on("blur", refreshPalette);
	w.on("focus", refreshPalette);
	w.on("closed", () => {
		win = null;
		palette?.refresh();
		quitIfClosed();
	});
	win = w;
	await w.loadURL(`${studio.url}${hash}`);
}

/** Bring the main window up, opening it again if it was closed. */
function showStudio(hash?: string) {
	if (!win) return void openWindow(hash);
	if (win.isMinimized()) win.restore();
	win.show();
	win.focus();
	if (hash) void win.webContents.executeJavaScript(`location.hash = ${JSON.stringify(hash)}`);
}

let releaseCheck: NodeJS.Timeout | undefined;

/**
 * With its window closed the app stays only while the agents palette has
 * something to show (an agent working, or one that just finished) or a release
 * is under way. Nothing on screen says when a release ends, so it looks again.
 */
function quitIfClosed() {
	clearTimeout(releaseCheck);
	if (win) return;
	if (releaseUnderWay()) {
		releaseCheck = setTimeout(quitIfClosed, 2000);
		return;
	}
	const busy = listJobs().some((j) => j.status === "running" || j.status === "queued");
	if (!palette?.hasContent() && !busy) app.quit();
}

/** Asks whether quitting may cut a release off. */
function stopRelease(): boolean {
	const answer = dialog.showMessageBoxSync({
		type: "warning",
		message: "A release is still running",
		detail:
			"Quitting stops it halfway. Code may already be merged while its pages aren't published yet.",
		buttons: ["Keep it running", "Quit anyway"],
		defaultId: 0,
		cancelId: 0,
	});
	return answer === 1;
}

app.on("window-all-closed", () => app.quit());
// macOS: the Dock icon brings the window back.
app.on("activate", () => showStudio());
app.on("before-quit", (event) => {
	if (!quitConfirmed && releaseUnderWay() && !stopRelease()) {
		event.preventDefault();
		return;
	}
	quitConfirmed = true;
	void studio?.close();
});
