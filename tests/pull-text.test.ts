import { describe, expect, it } from "vitest";
import { pullBody } from "../src/server/pull-text.js";

describe("an accepted draft's pull request", () => {
	const base = {
		repo: "piotrgodycki/eds-kit-demo",
		base: "main",
		branch: "draft/hero",
		name: "hero",
		version: 5,
		check: { findings: [], lint: [] },
		made: { agent: "Claude Code", models: [], versions: 5, partial: false },
	};

	it("carries the agent's text, the screenshots and the test URLs AEM PSI Check reads", () => {
		const body = pullBody({
			...base,
			description: "## Summary\nA hero with a bottom-left headline.",
			shots: [
				{
					width: 1280,
					url: "https://github.com/x/blob/abc/blocks/hero/__snapshots__/hero-1280.png?raw=true",
				},
			],
		});
		expect(body).toMatch(
			/^A hero with a bottom-left headline\.\n\nTest URLs:\n\n- Before: https:\/\/main--eds-kit-demo--piotrgodycki\.aem\.live\/\n- After: https:\/\/draft-hero--eds-kit-demo--piotrgodycki\.aem\.live\/\n\n## Checks/,
		);
		expect(body).not.toContain("## Summary");
		expect(body.match(/^## .*$/gm)).toEqual(["## Checks", "## How it was made", "## Screenshots"]);
		expect(body).toContain(
			"| 1280px | ![hero at 1280px](https://github.com/x/blob/abc/blocks/hero/__snapshots__/hero-1280.png?raw=true) |",
		);
	});

	it("puts at most three sentences above the test URLs and the rest of the text under them", () => {
		const body = pullBody({
			...base,
			description: "## Summary\nOne. Two. Three. Four.\n\n## Changes\n- full width\n- overlay text",
		});
		const [top, urls, ...rest] = body.split("\n\n");
		expect(top).toBe("One. Two. Three.");
		expect(urls).toBe("Test URLs:");
		expect(rest.join("\n\n")).toContain("## Summary\nFour.\n\n## Changes\n- full width");
	});

	it("lists the comments the review left open, with their pictures", () => {
		const body = pullBody({
			...base,
			comments: [
				{
					id: "a",
					n: 3,
					text: "Buttons\nas wide as <b>the text</b>",
					role: "qa",
					at: "2026-12-28T10:00:00.000Z",
					element: { selector: ".hero > a", text: "Shop", device: "iPhone 12 Pro · 390px" },
					pictures: ["https://github.com/x/1.png?raw=true", null],
				},
			],
		});
		expect(body).toContain(
			"- [ ] **3, QA:** Buttons as wide as &lt;b>the text&lt;/b> (`.hero > a`, iPhone 12 Pro · 390px)",
		);
		expect(body).toContain("  ![Picture for comment 3](https://github.com/x/1.png?raw=true)");
		expect(body).toContain("Its picture couldn't be uploaded");
		expect(pullBody({ ...base, comments: [] })).not.toContain("Open comments");
	});

	it("says plainly what it is without the agent's text or screenshots", () => {
		const body = pullBody(base);
		expect(body).toMatch(/^The block `hero`, accepted at v5/);
		expect(body).not.toContain("Screenshots");
		expect(body).toContain("Test URLs:");
	});
});
