import path from "node:path";

/**
 * Everything the browser sends ends up as an argument to `eds` or `git`. They
 * are spawned without a shell, but an argument starting with `-` would still be
 * read as an option, so each value is checked against what it should look like.
 */

const BLOCK = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
/** Neither half may be only dots: the studio keeps its copy in a folder of this name. */
const REPO = /^(?!\.+\/)[A-Za-z0-9_.-]+\/(?!\.+$)[A-Za-z0-9_.-]+$/;
const BRANCH = /^(?!-)(?!.*\.\.)(?!.*\/\/)(?!.*@\{)[A-Za-z0-9._/-]+(?<![./])$/;
const MODEL = /^[A-Za-z0-9][A-Za-z0-9._:/-]*$/;
const AGENTS = ["claude", "cursor", "codex", "ollama", "omlx", "local"] as const;
export type Agent = (typeof AGENTS)[number];

export class InputError extends Error {}

export function blockName(v: unknown): string {
	if (typeof v !== "string" || !BLOCK.test(v) || v.length > 64)
		throw new InputError("The block name must be kebab-case, e.g. hero or product-cards.");
	return v;
}

/** A design is an http(s) link (Figma, Framer, Stitch or any page), or the bundled sample. */
export function design(v: unknown): string {
	if (v === "sample") return v;
	if (typeof v !== "string") throw new InputError("Paste a design link.");
	let url: URL;
	try {
		url = new URL(v.trim());
	} catch {
		throw new InputError("The design must be a link (Figma, Framer, Stitch or any web page).");
	}
	if (url.protocol !== "https:" && url.protocol !== "http:")
		throw new InputError("The design link must start with https://.");
	return url.toString();
}

/** A GitHub token (ghp_, github_pat_, gho_ …): letters, digits and `_`. */
export function githubToken(v: unknown): string {
	const t = typeof v === "string" ? v.trim() : "";
	if (!/^[A-Za-z0-9_]{20,255}$/.test(t))
		throw new InputError("That doesn't look like a GitHub token (ghp_… or github_pat_…).");
	return t;
}

/** A Figma personal access token: letters, digits, `-` and `_` (they start with figd_). */
export function figmaToken(v: unknown): string {
	const t = typeof v === "string" ? v.trim() : "";
	if (!/^[A-Za-z0-9_-]{20,200}$/.test(t))
		throw new InputError("That doesn't look like a Figma token (it starts with figd_).");
	return t;
}

/** The team's Figma app, as Figma shows it: a client ID and its secret. */
export function figmaApp(o: { clientId?: unknown; clientSecret?: unknown }) {
	const part = (v: unknown, what: string) => {
		const t = typeof v === "string" ? v.trim() : "";
		if (!/^[A-Za-z0-9._-]{8,200}$/.test(t))
			throw new InputError(
				`That doesn't look like a Figma ${what}. Copy it again from the app in Figma.`,
			);
		return t;
	};
	return { id: part(o.clientId, "client ID"), secret: part(o.clientSecret, "client secret") };
}

export function repo(v: unknown): string {
	if (typeof v !== "string" || !REPO.test(v))
		throw new InputError("Use owner/name, e.g. acme/site.");
	return v;
}

export function branch(v: unknown): string {
	if (typeof v !== "string" || !BRANCH.test(v) || v.length > 200)
		throw new InputError("That isn't a valid branch name.");
	return v;
}

export function feedback(v: unknown): string {
	if (typeof v !== "string" || !v.trim()) throw new InputError("Say what to change.");
	if (v.length > 4000) throw new InputError("Keep the comment under 4000 characters.");
	return v.trim();
}

export function chatText(v: unknown): string {
	if (typeof v !== "string" || !v.trim()) throw new InputError("Write a message.");
	if (v.length > 20_000) throw new InputError("Keep the message under 20,000 characters.");
	return v.trim();
}

/** A thread id the studio made (a UUID). */
export function id(v: unknown): string {
	if (typeof v !== "string" || !/^[0-9a-f-]{36}$/.test(v))
		throw new InputError("Unknown conversation.");
	return v;
}

const IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg"]);
const TEXT_EXTENSIONS = new Set([
	".txt",
	".md",
	".json",
	".csv",
	".html",
	".css",
	".js",
	".mjs",
	".cjs",
	".ts",
	".tsx",
	".jsx",
	".yaml",
	".yml",
	".xml",
]);
const MAX_CHAT_FILE_BYTES = 10 * 1024 * 1024;

/** Images and text files pasted or dropped into a message: at most five, 10 MB each. */
type AttachedFile = { name: string; kind: "image" | "text" | "pdf"; bytes: Buffer };

/** Pasted or dropped files, base64 from the page: at most five, each up to 10 MB. */
function attachedFiles(v: unknown, allowPdf: boolean): AttachedFile[] {
	if (v === undefined || v === null) return [];
	if (!Array.isArray(v) || v.length > 5) throw new InputError("Attach up to five files.");
	return v.map((f) => {
		const o = (f && typeof f === "object" ? f : {}) as Record<string, unknown>;
		const name = typeof o.name === "string" ? path.basename(o.name).slice(-100) : "";
		const ext = path.extname(name).toLowerCase();
		const kind = IMAGE_EXTENSIONS.has(ext)
			? "image"
			: TEXT_EXTENSIONS.has(ext)
				? "text"
				: allowPdf && ext === ".pdf"
					? "pdf"
					: null;
		if (!kind)
			throw new InputError(
				`${name || "That file"}: attach an image (PNG, JPEG, WebP, GIF, SVG)${allowPdf ? ", a PDF" : ""} or a text file.`,
			);
		if (typeof o.data !== "string" || !o.data) throw new InputError(`${name} is empty.`);
		const bytes = Buffer.from(o.data, "base64");
		if (bytes.length > MAX_CHAT_FILE_BYTES) throw new InputError(`${name} is over 10 MB.`);
		return { name, kind, bytes };
	});
}

export const chatFiles = (v: unknown) =>
	attachedFiles(v, false) as Array<{ name: string; kind: "image" | "text"; bytes: Buffer }>;

/** A new issue's screenshots and files: the chat's kinds, and PDFs. */
export const issueFiles = (v: unknown) => attachedFiles(v, true);

/** The folder a new issue's files were saved in, as `…/issues/write` named it. */
export function issueFilesId(v: unknown): string {
	if (typeof v !== "string" || !/^\d{13}-[a-z0-9]{6}$/.test(v))
		throw new InputError("Those attachments are no longer known. Write the issue again.");
	return v;
}

/** Text quoted from a thread's message: at most five quotes of 4000 characters. */
export function quotes(v: unknown): Array<{ thread: string; text: string }> {
	if (v === undefined || v === null) return [];
	if (!Array.isArray(v) || v.length > 5) throw new InputError("Quote up to five passages.");
	return v.map((q) => {
		const text = (q as { text?: unknown })?.text;
		if (typeof text !== "string" || !text.trim() || text.length > 4000)
			throw new InputError("Keep a quote under 4000 characters.");
		return { thread: id((q as { thread?: unknown }).thread), text: text.trim() };
	});
}

/** Code selected on the Code screen: at most five passages of 20,000 characters. */
export function codeQuotes(
	v: unknown,
): Array<{ path: string; start: number; end: number; text: string }> {
	if (v === undefined || v === null) return [];
	if (!Array.isArray(v) || v.length > 5) throw new InputError("Send up to five pieces of code.");
	return v.map((q) => {
		const { path: file, start, end, text } = (q ?? {}) as Record<string, unknown>;
		if (
			typeof file !== "string" ||
			!file ||
			file.length > 500 ||
			!Number.isInteger(start) ||
			!Number.isInteger(end)
		)
			throw new InputError("Select the code again.");
		if (typeof text !== "string" || !text.trim() || text.length > 20_000)
			throw new InputError("Select less code: up to 20,000 characters.");
		return { path: file, start: start as number, end: end as number, text };
	});
}

/** Other threads a message refers to: at most three. */
export function threadIds(v: unknown): string[] {
	if (v === undefined || v === null) return [];
	if (!Array.isArray(v) || v.length > 3) throw new InputError("Refer to up to three threads.");
	return v.map(id);
}

/** Drafts or blocks a message points at with @: at most five names. */
export function blockNames(v: unknown): string[] {
	if (v === undefined || v === null) return [];
	if (!Array.isArray(v) || v.length > 5)
		throw new InputError("Point at up to five drafts or blocks.");
	return v.map(blockName);
}

/** Issue numbers a message points at with @: at most five. */
export function issueNumbers(v: unknown): number[] {
	if (v === undefined || v === null) return [];
	if (!Array.isArray(v) || v.length > 5 || !v.every((n) => Number.isInteger(n) && n > 0))
		throw new InputError("Point at up to five issues.");
	return v as number[];
}

/** Agent work a message points at with @: at most three jobs. */
export function jobIds(v: unknown): string[] {
	if (v === undefined || v === null) return [];
	if (
		!Array.isArray(v) ||
		v.length > 3 ||
		!v.every((j) => typeof j === "string" && /^[0-9a-f-]{36}$/.test(j))
	)
		throw new InputError("Point at up to three pieces of agent work.");
	return v as string[];
}

/** GitHub logins asked to review a pull request: at most ten. */
export function logins(v: unknown): string[] {
	if (v === undefined || v === null) return [];
	if (
		!Array.isArray(v) ||
		v.length > 10 ||
		!v.every((l) => typeof l === "string" && /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(l))
	)
		throw new InputError("Pick up to ten reviewers by their GitHub login.");
	return v as string[];
}

/** Pull request numbers dragged into a message: at most five. */
export function pullNumbers(v: unknown): number[] {
	if (v === undefined || v === null) return [];
	if (!Array.isArray(v) || v.length > 5 || !v.every((n) => Number.isInteger(n) && n > 0))
		throw new InputError("Attach up to five pull requests.");
	return v as number[];
}

export function version(v: unknown): number | undefined {
	if (v === undefined || v === null || v === "") return undefined;
	const n = Number(v);
	if (!Number.isInteger(n) || n < 1) throw new InputError("Unknown version.");
	return n;
}

/** A port for the review's preview: unprivileged, and never the studio's own. */
export function previewPort(v: unknown): number | undefined {
	if (v === undefined || v === null || v === "") return undefined;
	const n = Number(v);
	if (!Number.isInteger(n) || n < 1024 || n > 65535)
		throw new InputError("The preview port is a number from 1024 to 65535.");
	return n;
}

/** A site's domain as RUM records it, e.g. www.example.com; empty clears it. */
export function rumDomain(v: unknown): string | undefined {
	if (v === undefined || v === null || v === "") return undefined;
	const d = String(v)
		.trim()
		.toLowerCase()
		.replace(/^https?:\/\//, "")
		.replace(/\/.*$/, "");
	if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d))
		throw new InputError("A domain is like www.example.com.");
	return d;
}

/** The name a project goes by in the studio; empty goes back to its repository or folder. */
export function projectName(v: unknown): string | undefined {
	if (v === undefined || v === null) return undefined;
	const name = typeof v === "string" ? v.trim().replace(/\s+/g, " ") : null;
	if (name === null || name.length > 60)
		throw new InputError("A project's name is up to 60 characters.");
	return name || undefined;
}

/** A ticket key like STUDIO; empty clears it. */
export function ticketKey(v: unknown): string | undefined {
	if (v === undefined || v === null || v === "") return undefined;
	if (typeof v !== "string" || !/^[A-Z][A-Z0-9]{1,9}$/.test(v.trim().toUpperCase()))
		throw new InputError("A ticket key is 2 to 10 capital letters or digits, e.g. STUDIO.");
	return v.trim().toUpperCase();
}

/** Thrown when a draft would start without the ticket its branch is named after. */
export class TicketNeeded extends InputError {}

/**
 * The branch a draft starts on, from its ticket: feature/STUDIO-1 or bug/STUDIO-2.
 * `key` is the project's ticket key; without one there is no ticket branch.
 */
export function ticketBranch(v: unknown, key: string | undefined): string | undefined {
	if (!key) return undefined;
	const t = (v ?? {}) as { type?: unknown; number?: unknown };
	const n = String(t.number ?? "").trim();
	if (!/^\d{1,7}$/.test(n) || (t.type !== "feature" && t.type !== "bug"))
		throw new TicketNeeded(
			`Say which ${key} ticket this is for, and whether it's a feature or a bug.`,
		);
	return `${t.type}/${key}-${n}`;
}

/** What a block is for, in a sentence or two. */
export function blockAbout(v: unknown): string {
	const text = typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "";
	if (!text) throw new InputError("Say what the block is for.");
	if (text.length > 500) throw new InputError("Keep it under 500 characters.");
	return text;
}

/** The branch of an earlier save, to add to it; only one the studio made for this block's documentation. */
export function docsBranch(v: unknown, name: string): string | undefined {
	if (v === undefined) return undefined;
	const given = branch(v);
	const stamp = given.startsWith(`docs/${name}-`) ? given.slice(`docs/${name}-`.length) : "";
	if (!/^[a-z0-9]+$/.test(stamp))
		throw new InputError("That isn't this block's documentation branch.");
	return given;
}

const EVENT = /^[A-Za-z][\w:.-]{0,63}$/;
const LAYER = /^[A-Za-z_$][\w$]{0,63}$/;

/** What `eds track block` adds to a block, as its arguments: event names, layers, DOM events. */
export function trackArgs(v: unknown): string[] {
	const t = (v ?? {}) as Record<string, unknown>;
	const name = (key: string, label: string) => {
		const n = t[key];
		if (n === null || n === undefined || n === false || n === "") return null;
		if (typeof n !== "string" || !EVENT.test(n))
			throw new InputError(`The ${label} event name is letters, digits and _ : . - (up to 64).`);
		return n;
	};
	const click = name("click", "click");
	const submit = name("submit", "form submit");
	const view = name("view", "view");
	const on = Array.isArray(t.on) ? (t.on as Array<Record<string, unknown>>) : [];
	if (on.length > 10) throw new InputError("That's too many element clicks.");
	for (const o of on) {
		if (
			typeof o.selector !== "string" ||
			!o.selector.trim() ||
			o.selector.length > 120 ||
			/[\r\n=]/.test(o.selector)
		)
			throw new InputError("An element is one CSS selector, e.g. .cta.");
		if (typeof o.event !== "string" || !EVENT.test(o.event))
			throw new InputError("An event name is letters, digits and _ : . - (up to 64).");
	}
	if (!click && !submit && !view && !on.length) throw new InputError("Pick something to track.");
	const layers = Array.isArray(t.layers) ? t.layers : [];
	if (layers.length > 5 || layers.some((l) => typeof l !== "string" || !LAYER.test(l)))
		throw new InputError("A data layer is a JavaScript name, e.g. dataLayer.");
	return [
		...(click ? ["--click-event", click] : ["--no-click"]),
		...(submit ? ["--submit-event", submit] : ["--no-submit"]),
		...(view ? ["--view", view] : []),
		...on.flatMap((o) => ["--on", `${(o.selector as string).trim()}=${o.event}`]),
		...layers.flatMap((l) => ["--layer", l as string]),
		...(t.dispatch === true ? ["--dispatch"] : []),
	];
}

/** A block's variant: the class, or classes, an author picks. */
export function variant(v: unknown): string | undefined {
	if (v === undefined || v === "") return undefined;
	if (typeof v !== "string" || !/^[a-z0-9_][a-z0-9_ -]{0,79}$/i.test(v))
		throw new InputError("A variant has letters, digits, spaces and hyphens only.");
	return v;
}

/** An element picked in the review's preview: what the preview frame posted, checked. */
export function pickedElement(
	v: unknown,
): { selector: string; text: string; device: string } | undefined {
	if (v === undefined || v === null) return undefined;
	const e = v as Record<string, unknown>;
	const str = (x: unknown, max: number) =>
		typeof x === "string" ? x.replace(/\s+/g, " ").trim().slice(0, max) : "";
	const selector = str(e.selector, 300);
	if (!selector || /[`<{}]/.test(selector)) throw new InputError("That element can't be named.");
	return {
		selector,
		text: str(e.text, 160).replace(/`/g, "'"),
		device: str(e.device, 60) || "the preview",
	};
}

export function agent(v: unknown): Agent | undefined {
	if (v === undefined || v === null || v === "") return undefined;
	if (!AGENTS.includes(v as Agent)) throw new InputError(`Unknown agent "${String(v)}".`);
	return v as Agent;
}

export function model(v: unknown): string | undefined {
	if (v === undefined || v === null || v === "") return undefined;
	if (typeof v !== "string" || !MODEL.test(v) || v.length > 100)
		throw new InputError("That isn't a valid model name.");
	return v;
}

/** An agent the studio can sign in (its own provider's login). */
export function authAgent(v: unknown): string {
	if (typeof v !== "string" || !["claude", "codex"].includes(v))
		throw new InputError("Unknown agent.");
	return v;
}

/** The code from the provider's sign-in page: one line, printable. */
export function authCode(v: unknown): string {
	if (typeof v !== "string" || !v.trim() || v.length > 1000 || !/^[!-~]+$/.test(v.trim()))
		throw new InputError("Paste the code from the sign-in page.");
	return v.trim();
}

export type DesignProvider = "figma" | "framer" | "stitch" | "web";

/** Where a design link points, as `eds block from-design` detects it. */
export function designProvider(link: string): DesignProvider {
	let host = "";
	try {
		host = new URL(link).hostname;
	} catch {
		return "web";
	}
	if (/(^|\.)figma\.com$/.test(host)) return "figma";
	if (/(^|\.)framer\.(com|app|website|ai)$/.test(host)) return "framer";
	if (/(^|\.)stitch\.withgoogle\.com$/.test(host)) return "stitch";
	return "web";
}

const EXPORT_EXTENSIONS = new Set([".png", ".svg", ".jpg", ".jpeg", ".webp"]);
const MAX_EXPORT_BYTES = 15 * 1024 * 1024;

/** A frame exported from Figma (PNG, SVG, JPEG or WebP), sent as base64. */
export function designExport(v: unknown): { extension: string; bytes: Buffer } {
	const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
	const extension = typeof o.name === "string" ? path.extname(o.name).toLowerCase() : "";
	if (!EXPORT_EXTENSIONS.has(extension))
		throw new InputError("Choose a PNG, SVG, JPEG or WebP exported from Figma.");
	if (typeof o.data !== "string" || !o.data) throw new InputError("The exported file is empty.");
	const bytes = Buffer.from(o.data, "base64");
	if (bytes.length > MAX_EXPORT_BYTES)
		throw new InputError("The export is over 15 MB. Export the frame at 1x or as SVG.");
	return { extension, bytes };
}

/** How to read the design, checked against where it points; returns the `eds` flags. */
export function sourceArgs(design: string, raw: unknown, figmaConnected: boolean): string[] {
	const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
	const bool = (k: string) => o[k] === true;
	const args: string[] = [];
	if (design !== "sample" && designProvider(design) === "figma") {
		if (o.read !== undefined && o.read !== "rest" && o.read !== "mcp" && o.read !== "export")
			throw new InputError("Read a Figma design through REST, MCP or an export.");
		// An export is read from disk: no API call, so nothing to screenshot or re-fetch.
		if (o.read === "export") return [];
		if (o.read === "rest" && !figmaConnected)
			throw new InputError(
				"Figma REST needs Figma connected in Settings. Connect it, or read through MCP.",
			);
		if (o.read === "mcp") args.push("--mcp");
	} else if (design !== "sample" && bool("signedIn")) {
		args.push("--auth");
	}
	// One more Figma REST or MCP call; none for a scraped page.
	if (design !== "sample" && bool("screenshot")) args.push("--screenshot");
	if (design !== "sample" && bool("refresh")) args.push("--refresh");
	return args;
}

/** One of the project's own event names, e.g. promo_click. */
export function eventName(v: unknown): string {
	if (typeof v !== "string" || !EVENT.test(v))
		throw new InputError("An event name is letters, digits and _ : . - (up to 64).");
	return v;
}

/** An event's fields as JSON for `eds track event --fields`, which checks each in full. */
export function eventFields(v: unknown): string {
	if (!Array.isArray(v) || !v.length) throw new InputError("Give the event at least one field.");
	const json = JSON.stringify(v);
	if (json.length > 10_000) throw new InputError("That's too many fields.");
	return json;
}

/** A template spec as the builder sends it, checked field by field before it is written. */
export interface TemplateSpec {
	name: string;
	title: string;
	sections: Array<{
		style: string[];
		blocks: Array<{ name: string; variant: string[]; fields: Record<string, string> }>;
	}>;
}

const plainNames = (v: unknown, what: string): string[] => {
	if (v === undefined) return [];
	if (!Array.isArray(v) || v.length > 10) throw new InputError(`${what} is a short list of names.`);
	return v.map((x) => blockName(x));
};

export function templateSpec(v: unknown): TemplateSpec {
	const raw = (v ?? {}) as Record<string, unknown>;
	const name = blockName(raw.name);
	const title = typeof raw.title === "string" ? raw.title.slice(0, 200) : name;
	if (!Array.isArray(raw.sections) || raw.sections.length > 50)
		throw new InputError("A template has up to 50 sections.");
	const sections = raw.sections.map((s: Record<string, unknown>) => {
		if (!Array.isArray(s?.blocks) || s.blocks.length > 30)
			throw new InputError("A section has up to 30 blocks.");
		return {
			style: plainNames(s.style, "A section's style"),
			blocks: s.blocks.map((b: Record<string, unknown>) => {
				const fields: Record<string, string> = {};
				for (const [k, val] of Object.entries((b?.fields ?? {}) as Record<string, unknown>)) {
					if (!/^[A-Za-z_][\w:-]{0,63}$/.test(k) || typeof val !== "string" || val.length > 2000)
						throw new InputError("Starting content is text, by field name.");
					fields[k] = val;
				}
				return {
					name: blockName(b?.name),
					variant: plainNames(b?.variant, "A block's variant"),
					fields,
				};
			}),
		};
	});
	return { name, title, sections };
}

export type WorkRole = "manager" | "qa" | "devops" | "developer" | "content";

/** The role of the person writing to the chat, or none. */
export function workRole(v: unknown): WorkRole | undefined {
	if (v === undefined || v === null || v === "") return undefined;
	const role = (["manager", "qa", "devops", "developer", "content"] as const).find((r) => r === v);
	if (!role) throw new InputError("The role is Manager, DEV, QA, DevOps or Author.");
	return role;
}

/** A page path on the site, as eds content takes it: /products, never a URL or "..". */
export function pagePath(v: unknown): string {
	if (typeof v !== "string" || !/^\/[a-z0-9/_-]*$/i.test(v) || v.includes("..") || v.length > 300)
		throw new InputError("A page is a path on the site, e.g. /products.");
	return v;
}

/** A new page as `eds template page` takes it: its own address, never a folder, with a title. */
export function newPage(b: Record<string, unknown>) {
	const text = (v: unknown, limit: number) =>
		typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, limit) : "";
	const path = pagePath(b.path);
	if (!/^(\/[a-z0-9]+(-[a-z0-9]+)*)+$/.test(path))
		throw new InputError("A page's address is lower case letters, digits and dashes.");
	const title = text(b.title, 200);
	if (!title) throw new InputError("Give the page a title.");
	return { path, title, description: text(b.description, 500) };
}

/** The change eds content propose kept (a DA document or AEM texts), in the project's tmp/eds-cli/content/. */
export function contentFile(v: unknown): string {
	if (
		typeof v !== "string" ||
		!/^tmp\/eds-cli\/content\/[\w.-]+\.(html|json)$/.test(v) ||
		v.includes("..")
	)
		throw new InputError("That changed page is no longer known. Show the change again.");
	return v;
}

/** What to change on a page, in the person's words. */
export function contentChange(v: unknown): string {
	const text = typeof v === "string" ? v.trim().slice(0, 2000) : "";
	if (!text) throw new InputError("Say what to change on the page.");
	return text;
}

/** What the person picked for a release: pull requests at the commit they saw, publish requests, and the notes. */
export function releasePick(v: Record<string, unknown>): {
	pulls: Array<{ number: number; sha: string }>;
	pages: number[];
	notes: string;
} {
	const list = (x: unknown): unknown[] => (Array.isArray(x) ? x.slice(0, 50) : []);
	const pulls = list(v.pulls).map((x) => {
		const { number, sha } = (x ?? {}) as { number?: unknown; sha?: unknown };
		if (typeof sha !== "string" || !/^[0-9a-f]{40,64}$/.test(sha))
			throw new InputError("Pick the pull requests again.");
		return { number: issueNumbers([number])[0], sha };
	});
	const pages = list(v.pages).map((x) => issueNumbers([x])[0]);
	if (!pulls.length && !pages.length) throw new InputError("Pick what goes out first.");
	return { pulls, pages, notes: typeof v.notes === "string" ? v.notes.trim().slice(0, 5000) : "" };
}
