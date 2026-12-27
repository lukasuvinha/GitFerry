// Lista de dispositivos no padrão de lista do Material 3 (pedido do Lukas, captura da beta.6: o nome
// "Linux Mint - XCSSETCODEGHOST" empurrava o botão ⋮ para baixo):
// linha 1 só o nome (inteiro desde o D8 do relatório 086; antes, até 2 linhas), linha 2 versão + último sync ("0.1.1-beta.4 · há 20 h"), ⋮ fixo à direita.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { deviceLines, type DeviceRow } from "../src/devices.ts";

const row = (over: Partial<DeviceRow> = {}): DeviceRow => ({ name: "Linux", ts: 1, version: "0.1.1-beta.4", aka: [], thisDevice: false, hidden: null, ...over });
// Tradutor falso: devolve a chave e os parâmetros, para o teste ver o que foi pedido sem depender do idioma.
const tr = (k: string, p?: Record<string, string | number>) => (p ? `${k}(${Object.values(p).join(",")})` : k);
const src = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

test("device lines: line 1 is only the name; line 2 joins version and last sync", () => {
	assert.deepEqual(deviceLines(row(), 30, tr, "há 20 h"), { name: "Linux", meta: "0.1.1-beta.4 · há 20 h" });
});
test("device lines: this device is said on line 2, never glued to the name", () => {
	const l = deviceLines(row({ thisDevice: true }), 30, tr, "agora mesmo");
	assert.equal(l.name, "Linux");
	assert.equal(l.meta, "dev.thisDevice · 0.1.1-beta.4 · agora mesmo");
});
test("device lines: joined names and hidden reasons stay on line 2, after the sync time", () => {
	assert.equal(deviceLines(row({ aka: ["PC", "Old"], hidden: "manual" }), 30, tr, "há 2 d").meta, "0.1.1-beta.4 · há 2 d · dev.aka(PC, Old) · dev.hiddenManual");
	assert.equal(deviceLines(row({ hidden: "stale" }), 7, tr, "há 9 d").meta, "0.1.1-beta.4 · há 9 d · dev.hiddenStale(7)");
});
test("device lines bad input: no version (old plugin) shows only the sync time", () => {
	assert.equal(deviceLines(row({ version: null }), 30, tr, "há 1 h").meta, "há 1 h");
});
test("device lines bad input: a very long name is kept whole (the row wraps it, never cuts it)", () => {
	const long = "Linux Mint - XCSSETCODEGHOST-" + "X".repeat(80);
	assert.equal(deviceLines(row({ name: long }), 30, tr, "há 1 h").name, long);
});

test("device row: name and details are separate elements; the ⋮ never wraps below", () => {
	const h = src("src/health.ts");
	const body = h.slice(h.indexOf("private deviceRow("), h.indexOf("private renderPendingFiles("));
	assert.match(body, /deviceLines\(/);
	assert.match(body, /vsg-h-device-name/);
	assert.match(body, /vsg-h-device-meta/);
	const css = src("styles.css");
	// O bug da beta.6: ".vsg-h-row { flex-wrap: wrap }" vinha depois e vencia o nowrap da linha do aparelho.
	assert.match(css, /\.vsg-h-row\.vsg-h-device \{[^}]*flex-wrap: nowrap/);
	assert.match(css, /\.vsg-h-row\.vsg-h-device \{[^}]*align-items: center/);
	assert.match(css, /\.vsg-h-device-info \{[^}]*flex: 1 1 0/);
	assert.match(css, /\.vsg-h-device-name \{[^}]*overflow-wrap: anywhere/);
	assert.match(css, /\.vsg-h-more \{[^}]*flex: none/);
});

test("Review button has no ellipsis, in every language", () => {
	for (const lang of ["en", "pt", "es", "de", "fr", "ja", "ko", "zh"]) {
		const m = /"health\.review": "([^"]*)"/.exec(src(`src/locales/${lang}.ts`));
		assert.ok(m, lang);
		assert.doesNotMatch(m[1], /…|\.\.\./, `${lang}: ${m[1]}`);
	}
	assert.match(src("src/locales/en.ts"), /"health\.review": "Review"/);
	assert.match(src("src/locales/pt.ts"), /"health\.review": "Revisar"/);
});
