import { type ChildProcess, spawn } from "node:child_process";
import path from "node:path";

/** How long a process gets to clean up after itself before it is ended for good. */
const GRACE_MS = 10_000;

/** The Windows command that ends a process with everything it started. */
export const treeKill = (pid: number, systemRoot = process.env.SystemRoot ?? "C:\\Windows") => ({
	file: path.win32.join(systemRoot, "System32", "taskkill.exe"),
	args: ["/pid", String(pid), "/T", "/F"],
});

/**
 * End `eds` and the agent it runs. On macOS and Linux eds puts the block back and
 * ends its agent on SIGTERM. Windows has no such signal and leaves the children
 * running, so the whole tree is ended, and eds puts the block back on its next run.
 */
export function endProcess(child: ChildProcess, graceMs = GRACE_MS): void {
	if (process.platform === "win32" && child.pid) {
		const { file, args } = treeKill(child.pid);
		// Detached, so it finishes when the studio itself is closing.
		spawn(file, args, { stdio: "ignore", windowsHide: true, detached: true })
			.on("error", () => child.kill())
			.unref();
		return;
	}
	child.kill("SIGTERM");
	const timer = setTimeout(() => child.kill("SIGKILL"), graceMs);
	timer.unref();
	child.once("exit", () => clearTimeout(timer));
}
