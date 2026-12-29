import { readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/server/app.js";
import { addLocalProject, type Project, updateProject } from "../src/server/projects.js";
import {
	applySettings,
	exportSettings,
	importPreview,
	parseExport,
	type SharedSettings,
	sharedSettings,
} from "../src/server/shared-settings.js";
import { forgetPulls } from "../src/server/team-files.js";
import { revertSettings, shareSettings, syncSettings } from "../src/server/team-settings.js";
import { git, type TeamRepo, teamRepo } from "./fixtures/team-repo.js";

const FILE = ".studio.json";
const bug = { sections: "## What happens\nSay it." };

let team: TeamRepo;
let id = "";

const teamHas = (settings: object) =>
	team.onMain(() =>
		writeFile(path.join(team.mate, FILE), JSON.stringify({ version: 1, ...settings })),
	);
const sync = () => {
	forgetPulls(team.repo);
	return syncSettings(id, team.repo);
};
const share = (...fields: Array<keyof SharedSettings>) => shareSettings(id, team.repo, fields);
const fileOn = (ref: string) => JSON.parse(git(team.root, "show", `${ref}:${FILE}`));

beforeEach(async () => {
	team = await teamRepo();
	id = (await addLocalProject(team.root)).id;
});
afterEach(() => team.close());

describe("the team's settings", { timeout: 30_000 }, () => {
	it("come in, change and go with the file on main", async () => {
		await teamHas({ ticketKey: "ACME", issueTemplates: { bug } });
		const first = await sync();
		expect(first.project).toMatchObject({ ticketKey: "ACME", issueTemplates: { bug } });
		expect(first).toMatchObject({ onMain: true, changed: [], toShare: [] });

		await teamHas({ ticketKey: "SHOP" });
		const second = await sync();
		expect(second.project.ticketKey).toBe("SHOP");
		expect(second.project.issueTemplates).toBeUndefined();

		// Without the file the settings stay, and they still follow the team when it comes back.
		await team.onMain(() => rm(path.join(team.mate, FILE)));
		expect(await sync()).toMatchObject({ onMain: false, project: { ticketKey: "SHOP" } });
		await teamHas({ ticketKey: "NEW" });
		expect((await sync()).project.ticketKey).toBe("NEW");
	});

	it("follow the team again once the person sets the old value back", async () => {
		await teamHas({ ticketKey: "ACME" });
		await sync();
		await updateProject(id, { ticketKey: "MINE" });
		await teamHas({ ticketKey: "SHOP" });
		await sync();
		await updateProject(id, { ticketKey: "ACME" });
		expect((await sync()).project.ticketKey).toBe("SHOP");
	});

	it("never replace what the person changed, or removed", async () => {
		await teamHas({ ticketKey: "ACME", rumDomain: "www.acme.com" });
		await sync();
		await updateProject(id, { ticketKey: "MINE", rumDomain: undefined });
		await teamHas({ ticketKey: "SHOP", rumDomain: "www.shop.com" });
		await sync();
		const kept = await sync();
		expect(kept.project.ticketKey).toBe("MINE");
		expect(kept.project.rumDomain).toBeUndefined();
		expect(kept.changed).toEqual(["ticketKey", "rumDomain"]);

		await revertSettings(id);
		const back = await sync();
		expect(back.project).toMatchObject({ ticketKey: "SHOP", rumDomain: "www.shop.com" });
		expect(back.changed).toEqual([]);
	});

	it("keep what the project had before the team shared anything", async () => {
		await updateProject(id, { ticketKey: "MINE" });
		await teamHas({ ticketKey: "ACME", rumDomain: "www.acme.com" });
		const s = await sync();
		expect(s.project).toMatchObject({ ticketKey: "MINE", rumDomain: "www.acme.com" });
		expect(s.changed).toEqual(["ticketKey"]);
	});

	it("leave a setting only the person has when they go back to the team's", async () => {
		await updateProject(id, { ticketKey: "MINE", rumDomain: "www.mine.com" });
		await teamHas({ ticketKey: "ACME" });
		expect(await sync()).toMatchObject({
			changed: ["ticketKey", "rumDomain"],
			toRevert: ["ticketKey"],
		});
		await revertSettings(id);
		const { project } = await sync();
		expect(project).toMatchObject({ ticketKey: "ACME", rumDomain: "www.mine.com" });
	});

	it("leave the person's own Jira email and linked folders alone", async () => {
		const folder = { name: "blocks", path: "/work/blocks" };
		await updateProject(id, {
			tracker: { kind: "jira", site: "https://old.atlassian.net", email: "ola@acme.com" },
			linked: [folder],
		});
		await applySettings(id, {
			tracker: { kind: "jira", site: "https://acme.atlassian.net" },
			linked: [{ repo: "acme/library", note: "Shared blocks" }],
		});
		const { project } = await sync();
		expect(project.tracker).toEqual({
			kind: "jira",
			site: "https://acme.atlassian.net",
			email: "ola@acme.com",
		});
		expect(project.linked).toMatchObject([{ repo: "acme/library", note: "Shared blocks" }, folder]);
	});

	it("aren't touched by a file that can't be read, and it isn't written over", async () => {
		await teamHas({ ticketKey: "ACME" });
		await sync();
		for (const [text, reason] of [
			["{", /valid JSON/],
			['{"version":2}', /Update the studio/],
			['{"version":1,"rumDomain":"not a domain"}', /studio\.json: /],
			['{"version":1,"linked":[{"repo":"../.."}]}', /studio\.json: /],
		] as const) {
			await team.onMain(() => writeFile(path.join(team.mate, FILE), text));
			const s = await sync();
			expect(s.error).toMatch(reason);
			expect(s.project.ticketKey).toBe("ACME");
			await expect(share("ticketKey")).rejects.toThrow(reason);
		}
	});

	it("are shared whole the first time, without touching the person's files or branch", async () => {
		await expect(share()).rejects.toThrow("nothing to share");
		await updateProject(id, { ticketKey: "ACME", issueTemplates: { bug } });
		await writeFile(path.join(team.root, "work.css"), "a {}\n");
		git(team.root, "add", "work.css");

		expect((await share("ticketKey")).number).toBe(41);
		expect(git(team.root, "status", "--short")).toBe("A  work.css");
		const branch = "origin/studio/settings/1";
		expect(git(team.root, "diff", "--name-only", "origin/main", branch)).toBe(FILE);
		expect(fileOn(branch)).toEqual({ version: 1, ticketKey: "ACME", issueTemplates: { bug } });
		expect(await sync()).toMatchObject({ onMain: false, toShare: [], pull: { number: 41 } });

		team.merge();
		expect(await sync()).toMatchObject({ onMain: true, changed: [], toShare: [] });
	});

	it("change one at a time, in one pull request", async () => {
		await teamHas({ ticketKey: "ACME", model: { agent: "claude" }, later: { kept: true } });
		await sync();
		await updateProject(id, { ticketKey: "SHOP", model: { agent: "codex" } });
		await share("ticketKey");
		const branch = "origin/studio/settings/1";
		// The agent the person picked for themselves isn't sent along, and what a newer studio wrote stays.
		expect(fileOn(branch)).toEqual({
			version: 1,
			ticketKey: "SHOP",
			model: { agent: "claude" },
			later: { kept: true },
		});
		expect(await sync()).toMatchObject({ changed: ["model", "ticketKey"], toShare: ["model"] });
		await expect(share("ticketKey")).rejects.toThrow("#41 has these settings already");

		await updateProject(id, { ticketKey: undefined });
		await share("ticketKey");
		expect(team.open).toHaveLength(1);
		expect(fileOn(branch).ticketKey).toBeUndefined();
	});

	describe("with environments, which stand in place of the content link", () => {
		const link = (n: number) => ({
			source: "ue" as const,
			url: `https://author-p1-e${n}.adobeaemcloud.com/`,
		});
		const environments = [
			{ name: "Production", content: link(2), site: "site-prod", live: true },
			{ name: "Stage", content: link(1), site: "site-stage", live: false },
		];

		it("come in from the team, and a link comes back when the team drops them", async () => {
			await teamHas({ content: link(2) });
			await sync();
			await teamHas({ environments });
			const s = await sync();
			expect(s.project).toMatchObject({ environments, content: link(1) });
			expect(s.shared).not.toHaveProperty("content");
			expect(s.changed).toEqual([]);

			await teamHas({ content: link(3) });
			const { project, changed } = await sync();
			expect(project.environments).toBeUndefined();
			expect(project.content).toEqual(link(3));
			expect(changed).toEqual([]);
		});

		it("don't replace the person's own link, nor the other way round", async () => {
			await updateProject(id, { content: link(9) });
			await teamHas({ environments });
			await sync();
			const mine = (await sync()).project;
			expect(mine.environments).toBeUndefined();
			expect(mine.content).toEqual(link(9));
			await revertSettings(id);
			expect((await sync()).project).toMatchObject({ environments, content: link(1) });

			const own = [environments[0], { ...environments[1], site: "mine" }];
			await updateProject(id, { environments: own });
			await teamHas({ content: link(3) });
			await sync();
			expect((await sync()).project.environments).toEqual(own);
			await revertSettings(id);
			const { project, changed } = await sync();
			expect(project.environments).toBeUndefined();
			expect(project.content).toEqual(link(3));
			expect(changed).toEqual([]);
		});

		it("are named among the changes when an imported file brings a link instead", async () => {
			const p = await updateProject(id, { environments, ticketKey: "ACME" });
			const file = parseExport({
				format: "aem-eds-studio/project",
				version: 1,
				content: link(3),
			});
			expect(importPreview(p, file).changes).toEqual(["content", "environments"]);
			const { environments: left, content } = await applySettings(id, file.shared);
			expect([left, content]).toEqual([undefined, link(3)]);
		});

		it("are shared without the link, and no sign-in in an address", async () => {
			await teamHas({ content: link(2) });
			await sync();
			const signedIn = { ...link(1), url: `${link(1).url}?login-token=abc` };
			await updateProject(id, {
				environments: [environments[0], { ...environments[1], content: signedIn }],
			});
			await share("environments");
			const file = fileOn("origin/studio/settings/1");
			expect(file).not.toHaveProperty("content");
			expect(file.environments.map((e: { name: string }) => e.name)).toEqual([
				"Production",
				"Stage",
			]);
			expect(JSON.stringify(file)).not.toContain("abc");
			team.merge();
			expect(await sync()).toMatchObject({ changed: [], toShare: [] });
		});
	});

	it("say when the site would publish the file", async () => {
		await updateProject(id, { ticketKey: "ACME" });
		await share();
		expect(team.open[0].body).toContain("Before merging");
		team.merge();
		await team.onMain(() => writeFile(path.join(team.mate, ".hlxignore"), ".*\n*.md\n"));
		await sync();
		await updateProject(id, { ticketKey: "SHOP" });
		await share("ticketKey");
		expect(team.open[0].body).not.toContain("Before merging");
	});
});

describe("the team settings routes", { timeout: 30_000 }, () => {
	const app = createApp({ key: null, webDir: undefined });
	const req = async (method: string, url: string, body?: unknown) => {
		const res = await app.request(`http://127.0.0.1:4600/api/projects${url}`, {
			method,
			headers: { host: "127.0.0.1:4600", "content-type": "application/json" },
			body: body === undefined ? undefined : JSON.stringify(body),
		});
		return res.json();
	};

	it("give a project the team's settings when it is added", async () => {
		await teamHas({ ticketKey: "ACME" });
		expect((await req("POST", "", { path: team.root })).ticketKey).toBe("ACME");
	});

	it("share the named settings and go back to the team's", async () => {
		// The clone's origin is a folder here, so the project says which GitHub repository it is.
		const projects = path.join(process.env.AEM_EDS_STUDIO_HOME ?? "", "projects.json");
		const [p] = JSON.parse(await readFile(projects, "utf-8"));
		const source = { type: "github", repo: team.repo };
		await writeFile(projects, JSON.stringify([{ ...p, source }]));
		await teamHas({ ticketKey: "ACME" });
		await req("GET", `/${id}/team-settings`);
		await req("PATCH", `/${id}`, { ticketKey: "SHOP", rumDomain: "www.shop.com" });
		const shared = await req("POST", `/${id}/team-settings/share`, { fields: ["ticketKey"] });
		expect(shared).toMatchObject({ toShare: ["rumDomain"], pull: { number: 41 } });
		expect(fileOn("origin/studio/settings/1")).toEqual({ version: 1, ticketKey: "SHOP" });

		const back = await req("POST", `/${id}/team-settings/revert`, {});
		expect(back.project).toMatchObject({ ticketKey: "ACME", rumDomain: "www.shop.com" });
	});
});

describe("an exported file", () => {
	const full: Partial<Project> = {
		model: { agent: "claude", model: "sonnet" },
		ticketKey: "ACME",
		tracker: { kind: "jira", site: "https://acme.atlassian.net", email: "ola@acme.com" },
		issueTemplates: { bug },
		content: {
			source: "ue",
			url: "https://someone:pass@author-p1-e2.adobeaemcloud.com/ui?login-token=abc123&sig=abc124&page=1#access_token=abc125",
		},
		rumDomain: "www.acme.com",
		linked: [
			{ name: "acme/library", path: "/home/ola/linked", repo: "acme/library" },
			{ name: "private", path: "/home/ola/private" },
		],
		migrationHours: { agent: 5, standard: 1 },
	};

	it("carries every shared setting to another project", async () => {
		const project = { ...(await sync()).project, ...full };
		const file = JSON.parse(JSON.stringify(exportSettings(project, null)));
		const preview = importPreview((await sync()).project, parseExport(file));
		expect(preview.changes).toHaveLength(8);
		const imported = await applySettings(id, parseExport(file).shared);
		expect(sharedSettings(imported)).toEqual(sharedSettings(project));
		expect(importPreview(imported, parseExport(file)).changes).toEqual([]);
	});

	it("holds nothing secret or personal", async () => {
		const project: Project = {
			...(await sync()).project,
			...full,
			name: "Coffee Site",
			source: { type: "github", repo: "acme/site" },
		};
		const all = JSON.stringify(exportSettings(project, "acme/site"));
		const own = ["ola@acme.com", "/home/ola", "private", "Coffee", "someone", "pass", "abc12"];
		for (const secret of own) expect(all).not.toContain(secret);
		expect(all).toContain("page=1");
	});

	it("leaves out of the change what it doesn't have", async () => {
		await updateProject(id, { ticketKey: "ACME", rumDomain: "www.acme.com" });
		const { project } = await sync();
		const file = parseExport({ format: "aem-eds-studio/project", version: 1, ticketKey: "SHOP" });
		expect(importPreview(project, file).changes).toEqual(["ticketKey"]);
		expect(await applySettings(id, file.shared)).toMatchObject({
			ticketKey: "SHOP",
			rumDomain: "www.acme.com",
		});
	});
});
