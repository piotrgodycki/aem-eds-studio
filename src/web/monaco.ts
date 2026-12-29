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
import { type FunctionDocs, functionDocs, isUntyped } from "./functionInfo.js";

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

export interface FunctionInfo extends FunctionDocs {
	name: string;
	/** Its name in the code, where the card goes. */
	at: IRange;
	/** Where the project has it. None for a function of the browser. */
	definition?: { path: string; at: IRange; start: string };
}

/** Where a method called on something without a type most likely comes from, in this order. */
const HOLDERS = ["HTMLElement.prototype", "document", "[]", "''", "Promise.prototype"];

/** What the browser's own docs say about a method, found by its name alone. */
async function builtIn(name: string): Promise<FunctionDocs | null> {
	const uri = Uri.parse("file:///studio-built-in.js");
	const probe = editor.getModel(uri) ?? editor.createModel("", "javascript", uri);
	probe.setValue(HOLDERS.map((holder) => `(${holder}).${name};`).join("\n"));
	const worker = await (await getJavaScriptWorker())(uri);
	for (const [i, holder] of HOLDERS.entries()) {
		const at = probe.getOffsetAt({ lineNumber: i + 1, column: holder.length + 4 });
		const docs = functionDocs(await worker.getQuickInfoAtPosition(uri.toString(), at));
		if (docs) return docs;
	}
	return null;
}

/** The function named at a place in the code, or null when it isn't one. */
export async function functionAt(
	projectId: string,
	model: editor.ITextModel,
	position: IPosition,
): Promise<FunctionInfo | null> {
	const word = model.getWordAtPosition(position);
	if (!word || model.getLanguageId() !== "javascript") return null;
	const file = model.uri.toString();
	const offset = model.getOffsetAt(position);
	const worker = await (await getJavaScriptWorker())(model.uri);
	const quick = await worker.getQuickInfoAtPosition(file, offset);
	const line = model.getLineContent(position.lineNumber);
	const isMethodCall = line[word.startColumn - 2] === "." && line[word.endColumn - 1] === "(";
	const docs = isUntyped(quick) && isMethodCall ? await builtIn(word.word) : functionDocs(quick);
	if (!docs) return null;
	const [found] = (await worker.getDefinitionAtPosition(file, offset)) ?? [];
	return {
		...docs,
		name: word.word,
		at: new Range(position.lineNumber, word.startColumn, position.lineNumber, word.endColumn),
		definition: found && definitionIn(projectId, found),
	};
}

interface Span {
	start: number;
	length: number;
}

/** How many lines of a function without a description are shown. */
const START_LINES = 6;

function definitionIn(
	projectId: string,
	found: { fileName: string; textSpan: Span; contextSpan?: Span },
): FunctionInfo["definition"] {
	const { fileName, textSpan: name, contextSpan: whole = name } = found;
	const uri = Uri.parse(fileName);
	const path = pathOf(projectId, uri);
	const source =
		editor.getModel(uri)?.getValue() ?? javascriptDefaults.getExtraLibs()[fileName]?.content;
	if (!path || source === undefined) return undefined;
	const before = source.slice(0, name.start).split("\n");
	const line = before.length;
	const column = (before.at(-1)?.length ?? 0) + 1;
	const code = source.slice(name.start - column + 1, whole.start + whole.length);
	return {
		path,
		at: new Range(line, column, line, column + name.length),
		start: code.split("\n").slice(0, START_LINES).join("\n"),
	};
}

/** Monaco's own part that follows a clicked name. It has no public type. */
interface NameLink {
	gotoDefinition(at: IPosition, toSide: boolean): Promise<void>;
}

/**
 * Hear Cmd (or Ctrl) and a click on a name, in place of going straight to its
 * definition. Monaco has no event for it, and its own part is worth keeping: it
 * underlines the name under the pointer.
 */
export function onNameClick(
	view: editor.IStandaloneCodeEditor,
	heard: (at: IPosition, follow: () => void) => void,
): IDisposable {
	const link = view.getContribution(
		"editor.contrib.gotodefinitionatposition",
	) as unknown as NameLink | null;
	if (!link) return { dispose() {} };
	const follow = link.gotoDefinition.bind(link);
	link.gotoDefinition = async (at, toSide) => heard(at, () => void follow(at, toSide));
	return {
		dispose() {
			link.gotoDefinition = follow;
		},
	};
}

export { editor, type IRange };
