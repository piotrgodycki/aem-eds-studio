import { describe, expect, it } from "vitest";
import { functionDocs, isUntyped, type QuickInfo } from "../src/web/functionInfo.js";

const words = (text: string) => [{ text, kind: "text" }];
const shape = (text: string): QuickInfo => ({ displayParts: words(text) });
const param = (name: string, text: string) => ({
	name: "param",
	text: [
		{ text: name, kind: "parameterName" },
		{ text, kind: "text" },
	],
});

describe("functionDocs", () => {
	it("reads a browser method: its docs without the MDN link, which it keeps apart", () => {
		const docs = functionDocs({
			...shape(
				"(method) ParentNode.querySelector<K extends keyof HTMLElementTagNameMap>(selectors: K): HTMLElementTagNameMap[K] | null (+4 overloads)",
			),
			documentation: words(
				"The **`querySelector()`** method returns the first match.\n\n[MDN Reference](https://developer.mozilla.org/docs/Web/API/Document/querySelector)",
			),
		});
		expect(docs).toEqual({
			description: "The `querySelector()` method returns the first match.",
			params: [],
			returns: "",
			type: "Element or null",
			mdn: "https://developer.mozilla.org/docs/Web/API/Document/querySelector",
		});
	});

	it("reads a project function from its comment, without parameters nobody described", () => {
		const docs = functionDocs({
			...shape("(alias) createPicture(src: string, alt?: string): Element\nimport createPicture"),
			documentation: words("Returns a picture"),
			tags: [
				param("src", " - The image URL"),
				param("alt", " "),
				{ name: "returns", text: words("The picture element") },
			],
		});
		expect(docs).toEqual({
			description: "Returns a picture",
			params: [{ name: "src", text: "The image URL" }],
			returns: "The picture element",
			type: "Element",
			mdn: undefined,
		});
	});

	it.each([
		["function a(): string", "string"],
		["constructor Slider(block: any): Slider", "Slider"],
		["(local function) a(b: any): number", "number"],
		["(alias) function a(b: any): number", "number"],
		[
			"var IntersectionObserver: new (callback: any) => IntersectionObserver",
			"IntersectionObserver",
		],
		["const a: (done: () => void) => string", "string"],
		["(property) api.load: (path: string) => Promise<any>", "Promise<any>"],
		["function a(done: (x: string) => void): boolean", "boolean"],
		["function a(): {\n    b: string;\n}", "object"],
		["(method) Array<any>.push(...items: any[]): number", "number"],
		["(method) Array<any>.map<U>(callbackfn: (value: any) => U): U[]", "U[]"],
		["(method) Map<string, () => void>.has(key: string): boolean", "boolean"],
		["(local var) fn: () => number", "number"],
		["const a: <T>(x: T) => T", "T"],
		["function a(): string | number | null", "string or number or null"],
		["function a(): void", ""],
		["function a(b: any): any", ""],
	])("knows %s is a function and what it gives back", (text, type) => {
		expect(functionDocs(shape(text))?.type).toBe(type);
	});

	it.each([
		"const a: string",
		"let a: any",
		"(parameter) block: any",
		"(property) a.b: number",
		'const a: typeof import("./a")',
		"any",
		"",
	])("says no to %j, which isn't a function", (text) => {
		expect(functionDocs(shape(text))).toBeNull();
	});

	it("takes @return for @returns, and only @param for a parameter", () => {
		const tags = [
			{ ...param("T", "A type"), name: "template" },
			{ name: "return", text: words("The time") },
		];
		const docs = functionDocs({ ...shape("function a(): string"), tags });
		expect(docs).toMatchObject({ params: [], returns: "The time" });
	});

	it("says no when the editor has nothing to say", () => {
		expect(functionDocs(undefined)).toBeNull();
	});
});

describe("isUntyped", () => {
	it("is true for any and for nothing at all, not for a known shape", () => {
		expect(isUntyped(undefined)).toBe(true);
		expect(isUntyped(shape(""))).toBe(true);
		expect(isUntyped(shape("any"))).toBe(true);
		expect(isUntyped(shape("function a(): any"))).toBe(false);
	});
});
