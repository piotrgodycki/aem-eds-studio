import { useEffect, useState } from "react";
import { href } from "./router.js";
import type { WorkRole } from "./workRole.js";

/**
 * Getting started: each role's first steps on Home. A step ticks itself when
 * the person does the thing (`markStep` at the place it happens), so the list
 * shows what they have really tried. Kept in this browser, like the role.
 */
export type StepId =
	| "draft-started"
	| "draft-opened"
	| "draft-accepted"
	| "element-selected"
	| "problem-reported"
	| "report-copied"
	| "issue-created"
	| "chat-asked"
	| "table-copied"
	| "templates-opened";

export interface FirstStep {
	id: StepId;
	title: string;
	hint: string;
	/** Where the step happens. */
	link: (projectId: string) => string;
}

export const FIRST_STEPS: Record<WorkRole, FirstStep[]> = {
	developer: [
		{
			id: "draft-started",
			title: "Build a block",
			hint: "From a design link, in Blocks",
			link: href.newBlock,
		},
		{
			id: "draft-opened",
			title: "Review the draft",
			hint: "On desktop, tablet and phone",
			link: href.drafts,
		},
		{
			id: "draft-accepted",
			title: "Accept it",
			hint: "Onto a branch, then a pull request",
			link: href.drafts,
		},
	],
	qa: [
		{
			id: "draft-opened",
			title: "Open a draft to check",
			hint: "Check, on Home",
			link: href.home,
		},
		{
			id: "element-selected",
			title: "Select an element",
			hint: "Its size, font and spacing",
			link: href.drafts,
		},
		{
			id: "problem-reported",
			title: "Report a problem",
			hint: "An issue with a screenshot",
			link: href.drafts,
		},
	],
	manager: [
		{
			id: "report-copied",
			title: "Copy the report",
			hint: "The last 30 days, as text",
			link: href.home,
		},
		{
			id: "chat-asked",
			title: "Ask for a status",
			hint: "In plain words, in the chat",
			link: href.project,
		},
		{
			id: "issue-created",
			title: "Create an issue",
			hint: "The agent writes it from your notes",
			link: href.home,
		},
	],
	content: [
		{
			id: "table-copied",
			title: "Copy a block's table",
			hint: "Paste it in your page",
			link: href.home,
		},
		{
			id: "chat-asked",
			title: "Ask which block fits",
			hint: "Or for a change to a page",
			link: href.project,
		},
		{
			id: "templates-opened",
			title: "Look at a template",
			hint: "A page made of the site's blocks",
			link: href.templates,
		},
	],
};

const DONE_KEY = "studio.firstSteps";
const HIDDEN_KEY = "studio.firstSteps.hidden";
const EVENT = "studio-first-steps";

function readList(key: string): string[] {
	try {
		const v = JSON.parse(localStorage.getItem(key) ?? "[]");
		return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
	} catch {
		return [];
	}
}

function add(key: string, value: string): void {
	const list = readList(key);
	if (list.includes(value)) return;
	try {
		localStorage.setItem(key, JSON.stringify([...list, value]));
	} catch {
		// Storage closed (a private window): the step is not remembered.
	}
	window.dispatchEvent(new Event(EVENT));
}

/** The person did this step: call it where the step happens. */
export const markStep = (id: StepId) => add(DONE_KEY, id);

/** The steps done so far, whether the role's list is hidden, and a way to hide it. */
export function useFirstSteps(role: WorkRole): {
	done: Set<string>;
	hidden: boolean;
	hide: () => void;
} {
	const [, redraw] = useState(0);
	useEffect(() => {
		const on = () => redraw((n) => n + 1);
		window.addEventListener(EVENT, on);
		return () => window.removeEventListener(EVENT, on);
	}, []);
	return {
		done: new Set(readList(DONE_KEY)),
		hidden: readList(HIDDEN_KEY).includes(role),
		hide: () => add(HIDDEN_KEY, role),
	};
}
