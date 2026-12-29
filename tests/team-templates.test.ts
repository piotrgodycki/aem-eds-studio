import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	revertTemplate,
	shareOf,
	sharePulls,
	shareTemplate,
	syncTeam,
	unshareTemplate,
} from "../src/server/team-templates.js";
import { listTemplates, saveTemplate, specText } from "../src/server/templates.js";
import type { TemplateSpec } from "../src/server/validate.js";
import { git, type TeamRepo, teamRepo } from "./fixtures/team-repo.js";

const FILE = ".studio/templates/campaign.json";
const campaign = (title = "Campaign"): TemplateSpec => ({
	name: "campaign",
	title,
	sections: [{ style: [], blocks: [{ name: "hero", variant: [], fields: { title: "Hi" } }] }],
});

let team: TeamRepo;
const teamHas = (spec: TemplateSpec) =>
	team.onMain(async () => {
		await mkdir(path.join(team.mate, ".studio/templates"), { recursive: true });
		await writeFile(path.join(team.mate, FILE), specText(spec));
	});
const state = async () => (await shareOf(team.root, "campaign", await sharePulls(team.repo))).state;
const titles = async () => (await listTemplates(team.root)).map((t) => t.title);

describe("the team's templates", { timeout: 30_000 }, () => {
	beforeEach(async () => {
		team = await teamRepo();
	});
	afterEach(() => team.close());

	it("come in, change and go with the main branch", async () => {
		await teamHas(campaign());
		await syncTeam(team.root);
		expect(await titles()).toEqual(["Campaign"]);
		expect(await state()).toBe("team");

		await teamHas(campaign("Campaign 2"));
		await syncTeam(team.root);
		expect(await titles()).toEqual(["Campaign 2"]);

		await team.onMain(() => rm(path.join(team.mate, FILE)));
		await syncTeam(team.root);
		expect(await titles()).toEqual([]);
	});

	it("never replace what the person changed", async () => {
		await teamHas(campaign());
		await syncTeam(team.root);
		await saveTemplate(team.root, campaign("Mine"));
		await teamHas(campaign("Theirs"));
		await syncTeam(team.root);
		await syncTeam(team.root);
		expect(await titles()).toEqual(["Mine"]);
		expect(await state()).toBe("changed");

		await revertTemplate(team.root, "campaign");
		expect(await titles()).toEqual(["Theirs"]);
		expect(await state()).toBe("team");
	});

	it("stay when the person changed one the team removed", async () => {
		await teamHas(campaign());
		await syncTeam(team.root);
		await saveTemplate(team.root, campaign("Mine"));
		await team.onMain(() => rm(path.join(team.mate, FILE)));
		await syncTeam(team.root);
		await syncTeam(team.root);
		expect(await titles()).toEqual(["Mine"]);
		expect(await state()).toBe("local");
	});

	it("leave out a file that isn't a template", async () => {
		await team.onMain(async () => {
			await mkdir(path.join(team.mate, ".studio/templates"), { recursive: true });
			await writeFile(path.join(team.mate, FILE), '{"title":"x","sections":"no"}');
		});
		await syncTeam(team.root);
		expect(await titles()).toEqual([]);
	});

	it("are shared by a pull request, without touching the person's files or branch", async () => {
		await saveTemplate(team.root, campaign());
		await writeFile(path.join(team.root, "work.css"), "a {}\n");
		git(team.root, "add", "work.css");
		expect(await state()).toBe("local");

		expect((await shareTemplate(team.root, team.repo, "campaign")).number).toBe(41);
		expect(await state()).toBe("review");
		expect(git(team.root, "status", "--short")).toBe("A  work.css");
		expect(git(team.root, "branch", "--show-current")).toBe("main");
		const branch = "origin/studio/template/campaign/1";
		expect(git(team.root, "diff", "--name-only", "origin/main", branch)).toBe(FILE);

		// A later change goes to the same pull request.
		await saveTemplate(team.root, campaign("Better"));
		expect(await state()).toBe("changed");
		await shareTemplate(team.root, team.repo, "campaign");
		expect(team.open).toHaveLength(1);
		expect(await state()).toBe("review");
		expect(git(team.root, "rev-list", "--count", `origin/main..${branch}`)).toBe("2");
		await expect(shareTemplate(team.root, team.repo, "campaign")).rejects.toThrow(
			"has this version already",
		);
	});

	it("are removed by a pull request, on a branch of its own", async () => {
		await saveTemplate(team.root, campaign());
		await shareTemplate(team.root, team.repo, "campaign");
		git(team.mate, "fetch", "-q", "origin");
		git(team.mate, "merge", "-q", "--no-edit", "origin/studio/template/campaign/1");
		git(team.mate, "push", "-q", "origin", "HEAD:main");
		git(team.root, "fetch", "-q", "origin");
		team.open.length = 0;
		await syncTeam(team.root);

		await unshareTemplate(team.root, team.repo, "campaign");
		expect(team.open[0].branch).toBe("studio/template/campaign/2");
		expect(
			git(team.root, "diff", "--name-status", "origin/main", `origin/${team.open[0].branch}`),
		).toBe(`D\t${FILE}`);
		expect(await state()).toBe("review");
		expect(await titles()).toEqual(["Campaign"]);
	});
});
