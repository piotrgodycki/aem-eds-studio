import type { IconName } from "./Icon.js";
import { href, type ProjectTab } from "./router.js";
import type { WorkRole } from "./workRole.js";

/** A screen of a project: its place in the side menu, and the line under its title. */
export interface Section {
	tab: ProjectTab;
	label: string;
	icon: IconName;
	link: (id: string) => string;
	/** What the screen is for, in one sentence. The chat has its own welcome instead. */
	lead: string;
	/** Works on this computer's own files, so a paired phone doesn't get it. */
	computerOnly?: true;
}

/**
 * The project's screens in the side menu's order, the same for every role, so a
 * screen is always in the same place. A project opens on its chat. The role only
 * changes what Home shows.
 */
export const SECTION_GROUPS: Array<{ label?: string; sections: Section[] }> = [
	{
		sections: [
			{ tab: "chat", label: "Chat", icon: "chat", link: href.project, lead: "" },
			{ tab: "home", label: "Home", icon: "home", link: href.home, lead: "" },
		],
	},
	{
		label: "Work",
		sections: [
			{
				tab: "drafts",
				label: "Drafts in review",
				icon: "desktop",
				link: href.drafts,
				lead: "Blocks that were built or changed and wait for a review. The repository changes only when someone accepts one.",
			},
			{
				tab: "board",
				label: "Work board",
				icon: "github",
				link: href.board,
				lead: "The project's pull requests and issues next to the studio's own work, by status.",
			},
			{
				tab: "releases",
				label: "Releases",
				icon: "rocket",
				link: href.releases,
				lead: "What is ready to go live and what holds the rest back. A release merges the code, publishes the pages and checks the live site.",
			},
		],
	},
	{
		label: "Site",
		sections: [
			{
				tab: "code",
				label: "Code",
				icon: "code",
				link: href.code,
				lead: "The project's files, with completions, what isn't committed yet and the way to a pull request.",
				computerOnly: true,
			},
			{
				tab: "blocks",
				label: "Blocks",
				icon: "design",
				link: href.blocks,
				lead: "The blocks the site has, the ones that need a look first. Click one to see it in every variant.",
			},
			{
				tab: "templates",
				label: "Templates",
				icon: "copy",
				link: href.templates,
				lead: "Page layouts made of the site's blocks, with their starting content and a live preview.",
			},
			{
				tab: "performance",
				label: "Performance",
				icon: "trend",
				link: href.performance,
				lead: "How fast the site is for real visitors, the pages to look at, and the go-live check.",
			},
			{
				tab: "overview",
				label: "Analytics and setup",
				icon: "usage",
				link: href.overview,
				lead: "What the site is built from and what it sends: third parties, tags, the page event and your own events.",
			},
		],
	},
	{
		label: "Studio",
		sections: [
			{
				tab: "agents",
				label: "Agents",
				icon: "agent",
				link: href.agents,
				lead: "Every run of an AI agent in this project: what it is doing now, what it did and what it cost.",
			},
		],
	},
];

export const SECTIONS: Section[] = SECTION_GROUPS.flatMap((g) => g.sections);

/** Home's line under the title: what the screen holds for the role. */
export const HOME_LEAD: Record<WorkRole, string> = {
	developer: "Your work as a developer: the drafts to review and what the agents are doing.",
	manager: "Your view as a manager: the last 30 days, what waits on someone and the site's health.",
	qa: "Your list as QA: the drafts ready to check and the pages with problems.",
	devops:
		"Your screen as DevOps: what is ready to release, what holds the rest back and how the last release went.",
	content:
		"Your screen as a content author: the blocks to use, the pages to fix and what is coming.",
};
