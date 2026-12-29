import {
	editor,
	type IDisposable,
	type IPosition,
	type IRange,
	languages,
	Range,
	Uri,
} from "monaco-editor/editor/editor.api";
import "monaco-editor/features/register.all";
import "monaco-editor/languages/definitions/css/register";
import "monaco-editor/languages/definitions/html/register";
import "monaco-editor/languages/definitions/javascript/register";
import "monaco-editor/languages/definitions/markdown/register";
import "monaco-editor/languages/definitions/typescript/register";
import "monaco-editor/languages/definitions/xml/register";
import "monaco-editor/languages/definitions/yaml/register";
import "monaco-editor/languages/features/css/register";
import "monaco-editor/languages/features/html/register";
import "monaco-editor/languages/features/json/register";
import EditorWorker from "monaco-editor/editor/editor.worker?worker";
import CssWorker from "monaco-editor/languages/features/css/css.worker?worker";
import HtmlWorker from "monaco-editor/languages/features/html/html.worker?worker";
import JsonWorker from "monaco-editor/languages/features/json/json.worker?worker";
import {
	getJavaScriptWorker,
	javascriptDefaults,
	ModuleKind,
	ModuleResolutionKind,
	ScriptTarget,
	typescriptDefaults,
} from "monaco-editor/languages/features/typescript/register";
import TsWorker from "monaco-editor/languages/features/typescript/ts.worker?worker";
import type { CodeSource } from "./api.js";

/**
 * VS Code's editor (Monaco), set up for a project's files. It is several
 * megabytes, so only the Code screen imports it, and that screen loads lazily.
 */

const WORKERS: Record<string, new () => Worker> = {
	css: CssWorker,
	html: HtmlWorker,
	json: JsonWorker,
	javascript: TsWorker,
	typescript: TsWorker,
};
self.MonacoEnvironment = {
	getWorker: (_id, label) => new (WORKERS[label] ?? EditorWorker)(),
};

editor.defineTheme("studio", {
	base: "vs-dark",
	inherit: true,
	rules: [
		{ token: "keyword", foreground: "ff8a6b" },
		{ token: "string", foreground: "8fd19e" },
		{ token: "comment", foreground: "7b7972" },
	],
	colors: {
		"editor.background": "#0d0d0c",
		"editor.lineHighlightBackground": "#161614",
		"editorLineNumber.foreground": "#55534d",
		"editorWidget.background": "#161614",
		"editorSuggestWidget.background": "#161614",
		"editorSuggestWidget.foreground": "#b4b2aa",
		"editorSuggestWidget.selectedBackground": "#33302b",
		"editorSuggestWidget.selectedForeground": "#ecebe6",
		"editorSuggestWidget.highlightForeground": "#ff5a36",
		"editorSuggestWidget.focusHighlightForeground": "#ff5a36",
		"menu.background": "#161614",
		"menu.foreground": "#b4b2aa",
		"menu.selectionBackground": "#33302b",
		"menu.selectionForeground": "#ecebe6",
		"menu.separatorBackground": "#2a2a27",
		"menu.border": "#2a2a27",
		"diffEditor.insertedLineBackground": "#12301d",
		"diffEditor.insertedTextBackground": "#1f5a3480",
		"diffEditor.removedLineBackground": "#3a1512",
		"diffEditor.removedTextBackground": "#7a2a2280",
	},
});

export const EDITOR_OPTIONS: editor.IEditorOptions = {
	fontFamily: '"Geist Mono", ui-monospace, Menlo, monospace',
	fontSize: 13,
	lineHeight: 21,
	automaticLayout: true,
	fixedOverflowWidgets: true,
	// In a shadow root the right-click menu doesn't get the theme's colors.
	useShadowDOM: false,
	minimap: { enabled: false },
	padding: { top: 12, bottom: 12 },
	scrollBeyondLastLine: false,
};

for (const defaults of [javascriptDefaults, typescriptDefaults]) {
	defaults.setCompilerOptions({
		allowJs: true,
		allowNonTsExtensions: true,
		module: ModuleKind.ESNext,
		moduleResolution: ModuleResolutionKind.NodeJs,
		target: ScriptTarget.ESNext,
	});
	// The project's JavaScript has no types: only real errors, not advice to add them.
	defaults.setDiagnosticsOptions({ noSuggestionDiagnostics: true });
}

const uriOf = (projectId: string, path: string) =>
	Uri.from({ scheme: "file", path: `/${projectId}/${path}` });

/** The path in the project, or null for a file of another one or of the editor itself. */
const pathOf = (projectId: string, uri: Uri) =>
	uri.path.startsWith(`/${projectId}/`) ? uri.path.slice(projectId.length + 2) : null;

/** The text the editor holds for a file. Following a definition may have made its model already. */
export function modelFor(projectId: string, path: string, text: string): editor.ITextModel {
	const uri = uriOf(projectId, path);
	const there = editor.getModel(uri);
	if (!there) return editor.createModel(text, undefined, uri);
	there.setValue(text);
	return there;
}

let styles: Array<CodeSource & { uri: Uri }> = [];

/** What completions know beyond the open file: the project's modules and its styles. */
export function setSources(projectId: string, sources: CodeSource[]) {
	const scripts = sources
		.filter((s) => !s.path.endsWith(".css"))
		.map((s) => ({ content: s.text, filePath: uriOf(projectId, s.path).toString() }));
	javascriptDefaults.setExtraLibs(scripts);
	typescriptDefaults.setExtraLibs(scripts);
	styles = sources
		.filter((s) => s.path.endsWith(".css"))
		.map((s) => ({ ...s, uri: uriOf(projectId, s.path) }));
}

/** The custom properties a style sheet sets, with their first value. */
export function customProperties(css: string): Map<string, string> {
	const found = new Map<string, string>();
	for (const [, name, value] of css.matchAll(/(--[\w-]+)\s*:\s*([^;}]+)/g))
		if (!found.has(name)) found.set(name, value.trim());
	return found;
}

// Monaco's own CSS completions know only the open file's custom properties.
languages.registerCompletionItemProvider("css", {
	triggerCharacters: ["-"],
	provideCompletionItems(model, position) {
		const before = model.getLineContent(position.lineNumber).slice(0, position.column - 1);
		const typed = before.match(/var\(\s*(-[\w-]*)?$/);
		if (!typed) return { suggestions: [] };
		const range = new Range(
			position.lineNumber,
			position.column - (typed[1]?.length ?? 0),
			position.lineNumber,
			position.column,
		);
		const own = customProperties(model.getValue());
		const suggestions = new Map<string, languages.CompletionItem>();
		for (const sheet of styles) {
			const css = editor.getModel(sheet.uri)?.getValue() ?? sheet.text;
			for (const [name, value] of customProperties(css))
				if (!own.has(name) && !suggestions.has(name))
					suggestions.set(name, {
						label: { label: name, description: value },
						kind: languages.CompletionItemKind.Color,
						detail: value,
						documentation: `${value}, from ${sheet.path}`,
						insertText: name,
						range,
					});
		}
		return { suggestions: [...suggestions.values()] };
	},
});

/** Open a file of the project when a definition in it is followed (Cmd or Ctrl and a click, F12). */
export function onFollow(
	projectId: string,
	open: (path: string, at?: IRange) => void,
): IDisposable {
	return editor.registerEditorOpener({
		openCodeEditor(_source, uri, at) {
			const path = pathOf(projectId, uri);
			if (!path) return false;
			open(path, at && "startLineNumber" in at ? at : undefined);
			return true;
		},
	});
}

export interface FunctionInfo {
	name: string;
	/** Its name in the code, where the hint goes. */
	at: IRange;
	/** From the comment above it, or the browser's own docs. Empty when nobody wrote one. */
	description: string;
	params: Array<{ name: string; text: string }>;
	returns: string;
	mdn?: string;
	/** Where the project has it. None for a function of the browser. */
	definition?: { path: string; at: IRange; start: string };
}

interface Part {
	text: string;
	kind: string;
}
const textOf = (parts: Part[] = []) => parts.map((p) => p.text).join("");
const MDN = /\[MDN Reference\]\((https:[^)]+)\)/;

const FUNCTION =
	/^(\((alias|method|local function)\) )?((function )?[\w.$]+(<.*?>)?\(|(const|let|var) \w+: \()/;

/** Where a method called on something without a type most likely comes from, in this order. */
const HOLDERS = ["HTMLElement.prototype", "document", "[]", "''", "window", "Promise.prototype"];

/** What the browser's own docs say about a method, found by its name alone. */
async function builtIn(name: string) {
	const uri = Uri.parse("file:///studio-built-in.js");
	const lines = HOLDERS.map((h) => `(${h}).${name};\n`);
	const probe = editor.getModel(uri) ?? editor.createModel("", "javascript", uri);
	probe.setValue(lines.join(""));
	const worker = await (await getJavaScriptWorker())(uri);
	let end = 0;
	for (const line of lines) {
		end += line.length;
		const quick = await worker.getQuickInfoAtPosition(uri.toString(), end - 3);
		if (quick && FUNCTION.test(textOf(quick.displayParts))) return quick;
	}
}

/** The function named at a place in the code, or null when it isn't one. */
export async function functionAt(
	view: editor.ICodeEditor,
	position: IPosition,
): Promise<FunctionInfo | null> {
	const model = view.getModel();
	const word = model?.getWordAtPosition(position);
	if (!model || !word || model.getLanguageId() !== "javascript") return null;
	const file = model.uri.toString();
	const offset = model.getOffsetAt(position);
	const worker = await (await getJavaScriptWorker())(model.uri);
	let quick = await worker.getQuickInfoAtPosition(file, offset);
	// A block's `block` has no type, so neither does what is read from it.
	const untyped = !quick || textOf(quick.displayParts) === "any";
	if (untyped && model.getLineContent(position.lineNumber)[word.endColumn - 1] === "(")
		quick = await builtIn(word.word);
	const shape = textOf(quick?.displayParts);
	if (!quick || !FUNCTION.test(shape)) return null;
	const docs = textOf(quick.documentation);
	const tags = (quick.tags ?? []) as Array<{ name: string; text?: Part[] }>;
	const returned = tags.find((t) => t.name === "returns" || t.name === "return");
	const type = shape
		.split("\n")[0]
		.replace(/ \(\+\d+ overloads?\)$/, "")
		.match(/\): (.+)$/)?.[1]
		// "The element for this tag name" in TypeScript's words.
		.replace(/\w+TagNameMap\[\w+\]/, "Element")
		.replaceAll(" | ", " or ");
	const found = (await worker.getDefinitionAtPosition(file, offset))?.[0];
	const uri = found && Uri.parse(found.fileName);
	const path = uri?.path.split("/").slice(2).join("/");
	const source =
		uri &&
		(editor.getModel(uri)?.getValue() ??
			javascriptDefaults.getExtraLibs()[found.fileName]?.content);
	let definition: FunctionInfo["definition"];
	if (found && path && source) {
		const before = source.slice(0, found.textSpan.start).split("\n");
		const line = before.length;
		const column = (before.at(-1)?.length ?? 0) + 1;
		definition = {
			path,
			at: new Range(line, column, line, column + found.textSpan.length),
			start: source
				.split("\n")
				.slice(line - 1, line + 5)
				.join("\n"),
		};
	}
	return {
		name: word.word,
		at: new Range(position.lineNumber, word.startColumn, position.lineNumber, word.endColumn),
		description: docs.replace(MDN, "").trim(),
		params: tags
			.filter((t) => t.name === "param")
			.map((t) => ({
				name: t.text?.find((p) => p.kind === "parameterName")?.text ?? "",
				text: textOf(t.text?.filter((p) => p.kind !== "parameterName")).trim(),
			}))
			.filter((p) => p.text),
		returns: textOf(returned?.text) || (type && type !== "void" ? type : ""),
		mdn: docs.match(MDN)?.[1],
		definition,
	};
}

/** Cmd (or Ctrl) and a click on a name, in place of going straight to its definition. */
export function onNameClick(
	view: editor.IStandaloneCodeEditor,
	heard: (at: IPosition, follow: () => void) => void,
): IDisposable {
	// PROTOTYPE: patches Monaco's own contribution, which keeps the underline under the pointer.
	const link = view.getContribution("editor.contrib.gotodefinitionatposition") as unknown as {
		gotoDefinition: (at: IPosition, side: boolean) => Promise<void>;
	};
	const follow = link.gotoDefinition.bind(link);
	link.gotoDefinition = async (at, side) => heard(at, () => void follow(at, side));
	return {
		dispose: () => {
			link.gotoDefinition = follow;
		},
	};
}

export { editor, type IRange };
