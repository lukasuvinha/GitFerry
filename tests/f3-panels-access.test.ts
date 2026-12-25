// Beta.4, pedido do Lukas (22/12): "Não é para tirar da onde já está, é só para adicionar onde eu
// esperava que estivesse." Todos os caminhos até a Central continuam existindo, e as correções
// aprovadas da auditoria do 039: AUD-19 (aba duplicada) e AUD-20 (estado só pela cor).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SerialQueue, extraTabs, ribbonLook } from "../src/panel-ui.ts";
import { STATE_LOOK, type CentralState } from "../src/central-model.ts";

const src = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
const main = src("main.ts");

// ---------- todos os caminhos até a Central ----------

test("access: every way to open the Central still exists (only additions, nothing removed)", () => {
	// Faixa (aparece com a nota aberta, ao puxar a barra ou abrir a lateral no celular).
	assert.match(main, /addRibbonIcon\(this\.icon\("status"\), t\("ribbon\.status"\), \(\) => this\.openHealth\(\)\)/);
	// Comando na paleta.
	assert.match(main, /id: "open-status"[^\n]*callback: \(\) => this\.openHealth\(\)/);
	// Barra de status do computador.
	assert.match(main, /this\.statusEl\.onClickEvent\(\(\) => this\.openHealth\(\)\)/);
	// Aba fixa na barra lateral (acréscimo).
	assert.match(main, /onLayoutReady\(\(\) => \{[\s\S]{0,200}this\.ensureStatusTab\(\)/);
	// Botão nas configurações (acréscimo).
	assert.match(src("settings-tab.ts"), /t\("s\.statusPanelBtn"\)\)\.onClick\(\(\) => void p\.openHealth\(\)\)/);
});

test("access: the ribbon icon is not tied to the tab choice (it stays with any choice)", () => {
	const start = main.indexOf('this.statusRibbonEl = this.addRibbonIcon(');
	const before = main.slice(Math.max(0, start - 300), start);
	assert.doesNotMatch(before, /statusTab\(\)|\.keep/);
});

// ---------- AUD-19: uma aba só ----------

test("AUD-19: queued jobs run one after another, never at the same time", async () => {
	const q = new SerialQueue();
	const log: string[] = [];
	const job = (name: string, ms: number) => async () => {
		log.push(`${name}:start`);
		await new Promise((r) => setTimeout(r, ms));
		log.push(`${name}:end`);
	};
	await Promise.all([q.run(job("a", 20)), q.run(job("b", 1)), q.run(job("c", 1))]);
	assert.deepEqual(log, ["a:start", "a:end", "b:start", "b:end", "c:start", "c:end"]);
});

test("AUD-19 bad input: a job that fails doesn't block the next ones", async () => {
	const q = new SerialQueue();
	let ran = false;
	await assert.rejects(
		q.run(async () => {
			throw new Error("boom");
		}),
	);
	await q.run(async () => void (ran = true));
	assert.equal(ran, true);
});

test("AUD-19 attack: with two panel tabs (a race), the extra ones are closed and the first is kept", () => {
	assert.deepEqual(extraTabs(["a", "b", "c"]), ["b", "c"]);
	assert.deepEqual(extraTabs(["a"]), []);
	assert.deepEqual(extraTabs([]), []);
});

test("AUD-19 wiring: creating and moving the tab go through the queue, and extra tabs are closed", () => {
	for (const fn of ["async ensureStatusTab()", "async setStatusTab("]) {
		const i = main.indexOf(fn);
		assert.ok(i > 0, fn);
		const body = main.slice(i, main.indexOf("\n\t}\n", i));
		assert.match(body, /this\.tabQueue\.run\(/, `${fn} must use the queue`);
	}
	// Desde 2026-12-25 passa por tabsToClose, que fecha as extras (extraTabs) no painel lateral e todas na janela.
	assert.match(main, /tabsToClose\(/);
	assert.match(src("panel-ui.ts"), /return plan\.keep \? extraTabs\(leaves\)/);
	// O "Abrir" da Central também passa pela fila (não cria duas abas nem duas janelas).
	const open = main.slice(main.indexOf("async openHealth()"), main.indexOf("\n\t}\n", main.indexOf("async openHealth()")));
	assert.match(open, /this\.tabQueue\.run\(/);
});

// ---------- AUD-20: além da cor, uma marca ----------

test("AUD-20: attention and error states carry a mark besides the color, and the two marks differ", () => {
	const states = Object.keys(STATE_LOOK) as CentralState[];
	for (const s of states) {
		const r = ribbonLook(s);
		if (STATE_LOOK[s].cls === "warn") assert.equal(r.badge, "vsg-badge-attention", s);
		else if (STATE_LOOK[s].cls === "err") assert.equal(r.badge, "vsg-badge-error", s);
		else assert.equal(r.badge, null, s);
	}
	assert.notEqual(ribbonLook("attention").badge, ribbonLook("error").badge);
});

test("AUD-20 attack: an unknown state still shows the attention mark", () => {
	assert.equal(ribbonLook("__proto__" as CentralState).badge, "vsg-badge-attention");
});

test("AUD-20 wiring: the ribbon applies the mark and the CSS draws two different shapes", () => {
	assert.match(main, /look\.badge/);
	const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
	assert.match(css, /\.vsg-badge-attention::after/);
	assert.match(css, /\.vsg-badge-error::after/);
});

// ---------- Central como janela (2026-12-25) ----------

test("central window: one shared body for the side tab and the window, so both show the same Central", () => {
	const health = src("health.ts");
	assert.match(health, /export class HealthBody \{/);
	assert.match(health, /class HealthView extends ItemView[\s\S]*this\.body = new HealthBody\(/);
	assert.match(health, /class HealthModal extends Modal[\s\S]*this\.body = new HealthBody\(/);
});

test("central window: opening a note from it closes the window, and closing it frees the slot (no second window)", () => {
	const health = src("health.ts");
	const modal = health.slice(health.indexOf("class HealthModal"));
	assert.match(modal, /workspace\.on\("file-open", \(\) => this\.close\(\)\)/);
	assert.match(modal, /onClose\(\) \{[\s\S]*this\.onDone\(\)/);
	const open = main.slice(main.indexOf("async openHealth()"));
	assert.match(open, /if \(this\.healthModal\) return void this\.healthModal\.refresh\(\)/);
	// Atualizações do sync chegam à janela também, não só às abas.
	assert.match(main, /this\.healthModal\?\.refresh\(withRemote\)/);
});

test("central side panel: Abrir opens the sidebar (the drawer on phones) and focuses the tab", () => {
	const show = main.slice(main.indexOf("private async showLeaf("), main.indexOf("\n\t}\n", main.indexOf("private async showLeaf(")));
	assert.match(show, /revealLeaf\(leaf\)/);
	assert.match(show, /leftSplit\.expand\(\)/);
	assert.match(show, /rightSplit\.expand\(\)/);
	assert.match(show, /setActiveLeaf\(leaf, \{ focus: true \}\)/);
});
