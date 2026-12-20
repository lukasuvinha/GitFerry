// Sync automático pulado por configuração (018, proposta 4; 021 §2.4).
// Antes, um sync automático com configuração incompleta só fazia `return`: nenhum aviso, nada na barra de
// status, e o painel dizia "Não configurado" com o botão do assistente seja qual fosse a causa. Agora a
// causa fica registrada (barra e painel mostram a frase exata e a ação certa) e um aviso aparece uma vez
// por causa, respeitando o nível "silencioso".
import { test } from "node:test";
import assert from "node:assert/strict";
import { issueAction, SkipReporter } from "../src/skip-notice.ts";

// ---------- caminho feliz ----------

test("skip notice: the first automatic skip for a cause shows a notice and records the cause", () => {
	const r = new SkipReporter();
	assert.equal(r.skipped("destUnconfirmed", "auto", true), true);
	assert.equal(r.current, "destUnconfirmed");
});

test("skip notice: each cause points to the action that fixes it (not always the wizard)", () => {
	assert.equal(issueAction("destUnconfirmed"), "confirmDest");
	assert.equal(issueAction("destChanged"), "confirmDest");
	assert.equal(issueAction("originalPluginOn"), "plugins");
	assert.equal(issueAction("needToken"), "settings");
	assert.equal(issueAction("needRepo"), "wizard");
	assert.equal(issueAction("hostRemoved"), "wizard");
});

test("skip notice: once fixed, the cause is cleared and a later recurrence notifies again", () => {
	const r = new SkipReporter();
	r.skipped("needToken", "errors", false);
	r.resolved();
	assert.equal(r.current, null);
	assert.equal(r.skipped("needToken", "errors", false), true, "a new occurrence after a fix is news");
});

// ---------- entradas ruins ----------

test("skip notice: the same cause again does not repeat the notice (timer, edits, app switches)", () => {
	const r = new SkipReporter();
	r.skipped("needRepo", "all", false);
	for (let i = 0; i < 50; i++) assert.equal(r.skipped("needRepo", "all", false), false);
	assert.equal(r.current, "needRepo");
});

test("skip notice: 'silent' never shows a notice, but the cause is still recorded for the bar and panel", () => {
	const r = new SkipReporter();
	assert.equal(r.skipped("needToken", "silent", true), false);
	assert.equal(r.current, "needToken");
});

test("skip notice: resolved() with nothing recorded is harmless", () => {
	const r = new SkipReporter();
	r.resolved();
	assert.equal(r.current, null);
});

// ---------- ataque ----------

test("skip notice: a data.json that keeps changing the repository cannot flood the screen", () => {
	// O texto da mensagem muda a cada repositório, mas a contagem é pela causa: um aviso só.
	const r = new SkipReporter();
	let shown = 0;
	for (let i = 0; i < 100; i++) if (r.skipped("destChanged", "all", false)) shown++;
	assert.equal(shown, 1);
});

test("skip notice: different causes each notify once (a new problem is never hidden by an old one)", () => {
	const r = new SkipReporter();
	assert.equal(r.skipped("needToken", "auto", false), true);
	assert.equal(r.skipped("destChanged", "auto", false), true);
	assert.equal(r.skipped("needToken", "auto", false), false);
	assert.equal(r.current, "needToken", "the bar shows the latest cause");
});

test("skip notice: the log records a cause once, not on every skipped sync (keeps the 200-line log useful)", () => {
	const r = new SkipReporter();
	let logged = 0;
	for (let i = 0; i < 30; i++) {
		if (r.isNew("destUnconfirmed")) logged++;
		r.skipped("destUnconfirmed", "silent", false);
	}
	assert.equal(logged, 1);
	assert.equal(r.isNew("needToken"), true, "a different cause is logged");
});
