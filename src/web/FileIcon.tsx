import type { ReactNode } from "react";

interface FileKind {
	/** The colour's name in styles.css: .file-icon.<colour>. */
	colour: string;
	mark: ReactNode;
}

const letters = (text: string) => (
	<text x="12" y="17" textAnchor="middle">
		{text}
	</text>
);
const lines = (d: string) => <path d={d} />;

const SHEET = lines("M6 3h8l4 4v14H6zM14 3v4h4");
const PICTURE = lines("M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01");
const BRACES = lines(
	"M9 4c-3 0-3 1.5-3 4s-.5 4-2.5 4c2 0 2.5 1.5 2.5 4s0 4 3 4M15 4c3 0 3 1.5 3 4s.5 4 2.5 4c-2 0-2.5 1.5-2.5 4s0 4-3 4",
);

const JS: FileKind = { colour: "yellow", mark: letters("JS") };
const TS: FileKind = { colour: "blue", mark: letters("TS") };
const CSS: FileKind = { colour: "blue", mark: lines("M10 4L8 20M16 4l-2 16M5 9h15M4 15h15") };
const HTML: FileKind = { colour: "orange", mark: lines("M8 7l-5 5 5 5M16 7l5 5-5 5") };
const JSON_FILE: FileKind = { colour: "yellow", mark: BRACES };
const MARKDOWN: FileKind = {
	colour: "blue",
	mark: lines("M3 17V7l4.5 5L12 7v10M18 7v10M15 14l3 3 3-3"),
};
const YAML: FileKind = {
	colour: "purple",
	mark: lines("M4 6h4M11 6h9M7 12h4M14 12h6M7 18h4M14 18h6"),
};
const SHELL: FileKind = { colour: "green", mark: lines("M4 7l5 5-5 5M12 18h8") };
const IMAGE: FileKind = { colour: "green", mark: PICTURE };
const FONT: FileKind = { colour: "red", mark: lines("M5 20l7-16 7 16M8 14h8") };
const GIT: FileKind = {
	colour: "orange",
	mark: lines(
		"M7 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM7 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM7 8v8M17 11c0 3-10 1-10 5",
	),
};
const OTHER: FileKind = { colour: "grey", mark: SHEET };

const KINDS: Record<string, FileKind> = {
	js: JS,
	mjs: JS,
	cjs: JS,
	jsx: JS,
	ts: TS,
	tsx: TS,
	css: CSS,
	scss: CSS,
	less: CSS,
	html: HTML,
	htm: HTML,
	xml: HTML,
	json: JSON_FILE,
	md: MARKDOWN,
	yaml: YAML,
	yml: YAML,
	sh: SHELL,
	svg: IMAGE,
	png: IMAGE,
	jpg: IMAGE,
	jpeg: IMAGE,
	gif: IMAGE,
	webp: IMAGE,
	avif: IMAGE,
	ico: IMAGE,
	woff: FONT,
	woff2: FONT,
	ttf: FONT,
	otf: FONT,
	gitignore: GIT,
	gitattributes: GIT,
};

/** What kind of file it is, by its extension, as a small coloured mark before its name. */
export function FileIcon(props: { path: string }) {
	const extension = props.path.split(".").at(-1)?.toLowerCase() ?? "";
	const kind = KINDS[extension] ?? OTHER;
	return (
		<svg className={`file-icon ${kind.colour}`} viewBox="0 0 24 24" aria-hidden="true">
			{kind.mark}
		</svg>
	);
}
