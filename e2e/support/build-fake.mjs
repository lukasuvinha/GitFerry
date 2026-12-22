// Empacota o FakeGitHub da suíte (tests/support/fakes.ts) num script que o teste injeta dentro do
// Obsidian. O módulo "obsidian" vira o objeto que o próprio Obsidian dá ao teste (globalThis.__obsidian).
import { build } from "esbuild";
await build({
	stdin: { contents: 'import { FakeGitHub } from "./tests/support/fakes.ts"; globalThis.__GitFerryFake = FakeGitHub;', resolveDir: process.cwd(), loader: "ts" },
	bundle: true,
	format: "iife",
	platform: "browser",
	target: "es2020",
	outfile: "e2e/.build/fake-github.js",
	logLevel: "warning",
	plugins: [{
		name: "obsidian-global",
		setup(b) {
			b.onResolve({ filter: /^obsidian$/ }, () => ({ path: "obsidian", namespace: "obsidian-global" }));
			b.onLoad({ filter: /.*/, namespace: "obsidian-global" }, () => ({ contents: "module.exports = globalThis.__obsidian;", loader: "js" }));
		},
	}],
});
