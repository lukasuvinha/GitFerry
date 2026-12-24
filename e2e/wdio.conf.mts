// Testes com um Obsidian de verdade (fase B, plano 046). Rodam no container (e2e/run.sh), fora do CI
// público. Sem token: o GitHub é de mentira, em memória, injetado dentro do Obsidian pelo teste.
import * as path from "node:path";

const results = process.env.E2E_RESULTS ?? path.resolve("e2e/results");
const cacheDir = process.env.OBSIDIAN_CACHE ?? path.resolve("e2e/.obsidian-cache");
// Versões: a mínima do manifest ("earliest") e a mais nova. E2E_VERSIONS="latest" roda só a nova.
const versions = (process.env.E2E_VERSIONS ?? "earliest latest").split(/\s+/).filter(Boolean);
const mobile = process.env.E2E_MOBILE !== "0";
const MOBILE_SPECS = "./specs/**/*.mobile.e2e.ts";
// PC numa tela estreita (360 px, interface de computador): os botões das janelas não podem sair da tela.
// O WebDriver do Electron não muda o tamanho da janela, então a largura vem da emulação de tela do Chrome.
const NARROW_SPECS = "./specs/**/*.narrow.e2e.ts";

export const config: WebdriverIO.Config = {
	runner: "local",
	framework: "mocha",
	specs: ["./specs/**/*.e2e.ts"],
	// Um Obsidian por vez: a medição de memória fica limpa e o servidor tem 7 GB para tudo.
	maxInstances: 1,
	capabilities: [
		...versions.map((v) => ({
			browserName: "obsidian",
			// Os testes de celular (*.mobile.e2e.ts) rodam só na configuração de celular abaixo.
			"wdio:exclude": [MOBILE_SPECS, NARROW_SPECS],
			"wdio:obsidianOptions": {
				appVersion: v,
				installerVersion: "earliest",
				plugins: [process.env.E2E_PLUGIN_DIR ?? path.resolve(".")],
				vault: path.resolve("e2e/vault"),
			},
		})),
		// Celular emulado: o Obsidian em modo celular (app.emulateMobile) numa tela de 412x915 com toque, o tamanho
		// lógico de um Galaxy S. Não é o app de Android de verdade (lá é Capacitor, não Electron), mas a interface
		// de celular, as larguras e o toque são os mesmos. E2E_MOBILE=0 desliga.
		{
			browserName: "obsidian",
			"wdio:specs": [NARROW_SPECS],
			"wdio:obsidianOptions": {
				appVersion: "latest",
				installerVersion: "earliest",
				plugins: [process.env.E2E_PLUGIN_DIR ?? path.resolve(".")],
				vault: path.resolve("e2e/vault"),
			},
			"goog:chromeOptions": { mobileEmulation: { deviceMetrics: { width: 360, height: 800, pixelRatio: 1, touch: false } } },
		},
		...(mobile
			? [
					{
						browserName: "obsidian",
						"wdio:specs": [MOBILE_SPECS],
						"wdio:obsidianOptions": {
							appVersion: "latest",
							installerVersion: "earliest",
							emulateMobile: true,
							plugins: [process.env.E2E_PLUGIN_DIR ?? path.resolve(".")],
							vault: path.resolve("e2e/vault"),
						},
						"goog:chromeOptions": { mobileEmulation: { deviceMetrics: { width: 412, height: 915, pixelRatio: 2.625, touch: true } } },
					},
				]
			: []),
	],
	services: ["obsidian"],
	reporters: ["obsidian"],
	cacheDir,
	outputDir: results,
	mochaOpts: { ui: "bdd", timeout: 5 * 60 * 1000 },
	logLevel: "warn",
	waitforTimeout: 10_000,
	injectGlobals: false,
};
