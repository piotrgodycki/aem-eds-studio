import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

// monaco-editor carries its own copy of DOMPurify, so an update in node_modules never reaches the
// app. This takes the installed package instead, and fails the build when monaco moves its copy.
function installedDompurify(): Plugin {
	let replaced = false;
	return {
		name: "installed-dompurify",
		apply: "build",
		enforce: "pre",
		resolveId(source, importer) {
			if (!source.endsWith("/dompurify/dompurify.js")) return null;
			replaced = true;
			return this.resolve("dompurify", importer, { skipSelf: true });
		},
		generateBundle() {
			if (!replaced) this.error("monaco-editor's copy of DOMPurify was not found, so it was not replaced");
		},
	};
}

// The UI is built into dist/web and served by the studio server. In development
// (`npm run dev:web`), API calls go to the server started with `npm run dev:server`.
export default defineConfig({
	root: "src/web",
	plugins: [react(), installedDompurify()],
	build: { outDir: "../../dist/web", emptyOutDir: true },
	server: { proxy: { "^/(api|open)/": "http://127.0.0.1:4600" } },
});
