import { expect, it } from "vitest";
import { grouped, redo, step, undo, variantChoices } from "../src/web/templateSteps.js";

it("walks the changes back and forward", () => {
	let s = step(step({ past: [], now: "a", next: [] }, "b"), "c");
	s = undo(s);
	expect(s.now).toBe("b");
	s = undo(undo(s));
	expect(s.now).toBe("a");
	s = redo(s);
	expect(s.now).toBe("b");
	// A new change drops what Redo would bring back.
	s = step(s, "d");
	expect(redo(s).now).toBe("d");
	expect(undo(s).now).toBe("b");
});

it("counts typing in one field as one step", () => {
	let s = step({ past: [], now: "", next: [] }, "H", "title", 1_000);
	s = step(s, "He", "title", 1_200);
	s = step(s, "Hey", "title", 1_400);
	expect(undo(s).now).toBe("");
	// Another field, or a pause, starts a new step.
	s = step(s, "Hey!", "text", 1_500);
	s = step(s, "Hey!!", "text", 9_000);
	expect(undo(s).now).toBe("Hey!");
	expect(undo(undo(s)).now).toBe("Hey");
});

it("lists blocks that share a first word under it", () => {
	expect(
		grouped(["cards", "commerce-cart", "commerce-checkout", "commerce-login", "blog-list", "hero"]),
	).toEqual([
		{ group: "", blocks: ["cards", "blog-list", "hero"] },
		{ group: "commerce", blocks: ["commerce-cart", "commerce-checkout", "commerce-login"] },
	]);
});

it("offers a block's variants, and keeps one the block no longer has", () => {
	expect(variantChoices(["dark", "wide"], [])).toEqual(["dark", "wide"]);
	expect(variantChoices(["dark", "wide"], ["dark"])).toEqual(["dark", "wide"]);
	expect(variantChoices(["dark"], ["old"])).toEqual(["old", "dark"]);
	expect(variantChoices([], [])).toEqual([]);
});
