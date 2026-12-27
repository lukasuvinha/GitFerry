// Revisão visual do painel de status (pedido do Lukas, com captura da Central no Android):
// 1. o botão "↻" ao lado de Revisar só atualiza o painel, mas parecia "sincronizar": vira um ícone de
//    "recarregar lista", com nome acessível e dica;
// 2. botões alinhados (grade de colunas iguais, mesma altura), no celular e no PC;
// 3. dispositivos: Esconder, Juntar com… e Separar vão para um menu "⋯" discreto. Nada some: só muda
//    de lugar (deviceMenu tem exatamente as ações que a linha mostrava antes).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { deviceMenu, type DeviceRow } from "../src/devices.ts";
import { ICONS, pickIcon } from "../src/panel-ui.ts";

const row = (over: Partial<DeviceRow> = {}): DeviceRow => ({ name: "Tablet", ts: 1, version: "0.1.1", aka: [], thisDevice: false, hidden: null, ...over });
const names = ["PC", "Tablet", "Phone"];
const src = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

// ---- menu dos dispositivos (lógica pura) ----
test("devices menu: an active device offers Hide and Join with each other device", () => {
	assert.deepEqual(deviceMenu(row(), names), [{ kind: "hide" }, { kind: "merge", target: "PC" }, { kind: "merge", target: "Phone" }]);
});
test("devices menu: a device hidden by hand offers Show again instead of Hide", () => {
	assert.deepEqual(deviceMenu(row({ hidden: "manual" }), names)[0], { kind: "show" });
	assert.ok(!deviceMenu(row({ hidden: "manual" }), names).some((i) => i.kind === "hide"));
});
test("devices menu: a device hidden for inactivity offers neither Hide nor Show (as before), only Join", () => {
	const items = deviceMenu(row({ hidden: "stale" }), names);
	assert.ok(items.every((i) => i.kind === "merge"));
});
test("devices menu: this device never offers Hide or Join, but can Separate its old names", () => {
	assert.deepEqual(deviceMenu(row({ name: "PC", thisDevice: true, aka: ["Old PC"] }), names), [{ kind: "unmerge", target: "Old PC" }]);
	assert.deepEqual(deviceMenu(row({ name: "PC", thisDevice: true }), names), []);
});
test("devices menu: one Separate per old name, after the other actions", () => {
	const items = deviceMenu(row({ aka: ["Tab A", "Tab B"] }), names);
	assert.deepEqual(items.slice(-2), [{ kind: "unmerge", target: "Tab A" }, { kind: "unmerge", target: "Tab B" }]);
});
test("devices menu bad input: duplicated, empty or self names never become Join targets", () => {
	const items = deviceMenu(row(), ["Tablet", "", "PC", "PC", "Tablet"]);
	assert.deepEqual(items.filter((i) => i.kind === "merge"), [{ kind: "merge", target: "PC" }]);
});
test("devices menu: an empty menu means no ⋯ button (nothing to offer)", () => {
	assert.deepEqual(deviceMenu(row({ thisDevice: true }), ["Tablet"]), []);
});

// ---- ícone de atualizar ----
test("refresh icon: never one of the sync icons, so it can't be read as 'sync'", () => {
	for (const id of ICONS.refresh) assert.ok(!(ICONS.sync as readonly string[]).includes(id), id);
	assert.equal(pickIcon(ICONS.refresh, () => false), ICONS.refresh[ICONS.refresh.length - 1], "falls back to the oldest icon");
});
test("refresh button: icon-only, with an accessible name and a tooltip; the ↻ text is gone", () => {
	const h = src("src/health.ts");
	assert.doesNotMatch(h, /"↻"/);
	assert.match(h, /refreshButton/);
	assert.match(h, /setTooltip\(/);
	assert.match(h, /"aria-label": t\("h\.refresh"\)/);
});
test("refresh label says it only reloads the panel, in every language", () => {
	for (const lang of ["en", "pt", "es", "de", "fr", "ja", "ko", "zh"]) {
		const l = src(`src/locales/${lang}.ts`);
		assert.match(l, /"h\.refreshTip": "[^"]{10,}"/, lang);
	}
	assert.match(src("src/locales/en.ts"), /"h\.refreshTip": "[^"]*doesn't sync[^"]*"/);
});

// ---- dispositivos: menu no lugar dos botões ----
test("device rows: one ⋯ options button with an accessible name, opening an Obsidian menu", () => {
	const h = src("src/health.ts");
	const body = h.slice(h.indexOf("private deviceRow("), h.indexOf("private renderPendingFiles("));
	assert.match(body, /new Menu\(\)/);
	assert.match(body, /deviceMenu\(/);
	assert.match(body, /t\("dev\.options", \{ name: row\.name \}\)/);
	assert.doesNotMatch(body, /createEl\("select"/, "no inline select per row anymore");
	assert.match(body, /aria-haspopup/);
});

// ---- alinhamento (CSS) ----
test("button groups are an even grid (equal columns, same height) that wraps cleanly at any width", () => {
	const css = src("styles.css");
	const block = (sel: string) => css.slice(css.indexOf(`${sel} {`), css.indexOf("}", css.indexOf(`${sel} {`)));
	assert.match(block(".vsg-h-actions"), /display: grid/);
	assert.match(block(".vsg-h-actions"), /repeat\(auto-fill, minmax\(min\(100%, /);
	assert.match(block(".vsg-health button:not(.clickable-icon)"), /min-height: var\(--input-height\)/, "Obsidian's button height (48px on mobile: tests/f9-visual-central.test.ts)");
	assert.match(css, /\.vsg-h-filters \{[^}]*grid-template-columns: repeat\(4, 1fr\)/, "history filters: one segmented row");
});
