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
				icon: "draft",
				link: href.drafts,
				lead: "New and changed blocks waiting for review.",
			},
			{
				tab: "board",
				label: "Work board",
				icon: "github",
				link: href.board,
				lead: "Issues, pull requests and the studio's work, from to do to done.",
			},
			{
				tab: "releases",
				label: "Releases",
				icon: "rocket",
				link: href.releases,
				lead: "What is ready to go live and what holds the rest back.",
			},
		],
	},
	{
		label: "Site",
		sections: [
			{
				tab: "sites",
				label: "Sites",
				icon: "globe",
				link: href.sites,
				lead: "The site's pages, what is published and what isn't yet.",
			},
			{
				tab: "code",
				label: "Code",
				icon: "code",
				link: href.code,
				lead: "The project's files and what isn't committed yet.",
				computerOnly: true,
			},
			{
				tab: "blocks",
				label: "Blocks",
				icon: "design",
				link: href.blocks,
				lead: "The site's blocks, the ones that need a look first.",
			},
			{
				tab: "templates",
				label: "Templates",
				icon: "copy",
				link: href.templates,
				lead: "Page layouts made of the site's blocks. Start a page from one, or share it with the team.",
			},
			{
				tab: "performance",
				label: "Performance",
				icon: "trend",
				link: href.performance,
				lead: "Speed for real visitors and what to fix first.",
			},
			{
				tab: "cdn",
				label: "CDN",
				icon: "globe",
				link: href.cdn,
				lead: "What stands between visitors and the site, and whether it is set up right.",
			},
			{
				tab: "analytics",
				label: "Analytics",
				icon: "usage",
				link: href.analytics,
				lead: "Tags on the site, what every page sends and the events blocks push.",
			},
			{
				tab: "migration",
				label: "Migration",
				icon: "forward",
				link: href.migration,
				lead: "What the AEM project holds, what each part becomes and how long it takes.",
			},
			{
				tab: "setup",
				label: "Setup",
				icon: "folder",
				link: href.setup,
				lead: "How the site is built: content, blocks, styles and icons.",
			},
		],
	},
	{
		label: "Checks",
		sections: [
			{
				tab: "redirects",
				label: "Redirects",
				icon: "forward",
				link: href.redirects,
				lead: "Addresses that move, are missing or fail: 301, 302, 404 and 500.",
			},
			{
				tab: "meta",
				label: "Meta",
				icon: "search",
				link: href.meta,
				lead: "What each page tells search engines and shares, and what is missing.",
			},
			{
				tab: "sitemap",
				label: "Sitemap",
				icon: "board",
				link: href.sitemap,
				lead: "Whether search engines get the right list of pages.",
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
				lead: "Every agent run in this project, with its log and cost.",
			},
		],
	},
];

export const SECTIONS: Section[] = SECTION_GROUPS.flatMap((g) => g.sections);

/** Home's line under the title: what the screen holds for the role. */
export const HOME_LEAD: Record<WorkRole, string> = {
	developer: "Drafts to review and what the agents are doing.",
	manager: "The last 30 days, what waits and the site's health.",
	qa: "Drafts to check and pages with problems.",
	devops: "What is ready to release, what waits and the last release.",
	content: "Blocks to use, pages to fix and what is coming.",
};
