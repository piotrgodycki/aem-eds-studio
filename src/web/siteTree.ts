import type { SitePage } from "./api.js";

/** A place in the site's tree: a page, or only a folder with pages under it. */
export interface TreeNode {
	at: string;
	page: SitePage | null;
	children: TreeNode[];
	/** How many pages are under it, at any depth. */
	inside: number;
}

/** Pages the site is built from, not ones a visitor opens. They go last. */
const PARTS = new Set(["nav", "footer", "metadata", "placeholders"]);

export const lastName = (at: string) => at.slice(at.lastIndexOf("/") + 1);
export const isPart = (at: string) => PARTS.has(lastName(at));
const parentOf = (at: string) => at.slice(0, at.lastIndexOf("/"));

/** The list as a tree, in its own order. A page whose folder isn't a page itself gets one that is only a folder. */
export function siteTree(pages: SitePage[]): TreeNode[] {
	const root: TreeNode = { at: "", page: null, children: [], inside: 0 };
	const nodes = new Map([["", root]]);
	const nodeAt = (at: string): TreeNode => {
		const known = nodes.get(at);
		if (known) return known;
		const node: TreeNode = { at, page: null, children: [], inside: 0 };
		nodes.set(at, node);
		nodeAt(parentOf(at)).children.push(node);
		return node;
	};
	for (const page of pages) nodeAt(page.at).page = page;
	const finish = (node: TreeNode) => {
		node.children.sort((a, b) => Number(isPart(a.at)) - Number(isPart(b.at)));
		for (const child of node.children) {
			finish(child);
			node.inside += child.inside + (child.page ? 1 : 0);
		}
	};
	finish(root);
	return root.children;
}

/** The folders a page is in, from the top one: /en and /en/blog for /en/blog/post. */
export function foldersOf(at: string): string[] {
	const parts = at.split("/").slice(1, -1);
	return parts.map((_, i) => `/${parts.slice(0, i + 1).join("/")}`);
}

/** The site's home page: / in AEM, a document named index in DA. */
export const homePage = (pages: SitePage[]) =>
	pages.find((p) => p.path === "/") ?? pages.find((p) => p.path === "/index");

/** A page's name to show: its title, else the last part of its address. */
export const pageName = (page: SitePage) => page.title || lastName(page.at);

/** A page's address on the preview or the live site. Edge Delivery serves a folder's index at the folder. */
export const pageUrl = (site: string, path: string) => `${site}${path.replace(/\/index$/, "/")}`;
