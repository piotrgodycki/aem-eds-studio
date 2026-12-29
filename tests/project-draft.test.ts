import { describe, expect, it } from "vitest";
import type { Project } from "../src/web/api.js";
import {
	changedParts,
	contentOf,
	draftOf,
	rebase,
	sharedParts,
	trackerOf,
} from "../src/web/projectDraft.js";

const project: Project = {
	id: "p1",
	name: "site",
	path: "/tmp/site",
	source: { type: "local" },
};

describe("the Project settings draft", () => {
	it("starts with nothing to save", () => {
		const base = draftOf(project, null);
		expect(changedParts(base, base)).toEqual([]);
	});

	it("takes the content link found in the repository as the saved one", () => {
		const link = { source: "ue" as const, url: "https://experience.adobe.com/x" };
		const base = draftOf(project, { link, saved: false, detected: "ue" });
		expect(base.content).toEqual(link);
	});

	it("shows a name only when the user gave one", () => {
		const github = { ...project, source: { type: "github" as const, repo: "studio/site" } };
		expect(draftOf(project, null).name).toBe("");
		expect(draftOf({ ...project, path: "C:\\sites\\site" }, null).name).toBe("");
		expect(draftOf({ ...github, name: "studio/site" }, null).name).toBe("");
		const named = draftOf({ ...github, name: "Coffee Site" }, null);
		expect(named.name).toBe("Coffee Site");
		expect(changedParts({ ...named, name: "" }, named)).toEqual(["name"]);
		expect(changedParts({ ...named, name: "Coffee Site " }, named)).toEqual([]);
	});

	it("saves the RUM site as its own part", () => {
		const base = draftOf({ ...project, rumDomain: "www.example.com" }, null);
		expect(base.rumDomain).toBe("www.example.com");
		expect(changedParts({ ...base, rumDomain: "main--site--studio.aem.live" }, base)).toEqual([
			"rumDomain",
		]);
	});

	it("saves the environments as their own part", () => {
		const base = draftOf(project, null);
		expect(base.environments).toEqual([]);
		const environments = [
			{ name: "Stage", content: { source: "ue" as const, url: "" }, site: "site", live: true },
		];
		expect(changedParts({ ...base, environments }, base)).toEqual(["environments"]);
		expect(changedParts(base, draftOf({ ...project, environments }, null))).toEqual([
			"environments",
		]);
	});

	it("names each part that changed", () => {
		const base = draftOf(project, null);
		const draft = {
			...base,
			ticketKey: "STUDIO",
			agent: { agent: "claude" as const, model: "opus" },
		};
		expect(changedParts(draft, base)).toEqual(["agent", "ticketKey"]);
	});

	it("doesn't count a Jira address typed and then left for GitHub Issues", () => {
		const base = draftOf(project, null);
		const draft = { ...base, tracker: { ...base.tracker, site: "https://acme.atlassian.net" } };
		expect(changedParts(draft, base)).toEqual([]);
		expect(trackerOf({ ...draft.tracker, kind: "jira" })).toEqual({
			kind: "jira",
			site: "https://acme.atlassian.net",
			email: "",
		});
	});

	it("counts a new tracker token as a change", () => {
		const saved = {
			...project,
			tracker: { kind: "ado" as const, org: "https://dev.azure.com/acme", project: "Site" },
		};
		const base = draftOf(saved, null);
		const draft = { ...base, tracker: { ...base.tracker, token: "secret" } };
		expect(changedParts(draft, base)).toEqual(["tracker"]);
	});

	it("tells the team's settings from the person's own", () => {
		const jira = { kind: "jira" as const, site: "https://acme.atlassian.net", email: "a@acme.com" };
		const base = draftOf({ ...project, tracker: jira }, null);
		const own = { ...base.tracker, email: "b@acme.com", token: "secret" };
		expect(sharedParts({ ...base, name: "Coffee Site", tracker: own }, base)).toEqual([]);
		const moved = { ...own, site: "https://shop.atlassian.net" };
		const agent = { agent: "claude" as const };
		expect(sharedParts({ ...base, agent, tracker: moved }, base)).toEqual(["model", "tracker"]);
	});

	it("doesn't count the editor picked while the link is empty", () => {
		const base = draftOf(project, null);
		const draft = { ...base, content: { source: "ue" as const, url: " " } };
		expect(contentOf(draft.content)).toBeNull();
		expect(changedParts(draft, base)).toEqual([]);
	});

	it("keeps what is being edited when the saved settings change", () => {
		const base = draftOf(project, null);
		const draft = { ...base, ticketKey: "STUDIO" };
		const next = draftOf({ ...project, model: { agent: "claude" } }, null);
		const merged = rebase(draft, next, new Set(["ticketKey"]));
		expect(merged.ticketKey).toBe("STUDIO");
		expect(merged.agent).toEqual({ agent: "claude" });
	});
});
