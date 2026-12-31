import type { IconName } from "./Icon.js";
import { href, type ProjectTab } from "./router.js";

/** A screen of a project: its name and place in the side menu. */
export interface Section {
	tab: ProjectTab;
	label: string;
	icon: IconName;
	link: (id: string) => string;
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
			{ tab: "chat", label: "Chat", icon: "chat", link: href.project },
			{ tab: "home", label: "Home", icon: "home", link: href.home },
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
			},
			{
				tab: "board",
				label: "Work board",
				icon: "github",
				link: href.board,
			},
			{
				tab: "releases",
				label: "Releases",
				icon: "rocket",
				link: href.releases,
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
			},
			{
				tab: "code",
				label: "Code",
				icon: "code",
				link: href.code,
				computerOnly: true,
			},
			{
				tab: "blocks",
				label: "Blocks",
				icon: "design",
				link: href.blocks,
			},
			{
				tab: "templates",
				label: "Templates",
				icon: "copy",
				link: href.templates,
			},
			{
				tab: "performance",
				label: "Performance",
				icon: "trend",
				link: href.performance,
			},
			{
				tab: "cdn",
				label: "CDN",
				icon: "globe",
				link: href.cdn,
			},
			{
				tab: "analytics",
				label: "Analytics",
				icon: "usage",
				link: href.analytics,
			},
			{
				tab: "migration",
				label: "Migration",
				icon: "forward",
				link: href.migration,
			},
			{
				tab: "setup",
				label: "Setup",
				icon: "folder",
				link: href.setup,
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
			},
			{
				tab: "meta",
				label: "Meta",
				icon: "search",
				link: href.meta,
			},
			{
				tab: "sitemap",
				label: "Sitemap",
				icon: "board",
				link: href.sitemap,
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
			},
		],
	},
];

export const SECTIONS: Section[] = SECTION_GROUPS.flatMap((g) => g.sections);
