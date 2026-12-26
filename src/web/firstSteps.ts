import { useEffect, useState } from "react";
import { KEPT_EVENT, keepInList, keptList } from "./kept.js";
import { href } from "./router.js";
import type { WorkRole } from "./workRole.js";

/**
 * First steps: what each role can try first, listed in Help. A step ticks itself when
 * the person does the thing (`markStep` at the place it happens), so the list
 * shows what they have really tried. Kept per device, like the role (kept.ts).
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
	| "templates-opened"
	| "releases-opened"
	| "release-reviewed"
	| "release-started";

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
	devops: [
		{
			id: "releases-opened",
			title: "See what is ready",
			hint: "And what holds the rest back",
			link: href.releases,
		},
		{
			id: "release-reviewed",
			title: "Review a release",
			hint: "Its steps and its notes",
			link: href.releases,
		},
		{
			id: "release-started",
			title: "Release it",
			hint: "And see the live site checked",
			link: href.releases,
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

/** The person did this step: call it where the step happens. */
export const markStep = (id: StepId) => keepInList("firstSteps", id);

/** The steps done so far on this device. */
export function useStepsDone(): Set<string> {
	const [, redraw] = useState(0);
	useEffect(() => {
		const on = () => redraw((n) => n + 1);
		window.addEventListener(KEPT_EVENT, on);
		return () => window.removeEventListener(KEPT_EVENT, on);
	}, []);
	return new Set(keptList("firstSteps"));
}
