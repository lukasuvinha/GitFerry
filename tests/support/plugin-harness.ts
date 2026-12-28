// Monta o plugin de verdade (src/main.ts) com um Obsidian falso, para testar os fluxos que juntam
// main.ts, SharedFolderHost, o motor e o cliente github.ts. Os testes com FakeGitHub não passam pelo
// main.ts, então uma trava esquecida ali não aparecia em nenhum teste de comportamento.
//
// O módulo "obsidian" da suíte não tem as classes de tela que o main.ts herda. Aqui o esbuild (já usado
// no build) empacota o main.ts em memória e o "obsidian" vira o objeto abaixo. Nada vai para a rede:
// toda requisição cai em `requests` e recebe a resposta de `answer`.
import { build } from "esbuild";
import { createRequire } from "node:module";
import { arrayBufferToBase64, MarkdownView, normalizePath, TAbstractFile, TextFileView, TFile, TFolder } from "obsidian";
import { VaultIO } from "../../src/io.ts";
import { SyncEngine } from "../../src/sync.ts";
import { DEFAULT_SETTINGS, emptyState } from "../../src/types.ts";
import type { VaultSyncSettings } from "../../src/types.ts";
import { FakeFS } from "./fakes.ts";

/** Elemento de tela que aceita qualquer chamada e devolve a si mesmo. */
const anything: any = new Proxy(function () {}, {
	get: (_t, k) => {
		if (k === "then") return undefined; // senão um await nele nunca terminaria
		if (k === Symbol.toPrimitive) return () => "";
		if (k === Symbol.iterator) return () => [][Symbol.iterator]();
		return anything;
	},
	apply: () => anything,
	construct: () => anything,
	set: () => true,
});

export interface Req {
	method: string;
	url: string;
}

const requests: Req[] = [];
let answer: (r: Req) => { status: number; json: unknown; bytes?: Uint8Array } = () => ({ status: 404, json: { message: "Not Found" } });

class Base {
	app: unknown;
	constructor(app?: unknown) {
		this.app = app;
	}
}
class Modal extends Base {
	contentEl = anything;
	titleEl = anything;
	modalEl = anything;
	containerEl = anything;
	scope = anything;
	open() {
		void (this as unknown as { onOpen?: () => unknown }).onOpen?.();
	}
	close() {
		(this as unknown as { onClose?: () => void }).onClose?.();
	}
	setTitle() {
		return this;
	}
}
class Plugin extends Base {
	manifest: unknown;
	/** Quantas limpezas o plugin registrou com registerInterval (o Obsidian guarda todas até descarregar). */
	intervals = 0;
	constructor(app: unknown, manifest: unknown) {
		super(app);
		this.manifest = manifest;
	}
	registerInterval(id: number) {
		this.intervals++;
		return id;
	}
	async saveData() {}
	async loadData() {
		return null;
	}
}

/** Com `on`, todo botão que uma tela criar é clicado: a pessoa confirma o que o plugin perguntar. */
const confirming = { on: false };
class Setting extends Base {
	settingEl = anything;
	controlEl = anything;
	nameEl = anything;
	setName() {
		return this;
	}
	setDesc() {
		return this;
	}
	setClass() {
		return this;
	}
	addButton(cb: (b: unknown) => unknown) {
		let cta = false;
		let click: (() => unknown) | null = null;
		const b: any = new Proxy({}, {
			get: (_t, k) => {
				if (k === "buttonEl") return anything;
				return (v: unknown) => {
					if (k === "setCta" || k === "setWarning" || k === "setDestructive") cta = true;
					if (k === "onClick") click = v as () => unknown;
					return b;
				};
			},
		});
		cb(b);
		if (confirming.on && cta) setTimeout(() => void click?.(), 0);
		return this;
	}
}

const obsidian: Record<string, unknown> = {
	TAbstractFile, TFile, TFolder, MarkdownView, TextFileView, normalizePath, arrayBufferToBase64, Modal, Plugin, Setting,
	Platform: { isMobile: false, isLinux: true, isDesktop: true },
	apiVersion: "1.16.0",
	requireApiVersion: () => true,
	getLanguage: () => "en",
	getIcon: () => null,
	setIcon: () => {},
	setTooltip: () => {},
	debounce: () => Object.assign(() => {}, { cancel: () => {} }),
	editorInfoField: anything,
	requestUrl: async (r: { url: string; method?: string }) => {
		const req = { method: r.method ?? "GET", url: r.url };
		requests.push(req);
		const a = answer(req);
		return { status: a.status, headers: {}, json: a.json, text: JSON.stringify(a.json), arrayBuffer: a.bytes ? new Uint8Array(a.bytes).buffer : new ArrayBuffer(0) };
	},
};
for (const n of ["AbstractInputSuggest", "App", "ButtonComponent", "Component", "FuzzySuggestModal", "ItemView", "Menu", "PluginSettingTab", "TextComponent", "WorkspaceLeaf"]) {
	obsidian[n] = class extends Base {};
}

/** Quem quer ver os avisos que o plugin mostra. */
let noticed: (text: string) => void = () => {};
obsidian.Notice = class {
	constructor(text: unknown) {
		if (typeof text === "string") noticed(text);
	}
	hide() {}
	setMessage() {
		return this;
	}
};

let bundled: Promise<new (app: unknown, manifest: unknown) => any> | null = null;
async function pluginClass() {
	bundled ??= (async () => {
		const out = await build({
			entryPoints: ["src/main.ts"],
			bundle: true,
			write: false,
			format: "cjs",
			target: "es2022",
			external: ["obsidian", "electron", "@codemirror/*", "@lezer/*"],
			logLevel: "silent",
		});
		const real = createRequire(import.meta.url);
		const module = { exports: {} as { default?: unknown } };
		const run = new Function("require", "module", "exports", out.outputFiles[0].text) as (r: unknown, m: unknown, e: unknown) => void;
		run((id: string) => (id === "obsidian" ? obsidian : real(id)), module, module.exports);
		return module.exports.default as new (app: unknown, manifest: unknown) => any;
	})();
	return bundled;
}

/** Um plugin carregado, com token e destino ainda NÃO confirmados neste aparelho. */
export async function makePlugin(over: Partial<VaultSyncSettings> = {}) {
	const Cls = await pluginClass();
	const fs = new FakeFS();
	const local = new Map<string, unknown>();
	const app = {
		...fs.app(),
		loadLocalStorage: (k: string) => local.get(k) ?? null,
		saveLocalStorage: (k: string, v: unknown) => void (v === null ? local.delete(k) : local.set(k, v)),
		workspace: anything,
		metadataCache: anything,
	};
	const plugin = new Cls(app, { id: "gitferry", version: "0.0.0", dir: ".obsidian/plugins/gitferry" });
	plugin.settings = { ...DEFAULT_SETTINGS, owner: "me", repo: "vault", ...over };
	plugin.state = emptyState();
	plugin.io = new VaultIO(plugin.app);
	plugin.engine = new SyncEngine(plugin);
	plugin.setToken("ghp_" + "x".repeat(36));
	requests.length = 0;
	confirming.on = false;
	noticed = () => {};
	answer = () => ({ status: 404, json: { message: "Not Found" } });
	return {
		plugin,
		fs,
		requests,
		setAnswer: (f: typeof answer) => void (answer = f),
		onNotice: (f: (text: string) => void) => void (noticed = f),
		confirmEverything: () => void (confirming.on = true),
		/** Espera as promessas soltas das telas (elas carregam ao abrir, sem devolver a promessa). */
		settle: async () => {
			for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
		},
	};
}
