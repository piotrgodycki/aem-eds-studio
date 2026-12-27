import { useEffect, useState } from "react";
import { keepInList, keptList } from "./kept.js";
import type { WorkRole } from "./workRole.js";

/**
 * Each role's tour of the studio: a few notes, each next to the part of Home or
 * the side menu it is about (`data-tour="<target>"` on that part). It starts
 * once, when the role is picked, and again from Help.
 */
export interface TourStep {
	/** The `data-tour` value of the part the note points at. */
	target: string;
	title: string;
	body: string;
}

const CHAT: Record<WorkRole, string> = {
	developer:
		"Describe a block, or bring a design or a screenshot. Nothing changes until you say yes.",
	manager: "Ask what changed this week, what waits, or how big a change would be.",
	qa: "Ask what to test today, or how to reproduce a problem.",
	devops: "Ask what a release changes, or what to check after it.",
	content: "Ask which block fits, or for a change to a page. You accept it before it is made.",
};

const chat = (role: WorkRole): TourStep => ({
	target: "nav-chat",
	title: "Ask the agent",
	body: CHAT[role],
});

export const ROLE_TOURS: Record<WorkRole, TourStep[]> = {
	developer: [
		{
			target: "home-new-block",
			title: "Start with a block",
			body: "Paste a link to a design and name the block. An AI agent writes it.",
		},
		{
			target: "home-drafts",
			title: "Every block is a draft first",
			body: "Review it, ask for changes in words, then Accept commits it to a branch.",
		},
		chat("developer"),
		{
			target: "nav-agents",
			title: "See what the agents do",
			body: "Every run, with its log, time and cost.",
		},
	],
	qa: [
		{
			target: "home-drafts",
			title: "Start with a draft",
			body: "A draft is a block that waits for review. Check opens it on each device.",
		},
		{
			target: "home-drafts",
			title: "Select, then Report",
			body: "Select an element and say what is wrong. Report opens an issue with a screenshot.",
		},
		{
			target: "home-pages",
			title: "Pages with problems",
			body: "Pages that break the site's rules, and the slow ones next to them.",
		},
		chat("qa"),
	],
	manager: [
		{
			target: "home-numbers",
			title: "The last 30 days",
			body: "Blocks accepted, how long one takes and what the agents cost.",
		},
		{
			target: "home-drafts",
			title: "What waits on someone",
			body: "Drafts in review, with their ticket and how long they have waited.",
		},
		{
			target: "home-issue",
			title: "A new issue, written the same way every time",
			body: "Pick a type, write a few words and let the agent improve them. Nothing is created until you press Create.",
		},
		chat("manager"),
	],
	devops: [
		{
			target: "home-ready",
			title: "What is ready to go live",
			body: "Pull requests and pages ready to go. Pick what goes out in Releases.",
		},
		{
			target: "home-waits",
			title: "What holds the rest back",
			body: "Each pull request that can't go out yet, and why.",
		},
		{
			target: "nav-releases",
			title: "One release, in order",
			body: "Merge the code, publish the pages, check the live site. It stops at the first step that fails.",
		},
		chat("devops"),
	],
	content: [
		{
			target: "home-blocks",
			title: "The blocks you can use",
			body: "Copy the table, then paste it in your page.",
		},
		{
			target: "home-pages",
			title: "Pages to fix",
			body: "Pages that miss something the site requires, with a link to edit each.",
		},
		chat("content"),
		{
			target: "nav-templates",
			title: "Whole pages",
			body: "A template is a ready page layout made of the site's blocks. New page starts a page from one.",
		},
	],
};

const EVENT = "studio-role-tour";
let running: WorkRole | null = null;

/** Start a role's tour. `once` starts it only if this device has not shown it yet (kept.ts remembers). */
export function startTour(role: WorkRole, once = false): void {
	if (once && keptList("toursSeen").includes(role)) return;
	keepInList("toursSeen", role);
	running = role;
	window.dispatchEvent(new Event(EVENT));
}

export function endTour(): void {
	running = null;
	window.dispatchEvent(new Event(EVENT));
}

/** The role whose tour is running, or null. */
export function useRunningTour(): WorkRole | null {
	const [role, setRole] = useState(running);
	useEffect(() => {
		const on = () => setRole(running);
		window.addEventListener(EVENT, on);
		return () => window.removeEventListener(EVENT, on);
	}, []);
	return role;
}
