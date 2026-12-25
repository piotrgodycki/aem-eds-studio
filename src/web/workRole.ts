import { useEffect, useState } from "react";

/**
 * What the person at this device does on the team. It only shapes the project's
 * Home and the chat's welcome. Nothing is locked, and it is kept in this
 * browser, so each person (and each paired phone) has their own.
 */
export type WorkRole = "manager" | "qa" | "developer" | "content";

/** The roles in the one order and under the short names every screen uses. The ids are what a browser saved. */
export const ROLES: Array<[role: WorkRole, label: string]> = [
	["manager", "Manager"],
	["developer", "DEV"],
	["qa", "QA"],
	["content", "Author"],
];

const KEY = "studio.workRole";
const EVENT = "studio-work-role";

/** The role saved in this browser; null when none is picked yet or storage is closed. */
export function readWorkRole(): WorkRole | null {
	try {
		const v = localStorage.getItem(KEY);
		return ROLES.some(([r]) => r === v) ? (v as WorkRole) : null;
	} catch {
		return null;
	}
}

/** The role, and a way to change it that every open part of the page hears. */
export function useWorkRole(): [WorkRole | null, (r: WorkRole) => void] {
	const [role, setRole] = useState(readWorkRole);
	useEffect(() => {
		const on = () => setRole(readWorkRole());
		window.addEventListener(EVENT, on);
		window.addEventListener("storage", on);
		return () => {
			window.removeEventListener(EVENT, on);
			window.removeEventListener("storage", on);
		};
	}, []);
	const save = (r: WorkRole) => {
		try {
			localStorage.setItem(KEY, r);
		} catch {
			// Storage closed (a private window): the role holds until the page reloads.
		}
		setRole(r);
		window.dispatchEvent(new Event(EVENT));
	};
	return [role, save];
}
