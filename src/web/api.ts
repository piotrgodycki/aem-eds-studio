import { useEffect, useState } from "react";
import type { WorkRole } from "./workRole.js";
/** Typed calls to the studio server. Everything goes through `eds … --json` on the server. */

export interface Status {
	eds: { ok: boolean; version?: string; error?: string; min: string };
	/** Figma is connected, so its designs can be read through REST. */
	figma?: { connected: boolean };
	github: {
		connected: boolean;
		login?: string;
		source?: "signin" | "pasted" | "env";
		installUrl?: string;
		/** Turned off in Settings. */
		off?: boolean;
		canSignIn: boolean;
		canSaveToken: boolean;
	};
}

/** One thing the studio needs, and how to fix it (see src/server/setup.ts). */
export interface SetupCheck {
	id: "engine" | "git" | "agent" | "github" | "figma";
	need: "required" | "recommended" | "optional";
	ok: boolean;
	title: string;
	detail: string;
	fix?:
		| { kind: "signin"; agent: string }
		| { kind: "github" }
		| { kind: "figma" }
		| { kind: "command"; command: string }
		| { kind: "link"; url: string; label: string };
}

/** An agent as `eds agents` reports it. */
export interface AgentStatus {
	type: string;
	name: string;
	installed: boolean;
	ready: boolean;
	path?: string;
	model?: string;
	figmaMcp: boolean;
	/** Stays inside the project folder (`eds agents`); Cursor and Codex can read any file. */
	confined: boolean;
	install: string;
	signIn: string;
}

/** The person's Figma access in Settings, never the token or the app's secret. */
export interface FigmaStatus {
	account: "sign-in" | "token" | null;
	/** Set through FIGMA_TOKEN. */
	env: boolean;
	canSave: boolean;
	/** The team's Figma app is saved. */
	app: boolean;
	redirectUrl: string;
	scope: string;
	/** Figma's page of a sign-in that waits for the person. */
	waiting?: string;
	error?: string;
}

/** A commit in the project's history (Settings → History). */
export interface Commit {
	hash: string;
	author: string;
	date: string;
	subject: string;
	accepted: boolean;
}

/** Lines selected on the Code screen, as the editor holds them. */
export interface CodeQuote {
	path: string;
	start: number;
	end: number;
	text: string;
}

/** One message in a project's chat (src/server/chat.ts). */
export interface ChatMessage {
	role: "user" | "agent";
	text: string;
	at: string;
	attachments?: string[];
	/** Set while the agent is still answering. */
	jobId?: string;
	/** Images attached to the message, as paths in the project. */
	images?: string[];
	/** Sent while the agent was busy; answered with the others in its next turn. */
	queued?: boolean;
	action?: ChatAction;
	/** The developer said yes in words to the proposal before: that action, and the change it started. */
	confirmed?: {
		action: ChatAction;
		jobId?: string;
	};
	/** Its proposal was run with the check: the job it started (none for a new block's form). */
	ran?: { jobId?: string; at: string };
	error?: string;
}

export interface ChatThread {
	id: string;
	title: string;
	createdAt: string;
	updatedAt: string;
	agent?: string;
	model?: string;
	/** The paused card it waits for, by number: nothing starts until that card is resumed. */
	held?: number;
	messages: ChatMessage[];
}

/** A pull request in the History window. */
export interface PullRequest {
	number: number;
	title: string;
	status: "open" | "draft" | "merged" | "closed";
	url: string;
	author: string;
	updatedAt: string;
}

interface TokenUsage {
	input: number;
	output: number;
	cacheRead: number;
	cacheWrite: number;
}

/** One window of an agent's plan (Claude Code: five_hour, seven_day, …). */
export interface PlanLimit {
	window: string;
	usedPercent: number;
	resetsAt?: string;
	status?: string;
}

export interface UsageTotals {
	runs: number;
	tokens: TokenUsage;
	costUsd: number;
}

/** What the agents the studio ran used (see src/server/usage.ts). */
export interface UsageSummary {
	limits: Array<{ agent: string; at: string; limits: PlanLimit[] }>;
	periods: Array<{ period: "today" | "7d" | "30d"; agent: string; totals: UsageTotals }>;
	models: Array<{ model: string; totals: UsageTotals }>;
}

/** What a version of the studio brought, from its CHANGELOG (src/server/whats-new.ts). */
export interface StudioRelease {
	version: string;
	groups: Array<{ name: string; changes: Array<{ title: string; details: string }> }>;
}

export interface Settings {
	tutorialDone?: boolean;
	/** The version whose news was read. */
	seenVersion?: string;
	/** The role, the tours taken and the first steps done on the computer (kept.ts). */
	workRole?: string;
	toursSeen?: string[];
	firstSteps?: string[];
	sidebarCollapsed?: boolean;
	/** The switches in Settings: each is on unless turned off. */
	autoUpdates?: boolean;
	github?: boolean;
	/** Paired devices may reach the studio over the network; off unless turned on. */
	networkAccess?: boolean;
	/** The port the review's preview asks for first; any free port when unset. */
	previewPort?: number;
	/** Where the desktop app shows the agents palette on the desktop, or off. */
	desktopPalette?: PaletteCorner;
}

export const PALETTE_CORNERS = [
	"bottom-right",
	"bottom-left",
	"top-right",
	"top-left",
	"off",
] as const;
export type PaletteCorner = (typeof PALETTE_CORNERS)[number];

/** A phone or another computer paired to reach the studio over the network. */
export interface Device {
	id: string;
	name: string;
	pairedAt: string;
	lastSeenAt?: string;
}

/** Network access as the computer sees it (Settings). */
export interface NetworkAccess {
	on: boolean;
	port: number;
	addresses: string[];
	devices: Device[];
	tailscale: Tailscale;
}

/** Tailscale on the computer: HTTPS for paired devices through `tailscale serve`. */
export interface Tailscale {
	running: boolean;
	httpsName?: string;
	serving: boolean;
}

/** Sent when the server says this device isn't paired (or no longer is). */
export const UNPAIRED = "studio:unpaired";
/** Sent when the page doesn't have the studio's key: it was opened without the studio's link. */
export const LOCKED = "studio:locked";

/** A GitHub sign-in in progress: the code to enter on github.com. */
export interface DeviceFlow {
	state: "pending" | "done" | "expired" | "denied" | "error";
	userCode: string;
	verificationUri: string;
	expiresAt: number;
	error?: string;
}

export type Agent = "claude" | "cursor" | "codex" | "ollama" | "omlx" | "local";

/** Write access and above accept drafts (a developer); Triage and Read create and review. */
export type Role = "developer" | "contributor";

/** One place the site's pages live, e.g. Stage: its AEM author and its Edge Delivery site. */
export interface Environment {
	name: string;
	content: ContentLink;
	site: string;
	/** Visitors see it. */
	live: boolean;
}

export interface Project {
	id: string;
	name: string;
	path: string;
	source: { type: "local" } | { type: "github"; repo: string };
	model?: { agent?: Agent; model?: string };
	/** The team's ticket key (e.g. STUDIO): drafts start on feature/STUDIO-1 or bug/STUDIO-2. */
	ticketKey?: string;
	content?: ContentLink;
	/** Its AEM environments, when it has more than one author. */
	environments?: Environment[];
	rumDomain?: string;
	tracker?: Tracker;
	/** Other repositories the project works with, for the chat's agent to read. */
	linked?: LinkedRepo[];
}

/** The settings a team shares, in .studio.json and in an exported file. */
export interface SharedSettings {
	model?: { agent?: Agent; model?: string };
	ticketKey?: string;
	tracker?: { kind: "jira"; site: string } | { kind: "ado"; org: string; project: string };
	issueTemplates?: Partial<Record<IssueKind, { sections: string; rules?: string }>>;
	content?: ContentLink;
	environments?: Environment[];
	rumDomain?: string;
	linked?: Array<{ repo: string; note?: string }>;
	migrationHours?: MigrationHours;
}
export type SharedField = keyof SharedSettings;

/** How the project stands against the team's settings in its repository. */
export interface TeamSettings {
	project: Project;
	/** It has a GitHub repository, so a pull request can change the file. */
	canShare: boolean;
	/** The file is on the default branch. */
	onMain: boolean;
	shared: SharedSettings;
	/** What differs here from the file on the default branch. */
	changed: SharedField[];
	/** What a pull request would still have to bring. */
	toShare: SharedField[];
	/** The changed settings the team has a version of. */
	toRevert: SharedField[];
	pull?: { number: number; url: string };
	/** Why the file can't be read. */
	error?: string;
	/** The pull request is open, but GitHub refused something about it. */
	warning?: string;
}

/** What an exported file would change in the project. */
export interface ImportPreview {
	now: SharedSettings;
	next: SharedSettings;
	changes: SharedField[];
}

/** What an AEM component becomes on Edge Delivery, as `eds migrate scan` sorts it. */
export type MigrationKind = "agent" | "standard" | "none" | "decision";

export interface MigrationComponent {
	resourceType: string;
	name: string;
	title: string;
	/** Its folder in the AEM project. */
	path: string;
	builtOn?: string;
	uses: number;
	pages: number;
	/** A component in use whose markup includes this one. */
	includedBy?: string;
	kind: MigrationKind;
	becomes?: string;
	why?: string;
}

export interface MigrationScan {
	platform: "cloud" | "6.5" | "unknown";
	components: MigrationComponent[];
	pages: number;
	fragments: number;
	templates: { editable: number; static: number };
	policies: number;
	styles: number;
	stylesheets: number;
	redirects: number;
	backend: { slingModels: number; servlets: number; osgiConfigs: number };
}

/** Hours for one component of the two kinds that take work. */
export interface MigrationHours {
	agent: number;
	standard: number;
}

export interface Migration {
	/** How many repositories the project links, AEM projects or not. */
	linked: number;
	/** The linked repositories that are AEM projects. */
	sources: Array<{ name: string; scan: MigrationScan }>;
	hours: MigrationHours;
	error?: string;
}

/** A repository linked to a project: a folder on the computer, or the studio's copy of `repo`. */
export interface LinkedRepo {
	name: string;
	path: string;
	repo?: string;
	note?: string;
}

/** The team's tracker when it isn't GitHub Issues. Jira's project key is the ticket key. */
export type Tracker =
	{ kind: "jira"; site: string; email: string } | { kind: "ado"; org: string; project: string };

/** Where authors edit the site's pages: Document Authoring (da.live) or the Universal Editor. */
export interface ContentLink {
	source: "da" | "ue";
	url: string;
}

/** The content link: saved, else worked out from the repository, with what the repository points to. */
export interface ContentInfo {
	link: ContentLink | null;
	saved: boolean;
	detected: "da" | "ue" | "other" | null;
	warning?: string;
}

/** A page of the site, as Sites lists it (`eds content list`, kit 0.4.178+). */
export interface SitePage {
	/** Its place in the tree from the site's root, e.g. /en/blog/post. */
	at: string;
	/** Its path on the site. Null when it has none, as a language folder may. */
	path: string | null;
	/** Null in DA, which lists file names only. */
	title: string | null;
	/** live: published as it is now. changed: published, then changed. new: never published. Null: not known. */
	state: "live" | "changed" | "new" | null;
	modified: string | null;
	modifiedBy: string | null;
	published: string | null;
	editor: string;
}

export interface SitePages {
	source: "aem" | "da";
	pages: SitePage[];
	/** The site has more pages than were read. */
	more: boolean;
	readAt: string;
	/** The site's preview and live addresses, null without a GitHub repository. */
	preview: string | null;
	live: string | null;
}

/** An address the crawl asked for, as `eds audit site` gives it. */
export interface CheckedAddress {
	path: string;
	/** Null when nothing answered. */
	status: number | null;
	leadsTo: string[];
	problem?: "chain" | "loop" | "broken";
	/** Some of the pages that link to it. `links` counts them all. */
	linkedFrom: string[];
	links: number;
	inRedirects: boolean;
	inSitemap: boolean;
	old: boolean;
}

export type SeoTag = "title" | "description" | "image" | "canonical" | "robots";
export interface SeoProblem {
	tag: SeoTag;
	level: "fail" | "warn";
	detail: string;
}
export interface CheckedMeta {
	path: string;
	title: string;
	description: string;
	problems: SeoProblem[];
}

export interface CheckedSitemap {
	files: Array<{ path: string; status: number | null; addresses: number }>;
	tooLong: string[];
	undated: number;
	withoutHreflang: string[];
	addresses: number;
	missing: string[];
	broken: Array<{ path: string; status: number | null }>;
	noindex: string[];
	parts: string[];
	blocked: string[];
	otherHosts: Array<{ host: string; file: string }>;
	/** Null on aem.page and aem.live, whose robots.txt isn't the one search engines read. */
	inRobots: boolean | null;
}

export interface SiteAudit {
	origin: string;
	pages: CheckedMeta[];
	addresses: CheckedAddress[];
	deadRedirects: Array<{ source: string; problem: "query" | "wildcard" | "address" }>;
	sitemap: CheckedSitemap;
	/** The site has more addresses than were asked for. */
	more: boolean;
}

/** The last crawl of a site and the one under way: what Redirects, Meta and Sitemap show. */
export interface SiteChecks extends CrawlState {
	check: {
		audit: SiteAudit;
		at: string;
		pull?: { number: number; url: string };
	} | null;
	/** The addresses of the site before this one, which every crawl asks for too. */
	old: string[];
	/** The site's addresses a crawl can start from, the one visitors use first. */
	hosts: string[];
	/** Where each page is edited, null when Sites was never read. */
	editors: Record<string, string> | null;
}
export interface CrawlState {
	/** The job is null while the crawl is only starting. */
	running: { job: string | null; done: number; found: number } | null;
	error: string | null;
}

/** A property every page pushes in page_meta, and where its value comes from. */
export interface PageMetaProperty {
	name: string;
	from: "meta" | "url" | "query" | "fixed" | "function" | "builtin";
	key?: string;
	index?: number;
	value?: string;
	describe?: string;
	required?: boolean;
	allowed?: string[];
}

export interface PageMetaCheck {
	base: string;
	checked: number;
	pages: Array<{ path: string; problems: string[] }>;
}

/** The ticket a draft starts for: its branch is feature/<KEY>-<number> or bug/<KEY>-<number>. */
export interface Ticket {
	type: "feature" | "bug";
	number: string;
}

export interface Repo {
	fullName: string;
	private: boolean;
	defaultBranch: string;
	pushedAt: string;
	description: string | null;
}

export type BoardColumn = "prepared" | "progress" | "review" | "qa" | "release" | "done";
export interface BoardCard {
	kind: "issue" | "pr" | "jira";
	/** On GitHub, or the number in the Jira key. */
	number: number;
	/** Jira only: its key (STUDIO-12) and its status there. */
	key?: string;
	status?: string;
	/** The Jira issues a pull request names. */
	tickets?: Array<{ key: string; url: string }>;
	title: string;
	url: string;
	column: BoardColumn;
	author: string;
	next: string[];
	labels: Array<{ name: string; color: string }>;
	updatedAt: string;
	ci?: "success" | "failure" | "pending" | null;
	changesRequested?: boolean;
	qaPassed?: boolean;
	preview?: string;
	screenshot?: string | null;
	closes?: number[];
	body: string;
	/** The column was set by hand (a status label on GitHub). */
	manual: boolean;
	/** Agents leave the card until it is resumed (the `paused` label on GitHub). */
	paused: boolean;
	time: CardTime;
}
/** A card's estimate and logged time, in minutes, kept in the studio's comment on GitHub. */
export interface CardTime {
	estimate: number | null;
	/** The range the agent suggested, and why. */
	suggested: { low: number; high: number; why: string } | null;
	entries: Array<{ by: string; at: string; minutes: number; note: string }>;
}
export interface BoardData {
	/** Null for a project with its issues in Jira and no GitHub repository. */
	repo: string | null;
	cards: BoardCard[];
	/** The real time over the estimated, across finished cards that have both. */
	accuracy: { ratio: number; count: number } | null;
	fetchedAt: string;
	/** The Jira project the board reads too. */
	jira?: string;
	/** What couldn't be read, when the rest of the board still shows. */
	problems?: Array<{ from: "github" | "jira"; message: string; connect?: boolean }>;
}

interface DraftVersion {
	version: number;
	createdAt: string;
	feedback?: string;
	ok: boolean;
	files: string[];
	/** Its commit on the draft's branch, once pushed. */
	commit?: string;
}

/** Something found in a project, with the files it was found in. */
export interface Found {
	name: string;
	files: string[];
}

/** What to track on a block: event names (null for none), data layers, DOM events. */
export interface TrackChoice {
	click: string | null;
	submit: string | null;
	view: string | null;
	/** Clicks on one element in the block, each as its own event. */
	on: Array<{ selector: string; event: string }>;
	layers: string[];
	dispatch: boolean;
}

/** A field of one of the project's own events, read where the event happens. */
export interface EventField {
	name: string;
	from: "attr" | "text" | "builtin" | "page" | "fixed";
	key?: string;
	value?: string;
}

/** The project's own events (.edsrc.json) and the blocks that push each one. */
export interface ProjectEvents {
	defs: Record<string, { fields: EventField[] }>;
	uses: Record<string, string[]>;
}

/** What a project already has (`eds inspect`). */
export interface Inventory {
	kind: "universal-editor" | "document";
	content: { source: string; url?: string } | null;
	blocks: Array<{
		name: string;
		js: boolean;
		css: boolean;
		model: boolean;
		preview: boolean;
		/** The styles an author can pick besides the default one. */
		variants: string[];
	}>;
	components: { definitions: number; models: number; filters: number };
	thirdParties: Found[];
	analytics: {
		dataLayer: Found[];
		events: Found[];
		metadata: Found[];
		rum: Found[];
		ids: Found[];
		/** The content sheet GTM's container ID is read from. */
		gtmSheet?: string | null;
	};
	styles: { tokens: number; fonts: string[] };
	icons: number;
	/** What runs in each loading phase. */
	phases?: Record<
		"eager" | "lazy" | "delayed",
		Array<{
			name: string;
			file: string;
			/** Where the function is in the project, for the Code screen (a newer EDSX Kit). */
			path?: string;
			line?: number;
			warn?: string;
		}>
	> | null;
}

/** One Core Web Vital over the period: its 75th percentile and the shares of page views. */
export interface Vital {
	p75: number | null;
	good: number;
	ni: number;
	poor: number;
}

/** Pages, views and clicks per block (`eds block usage`). */
export interface BlockUsageResult {
	site: string | null;
	pagesRead: number;
	/** Days of RUM data, or null when RUM wasn't read. */
	days: number | null;
	blocks: Array<{
		name: string;
		pages: number | null;
		/** The path of a page that has the block. */
		page: string | null;
		views: number | null;
		clickRate: number | null;
		lastChange: string | null;
	}>;
}

/** A block's documentation, read from its code (`eds block docs`). */
export interface BlockDocs {
	name: string;
	/** What the block is for; the only part a person or the agent writes. */
	about: string | null;
	readme: "missing" | "behind" | "current";
	/** The block's own fields, then those of each item it can hold. */
	fields: Array<{
		item?: string;
		fields: Array<{
			label: string;
			kind: string;
			required: boolean;
			help: string;
			value: string;
		}>;
	}>;
	/** Without fields, the sample content's rows as an author writes them in a document. */
	rows: string[][];
	variants: string[];
	files: string[];
	imports: string[];
	breakpoints: number[];
	events: string[];
	changes: Array<{ date: string; text: string }>;
}

/** The README after a save: on a branch with its pull request, or in the project's folder. */
export interface SavedDocs {
	docs: BlockDocs;
	branch?: string;
	pull?: OpenedPull;
	/** Why the pull request couldn't be opened; the branch is pushed. */
	error?: string;
	/** Why there is no pull request to open. */
	note?: string;
}

/** The running preview of the project's blocks (`eds block preview`). */
export interface BlockGallery {
	url: string;
	blocks: Array<{
		name: string;
		variants: string[];
		/** Shown with sample text for its fields. */
		sample: boolean;
		/** Paths on `url`: the block alone, and its own page with the menus. */
		frame: string;
		page: string;
		/** Why it can't be shown alone. */
		needs?: "store";
	}>;
}

/** A page template as the builder edits it (`eds template preview`). */
export interface TemplateSpec {
	name: string;
	title: string;
	sections: Array<{
		style: string[];
		blocks: Array<{ name: string; variant: string[]; fields: Record<string, string> }>;
	}>;
}

/** How a template on this computer stands against the team's, on the repository's main branch. */
export interface TemplateShare {
	state: "local" | "team" | "changed" | "review";
	/** The team has a version of it. */
	onMain: boolean;
	pull?: { number: number; url: string };
}
export type SharedTemplate = TemplateSpec & { share: TemplateShare };

/** A page made from a template (`eds template page`). */
export interface NewPage {
	path: string;
	/** Its address in the DA editor. */
	editor: string;
	preview: string | null;
}

/** What the chat's agent may propose: a block from a design, a change to a block, a change to a page. */
type ChatAction =
	| { type: "block" | "refine"; name: string; design?: string; feedback?: string }
	| { type: "content"; path: string; change: string }
	| { type: "change"; change: string };

/** A change to project files the agent made on a copy (eds change). */
export interface FilesChange {
	note: string;
	files: Array<{
		path: string;
		status: "added" | "changed" | "deleted";
		/** Lines; null for a binary file. */
		added: number | null;
		removed: number | null;
	}>;
	diff: string;
	/** The diff was too long to send whole. */
	cut?: boolean;
	/** Files the agent wrote that eds doesn't take from an agent. */
	skipped: string[];
	/** What is left to do by hand. */
	warnings: string[];
}

export type ChangeState =
	| { state: "running" | "failed" | "discarded" | "continued" }
	| { state: "accepted"; branch?: string; pull?: { number: number; url: string } }
	| { state: "open"; change: FilesChange; pulls: boolean };

/** A page change the agent made, kept for the person to accept (eds content propose). */
export interface ContentProposal {
	path: string;
	file: string;
	note: string;
	sections: Array<{ section: number; before: string; after: string }>;
	/** A page in AEM: its address in the Universal Editor, null when it isn't known. */
	editor?: string | null;
}

/** Core Web Vitals from the site's RUM data (eds rum). */
export interface RumResult {
	domain: string;
	days: number;
	device: string;
	pageViews: number;
	lcp: Vital;
	inp: Vital;
	cls: Vital;
	pages: Array<{
		path: string;
		views: number;
		lcp: number | null;
		inp: number | null;
		cls: number | null;
	}>;
}

/** A domain the project is known by, which may have RUM data. */
export interface RumSite {
	host: string;
	/** Where the studio knows it from, in a few words. */
	from: string;
}

/** One rule of the CDN, in words, and where it is written (eds cdn show). */
export interface CdnRule {
	name: string;
	when: string;
	does: string;
	file: string;
	line: number;
	env?: string[];
}

/** The CDN's settings and the repository they are in. */
export interface CdnSource {
	/** The linked repository's name. The project itself has none. */
	linked?: string;
	/** owner/name, for a link to GitHub. */
	repo?: string;
	config: {
		files: string[];
		origin: string | null;
		redirects: CdnRule[];
		origins: CdnRule[];
		traffic: CdnRule[];
		changes: CdnRule[];
		problems: Array<{ file: string; message: string }>;
		setups: Array<{ type: string; host: string | null }>;
	};
}

/** How Adobe's CDN clears: pages kept until a new copy is there, pages at once, or everything. */
export type CacheClear = "soft" | "hard" | "all";

/** One page after its cache was cleared, and what the site's domain serves for it now. */
export interface ClearedPage {
	path: string;
	ok: boolean;
	/** What the Admin API or the CDN answered. */
	status: number;
	message?: string;
	served?: "same" | "different" | "unknown";
}

/** The site the cache card clears in an environment. */
export interface CacheSite {
	/** owner/site, as in its aem.live address. Null without a GitHub repository. */
	site: string | null;
	/** The domain visitors use. Null on an environment they don't see. */
	domain: string | null;
	/** The purge key of Adobe's CDN is saved. */
	hasKey: boolean;
}

/** One finding of the go-live check of the site's domain (eds cdn check). */
export interface CdnCheck {
	id: string;
	status: "pass" | "fail" | "warn";
	what: string;
	detail: string;
	fix?: string;
}

/** Agent work over a period: runs, minutes and the API-equivalent cost they report. */
export interface AgentTotals {
	runs: number;
	minutes: number;
	costUsd: number | null;
}

/** What the studio saved a project over a period. */
export interface ProjectMetrics {
	days: number;
	drafts: {
		accepted: number;
		firstTry: number;
		rounds: number | null;
		hoursToAccept: number | null;
		open: number;
	};
	agents: AgentTotals;
}

/** A change asked for in review, waiting to be applied. */
export interface DraftNote {
	id: string;
	text: string;
	at: string;
	/** The element of the block it is about, picked in the preview. */
	element?: PickedElement;
	/** The number of the comment it came from. */
	comment?: number;
}

/** A comment left in review: it waits for a person, and starts no agent by itself. */
export interface ReviewComment {
	id: string;
	/** Its number for good, on its pin too. */
	n: number;
	text: string;
	role: WorkRole;
	at: string;
	element: PickedElement;
	pictures: string[];
	/** When the agent was last asked to fix it. */
	askedAt?: string;
	resolved?: boolean;
}

/** An element picked in the review's preview (EDSX Kit's preview frame). */
export interface PickedElement {
	selector: string;
	text: string;
	device: string;
	/** What DevTools shows for it, for the review's inspector. */
	style?: ElementStyle;
	/** The device's width, for a screenshot at the same size. */
	width?: number;
}

/** What an element was picked on: a draft, or a block in blocks/ in one of its variants. */
export interface ElementOn {
	kind: "drafts" | "blocks";
	name: string;
	variant?: string;
}

/** Something to test after a bug's fix (eds issue tests). */
export interface TestCase {
	kind: "scenario" | "edge";
	text: string;
}

/** An element's computed values, as the preview's Select reads them. */
export interface ElementStyle {
	width: number;
	height: number;
	font: string;
	fontSize: string;
	fontWeight: string;
	lineHeight: string;
	letterSpacing: string;
	color: string;
	background: string;
	margin: string;
	padding: string;
	radius: string;
}

/** A pull request the studio opened from an accepted draft's branch. */
export interface OpenedPull {
	number: number;
	url: string;
	/** It is open, but GitHub refused something about it, e.g. a reviewer. */
	warning?: string;
}

export interface Draft {
	name: string;
	status: "open" | "accepted" | "discarded";
	source: { provider: string; designRef?: string; agent?: string; model?: string };
	versions: DraftVersion[];
	accepted?: { version: number; at: string; commit?: string };
	/** In a GitHub project: the branch the versions are pushed to, and its aem.page preview. */
	branch?: string;
	preview?: string;
	/** Commits on the default branch its branch doesn't have yet (as of the last fetch). */
	behind?: number;
}

export interface EdsEvent {
	v: number;
	type: string;
	[key: string]: unknown;
}

export interface Job {
	id: string;
	projectId?: string;
	project?: string;
	block?: string;
	waitingFor?: string;
	kind: string;
	/** Agent work is numbered, shown as AG-142. */
	number?: number;
	/** What it's about besides its block, e.g. the chat thread's title. */
	subject?: string;
	/** The issues and pull requests it works on, by number. */
	cards?: number[];
	args: string[];
	status: "queued" | "running" | "done" | "failed" | "stopped";
	startedAt: string;
	endedAt?: string;
	events: EdsEvent[];
	stderr: string[];
}

/** A screenshot of one element with its box and values drawn on, as a PNG. */
const elementUrl = (id: string, on: ElementOn) =>
	`${p(id)}/${on.kind}/${encodeURIComponent(on.name)}`;

async function elementShot(id: string, on: ElementOn, selector: string, width?: number) {
	const res = await fetch(`${elementUrl(id, on)}/element-shot`, {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ selector, width, variant: on.variant }),
	});
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as { error?: string };
		throw new Error(data.error ?? `${res.status} ${res.statusText}`);
	}
	return res.blob();
}

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
	// The server takes writes as JSON only (its local-only guard), so every write sends one.
	const json = method === "GET" ? undefined : (body ?? {});
	const res = await fetch(url, {
		method,
		headers: json === undefined ? {} : { "content-type": "application/json" },
		body: json === undefined ? undefined : JSON.stringify(json),
	});
	const data = (await res.json().catch(() => ({}))) as {
		error?: string;
		connect?: boolean;
		ticket?: boolean;
		refused?: boolean;
		signIn?: boolean;
		unpaired?: boolean;
		locked?: boolean;
	};
	// Not every 401: the board answers one when GitHub isn't connected, also on the computer itself.
	if (data.unpaired) window.dispatchEvent(new Event(UNPAIRED));
	if (data.locked) window.dispatchEvent(new Event(LOCKED));
	if (!res.ok)
		throw Object.assign(new Error(data.error ?? `${res.status} ${res.statusText}`), {
			connect: data.connect,
			// The draft would start without the ticket its branch is named after: ask for it.
			ticket: data.ticket,
			// AEM refused: the person's role doesn't allow it, so someone else has to.
			refused: data.refused,
			// A page in AEM needs the person's Adobe sign-in first.
			signIn: data.signIn,
			status: res.status,
		});
	return data as T;
}

export interface CodeChange {
	path: string;
	status: "added" | "changed" | "deleted";
}

/** Discard puts a file back to its staged text, and deletes one git doesn't know yet. */
export type StageAction = "stage" | "unstage" | "discard";

export interface CodeBranch {
	name: string;
	/** Only on GitHub so far. */
	remote?: true;
	at: string;
}

/** The project's folder as git sees it (code.ts on the server). */
export interface CodeState {
	/** Null when no branch is checked out. */
	branch: string | null;
	/** Pull requests go into this branch, so a commit needs one of its own. */
	onDefault: boolean;
	files: string[];
	/** Folders with nothing in them yet, which git doesn't know. */
	emptyFolders: string[];
	/** What the next commit takes. */
	staged: CodeChange[];
	/** What isn't staged; a file can be in both. */
	changes: CodeChange[];
	/** The project is on GitHub, so a pull request can be opened. */
	pulls: boolean;
}

export interface CodeFile {
	path: string;
	/** On disk; null when it isn't there. */
	text: string | null;
	/** In the last commit; null when it isn't there. */
	head: string | null;
	/** In git's index: what a commit would take. */
	staged: string | null;
	version: string | null;
	unreadable?: true;
}

export interface CodeSource {
	path: string;
	text: string;
}

/** The person's own sign-in to AEM with their Adobe ID, kept by one of their agents. */
export interface AemConnection {
	agent: string;
	name: string;
	status: "signed-out" | "waiting" | "signed-in";
	url?: string;
	error?: string;
}

/** An agent's sign-in with its provider (the studio runs the agent's own login). */
export interface AgentAuth {
	agent: string;
	status: "idle" | "waiting" | "done" | "error";
	url?: string;
	askCode?: boolean;
	error?: string;
}

/** How a design is read (see `eds block from-design --help`). */
export interface SourceChoice {
	read?: "rest" | "mcp" | "export";
	screenshot?: boolean;
	signedIn?: boolean;
	refresh?: boolean;
}

export interface ModelChoice {
	agent?: Agent;
	model?: string;
}

const p = (id: string) => `/api/projects/${encodeURIComponent(id)}`;
const d = (id: string, name: string) => `${p(id)}/drafts/${encodeURIComponent(name)}`;

export const api = {
	status: () => call<Status>("GET", "/api/status"),
	settings: () => call<Settings>("GET", "/api/settings"),
	/** What the last updates brought; no releases when it was already read. */
	whatsNew: () => call<{ version: string; releases: StudioRelease[] }>("GET", "/api/whats-new"),
	updateSettings: (patch: Omit<Settings, "previewPort"> & { previewPort?: number | null }) =>
		call<Settings>("PATCH", "/api/settings", patch),
	agents: () => call<AgentStatus[]>("GET", "/api/agents"),
	setup: () => call<SetupCheck[]>("GET", "/api/setup"),
	figma: () => call<FigmaStatus>("GET", "/api/settings/figma"),
	saveFigmaApp: (app: { clientId: string; clientSecret: string }) =>
		call<FigmaStatus>("PUT", "/api/settings/figma/app", app),
	connectFigma: () => call<FigmaStatus>("POST", "/api/settings/figma/sign-in"),
	saveFigmaToken: (token: string) => call<FigmaStatus>("PUT", "/api/settings/figma", { token }),
	disconnectFigma: () => call<FigmaStatus>("DELETE", "/api/settings/figma"),
	/** The Code screen: the project's own files and what git says about them. */
	code: (id: string) => call<CodeState>("GET", `${p(id)}/code`),
	codeSources: (id: string) => call<CodeSource[]>("GET", `${p(id)}/code/sources`),
	codeFile: (id: string, path: string) =>
		call<CodeFile>("GET", `${p(id)}/code/file?path=${encodeURIComponent(path)}`),
	/** A null text deletes the file; `version` is the one it was read as, null for a new file. */
	saveCode: (id: string, path: string, text: string | null, version: string | null) =>
		call<{ version: string | null }>("PUT", `${p(id)}/code/file`, { path, text, version }),
	makeFolder: (id: string, path: string) =>
		call<{ ok: true }>("POST", `${p(id)}/code/folder`, { path }),
	moveCode: (id: string, from: string, to: string) =>
		call<{ ok: true }>("POST", `${p(id)}/code/move`, { from, to }),
	changeStaged: (id: string, action: StageAction, paths: string[]) =>
		call<{ ok: true }>("POST", `${p(id)}/code/changes`, { action, paths }),
	codeBranches: (id: string) =>
		call<{ branches: CodeBranch[]; base: string | null }>("GET", `${p(id)}/code/branches`),
	fetchCode: (id: string) => call<{ ok: true }>("POST", `${p(id)}/code/fetch`),
	switchBranch: (
		id: string,
		b: { branch?: string; ticket?: Ticket; create?: boolean; from?: string },
	) => call<{ branch: string }>("POST", `${p(id)}/code/branch`, b),
	commitCode: (
		id: string,
		b: {
			message: string;
			take: "staged" | "all" | "nothing";
			pull: boolean;
			branch?: string;
			ticket?: Ticket;
		},
	) => call<{ branch: string; pull?: OpenedPull }>("POST", `${p(id)}/code/commit`, b),
	history: (id: string) => call<Commit[]>("GET", `${p(id)}/history`),
	/** Developer or contributor in the project's GitHub repository; null for a local folder. */
	role: (id: string) => call<{ role: Role | null }>("GET", `${p(id)}/role`),
	pulls: (id: string) =>
		call<{ repo: string | null; pulls: PullRequest[] | null; error?: string }>(
			"GET",
			`${p(id)}/pulls`,
		),
	usage: () => call<UsageSummary>("GET", "/api/usage"),
	agentAuth: (agent: string) => call<AgentAuth>("GET", `/api/agents/${agent}/login`),
	agentAuthStart: (agent: string) => call<AgentAuth>("POST", `/api/agents/${agent}/login`),
	agentAuthCode: (agent: string, code: string) =>
		call<AgentAuth>("POST", `/api/agents/${agent}/login/code`, { code }),
	agentAuthCancel: (agent: string) => call<AgentAuth>("DELETE", `/api/agents/${agent}/login`),
	aemConnections: () => call<AemConnection[]>("GET", "/api/aem/connections"),
	connectAem: (agent: string) => call<AemConnection[]>("POST", `/api/aem/connections/${agent}`),
	disconnectAem: (agent: string) =>
		call<AemConnection[]>("DELETE", `/api/aem/connections/${agent}`),
	projects: () => call<Project[]>("GET", "/api/projects"),
	inventory: (id: string) => call<Inventory>("GET", `${p(id)}/inventory`),
	migration: (id: string) => call<Migration>("GET", `${p(id)}/migration`),
	setMigrationHours: (id: string, migrationHours: MigrationHours) =>
		call<Project>("PATCH", p(id), { migrationHours }),
	templates: (id: string) => call<SharedTemplate[]>("GET", `${p(id)}/templates`),
	saveTemplate: (id: string, spec: TemplateSpec) =>
		call<SharedTemplate>("PUT", `${p(id)}/templates/${encodeURIComponent(spec.name)}`, spec),
	/** Opens the pull request that gives the team this template, or with `remove` takes it away. */
	shareTemplate: (id: string, name: string, remove = false) =>
		call<{ number: number; url: string; warning?: string }>(
			"POST",
			`${p(id)}/templates/${encodeURIComponent(name)}/share`,
			{ remove },
		),
	/** Back to the team's version. */
	revertTemplate: (id: string, name: string) =>
		call<SharedTemplate>("POST", `${p(id)}/templates/${encodeURIComponent(name)}/revert`),
	newPage: (
		id: string,
		template: string,
		page: { path: string; title: string; description: string },
	) => call<NewPage>("POST", `${p(id)}/templates/${encodeURIComponent(template)}/page`, page),
	deleteTemplate: (id: string, name: string) =>
		call<{ removed: boolean }>("DELETE", `${p(id)}/templates/${encodeURIComponent(name)}`),
	/** The address of a template's picture. `visit` keeps the page from showing the one it loaded before a change. */
	templatePicture: (id: string, name: string, visit: number) =>
		`${p(id)}/templates/${encodeURIComponent(name)}/picture?visit=${visit}`,
	templatePreview: (id: string, name: string) =>
		call<{ jobId: string; url: string }>(
			"POST",
			`${p(id)}/templates/${encodeURIComponent(name)}/preview`,
			{},
		),
	blockFields: (id: string, block: string) =>
		call<Array<{ name: string; label: string }>>(
			"GET",
			`${p(id)}/blocks/${encodeURIComponent(block)}/fields`,
		),
	gtm: (id: string, sheet: string) =>
		call<{ url: string | null; id: string | null; error?: string }>(
			"GET",
			`${p(id)}/gtm?sheet=${encodeURIComponent(sheet)}`,
		),
	metrics: (id: string, days: number) =>
		call<ProjectMetrics>("GET", `${p(id)}/metrics?days=${days}`),
	today: () => call<AgentTotals>("GET", "/api/metrics/today"),
	cdn: (id: string) => call<{ source: CdnSource | null }>("GET", `${p(id)}/cdn`),
	setUpCdn: (id: string, type: string) => call<object>("POST", `${p(id)}/cdn`, { type }),
	cacheSite: (id: string, environment?: string) =>
		call<CacheSite>(
			"GET",
			`${p(id)}/cache${environment ? `?environment=${encodeURIComponent(environment)}` : ""}`,
		),
	/** The whole site takes its `domain`, as typed, in place of the paths. */
	clearCache: (
		id: string,
		what: { how: CacheClear; paths?: string[]; domain?: string; environment?: string },
	) => call<{ pages: ClearedPage[] }>("POST", `${p(id)}/cache`, what),
	cdnCheck: (id: string) => call<{ host: string; checks: CdnCheck[] }>("GET", `${p(id)}/cdn-check`),
	rum: (id: string, days: number, device: string) =>
		call<RumResult>("GET", `${p(id)}/rum?days=${days}&device=${device}`),
	rumSites: (id: string) => call<RumSite[]>("GET", `${p(id)}/rum/sites`),
	rumKey: (id: string) =>
		call<{ saved: boolean; env: boolean; canSave: boolean }>("GET", `${p(id)}/rum/key`),
	saveRumKey: (id: string, key: string) =>
		call<{ saved: boolean; env: boolean; canSave: boolean }>("PUT", `${p(id)}/rum/key`, { key }),
	clearRumKey: (id: string) =>
		call<{ saved: boolean; env: boolean; canSave: boolean }>("DELETE", `${p(id)}/rum/key`),
	setRumDomain: (id: string, rumDomain: string) => call<Project>("PATCH", p(id), { rumDomain }),
	/** Analytics for a block (eds track block --draft): a change to its draft. */
	trackBlock: (id: string, name: string, b: TrackChoice & { ticket?: Ticket }) =>
		call<Job>("POST", `${p(id)}/blocks/${encodeURIComponent(name)}/track`, b),
	project: (id: string) => call<Project>("GET", p(id)),
	events: (id: string) => call<ProjectEvents>("GET", `${p(id)}/events`),
	blockUsage: (id: string) => call<BlockUsageResult>("GET", `${p(id)}/block-usage`),
	blockDocs: (id: string, name: string) =>
		call<BlockDocs>("GET", `${p(id)}/blocks/${encodeURIComponent(name)}/docs`),
	saveBlockDocs: (
		id: string,
		name: string,
		what: { about?: string; ticket?: Ticket; branch?: string },
	) => call<SavedDocs>("PUT", `${p(id)}/blocks/${encodeURIComponent(name)}/docs`, what),
	previewBlocks: (id: string) => call<BlockGallery>("POST", `${p(id)}/blocks/preview`, {}),
	saveEvent: (id: string, name: string, fields: EventField[]) =>
		call<{ job: Job; branch: string | null }>(
			"PUT",
			`${p(id)}/events/${encodeURIComponent(name)}`,
			{ fields },
		),
	removeEvent: (id: string, name: string) =>
		call<{ job: Job; branch: string | null }>(
			"DELETE",
			`${p(id)}/events/${encodeURIComponent(name)}`,
		),
	eventPull: (id: string, name: string, branch: string) =>
		call<OpenedPull>("POST", `${p(id)}/events/${encodeURIComponent(name)}/pull`, { branch }),
	addLocal: (path: string) => call<Project>("POST", "/api/projects", { path }),
	addGithub: (repo: string) => call<Project>("POST", "/api/projects", { repo }),
	setModel: (id: string, model: ModelChoice) => call<Project>("PATCH", p(id), { model }),
	/** An empty name goes back to the repository or folder. */
	setName: (id: string, name: string) => call<Project>("PATCH", p(id), { name }),
	setTicketKey: (id: string, ticketKey: string) => call<Project>("PATCH", p(id), { ticketKey }),
	content: (id: string) => call<ContentInfo>("GET", `${p(id)}/content`),
	pageMeta: (id: string) =>
		call<{ event: string; properties: PageMetaProperty[]; written: Record<string, boolean> }>(
			"GET",
			`${p(id)}/page-meta`,
		),
	checks: (id: string, environment?: string) =>
		call<SiteChecks>(
			"GET",
			`${p(id)}/checks${environment ? `?environment=${encodeURIComponent(environment)}` : ""}`,
		),
	crawl: (id: string, b: { environment?: string; host: string; old?: string }) =>
		call<CrawlState>("POST", `${p(id)}/checks`, b),
	sitemapPull: (
		id: string,
		b: { environment?: string; leaveOut: boolean; add: boolean; ticket?: Ticket },
	) => call<{ pull: OpenedPull | null; leftOut: string[] }>("POST", `${p(id)}/checks/sitemap`, b),
	applySitemap: (id: string, environment?: string) =>
		call<{ ok: true }>("POST", `${p(id)}/checks/sitemap/apply`, { environment }),
	savePageMeta: (id: string, event: string, properties: PageMetaProperty[], ticket?: Ticket) =>
		call<{ job: Job; branch: string | null }>("POST", `${p(id)}/page-meta`, {
			event,
			properties,
			ticket,
		}),
	pageMetaPull: (id: string, branch: string) =>
		call<OpenedPull>("POST", `${p(id)}/page-meta/pull`, { branch }),
	checkPageMeta: (id: string) => call<PageMetaCheck>("POST", `${p(id)}/page-meta/check`, {}),
	elementShot,
	/** Each kind's issue template, the project's own or the default. */
	issueTemplates: (id: string) => call<IssueTemplates>("GET", `${p(id)}/issue-templates`),
	/** Save a kind's template for the project, or go back to the default with `reset`. */
	saveIssueTemplate: (
		id: string,
		kind: IssueKind,
		b: { sections: string; rules: string } | { reset: true },
	) => call<IssueTemplates>("PUT", `${p(id)}/issue-templates/${kind}`, b),
	/** Where a new issue can go: GitHub, the tracker and Slack, with whether each is set up. */
	issueTargets: (id: string) => call<IssueTarget[]>("GET", `${p(id)}/issue-targets`),
	/** The agent improves a Manager's issue to its kind's template (eds issue write); nothing is opened yet. */
	writeIssue: (
		id: string,
		b: {
			kind: IssueKind;
			title: string;
			details: string;
			block?: string;
			/** To change a written issue: the text so far and what to change. */
			current?: { title: string; body: string };
			change?: string;
			/** Screenshots and files, base64, with the first write. */
			files?: Array<{ name: string; data: string }>;
			/** The files saved by the first write, for a change. */
			filesId?: string;
		},
	) =>
		call<{ kind: string; title: string; body: string; filesId?: string }>(
			"POST",
			`${p(id)}/issues/write`,
			b,
		),
	/** Open the issue the Manager accepted, with its files, in each place they ticked. */
	newIssue: (
		id: string,
		b: {
			kind: IssueKind;
			title: string;
			body: string;
			to: IssueTarget["id"][];
			/** The files the agent already read, else the files themselves. */
			filesId?: string;
			files?: Array<{ name: string; data: string }>;
			/** Written by a crawl and not by a person with the agent. */
			found?: boolean;
		},
	) =>
		call<{
			created: Array<{ label: string; url: string }>;
			slack: boolean;
			failed: Array<{ to: IssueTarget["id"]; error: string }>;
		}>("POST", `${p(id)}/issues`, b),
	/** A QA report on a picked element: its screenshot and values as a GitHub issue or a tracker's Bug. */
	report: (
		id: string,
		on: ElementOn,
		b: PickedElement & {
			text: string;
			tests: TestCase[];
			preview?: string;
			/** The reporter's own screenshots and files, base64. */
			files?: Array<{ name: string; data: string }>;
		},
	) =>
		call<{ label: string; url: string }>("POST", `${elementUrl(id, on)}/report`, {
			...b,
			variant: on.variant,
		}),
	/** What to test after the fix, suggested by the agent for the problem in `text`. */
	suggestTests: (id: string, on: ElementOn, b: PickedElement & { text: string }) =>
		call<TestCase[]>("POST", `${elementUrl(id, on)}/tests`, { ...b, variant: on.variant }),
	/** The agent changes a page as asked; nothing is written yet (eds content propose). */
	proposeContent: (id: string, path: string, change: string, environment?: string) =>
		call<ContentProposal>("POST", `${p(id)}/content/propose`, { path, change, environment }),
	/** Write the accepted page to DA or AEM and preview it. */
	saveContent: (id: string, path: string, file: string, environment?: string) =>
		call<{ path: string; preview: string | null }>("POST", `${p(id)}/content/put`, {
			path,
			file,
			environment,
		}),
	/** Whether a release is under way in any project. */
	releaseUnderWay: () => call<{ underWay: boolean }>("GET", "/api/releases/under-way"),
	/** Publish with the person's AEM role; the error has `refused` when the role doesn't allow it. */
	publishContent: (
		id: string,
		path: string,
		environment?: string,
		/** `latest`: the page as it is in DA now, not as it was last previewed. */
		options: { latest?: boolean } = {},
	) =>
		call<{ live: string; warning?: string }>("POST", `${p(id)}/content/publish`, {
			path,
			environment,
			...options,
		}),
	/** The site's pages (eds content list), as last read unless `fresh`. */
	pages: (id: string, environment: string | undefined, fresh: boolean) =>
		call<SitePages>(
			"GET",
			`${p(id)}/pages?${new URLSearchParams({
				...(environment ? { environment } : {}),
				...(fresh ? { fresh: "1" } : {}),
			})}`,
		),
	/** Whether the page has a preview to show. */
	pagePreview: (id: string, path: string, environment?: string) =>
		call<{ found: boolean }>(
			"GET",
			`${p(id)}/pages/preview?${new URLSearchParams({
				path,
				...(environment ? { environment } : {}),
			})}`,
		),
	/** Ask a developer to publish: a labelled GitHub issue. */
	requestPublish: (
		id: string,
		path: string,
		preview: string | null,
		change: string,
		environment?: string,
	) =>
		call<{ number: number; url: string }>("POST", `${p(id)}/content/publish-request`, {
			path,
			preview,
			change,
			environment,
		}),
	/** A project token kept in the keychain: `da` (DA) or `aem` (the person's AEM role). */
	projectToken: (id: string, kind: ProjectTokenKind) =>
		call<TokenStatus>("GET", `${p(id)}/${kind}/token`),
	saveProjectToken: (id: string, kind: ProjectTokenKind, token: string) =>
		call<TokenStatus>("PUT", `${p(id)}/${kind}/token`, { token }),
	clearProjectToken: (id: string, kind: ProjectTokenKind) =>
		call<TokenStatus>("DELETE", `${p(id)}/${kind}/token`),
	/** Who can merge into the default branch (eds repo check). */
	repoCheck: (id: string) => call<RepoCheck>("GET", `${p(id)}/repo-check`),
	setTracker: (id: string, tracker: Tracker | null) => call<Project>("PATCH", p(id), { tracker }),
	linkRepo: (id: string, source: { repo: string } | { path: string }) =>
		call<Project>("POST", `${p(id)}/linked`, source),
	/** Saves the notes, and unlinks the ones left out. */
	setLinked: (id: string, linked: LinkedRepo[]) => call<Project>("PATCH", p(id), { linked }),
	trackerToken: (id: string) => call<TokenStatus>("GET", `${p(id)}/tracker/token`),
	saveTrackerToken: (id: string, token: string) =>
		call<TokenStatus>("PUT", `${p(id)}/tracker/token`, { token }),
	setEnvironments: (id: string, environments: Environment[]) =>
		call<Project>("PATCH", p(id), { environments }),
	setContent: (id: string, content: ContentLink | null) =>
		call<Project>("PATCH", p(id), { content }),
	removeProject: (id: string) => call<{ removed: boolean }>("DELETE", p(id)),
	repos: () => call<Repo[]>("GET", "/api/github/repos"),
	saveGithubToken: (token: string) => call<Status["github"]>("PUT", "/api/github/token", { token }),
	connectGithub: () => call<DeviceFlow>("POST", "/api/github/connect", {}),
	connectState: () => call<DeviceFlow | null>("GET", "/api/github/connect"),
	disconnectGithub: () => call<Status["github"]>("POST", "/api/github/disconnect", {}),
	device: () => call<{ device: Device | null }>("GET", "/api/device"),
	pair: (code: string, name: string) =>
		call<{ device: Device }>("POST", "/api/pair", { code, name }),
	network: () => call<NetworkAccess>("GET", "/api/network"),
	pairCode: () =>
		call<{ code: string; expiresAt: string; links: string[] }>("POST", "/api/network/pair-code"),
	setTailscale: (on: boolean) => call<Tailscale>("POST", "/api/network/tailscale", { on }),
	revokeDevice: (id: string) =>
		call<{ revoked: boolean }>("DELETE", `/api/network/devices/${encodeURIComponent(id)}`),
	chats: (id: string) =>
		call<
			Array<
				Omit<ChatThread, "messages"> & {
					messages: number;
					working: boolean;
					answeredAt?: string;
				}
			>
		>("GET", `${p(id)}/chats`),
	chat: (id: string, thread: string) => call<ChatThread>("GET", `${p(id)}/chats/${thread}`),
	/** Run the proposal under an answer (its check), once; the answer keeps that it ran. */
	runProposal: (id: string, thread: string, at: string, ticket?: Ticket) =>
		call<{ jobId?: string }>("POST", `${p(id)}/chats/${thread}/run`, {
			at,
			...(ticket ? { ticket } : {}),
		}),
	/** Where a change to project files stands, by the run that made it. */
	change: (id: string, job: string) => call<ChangeState>("GET", `${p(id)}/changes/${job}`),
	acceptChange: (id: string, job: string, ticket?: Ticket) =>
		call<ChangeState>("POST", `${p(id)}/changes/${job}/accept`, { ticket }),
	discardChange: (id: string, job: string) =>
		call<ChangeState>("POST", `${p(id)}/changes/${job}/discard`, {}),
	sendChat: (
		id: string,
		b: {
			thread?: string;
			text: string;
			pulls?: number[];
			quotes?: Array<{ thread: string; text: string }>;
			code?: CodeQuote[];
			threads?: string[];
			drafts?: string[];
			blocks?: string[];
			issues?: number[];
			jobs?: string[];
			files?: Array<{ name: string; data: string }>;
			/** The role of the person at this device, so the agent answers for them. */
			role?: WorkRole;
		} & ModelChoice,
	) => call<{ thread: ChatThread; job: Job | null }>("POST", `${p(id)}/chats`, b),
	/** Where the page shows an image attached in a thread. */
	chatImage: (id: string, thread: string, file: string) =>
		`${p(id)}/chats/${encodeURIComponent(thread)}/files/${encodeURIComponent(file)}`,
	deleteChat: (id: string, thread: string) =>
		call<{ deleted: boolean }>("DELETE", `${p(id)}/chats/${thread}`),
	drafts: (id: string) => call<Draft[]>("GET", `${p(id)}/drafts`),
	/** The names of the pictures in the project's icons/. */
	icons: (id: string) => call<string[]>("GET", `${p(id)}/icons`),
	/** Where the page shows one of them. */
	iconImage: (id: string, name: string) => `${p(id)}/icons/${encodeURIComponent(name)}`,
	/** The block folders in the project's blocks/. */
	blocks: (id: string) => call<string[]>("GET", `${p(id)}/blocks`),
	newDraft: (
		id: string,
		b: {
			design: string;
			name: string;
			source?: SourceChoice;
			/** A frame exported from Figma, base64, when `source.read` is "export". */
			export?: { name: string; data: string };
			ticket?: Ticket;
		} & ModelChoice,
	) => call<Job>("POST", `${p(id)}/drafts`, b),
	/** Apply a change: `feedback`, or with `notes`, the changes collected in review. */
	refine: (
		id: string,
		name: string,
		b: ({ feedback: string } | { notes: true }) & {
			version?: number;
			/** For a block with no draft yet, in a project that names branches after tickets. */
			ticket?: Ticket;
		} & ModelChoice,
	) => call<Job>("POST", `${d(id, name)}/refine`, b),
	/** Changes collected in review, waiting to be applied. */
	notes: (id: string, name: string) => call<DraftNote[]>("GET", `${d(id, name)}/notes`),
	addNote: (id: string, name: string, text: string, element?: PickedElement) =>
		call<DraftNote[]>("POST", `${d(id, name)}/notes`, { text, element }),
	removeNote: (id: string, name: string, note: string) =>
		call<DraftNote[]>("DELETE", `${d(id, name)}/notes/${note}`),
	comments: (id: string, name: string) => call<ReviewComment[]>("GET", `${d(id, name)}/comments`),
	addComment: (
		id: string,
		name: string,
		b: {
			text: string;
			role: WorkRole | null;
			element: PickedElement;
			files: Array<{ name: string; data: string }>;
		},
	) => call<ReviewComment[]>("POST", `${d(id, name)}/comments`, b),
	resolveComment: (id: string, name: string, comment: string, resolved: boolean) =>
		call<ReviewComment[]>("PATCH", `${d(id, name)}/comments/${comment}`, { resolved }),
	/** Hands comments to the agent, as notes for its next round. */
	fixComments: (id: string, name: string, ids: string[]) =>
		call<{ comments: ReviewComment[]; notes: DraftNote[] }>("POST", `${d(id, name)}/comments/fix`, {
			ids,
		}),
	commentPicture: (id: string, name: string, file: string) =>
		`${d(id, name)}/comments/files/${encodeURIComponent(file)}`,
	preview: (id: string, name: string, version?: number) =>
		call<{ jobId: string; url: string; version?: number }>("POST", `${d(id, name)}/preview`, {
			version,
		}),
	accept: (id: string, name: string, b: { version?: number; branch?: string; commit?: boolean }) =>
		call<{
			version: number;
			commit?: string;
			branch?: string;
			ok: boolean;
			error?: string;
		}>("POST", `${d(id, name)}/accept`, b),
	/** The pull request opened from an accepted draft's branch, if any. */
	draftPull: (id: string, name: string) =>
		call<{ pull: OpenedPull | null }>("GET", `${d(id, name)}/pull`),
	/** Open the pull request from an accepted draft's branch. */
	openDraftPull: (id: string, name: string, reviewers: string[] = []) =>
		call<{ pull: OpenedPull; warning?: string }>("POST", `${d(id, name)}/pull`, { reviewers }),
	/** Who can review a pull request in the project's repository, and who you are. */
	collaborators: (id: string) =>
		call<{ me: string; people: Array<{ login: string; avatar: string }> }>(
			"GET",
			`${p(id)}/collaborators`,
		),
	/** The draft as a table to paste into a document (e.g. in da.live): HTML and plain text. */
	draftContent: (id: string, name: string) =>
		call<{ html: string; text: string; sample: boolean }>("GET", `${d(id, name)}/content`),
	/** Take the draft's last change back. */
	undoDraft: (id: string, name: string) =>
		call<{ version: number }>("POST", `${d(id, name)}/undo`, {}),
	/** Take an accepted draft back into review. */
	reopenDraft: (id: string, name: string) =>
		call<{ version: number }>("POST", `${d(id, name)}/reopen`, {}),
	/** Merge the default branch's newer commits into the draft's branch. */
	updateDraft: (id: string, name: string) =>
		call<{ merged: number; branch: string }>("POST", `${d(id, name)}/update`, {}),
	discard: (id: string, name: string) =>
		call<{ discarded: string }>("POST", `${d(id, name)}/discard`, {}),
	allJobs: () => call<Job[]>("GET", "/api/jobs"),
	exportSettings: (id: string) => call<{ name: string }>("GET", `${p(id)}/export`),
	importSettings: (settings: unknown) =>
		call<{ project: Project; created: boolean }>("POST", "/api/projects/import", { settings }),
	importPreview: (id: string, settings: unknown) =>
		call<ImportPreview>("POST", `${p(id)}/import/preview`, { settings }),
	importInto: (id: string, settings: unknown) =>
		call<Project>("POST", `${p(id)}/import`, { settings }),
	teamSettings: (id: string) => call<TeamSettings>("GET", `${p(id)}/team-settings`),
	/** Open the pull request that gives the team these settings, or add them to the open one. */
	shareSettings: (id: string, fields: SharedField[]) =>
		call<TeamSettings>("POST", `${p(id)}/team-settings/share`, { fields }),
	revertSettings: (id: string) => call<TeamSettings>("POST", `${p(id)}/team-settings/revert`, {}),
	releases: (id: string) => call<ReleasesData>("GET", `${p(id)}/releases`),
	latestRelease: (id: string) => call<Release | null>("GET", `${p(id)}/releases/latest`),
	startRelease: (
		id: string,
		b: { pulls: Array<{ number: number; sha: string }>; pages: number[]; notes: string },
	) => call<Release>("POST", `${p(id)}/releases`, b),
	board: (id: string) => call<BoardData>("GET", `${p(id)}/board`),
	/** Put a card in a column by hand, or null to let the board sort it again. "done" closes an issue. */
	setCardStatus: (id: string, card: BoardCard, status: BoardColumn | null) =>
		call<{ ok: true }>("PUT", `${p(id)}/board/${card.number}/status`, { status, kind: card.kind }),
	/** Paused ends the agent's run on the card and keeps new ones from starting; resumed sends the request again. */
	setCardPaused: (id: string, number: number, paused: boolean) =>
		call<{ ok: true }>("PUT", `${p(id)}/board/${number}/paused`, { paused }),
	/** End the agents' runs on a card. An issue goes back to To do. */
	stopCard: (id: string, card: BoardCard) =>
		call<{ ok: true }>("POST", `${p(id)}/board/${card.number}/stop`, { kind: card.kind }),
	setCardEstimate: (id: string, number: number, minutes: number | null) =>
		call<CardTime>("PUT", `${p(id)}/board/${number}/estimate`, { minutes }),
	/** The agent reads the card and the code and answers with a range. Takes a minute or two. */
	suggestCardEstimate: (id: string, number: number) =>
		call<CardTime>("POST", `${p(id)}/board/${number}/estimate/suggest`),
	logCardTime: (id: string, number: number, minutes: number, note: string) =>
		call<CardTime>("POST", `${p(id)}/board/${number}/time`, { minutes, note }),
	removeCardTime: (id: string, number: number, entry: number) =>
		call<CardTime>("DELETE", `${p(id)}/board/${number}/time/${entry}`),
	jobs: (id: string) => call<Job[]>("GET", `${p(id)}/jobs`),
	/** The studio's own log, latest lines; `level` keeps that level and worse. */
	logs: (level: "info" | "warn" | "error" = "info") =>
		call<Array<{ id: number; at: string; level: "info" | "warn" | "error"; message: string }>>(
			"GET",
			`/api/logs?level=${level}`,
		),
	/** An unexpected error in the page, for the studio's log. */
	reportError: (message: string) => call<{ ok: boolean }>("POST", "/api/logs", { message }),
	stopJob: (jobId: string) => call<{ stopped: boolean }>("POST", `/api/jobs/${jobId}/stop`, {}),
};

/** What the desktop app says about updates (src/desktop/updates.ts). */
export interface UpdateState {
	state: "idle" | "checking" | "none" | "available" | "downloading" | "ready" | "error";
	version?: string;
	percent?: number;
	inPlace: boolean;
	error?: string;
}

interface DesktopBridge {
	pickFolder: () => Promise<string | null>;
	/** Opens the folder with the studio's log files. */
	showLogs?: () => Promise<unknown>;
	update?: {
		state: () => Promise<UpdateState | null>;
		check: () => Promise<void>;
		install: () => Promise<void>;
		onChange: (fn: (state: UpdateState) => void) => () => void;
	};
	/** The agents palette's own window on the desktop (src/desktop/palette.ts). */
	palette?: {
		fit: (width: number, height: number) => void;
		open: (hash: string) => void;
	};
}

/** The desktop app's bridge (src/desktop/preload.cts); undefined in a plain browser. */
export const desktop = (window as { studioDesktop?: DesktopBridge }).studioDesktop;

/** The signed-in person's role in a project, asked once per page. */
export function useRole(projectId: string): Role | null {
	const [role, setRole] = useState<Role | null>(null);
	useEffect(() => {
		api.role(projectId).then(
			(r) => setRole(r.role),
			() => setRole(null),
		);
	}, [projectId]);
	return role;
}

export type ProjectTokenKind = "da" | "aem" | "slack" | "cdn";

export type IssueKind = "epic" | "feature" | "bug" | "task";

/** A kind's template: Markdown headings with a hint under each, and rules for the agent. */
export interface IssueTemplate {
	sections: string;
	rules: string;
	/** The project changed it from the default. */
	edited: boolean;
}
export type IssueTemplates = Record<IssueKind, IssueTemplate>;

/** A place a new issue can go. `where` is the repository, project key or channel when known. */
export interface IssueTarget {
	id: "github" | "tracker" | "slack";
	name: string;
	where: string;
	ready: boolean;
}

/** An open pull request, as a release sees it (releases.ts on the server). */
export interface ReleasePull {
	number: number;
	title: string;
	url: string;
	branch: string;
	author: string;
	sha: string;
	preview: string;
	approvedBy: string[];
	ci: "success" | "failure" | "pending" | null;
	qaPassed: boolean;
	/** Why it can't go out yet, or null when it can. */
	waitsFor: string | null;
}

/** A page someone asked to publish. */
export interface ReleasePage {
	path: string;
	issue: number;
	url: string;
	askedBy: string;
	change: string | null;
	preview: string;
	/** The open pull requests that change a block on the page. */
	uses: Array<{ pull: number; block: string }>;
}

export interface ReleaseStep {
	title: string;
	status: "waiting" | "running" | "done" | "warn" | "failed" | "skipped";
	detail?: string;
	at?: string;
}

export interface Release {
	id: string;
	title: string;
	notes: string;
	by: string | null;
	at: string;
	status: "running" | "done" | "failed";
	pulls: Array<{ number: number; title: string; url: string }>;
	pages: string[];
	steps: ReleaseStep[];
}

export interface ReleasesData {
	repo: string;
	branch: string;
	pulls: ReleasePull[];
	pages: ReleasePage[];
	/** Newest first. */
	releases: Release[];
}

export interface RepoCheck {
	repo: string;
	branch: string;
	checks: Array<{ name: string; status: "pass" | "warn" | "fail"; message: string }>;
}

/** Whether a project's token is in the keychain, comes from the environment, or can be saved here. */
export interface TokenStatus {
	saved: boolean;
	env: boolean;
	canSave: boolean;
}
