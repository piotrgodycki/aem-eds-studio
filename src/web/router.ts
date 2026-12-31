import { useEffect, useState } from "react";

/** A project's screens (sections.ts says what each is for). Home is the role's own screen. */
export type ProjectTab =
	| "home"
	| "chat"
	| "analytics"
	| "setup"
	| "migration"
	| "performance"
	| "cdn"
	| "sites"
	| "redirects"
	| "meta"
	| "sitemap"
	| "code"
	| "blocks"
	| "templates"
	| "drafts"
	| "board"
	| "releases"
	| "agents";

const TABS: ProjectTab[] = [
	"home",
	"analytics",
	"setup",
	"migration",
	"performance",
	"cdn",
	"sites",
	"redirects",
	"meta",
	"sitemap",
	"code",
	"blocks",
	"templates",
	"drafts",
	"board",
	"releases",
	"agents",
];

export type Route =
	| { page: "projects" }
	| {
			page: "project";
			id: string;
			tab: ProjectTab;
			thread?: string;
			job?: string;
			/** The Blocks screen with the New block form open. */
			newBlock?: true;
			/** The issue or pull request opened from the Work board: "issue-61", "pr-57", "jira-12". */
			card?: string;
			/** The block shown on the Blocks screen. */
			block?: string;
			/** The file to open on the Code screen, and the line to show in it. */
			file?: string;
			line?: number;
	  }
	| { page: "draft"; id: string; name: string }
	| { page: "pair"; code: string };

export function parseRoute(hash: string): Route {
	const parts = hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
	if (parts[0] === "pair" && parts[1]) return { page: "pair", code: parts[1] };
	if (parts[0] === "p" && parts[1] && parts[2] === "d" && parts[3])
		return { page: "draft", id: parts[1], name: parts[3] };
	if (parts[0] === "p" && parts[1] && parts[2] === "t" && parts[3])
		return { page: "project", id: parts[1], tab: "chat", thread: parts[3] };
	if (parts[0] === "p" && parts[1] && parts[2] === "agents")
		return { page: "project", id: parts[1], tab: "agents", job: parts[3] };
	if (
		parts[0] === "p" &&
		parts[1] &&
		parts[2] === "board" &&
		/^(issue|pr|jira)-\d+$/.test(parts[3] ?? "")
	)
		return { page: "project", id: parts[1], tab: "board", card: parts[3] };
	if (parts[0] === "p" && parts[1] && parts[2] === "blocks" && parts[3] === "new")
		return { page: "project", id: parts[1], tab: "blocks", newBlock: true };
	if (parts[0] === "p" && parts[1] && parts[2] === "blocks" && parts[3])
		return { page: "project", id: parts[1], tab: "blocks", block: parts[3] };
	if (parts[0] === "p" && parts[1] && parts[2] === "code" && parts[3])
		return {
			page: "project",
			id: parts[1],
			tab: "code",
			file: parts[3],
			...(Number(parts[4]) > 0 ? { line: Number(parts[4]) } : {}),
		};
	// The screen was one, Analytics and setup, at /overview: old links open Analytics.
	if (parts[0] === "p" && parts[1] && parts[2] === "overview")
		return { page: "project", id: parts[1], tab: "analytics" };
	if (parts[0] === "p" && parts[1])
		return {
			page: "project",
			id: parts[1],
			tab: TABS.find((t) => t === parts[2]) ?? "chat",
		};
	return { page: "projects" };
}

export const href = {
	projects: () => "#/",
	project: (id: string) => `#/p/${encodeURIComponent(id)}`,
	thread: (id: string, thread: string) =>
		`#/p/${encodeURIComponent(id)}/t/${encodeURIComponent(thread)}`,
	analytics: (id: string) => `#/p/${encodeURIComponent(id)}/analytics`,
	setup: (id: string) => `#/p/${encodeURIComponent(id)}/setup`,
	migration: (id: string) => `#/p/${encodeURIComponent(id)}/migration`,
	performance: (id: string) => `#/p/${encodeURIComponent(id)}/performance`,
	cdn: (id: string) => `#/p/${encodeURIComponent(id)}/cdn`,
	blocks: (id: string) => `#/p/${encodeURIComponent(id)}/blocks`,
	newBlock: (id: string) => `#/p/${encodeURIComponent(id)}/blocks/new`,
	block: (id: string, name: string) =>
		`#/p/${encodeURIComponent(id)}/blocks/${encodeURIComponent(name)}`,
	code: (id: string, file?: string, line?: number) =>
		`#/p/${encodeURIComponent(id)}/code${file ? `/${encodeURIComponent(file)}` : ""}${file && line ? `/${line}` : ""}`,
	sites: (id: string) => `#/p/${encodeURIComponent(id)}/sites`,
	redirects: (id: string) => `#/p/${encodeURIComponent(id)}/redirects`,
	meta: (id: string) => `#/p/${encodeURIComponent(id)}/meta`,
	sitemap: (id: string) => `#/p/${encodeURIComponent(id)}/sitemap`,
	templates: (id: string) => `#/p/${encodeURIComponent(id)}/templates`,
	drafts: (id: string) => `#/p/${encodeURIComponent(id)}/drafts`,
	agents: (id: string, job?: string) =>
		`#/p/${encodeURIComponent(id)}/agents${job ? `/${encodeURIComponent(job)}` : ""}`,
	releases: (id: string) => `#/p/${encodeURIComponent(id)}/releases`,
	board: (id: string) => `#/p/${encodeURIComponent(id)}/board`,
	boardCard: (id: string, card: { kind: "issue" | "pr" | "jira"; number: number }) =>
		`#/p/${encodeURIComponent(id)}/board/${card.kind}-${card.number}`,
	/** The screen of the role picked on this device. A project opens on its chat, `project`. */
	home: (id: string) => `#/p/${encodeURIComponent(id)}/home`,
	draft: (id: string, name: string) =>
		`#/p/${encodeURIComponent(id)}/d/${encodeURIComponent(name)}`,
};

export function useRoute(): Route {
	const [route, setRoute] = useState(() => parseRoute(location.hash));
	useEffect(() => {
		const on = () => setRoute(parseRoute(location.hash));
		window.addEventListener("hashchange", on);
		return () => window.removeEventListener("hashchange", on);
	}, []);
	return route;
}
