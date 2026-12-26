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
		"Describe a block in your own words, or bring a design, a screenshot or a pull request. The agent proposes, and nothing changes until you say yes.",
	manager:
		"Ask in plain words what changed this week, what waits, or how big a change would be. The agent reads the project and changes nothing.",
	qa: "Ask what to test today, where a block is used, or how to reproduce what a screenshot shows.",
	devops:
		"Ask what is ready to go live, what a release changes, or what to check after it. The agent reads the project and changes nothing.",
	content:
		"Ask which block fits, what to type in its table, or for a change to a page. You see the page before and after, and accept it yourself.",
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
			body: "Paste a link to a design from Figma or any web page and name the block. An AI agent on this computer writes it.",
		},
		{
			target: "home-drafts",
			title: "Every block is a draft first",
			body: "A draft is a block that waits for review. Review opens it on desktop, tablet and phone. You ask for changes in words, and Accept commits it to a branch.",
		},
		chat("developer"),
		{
			target: "nav-agents",
			title: "See what the agents do",
			body: "Every run is listed here with its log, how long it took and what it cost.",
		},
	],
	qa: [
		{
			target: "home-drafts",
			title: "Start with a draft",
			body: "A draft is a block that waits for review. Check opens it in a preview where you can test it on each device.",
		},
		{
			target: "home-drafts",
			title: "Select, then Report",
			body: "In the preview, Select shows an element's size, font, colours and spacing. Say what is wrong and Report opens an issue with a screenshot.",
		},
		{
			target: "home-pages",
			title: "Pages with problems",
			body: "Pages that break the site's rules are listed here, and the slow ones next to them, once the rules and the speed data are set up.",
		},
		chat("qa"),
	],
	manager: [
		{
			target: "home-numbers",
			title: "The last 30 days",
			body: "How many blocks were accepted, how many at the first version, how long a block takes and what the agents cost.",
		},
		{
			target: "home-drafts",
			title: "What waits on someone",
			body: "The drafts in review with their ticket, how many versions they took and for how long they have waited.",
		},
		{
			target: "home-issue",
			title: "A new issue from a few notes",
			body: "Write what you need, add a screenshot, and the agent writes the Feature, Bug or Task. Nothing is created until you press Create.",
		},
		chat("manager"),
	],
	devops: [
		{
			target: "home-ready",
			title: "What is ready to go live",
			body: "Pull requests that nothing holds back, and pages someone asked to publish. Open Releases to pick what goes out.",
		},
		{
			target: "home-waits",
			title: "What holds the rest back",
			body: "Each pull request that can't go out yet, with the reason: an approval, QA, a failed check or a conflict.",
		},
		{
			target: "nav-releases",
			title: "One release, in order",
			body: "The code is merged first, then the pages go live, then the live site is checked. A release stops at the first step that fails.",
		},
		chat("devops"),
	],
	content: [
		{
			target: "home-blocks",
			title: "The blocks you can use",
			body: "Copy the table puts a block's table on the clipboard, with sample texts, ready to paste in your page.",
		},
		{
			target: "home-pages",
			title: "Pages to fix",
			body: "Pages that miss something the site requires are listed here, each with a link to edit it.",
		},
		chat("content"),
		{
			target: "nav-templates",
			title: "Whole pages",
			body: "A template is a page layout made of the site's blocks, with a live preview on desktop and phone.",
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
