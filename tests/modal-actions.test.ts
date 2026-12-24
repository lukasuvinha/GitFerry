// Linhas de botões das janelas (pedido do Lukas, 2026-12-24, S25 em tema escuro): o "Exclusão em massa
// detectada" tinha três botões numa linha do Obsidian (Setting) que não quebra e alinha à direita; no
// celular o primeiro botão saía cortado pela esquerda e os outros passavam da borda. Toda linha de uma
// janela com dois ou mais botões passa por actionRow() (action-row.ts), que deixa os botões quebrarem de linha e,
// em tela estreita, os empilha na largura toda (Material 3). Este teste acha essas linhas no código e
// falha se alguma ficar sem actionRow(), inclusive uma janela nova no futuro. A medida na tela de verdade
// está no e2e (e2e/specs/modal-actions*.e2e.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

/** Linhas "new Setting(...)" com 2+ botões, e se cada uma está dentro de actionRow(...). */
export function buttonRows(src: string): { line: number; buttons: number; wrapped: boolean }[] {
	const out: { line: number; buttons: number; wrapped: boolean }[] = [];
	for (const m of src.matchAll(/new Setting\(/g)) {
		const start = m.index ?? 0;
		let i = start + m[0].length;
		let depth = 1;
		for (; i < src.length; i++) {
			const c = src[i];
			if (c === "(" || c === "[" || c === "{") depth++;
			else if (c === ")" || c === "]" || c === "}") depth--;
			else if (c === ";" && depth <= 0) break;
		}
		const stmt = src.slice(start, i);
		let buttons = (stmt.match(/\.addButton\(/g) ?? []).length;
		// "const whole = new Setting(...)" e depois "whole.addButton(...)" em outras linhas.
		const before = src.slice(Math.max(0, start - 60), start);
		const v = /(?:const|let)\s+(\w+)\s*=\s*(?:actionRow\()?$/.exec(before);
		if (v) buttons += (src.match(new RegExp(`\\b${v[1]}\\.addButton\\(`, "g")) ?? []).length;
		const wrapped = /actionRow\($/.test(before);
		if (buttons >= 2) out.push({ line: src.slice(0, start).split("\n").length, buttons, wrapped });
	}
	return out;
}

test("janelas: toda linha com 2+ botões usa actionRow() (botões quebram e empilham no celular)", () => {
	const missing: string[] = [];
	let total = 0;
	for (const f of readdirSync("src").filter((n) => n.endsWith(".ts"))) {
		// A aba de configurações não é janela: tem largura de página e um botão por linha.
		if (f === "settings-tab.ts") continue;
		for (const r of buttonRows(readFileSync(`src/${f}`, "utf8"))) {
			total++;
			if (!r.wrapped) missing.push(`src/${f}:${r.line} (${r.buttons} botões)`);
		}
	}
	assert.ok(total >= 15, `esperava achar pelo menos as 15 linhas conhecidas, achei ${total}`);
	assert.deepEqual(missing, []);
});

test("janelas: o detector acha linhas encadeadas, em variável e já ajustadas", () => {
	const src = [
		"new Setting(el).addButton((b) => b).addButton((b) => b);",
		"const whole = new Setting(el).setName('x');",
		"whole.addButton((b) => b);",
		"whole.addButton((b) => b);",
		"actionRow(new Setting(el)).addButton((b) => b).addButton((b) => b);",
		"new Setting(el).addButton((b) => b);",
	].join("\n");
	assert.deepEqual(buttonRows(src), [
		{ line: 1, buttons: 2, wrapped: false },
		{ line: 2, buttons: 2, wrapped: false },
		{ line: 5, buttons: 2, wrapped: true },
	]);
});

test("janelas: actionRow() marca a linha com a classe do CSS e devolve o mesmo Setting", async () => {
	const { actionRow } = await import("../src/action-row.ts");
	const classes: string[] = [];
	const fake = { settingEl: { addClass: (c: string) => classes.push(c) } };
	assert.equal(actionRow(fake as never), fake);
	assert.deepEqual(classes, ["vsg-actions"]);
	const css = readFileSync("styles.css", "utf8");
	// Quebra de linha sempre; empilhado na largura toda no celular e em janela estreita.
	assert.match(css, /\.vsg-actions \.setting-item-control \{[^}]*flex-wrap: wrap/);
	assert.match(css, /\.is-phone \.vsg-actions[^{]*\{[^}]*flex-direction: column/);
	assert.match(css, /@media \(max-width: 480px\)/);
});
