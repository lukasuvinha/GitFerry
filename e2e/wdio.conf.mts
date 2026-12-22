// Testes com um Obsidian de verdade (fase B, plano 046). Rodam no container (e2e/run.sh), fora do CI
// público. Sem token: o GitHub é de mentira, em memória, injetado dentro do Obsidian pelo teste.
import * as path from "node:path";

const results = process.env.E2E_RESULTS ?? path.resolve("e2e/results");
const cacheDir = process.env.OBSIDIAN_CACHE ?? path.resolve("e2e/.obsidian-cache");
// Versões: a mínima do manifest ("earliest") e a mais nova. E2E_VERSIONS="latest" roda só a nova.
const versions = (process.env.E2E_VERSIONS ?? "earliest latest").split(/\s+/).filter(Boolean);

export const config: WebdriverIO.Config = {
	runner: "local",
	framework: "mocha",
	specs: ["./specs/**/*.e2e.ts"],
	// Um Obsidian por vez: a medição de memória fica limpa e o servidor tem 7 GB para tudo.
	maxInstances: 1,
	capabilities: versions.map((v) => ({
		browserName: "obsidian",
		"wdio:obsidianOptions": {
			appVersion: v,
			installerVersion: "earliest",
			plugins: [process.env.E2E_PLUGIN_DIR ?? path.resolve(".")],
			vault: path.resolve("e2e/vault"),
		},
	})),
	services: ["obsidian"],
	reporters: ["obsidian"],
	cacheDir,
	outputDir: results,
	mochaOpts: { ui: "bdd", timeout: 5 * 60 * 1000 },
	logLevel: "warn",
	waitforTimeout: 10_000,
	injectGlobals: false,
};
