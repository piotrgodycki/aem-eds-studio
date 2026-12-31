import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
	acceptedIssue,
	DEFAULT_TEMPLATES,
	githubBody,
	githubFiles,
	githubLabels,
	htmlBody,
	isDefaultTemplate,
	issueNotes,
	issueTargets,
	issueTemplate,
	jiraBody,
	postToSlack,
	readIssueFiles,
	saveIssueFiles,
	slackText,
	templateFor,
	templatesFor,
	ticketFiles,
} from "../src/server/new-issue.js";
import { InputError, issueFiles, issueFilesId } from "../src/server/validate.js";
import { hasOwnText, templateHints, templateSkeleton } from "../src/web/issueTemplate.js";

const markdown = [
	"## Goal",
	"Show the **price** on <mobile>",
	"",
	"## Acceptance criteria",
	"- [ ] The price shows below `h1`",
	"- [x] Nothing else moves",
	"",
	"1. Open the page",
].join("\n");

describe("a Manager's new issue", () => {
	it("checks the notes for the agent: one of the four kinds, a title, maybe a block", () => {
		expect(
			issueNotes({ kind: "task", title: "  Tidy \n hero ", details: "x", block: "hero" }),
		).toEqual({
			kind: "task",
			title: "Tidy hero",
			notes: "x",
			block: "hero",
		});
		expect(issueNotes({ kind: "epic", title: "x" }).kind).toBe("epic");
		expect(() => issueNotes({ kind: "story", title: "x" })).toThrow(InputError);
		expect(() => issueNotes({ kind: "bug", title: " " })).toThrow(InputError);
		expect(() => issueNotes({ kind: "bug", title: "x", block: "--help" })).toThrow(InputError);
	});

	it("passes a change on only with the text so far", () => {
		const current = { title: "Tidy hero", body: "## What to do" };
		expect(
			issueNotes({ kind: "task", title: "t", current, change: " Add tablets " }),
		).toMatchObject({
			current,
			change: "Add tablets",
		});
		expect(issueNotes({ kind: "task", title: "t", change: "Add tablets" })).not.toHaveProperty(
			"change",
		);
		expect(issueNotes({ kind: "task", title: "t", current, change: " " })).not.toHaveProperty(
			"current",
		);
	});

	it("opens nothing until the person accepts a written text", () => {
		expect(() => acceptedIssue({ kind: "bug", title: "x", body: " " })).toThrow("Write it first");
		expect(acceptedIssue({ kind: "feature", title: "x", body: "## Goal" }).body).toBe("## Goal");
	});

	it("keeps Markdown for GitHub and converts it for Jira and Azure DevOps", () => {
		expect(githubBody(markdown)).toContain("- [ ] The price shows below `h1`");
		const jira = jiraBody(markdown);
		expect(jira).toContain("h3. Goal");
		expect(jira).toContain("* (x) The price shows below {{h1}}");
		expect(jira).toContain("* (/) Nothing else moves");
		expect(jira).toContain("# Open the page");
		const html = htmlBody(markdown);
		// An issue a crawl wrote says so, everywhere.
		for (const body of [githubBody, jiraBody, htmlBody]) {
			expect(body(markdown, true)).toContain("Found by a crawl");
			expect(body(markdown)).not.toContain("Found by a crawl");
		}
		expect(html).toContain("<h3>Goal</h3>");
		expect(html).toContain("<p>Show the <b>price</b> on &lt;mobile&gt;</p>");
		expect(html).toContain("<ul><li>☐ The price shows below <code>h1</code></li>");
		expect(html).toContain("<ol><li>Open the page</li></ol>");
	});
});

describe("a new issue's files", () => {
	it("keeps images, PDFs and text, and refuses the rest", () => {
		const data = Buffer.from("x").toString("base64");
		expect(issueFiles([{ name: "spec.pdf", data }])[0].kind).toBe("pdf");
		expect(() => issueFiles([{ name: "tool.exe", data }])).toThrow(InputError);
		expect(() => issueFilesId("../../etc")).toThrow(InputError);
	});

	it("saves them in the project for the agent and reads them back for Create", async () => {
		const root = mkdtempSync(path.join(tmpdir(), "studio-issue-"));
		const data = Buffer.from("png").toString("base64");
		const saved = await saveIssueFiles(root, [
			{ name: "phone.png", data },
			{ name: "phone.png", data },
		]);
		expect(saved?.paths).toEqual([
			`tmp/eds-cli/issues/${saved?.id}/1-phone.png`,
			`tmp/eds-cli/issues/${saved?.id}/2-phone.png`,
		]);
		const files = await readIssueFiles(root, saved?.id ?? "");
		expect(files.map((f) => [f.name, f.type])).toEqual([
			["1-phone.png", "image/png"],
			["2-phone.png", "image/png"],
		]);
		expect(await saveIssueFiles(root, [])).toBeNull();
	});

	it("shows images and links other files under a GitHub issue", () => {
		const md = githubFiles([
			{ name: "1-phone.png", url: "https://x/1.png", type: "image/png" },
			{ name: "2-[spec].pdf", url: "https://x/2.pdf", type: "application/pdf" },
		]);
		expect(md).toContain("## Attachments");
		expect(md).toContain("![1-phone.png](https://x/1.png)");
		expect(md).toContain("- [2-spec.pdf](https://x/2.pdf)");
		expect(githubFiles([])).toBe("");
	});
});

describe("a reporter's own files", () => {
	it("are numbered and typed for the tracker", () => {
		const data = Buffer.from("png").toString("base64");
		expect(
			ticketFiles([
				{ name: "my shot.png", data },
				{ name: "my shot.png", data },
			]).map((f) => [f.name, f.type]),
		).toEqual([
			["1-my-shot.png", "image/png"],
			["2-my-shot.png", "image/png"],
		]);
		expect(() => ticketFiles([{ name: "run.exe", data }])).toThrow(InputError);
	});
});

describe("a project's issue templates", () => {
	it("uses the project's own template for a kind, else the default", () => {
		const own = { bug: { sections: "## Seen\nWhat shows.", rules: "Name the device." } };
		expect(templateFor(own, "bug")).toBe(own.bug);
		expect(templateFor(own, "task")).toBe(DEFAULT_TEMPLATES.task);
		const all = templatesFor(own);
		expect(all.bug).toEqual({ ...own.bug, edited: true });
		expect(all.epic).toMatchObject({ rules: "", edited: false });
	});

	it("keeps a template only with a heading, and not when it is the default again", () => {
		expect(() => issueTemplate({ sections: "just words" })).toThrow("at least one heading");
		expect(issueTemplate({ sections: " ## Goal\nWhy. ", rules: " " })).toEqual({
			sections: "## Goal\nWhy.",
		});
		expect(isDefaultTemplate("task", { sections: DEFAULT_TEMPLATES.task.sections })).toBe(true);
		expect(
			isDefaultTemplate("task", { sections: DEFAULT_TEMPLATES.task.sections, rules: "Short." }),
		).toBe(false);
	});

	it("gives the form each heading's hint and the headings to start from", () => {
		const sections = DEFAULT_TEMPLATES.bug.sections;
		expect(templateHints(sections)).toEqual({
			"What happens": "What the visitor sees now.",
			Expected: "What they should see instead.",
			"Steps to reproduce": "How to see it.",
			Where: "Page, device and browser.",
		});
		expect(templateHints(DEFAULT_TEMPLATES.task.sections)["Done when"]).toBe(
			"How we know it is finished.",
		);
		const skeleton = templateSkeleton(sections);
		expect(skeleton).toBe("## What happens\n\n## Expected\n\n## Steps to reproduce\n\n## Where");
		expect(hasOwnText(skeleton)).toBe(false);
		expect(hasOwnText(`${skeleton}\nOn phones`)).toBe(true);
	});
});

describe("where a new issue goes", () => {
	it("goes where the person ticked, and to the tracker or GitHub when nothing says", () => {
		expect(issueTargets(["slack", "github", "fax"], true)).toEqual(["github", "slack"]);
		expect(issueTargets(undefined, true)).toEqual(["tracker"]);
		expect(issueTargets(undefined, false)).toEqual(["github"]);
		expect(() => issueTargets([], true)).toThrow("Pick where the issue goes");
	});

	it("labels an epic on GitHub, which has no types of its own", () => {
		expect(githubLabels("epic")).toEqual(["epic"]);
		expect(githubLabels("bug")).toEqual([]);
	});

	it("tells Slack the title and the links, or the text when nothing was opened", () => {
		const issue = {
			kind: "bug" as const,
			title: "No price <on> mobile",
			body: "## Where\n**Hero** & more",
		};
		expect(
			slackText(issue, [{ label: "SITE-12", url: "https://acme.atlassian.net/browse/SITE-12" }]),
		).toBe(
			"*New bug: No price &lt;on&gt; mobile*\n<https://acme.atlassian.net/browse/SITE-12|SITE-12>",
		);
		expect(slackText(issue, [])).toBe(
			"*New bug: No price &lt;on&gt; mobile*\n*Where*\n*Hero* &amp; more",
		);
	});

	it("posts to the webhook and says when Slack refuses", async () => {
		const calls: Array<{ url: string; body: string }> = [];
		const ok = (async (url: string, init: RequestInit) => {
			calls.push({ url, body: String(init.body) });
			return new Response("ok");
		}) as typeof fetch;
		await postToSlack("https://hooks.slack.com/services/T/B/x", "hello", ok);
		expect(calls).toEqual([
			{ url: "https://hooks.slack.com/services/T/B/x", body: '{"text":"hello"}' },
		]);
		const refused = (async () => new Response("no", { status: 404 })) as typeof fetch;
		await expect(
			postToSlack("https://hooks.slack.com/services/T/B/x", "x", refused),
		).rejects.toThrow("Slack refused the message (404)");
	});
});
