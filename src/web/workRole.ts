import { useEffect, useState } from "react";
import { KEPT_EVENT, keepRole, keptRole } from "./kept.js";

/**
 * What the person at this device does on the team. It only shapes the project's
 * Home and the chat's welcome. Nothing is locked, and it is kept per
 * device (kept.ts), so the computer and each paired phone have their own.
 */
export type WorkRole = "manager" | "qa" | "developer" | "content";

export const ROLES: Array<[role: WorkRole, label: string]> = [
	["manager", "Manager"],
	["qa", "QA"],
	["developer", "Developer"],
	["content", "Content author"],
];

/** The role kept for this device; null when none is picked yet. */
export function readWorkRole(): WorkRole | null {
	const v = keptRole();
	return ROLES.some(([r]) => r === v) ? (v as WorkRole) : null;
}

/** The role, and a way to change it that every open part of the page hears. */
export function useWorkRole(): [WorkRole | null, (r: WorkRole) => void] {
	const [role, setRole] = useState(readWorkRole);
	useEffect(() => {
		const on = () => setRole(readWorkRole());
		window.addEventListener(KEPT_EVENT, on);
		window.addEventListener("storage", on);
		return () => {
			window.removeEventListener(KEPT_EVENT, on);
			window.removeEventListener("storage", on);
		};
	}, []);
	return [role, keepRole];
}
