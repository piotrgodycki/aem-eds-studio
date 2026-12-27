import { describe, expect, it } from "vitest";
import {
	checksSection,
	designSection,
	madeBy,
	madeBySection,
} from "../src/server/pull-evidence.js";

describe("the checks in a pull request", () => {
	it("are green when nothing is wrong", () => {
		const text = checksSection({
			findings: [],
			lint: [{ tool: "stylelint", ok: true, output: "" }],
		});
		expect(text).toBe(
			"## Checks\n\n- ✅ `eds block check`: no problems\n- ✅ stylelint: no problems",
		);
	});

	it("list the problems, in Markdown their text can't break", () => {
		const text = checksSection({
			findings: [
				{ level: "error", rule: "button-name", detail: "<button> with `no`\nname" },
				{ level: "warn", rule: "img-alt", detail: "<img> without alt" },
			],
			lint: [{ tool: "stylelint", ok: false, output: "hero.css\n```\n25:31 bad alpha" }],
		});
		expect(text).toContain("- ❌ `eds block check`: 1 error, 1 warning");
		expect(text).toContain("  - Error `button-name`: `<button> with no name`");
		expect(text).toContain("- ❌ stylelint: problems\n\n  ```text\n  hero.css\n  '''\n");
	});

	it("say so when they or the linters didn't run", () => {
		expect(checksSection(undefined)).toContain("Not run");
		expect(checksSection({ findings: [], lint: [] })).toContain("Project lint: not run");
	});
});

describe("the design in a pull request", () => {
	const ref = "https://www.figma.com/design/abc/File?node-id=1-2";

	it("stands next to the block", () => {
		const images = { design: "https://x/d.png", block: "https://x/b.png", width: 1440 };
		const text = designSection({ ref, images }, "hero", 3);
		expect(text).toContain(`Design: <${ref}>`);
		expect(text).toContain("| Design | Block, v3 at 1440px |");
		expect(text).toContain("| ![Design of hero](https://x/d.png) | ![hero at 1440px]");
	});

	it("is a link alone without a picture, and an exported file isn't a link", () => {
		expect(designSection({ ref }, "hero", 1)).toContain("There is no picture of it");
		expect(designSection({ ref: "tmp/hero.png" }, "hero", 1)).toContain("Design: `tmp/hero.png`");
	});
});

describe("how a draft was made", () => {
	const draft = {
		name: "hero",
		source: { agent: "claude", model: "sonnet" },
		versions: [
			{ version: 1, createdAt: "2026-12-27T10:05:00Z" },
			{ version: 2, createdAt: "2026-12-27T11:05:00Z" },
		],
	};
	const run = (kind: string, hour: string, costUsd?: number, block = "hero") => ({
		kind,
		block,
		startedAt: `2026-12-27T${hour}:00:00Z`,
		endedAt: `2026-12-27T${hour}:06:00Z`,
		events: [
			{
				v: 1,
				type: "agent-result",
				models: ["claude-sonnet-5-6"],
				...(costUsd ? { costUsd } : {}),
			},
		],
	});

	it("adds up the runs that made it, not an earlier draft's, another block's or the description", () => {
		const made = madeBy(draft, 2, [
			run("new draft", "10", 1.5),
			run("change", "11", 0.34),
			run("new draft", "08", 9),
			run("change", "11", 9, "cards"),
			run("describe", "12", 9),
		]);
		expect(madeBySection(made)).toBe(
			"## How it was made\n\nClaude Code, `claude-sonnet-5-6`, 2 versions. Cost: $1.84 at API prices.",
		);
	});

	it("says at least when a run is missing or reported no cost", () => {
		expect(madeBySection(madeBy(draft, 2, [run("change", "11", 0.34)]))).toContain(
			"Cost: at least $0.34",
		);
		expect(
			madeBySection(madeBy(draft, 2, [run("new draft", "10", 1), run("change", "11")])),
		).toContain("Cost: at least $1.00");
	});

	it("falls back to the draft's own model, with the cost unknown", () => {
		expect(madeBySection(madeBy(draft, 1, []))).toBe(
			"## How it was made\n\nClaude Code, `sonnet`, 1 version. The cost isn't known.",
		);
	});
});
