/** What the editor's JavaScript service says about a name, and what of it people want to read. */

interface Part {
	text: string;
	kind: string;
}
export interface QuickInfo {
	displayParts?: Part[];
	documentation?: Part[];
	tags?: Array<{ name: string; text?: Part[] }>;
}

export interface FunctionDocs {
	/** From the comment above it, or the browser's own docs. Empty when nobody wrote one. */
	description: string;
	params: Array<{ name: string; text: string }>;
	/** What it gives back, in words. */
	returns: string;
	/** The type of what it gives back, empty when it gives nothing or isn't known. */
	type: string;
	mdn?: string;
}

/** A function's shape, up to the bracket that opens its parameters. */
const FUNCTION =
	/^(\((alias|method|local function)\) )?((function |constructor )?[\w.$]+(<.*?>[\w.$]*)?|(const|let|var|\((property|local var)\)) [\w.$]+: (new )?(<.*?>)?)\(/;
const MDN = /\[MDN Reference\]\((https:[^)]+)\)/;

const textOf = (parts: Part[] = []) => parts.map((p) => p.text).join("");

/** The editor knows nothing about it: in plain JavaScript, what is read from a block has no type. */
export const isUntyped = (quick?: QuickInfo) =>
	!quick || ["", "any"].includes(textOf(quick.displayParts));

/** What to read about a function, or null when the name isn't one. */
export function functionDocs(quick?: QuickInfo): FunctionDocs | null {
	const shape = textOf(quick?.displayParts).split("\n")[0];
	const start = shape.match(FUNCTION);
	if (!quick || !start) return null;
	const docs = textOf(quick.documentation);
	const tags = quick.tags ?? [];
	return {
		description: docs
			.replace(MDN, "")
			// MDN's bold code: code alone stands out enough.
			.replace(/\*\*(`[^`]+`)\*\*/g, "$1")
			.trim(),
		params: tags.flatMap((tag) => {
			if (tag.name !== "param") return [];
			const name = tag.text?.find((p) => p.kind === "parameterName")?.text;
			const text = textOf(tag.text?.filter((p) => p.kind !== "parameterName"));
			return name && text.trim() ? [{ name, text: withoutDash(text) }] : [];
		}),
		returns: withoutDash(textOf(tags.find((t) => /^returns?$/.test(t.name))?.text)),
		type: returnType(shape.slice(start[0].length)),
		mdn: docs.match(MDN)?.[1],
	};
}

/** "- The image URL", as some write it after a parameter's name. */
const withoutDash = (text: string) => text.trim().replace(/^-\s*/, "");

/** The type after the parameters, which can hold brackets of their own. */
function returnType(params: string): string {
	let open = 1;
	let end = 0;
	while (open > 0 && end < params.length) {
		if (params[end] === "(") open++;
		if (params[end] === ")") open--;
		end++;
	}
	const type = params
		.slice(end)
		.replace(/^(: | => )/, "")
		.replace(/ \(\+\d+ overloads?\)$/, "")
		// TypeScript's words for "the element with this tag name".
		.replace(/\w+TagNameMap\[\w+\]/, "Element")
		.replaceAll(" | ", " or ");
	if (["void", "any"].includes(type)) return "";
	// A longer object type goes on in the next lines.
	return type.endsWith("{") ? "object" : type;
}
