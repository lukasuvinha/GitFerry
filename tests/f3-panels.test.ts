// Beta.4, revisão dos painéis (parte 1): a Central fácil de achar no celular e ícones com cara de Git.
// Teste do Android (0.1.1-beta.3, 22/12): a Central só foi achada pela paleta de comandos; o ícone da
// faixa pode ficar escondido no celular, o de sincronizar (setas) parece o do Obsidian Sync, o do painel
// era um batimento cardíaco, e o comando de abrir o status aparecia com "?" (sem ícone).
//
// A regra fica em src/panel-ui.ts (puro, sem Obsidian); o main.ts só aplica.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ICONS, COMMAND_ICONS, pickIcon, ribbonLook, statusTabPlan, openPlan, tabsToClose, STATUS_TAB_CHOICES, placeOf, choiceFor, sideChoice } from "../src/panel-ui.ts";
import { STATE_LOOK, type CentralState } from "../src/central-model.ts";

const all = () => true;
const none = () => false;
const only = (...ids: string[]) => (id: string) => ids.includes(id);
const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");

// ---------- ícones ----------

test("icons: the panel and sync icons look like Git, not a heartbeat or arrows", () => {
	assert.match(ICONS.status[0], /^git-/);
	assert.match(ICONS.sync[0], /^git-/);
	for (const list of Object.values(ICONS)) {
		assert.notEqual(list[0], "activity");
		assert.notEqual(list[0], "refresh-cw");
	}
});

test("icons: pickIcon takes the first icon this Obsidian has", () => {
	assert.equal(pickIcon(["git-compare-arrows", "git-compare", "refresh-cw"], all), "git-compare-arrows");
	assert.equal(pickIcon(["git-compare-arrows", "git-compare", "refresh-cw"], only("git-compare", "refresh-cw")), "git-compare");
});

test("icons bad input: no icon available falls back to the last name, never empty", () => {
	assert.equal(pickIcon(["git-compare-arrows", "refresh-cw"], none), "refresh-cw");
	assert.equal(pickIcon([], all), "git-branch");
});

test("icons bad input: a lookup that throws counts as not available", () => {
	const boom = (id: string) => {
		if (id === "git-branch") throw new Error("no icon set");
		return true;
	};
	assert.equal(pickIcon(["git-branch", "activity"], boom), "activity");
});

test("icons: every list ends with an icon older Obsidian versions have", () => {
	// rotate-ccw (plano B do ícone de atualizar o painel): vem do Feather Icons (2017), a base do Lucide que
	// o Obsidian usa desde o início, como refresh-cw.
	const old = new Set(["refresh-cw", "rotate-ccw", "activity", "history", "file-diff", "git-branch"]);
	for (const [k, list] of Object.entries(ICONS)) assert.ok(old.has(list[list.length - 1] ?? ""), `${k} has no safe fallback`);
});

// ---------- ícone da faixa: fixo, o estado vai na cor ----------

test("ribbon: the status icon stays the same in every state, so it is easy to recognise", () => {
	const states = Object.keys(STATE_LOOK) as CentralState[];
	const icons = new Set(states.map((s) => ribbonLook(s).iconKey));
	assert.deepEqual([...icons], ["status"]);
	for (const s of states) assert.equal(ribbonLook(s).cls, `vsg-state-${STATE_LOOK[s].cls}`);
	for (const s of states) assert.equal(ribbonLook(s).headline, STATE_LOOK[s].headline);
});

test("ribbon attack: an unknown state (or a prototype key) gets the warning look, not a crash", () => {
	for (const bad of ["__proto__", "toString", "", "constructor"]) {
		const r = ribbonLook(bad as CentralState);
		assert.equal(r.iconKey, "status");
		assert.equal(r.cls, "vsg-state-warn");
		assert.equal(r.headline, "health.attention");
	}
});

// ---------- onde a Central abre (pedido do Lukas, 2026-12-25) ----------
// Padrão: janela por cima das notas (como a de exclusão em massa), no celular e no PC, que não aparece
// sozinha quando o Obsidian abre. Opção por aparelho: o painel lateral de antes (aba fixa à esquerda ou
// à direita), e aí "Abrir" revela e foca a aba.

test("central: by default it opens as a window on phone and desktop, and keeps no tab", () => {
	assert.deepEqual(statusTabPlan(null, true), { choice: "modal", side: "left", keep: false });
	assert.deepEqual(statusTabPlan(null, false), { choice: "modal", side: "right", keep: false });
	assert.deepEqual([...STATUS_TAB_CHOICES], ["modal", "right", "left"]);
});

test("central: a side panel chosen on this device stays as before (fixed tab on that side)", () => {
	assert.deepEqual(statusTabPlan("right", true), { choice: "right", side: "right", keep: true });
	assert.deepEqual(statusTabPlan("left", false), { choice: "left", side: "left", keep: true });
	assert.deepEqual(statusTabPlan("modal", false), { choice: "modal", side: "right", keep: false });
});

test("central: the old choice 'Only when opened' (off) becomes the window, which also only appears when opened", () => {
	assert.deepEqual(statusTabPlan("off", true), statusTabPlan(null, true));
	assert.deepEqual(statusTabPlan("off", false), statusTabPlan(null, false));
});

test("central attack: a stored value that is not an allowed choice is ignored", () => {
	for (const bad of ["__proto__", "constructor", "LEFT", " left", "top", "Modal", "x".repeat(10_000), ""]) {
		assert.deepEqual(statusTabPlan(bad, true), statusTabPlan(null, true), bad.slice(0, 20));
		assert.deepEqual(statusTabPlan(bad, false), statusTabPlan(null, false), bad.slice(0, 20));
	}
});

test("open: window mode always opens the window, even if an old panel tab exists", () => {
	assert.deepEqual(openPlan(false, statusTabPlan(null, true)), { action: "modal" });
	assert.deepEqual(openPlan(true, statusTabPlan(null, false)), { action: "modal" });
});

test("open: side mode reveals the existing panel, or creates it on the chosen side", () => {
	assert.deepEqual(openPlan(true, statusTabPlan("left", true)), { action: "reveal" });
	assert.deepEqual(openPlan(false, statusTabPlan("left", true)), { action: "create", side: "left" });
	assert.deepEqual(openPlan(false, statusTabPlan("right", false)), { action: "create", side: "right" });
});

test("tabs to close: window mode closes every panel tab (it must not show up by itself); side mode keeps one", () => {
	assert.deepEqual(tabsToClose(["a", "b"], statusTabPlan(null, true)), ["a", "b"]);
	assert.deepEqual(tabsToClose([], statusTabPlan(null, false)), []);
	assert.deepEqual(tabsToClose(["a", "b", "c"], statusTabPlan("right", false)), ["b", "c"]);
	assert.deepEqual(tabsToClose(["a"], statusTabPlan("left", true)), []);
});

// ---------- a opção nas configurações: janela ou painel; o lado só com o painel (2026-12-25) ----------

test("setting: the main choice is window or side panel; the side is a second choice", () => {
	assert.equal(placeOf("modal"), "modal");
	assert.equal(placeOf("left"), "panel");
	assert.equal(placeOf("right"), "panel");
});

test("setting: choosing the window stores the window", () => {
	assert.equal(choiceFor("modal", statusTabPlan("left", true), true), "modal");
	assert.equal(choiceFor("modal", statusTabPlan(null, false), false), "modal");
});

test("setting: choosing the side panel uses the usual side of the device (phone: left drawer, computer: right bar)", () => {
	assert.equal(choiceFor("panel", statusTabPlan(null, true), true), "left");
	assert.equal(choiceFor("panel", statusTabPlan(null, false), false), "right");
});

test("setting: a side chosen before is kept (migration: left/right stay as they were)", () => {
	assert.equal(choiceFor("panel", statusTabPlan("right", true), true), "right");
	assert.equal(choiceFor("panel", statusTabPlan("left", false), false), "left");
	assert.equal(placeOf(statusTabPlan("left", true).choice), "panel");
});

test("setting: the side choice stores exactly the side picked (phone and computer)", () => {
	assert.equal(sideChoice("left"), "left");
	assert.equal(sideChoice("right"), "right");
});

test("setting bad input: an unknown main choice or side changes nothing", () => {
	for (const bad of ["", "Panel", "MODAL", "off", "left", "both", " panel", "panel "]) assert.equal(choiceFor(bad, statusTabPlan("left", true), true), null, JSON.stringify(bad));
	for (const bad of ["", "LEFT", "Left", "modal", "panel", "top", " left", "right\n"]) assert.equal(sideChoice(bad), null, JSON.stringify(bad));
});

test("setting attack: prototype keys and huge values are refused", () => {
	for (const bad of ["__proto__", "constructor", "toString", "hasOwnProperty", "x".repeat(100_000)]) {
		assert.equal(choiceFor(bad, statusTabPlan(null, true), true), null);
		assert.equal(sideChoice(bad), null);
	}
});

// ---------- comandos com ícone ----------

test("commands: open status and sync now have icons (the phone toolbar showed '?')", () => {
	assert.ok(COMMAND_ICONS["open-status"]);
	assert.ok(COMMAND_ICONS["sync-now"]);
	for (const list of Object.values(COMMAND_ICONS)) assert.ok(list.length > 0);
});

test("commands wiring: every command id in COMMAND_ICONS is registered with an icon", () => {
	for (const id of Object.keys(COMMAND_ICONS)) {
		const line = main.split("\n").find((l) => l.includes(`id: "${id}"`));
		assert.ok(line, `command ${id} not found`);
		assert.match(line, /icon: this\.icon\(/, `command ${id} has no icon`);
	}
});

// ---------- ligação na tela ----------

test("wiring: the settings tab has an 'Open status' button and a per-device tab choice", () => {
	const src = readFileSync(new URL("../src/settings-tab.ts", import.meta.url), "utf8");
	assert.match(src, /p\.openHealth\(\)/);
	assert.match(src, /setStatusTab\(/);
});

test("wiring: the ribbon and the panel tab use the Git icons, not 'activity' or 'refresh-cw' literals", () => {
	assert.doesNotMatch(main, /addRibbonIcon\("activity"/);
	assert.doesNotMatch(main, /addRibbonIcon\("refresh-cw"/);
	const health = readFileSync(new URL("../src/health.ts", import.meta.url), "utf8");
	assert.doesNotMatch(health, /return "activity"/);
});
