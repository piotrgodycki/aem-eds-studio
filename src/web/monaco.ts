import {
	editor,
	type IDisposable,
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

export { editor, type IRange };
