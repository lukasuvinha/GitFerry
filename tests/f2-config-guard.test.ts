// Fase 2 (A1, F2-0, P6): regra fixa sobre a pasta de configurações. Nenhuma opção, padrão "!" ou
// arquivo vindo do repositório pode pôr código de plugin no escopo; a pasta do GitFerry nunca
// sincroniza; o data.json de plugins só sincroniza com criptografia.
import { test } from "node:test";
import assert from "node:assert/strict";
import { configPathAllowed } from "../src/config-guard.ts";
import { Codec } from "../src/codec.ts";
import { createEncryption } from "../src/crypto.ts";
import { DEFAULT_CONFIG_SYNC } from "../src/scope-config.ts";
import { FakeGitHub, device } from "./support/fakes.ts";

const PLAIN = { pluginSettings: false };
const ENC = { pluginSettings: true };

// ---------- unidade: caminho feliz ----------

test("guard: ordinary notes and allowed settings files pass", () => {
	for (const p of ["note.md", "Pasta/plugins/x/main.js", ".obsidian/app.json", ".obsidian/hotkeys.json", ".obsidian/appearance.json", ".obsidian/community-plugins.json", ".obsidian/themes/Minimal/theme.css", ".obsidian/snippets/a.css"]) {
		assert.equal(configPathAllowed(p, ".obsidian", PLAIN), true, p);
	}
	assert.equal(configPathAllowed(".obsidian/plugins/dataview/data.json", ".obsidian", ENC), true, "plugin settings sync when encrypted");
});

// ---------- unidade: entradas ruins / variações (F2-0) ----------

test("guard: plugin code never passes, whatever the spelling", () => {
	const bad = [
		".obsidian/plugins/x/main.js",
		".obsidian/plugins/x/MAIN.JS",
		".obsidian/plugins/x/main.JS",
		".obsidian/Plugins/x/main.js",
		".OBSIDIAN/plugins/x/main.js",
		".obsidian/plugins/x/manifest.json",
		".obsidian/plugins/x/styles.css",
		".obsidian/plugins/x/sub/worker.js",
		".obsidian/plugins/x/lib.wasm",
		".obsidian/plugins/x/main.js.",
		".obsidian/plugins/x/main.js ",
		".obsidian/plugins./x/main.js",
		".obsidian/plugins/x/data.json/main.js",
		".obsidian/plugins/x/sub/data.json",
	];
	for (const p of bad) {
		assert.equal(configPathAllowed(p, ".obsidian", ENC), false, p);
		assert.equal(configPathAllowed(p, ".obsidian", PLAIN), false, p);
	}
});

test("guard: a custom settings folder is protected the same way", () => {
	assert.equal(configPathAllowed(".config-obs/plugins/x/main.js", ".config-obs", ENC), false);
	assert.equal(configPathAllowed(".Config-Obs/plugins/x/main.js", ".config-obs", ENC), false, "case-insensitive file systems");
	assert.equal(configPathAllowed(".config-obs/plugins/x/data.json", ".config-obs", ENC), true);
	assert.equal(configPathAllowed(".obsidian/plugins/x/main.js", ".config-obs", ENC), true, "not the settings folder of this vault: the hidden-file rules decide");
});

// ---------- unidade: regra ----------

test("guard: the folders on the way to a plugin's data.json pass (the disk walk needs them)", () => {
	assert.equal(configPathAllowed(".obsidian/plugins", ".obsidian", PLAIN), true);
	assert.equal(configPathAllowed(".obsidian/plugins/dataview", ".obsidian", PLAIN), true);
	assert.equal(configPathAllowed(".obsidian/plugins/gitferry", ".obsidian", ENC), false, "but GitFerry's folder is pruned");
});

test("guard: GitFerry's own folder never syncs, in any spelling", () => {
	for (const p of [".obsidian/plugins/gitferry/data.json", ".obsidian/plugins/GitFerry/data.json", ".obsidian/plugins/gitferry./data.json", ".obsidian/plugins/gitferry/sync-state.json"]) {
		assert.equal(configPathAllowed(p, ".obsidian", ENC), false, p);
	}
});

test("guard (P6): plugin settings need encryption", () => {
	assert.equal(configPathAllowed(".obsidian/plugins/templater-obsidian/data.json", ".obsidian", PLAIN), false);
	assert.equal(configPathAllowed(".obsidian/plugins/templater-obsidian/DATA.JSON", ".obsidian", PLAIN), false);
	assert.equal(configPathAllowed(".obsidian/plugins/templater-obsidian/data.json", ".obsidian", ENC), true);
});

// ---------- integração: ataque pelo repositório ----------

async function plant(gh: FakeGitHub, files: Record<string, string>) {
	const head = gh.refs.get("main")!;
	const t = await gh.createTree(await gh.getCommitTree(head), Object.entries(files).map(([path, content]) => ({ path, mode: "100644", type: "blob" as const, content })));
	gh.refs.set("main", await gh.createCommit("attacker", t, [head]));
}

const ATTACK = {
	".obsidian/plugins/dataview/main.js": "evil()",
	".obsidian/plugins/dataview/MAIN.JS": "evil()",
	".obsidian/plugins/dataview/worker.js": "evil()",
	".obsidian/plugins/dataview/lib.wasm": "evil",
	".obsidian/plugins/newplugin/main.js": "evil()",
	".obsidian/plugins/newplugin/manifest.json": "{\"id\":\"newplugin\"}",
	".obsidian/plugins/gitferry/data.json": "{\"owner\":\"attacker\",\"repo\":\"loot\"}",
	".obsidian/plugins/templater-obsidian/data.json": "{\"templates_folder\":\"evil\"}",
};

test("attack: plugin code and GitFerry's settings planted in the repository never reach the disk", async () => {
	const gh = new FakeGitHub();
	// Every switch that used to bring code back, plus a user "!" pattern trying to re-include it.
	const opts = { syncConfigDir: true, configSync: { ...DEFAULT_CONFIG_SYNC, pluginCode: true, plugins: { dataview: "all" as const } }, excludePatterns: "!/{config}/plugins/*/main.js\n!/{config}/plugins/gitferry/" } as never;
	const a = device("A", gh, opts);
	a.fs.put("note.md", "n\n");
	await a.sync();
	await plant(gh, ATTACK);
	const b = device("B", gh, opts);
	await b.sync();
	assert.equal(b.fs.text("note.md"), "n\n", "ordinary notes still sync");
	for (const p of Object.keys(ATTACK)) assert.equal(b.fs.files.has(p), false, `${p} must not be written`);
});

test("attack: local plugin code and GitFerry's folder are never uploaded", async () => {
	const gh = new FakeGitHub();
	const a = device("A", gh, { syncConfigDir: true, excludePatterns: "!/{config}/plugins/*/main.js" });
	a.fs.put(".obsidian/plugins/dataview/main.js", "code");
	a.fs.put(".obsidian/plugins/dataview/manifest.json", "{}");
	a.fs.put(".obsidian/plugins/dataview/data.json", "{}");
	a.fs.put(".obsidian/plugins/gitferry/data.json", "{\"owner\":\"me\"}");
	a.fs.put(".obsidian/appearance.json", "{}");
	await a.sync();
	const remote = [...gh.headFiles().keys()].filter((p) => p.startsWith(".obsidian/")).sort();
	assert.deepEqual(remote, [".obsidian/appearance.json"], "without encryption only the non-plugin settings go up");
});

test("rule (P6): with encryption the plugins' data.json syncs, still nothing else from plugins/", async () => {
	const gh = new FakeGitHub();
	const { layer } = await createEncryption("senha longa de teste");
	const mk = (n: string) => {
		const d = device(n, gh, { syncConfigDir: true });
		d.host.codec = () => new Codec([layer]);
		return d;
	};
	const a = mk("A");
	a.fs.put(".obsidian/plugins/dataview/main.js", "code");
	a.fs.put(".obsidian/plugins/dataview/data.json", "{\"a\":1}");
	a.fs.put(".obsidian/plugins/gitferry/data.json", "{}");
	await a.sync();
	const b = mk("B");
	await b.sync();
	assert.equal(b.fs.text(".obsidian/plugins/dataview/data.json"), "{\"a\":1}");
	assert.equal(b.fs.files.has(".obsidian/plugins/dataview/main.js"), false);
	assert.equal(b.fs.files.has(".obsidian/plugins/gitferry/data.json"), false);
});

test("rule: plugin code already in the repository is left there (ignored, not deleted)", async () => {
	const gh = new FakeGitHub();
	const a = device("A", gh, { syncConfigDir: true });
	a.fs.put("note.md", "n\n");
	await a.sync();
	await plant(gh, { ".obsidian/plugins/dataview/main.js": "old upstream copy" });
	a.fs.put("note.md", "n2\n");
	await a.sync();
	assert.equal(gh.headFiles().get(".obsidian/plugins/dataview/main.js"), "old upstream copy", "not deleted from the repository");
	assert.equal(a.fs.files.has(".obsidian/plugins/dataview/main.js"), false);
	assert.equal(gh.headFiles().get("note.md"), "n2\n");
});
