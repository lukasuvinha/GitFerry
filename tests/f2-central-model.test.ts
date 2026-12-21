// Central do GitFerry (025 §5, 026): o "modelo da tela" do painel de status, testado sem Obsidian.
// O health.ts só desenha o que estas funções devolvem; por isso a regra (qual estado, qual botão,
// ativo ou não, com qual motivo) fica aqui, onde dá para testar.
import { test } from "node:test";
import assert from "node:assert/strict";
import { nowState, STATE_LOOK, stateIcon, syncButton, safeDetail, type NowInput } from "../src/central-model.ts";

const base: NowInput = { configured: true, syncing: false, paused: false, issue: null, lastError: false, conflicts: 0, lastSync: 1 };
const TOKEN = "ghp_abcdefghijklmnopqrstuvwxyz0123456789";
const ODD = "zz9-plural-z-alpha-0123456789abcdef";

// ---------- etapa 1: bloco "Agora" ----------

test("central now: each situation becomes the right state, headline and icon", () => {
	assert.equal(nowState(base), "ok");
	assert.equal(nowState({ ...base, syncing: true }), "syncing");
	assert.equal(nowState({ ...base, paused: true }), "paused");
	assert.equal(nowState({ ...base, lastError: true }), "error");
	assert.equal(nowState({ ...base, conflicts: 2 }), "attention");
	assert.equal(nowState({ ...base, lastSync: 0 }), "notSynced");
	assert.equal(STATE_LOOK.ok.headline, "health.upToDate");
	assert.equal(STATE_LOOK.error.headline, "health.failed");
	assert.equal(STATE_LOOK.syncing.icon, "refresh-cw");
});

test("central now: a configuration problem is 'attention', even while paused or after an error", () => {
	assert.equal(nowState({ ...base, issue: "destUnconfirmed", paused: true }), "attention");
	assert.equal(nowState({ ...base, issue: "needToken", lastError: true }), "attention");
	// Sincronizando ganha de tudo: o sync já começou.
	assert.equal(nowState({ ...base, issue: "needToken", syncing: true }), "syncing");
});

test("central now (bad input): nothing configured, or an empty first state", () => {
	assert.equal(nowState({ ...base, configured: false, issue: "needRepo" }), "notSetUp");
	assert.equal(nowState({ configured: false, syncing: false, paused: false, issue: null, lastError: false, conflicts: 0, lastSync: 0 }), "notSetUp");
	// Números estranhos não quebram a regra.
	assert.equal(nowState({ ...base, conflicts: Number.NaN }), "ok");
	assert.equal(nowState({ ...base, conflicts: -3 }), "ok");
});

test("central now (attack): an error text that carries the token is shown redacted", () => {
	const shown = safeDetail(`Request failed: Authorization: token ${TOKEN} and ${ODD}`, [ODD]);
	assert.ok(!shown.includes(TOKEN), shown);
	assert.ok(!shown.includes(ODD), shown);
	assert.match(shown, /\[token\]/);
});

test("central now (attack): line breaks and control characters can't fake extra lines", () => {
	const shown = safeDetail("bad\nFake: everything is fine\u0007", []);
	assert.ok(!/[\n\u0007]/.test(shown), JSON.stringify(shown));
});

// ---------- etapa 2: botão "Sincronizar agora" sempre visível ----------

test("central sync button: with everything set up it is there and enabled", () => {
	assert.deepEqual(syncButton(base), { visible: true, enabled: true, reason: null, fix: null });
});

test("central sync button (bad config): it stays, disabled, with the cause and the fix next to it", () => {
	assert.deepEqual(syncButton({ ...base, issue: "destUnconfirmed" }), { visible: true, enabled: false, reason: "destUnconfirmed", fix: "confirmDest" });
	assert.deepEqual(syncButton({ ...base, configured: false, issue: "needRepo" }), { visible: true, enabled: false, reason: "needRepo", fix: "wizard" });
	assert.deepEqual(syncButton({ ...base, issue: "needToken" }), { visible: true, enabled: false, reason: "needToken", fix: "settings" });
	// Sem causa conhecida, mas sem configuração: ainda visível, desativado, e o assistente como correção.
	assert.deepEqual(syncButton({ ...base, configured: false }), { visible: true, enabled: false, reason: "needRepo", fix: "wizard" });
});

test("central sync button (attack): while a sync runs it can't start a second one in parallel", () => {
	const b = syncButton({ ...base, syncing: true });
	assert.equal(b.visible, true);
	assert.equal(b.enabled, false);
	assert.equal(b.reason, "syncing");
});

test("central sync button: pause doesn't disable it (a manual sync still runs while paused)", () => {
	assert.equal(syncButton({ ...base, paused: true }).enabled, true);
});

// ---------- etapa 3: ícone de estado ----------

test("central icon: each state picks its own ribbon icon", () => {
	const seen = new Set<string>();
	for (const s of ["ok", "syncing", "paused", "attention", "error", "notSynced", "notSetUp"] as const) seen.add(stateIcon(s));
	assert.equal(seen.size, 7);
	assert.equal(stateIcon("paused"), "pause-circle");
	assert.equal(stateIcon("error"), "alert-octagon");
});

test("central icon (bad input): an unknown state falls back to the default icon", () => {
	assert.equal(stateIcon("whatever" as never), "activity");
	assert.equal(stateIcon("__proto__" as never), "activity");
	assert.equal(stateIcon("toString" as never), "activity");
});

// ---------- etapa 6: histórico com filtros ----------

import { filterRuns, lastRunView, skippedItems, type HistoryFilter } from "../src/central-model.ts";
import type { SyncRun } from "../src/sync-runs.ts";

const rec = (id: number, over: Partial<SyncRun> = {}): SyncRun => ({
	id, start: id * 1000, end: id * 1000 + 500, trigger: "manual", mode: "sync", result: "ok",
	up: 0, down: 0, deleted: 0, conflicts: 0, errors: 0, skipped: [], skippedMore: 0, ...over,
});
const runs: SyncRun[] = [
	rec(1),
	rec(2, { result: "error", error: "boom", errorCode: "network" }),
	rec(3, { skipped: [{ path: "big.pdf", code: "localTooLarge" }] }),
	rec(4, { conflicts: 2 }),
	rec(5, { result: "skipped", trigger: "change", cause: "needToken" }),
	rec(6, { errors: 1 }),
];

test("central history: each filter returns only its runs, newest first", () => {
	assert.deepEqual(filterRuns(runs, "all").map((r) => r.id), [6, 5, 4, 3, 2, 1]);
	assert.deepEqual(filterRuns(runs, "errors").map((r) => r.id), [6, 2]);
	assert.deepEqual(filterRuns(runs, "skipped").map((r) => r.id), [5, 3]);
	assert.deepEqual(filterRuns(runs, "conflicts").map((r) => r.id), [4]);
});

test("central history (bad input): an unknown filter is 'all'; an empty history stays empty", () => {
	assert.equal(filterRuns(runs, "evil" as HistoryFilter).length, runs.length);
	assert.equal(filterRuns(runs, "__proto__" as HistoryFilter).length, runs.length);
	assert.deepEqual(filterRuns([], "errors"), []);
	// A lista original não é reordenada (a tela não pode bagunçar o registro).
	assert.deepEqual(runs.map((r) => r.id), [1, 2, 3, 4, 5, 6]);
});

// ---------- etapa 7: bloco "Último sync" ----------

test("central last sync: trigger, time, counts and the last error with its cause", () => {
	const v = lastRunView([rec(1), rec(2, { trigger: "interval", up: 3, down: 1, deleted: 2, result: "error", error: "x", errorCode: "noResponse" })]);
	assert.deepEqual(v, { kind: "error", trigger: "interval", at: 2500, up: 3, down: 1, deleted: 2, conflicts: 0, errorCode: "noResponse", error: "x" });
});

test("central last sync (bad input): first use, no record", () => {
	assert.deepEqual(lastRunView([]), { kind: "none" });
});

test("central last sync (rule): a skipped sync shows as 'skipped: cause', not as an error", () => {
	const v = lastRunView([rec(1, { result: "skipped", trigger: "change", cause: "destUnconfirmed" })]);
	assert.equal(v.kind, "skipped");
	assert.equal(v.kind === "skipped" && v.cause, "destUnconfirmed");
});

test("central last sync: up to date, done, done with file errors, cancelled", () => {
	assert.equal(lastRunView([rec(1, { result: "upToDate" })]).kind, "upToDate");
	assert.equal(lastRunView([rec(1, { up: 1 })]).kind, "done");
	assert.equal(lastRunView([rec(1, { errors: 2 })]).kind, "fileErrors");
	assert.equal(lastRunView([rec(1, { result: "cancelled" })]).kind, "cancelled");
});

// ---------- etapa 10: arquivos pulados com motivo e "tentar de novo" ----------

test("central skipped: each skipped file shows its reason; retry only where trying again can help", () => {
	const items = skippedItems(
		[
			{ path: "a.md", code: "editedDuringSync" },
			{ path: "b.md", code: "frontmatterPending" },
			{ path: "big.pdf", code: "localTooLarge" },
			{ path: "con.md", code: "windowsName" },
		],
		() => true,
	);
	assert.deepEqual(items.map((i) => [i.path, i.code, i.retry]), [
		["a.md", "editedDuringSync", true],
		["b.md", "frontmatterPending", true],
		["big.pdf", "localTooLarge", false],
		["con.md", "windowsName", false],
	]);
});

test("central skipped (bad input): a local file that vanished from disk leaves the list; remote-side ones stay", () => {
	const items = skippedItems(
		[
			{ path: "gone.md", code: "editedDuringSync" },
			{ path: "remote-big.zip", code: "remoteTooLarge" },
		],
		(p) => p !== "gone.md" && p !== "remote-big.zip",
	);
	assert.deepEqual(items.map((i) => i.path), ["remote-big.zip"]);
});

test("central skipped (bad input): duplicates and unknown codes don't break the list", () => {
	const items = skippedItems([{ path: "a.md", code: "editedDuringSync" }, { path: "a.md", code: "editedDuringSync" }, { path: "x.md", code: "somethingNew" }], () => true);
	assert.deepEqual(items.map((i) => [i.path, i.retry]), [["a.md", true], ["x.md", false]]);
});

test("central skipped (attack): fixed rules never offer 'try again' (unsafe path, 8.3 names, plugin code, out of scope)", () => {
	const items = skippedItems(
		[
			{ path: "../escape.md", code: "unsafePath" },
			{ path: "OBSIDI~1/x.md", code: "unsafePath" },
			{ path: "n.md", code: "movedOutOfScope" },
			{ path: "A.md", code: "caseClash" },
			{ path: "B.md", code: "unicodeClash" },
		],
		() => true,
	);
	assert.ok(items.every((i) => !i.retry));
	// Mesmo um motivo que permite tentar de novo não vale para um caminho que as regras fixas recusam.
	const forged = skippedItems([{ path: ".obsidian/plugins/evil/main.js", code: "editedDuringSync" }, { path: "PLUGIN~1/a.md", code: "editedDuringSync" }], () => true, (p) => !p.startsWith(".obsidian/plugins/") && !p.includes("~1"));
	assert.ok(forged.every((i) => !i.retry));
});

// ---------- etapa 7: a causa de um sync pulado vira a frase da configuração ----------

import { causeKey } from "../src/central-model.ts";

test("central cause: each configuration cause maps to its own message; unknown falls back", () => {
	assert.equal(causeKey("needToken"), "m.needToken");
	assert.equal(causeKey("destUnconfirmed"), "m.destUnconfirmed");
	assert.equal(causeKey("originalPluginOn"), "m.originalPluginOn");
	for (const odd of ["", "evil", "__proto__", "toString"]) assert.equal(causeKey(odd), "health.attention", odd);
});

// ---------- etapa 10 (integração): "tentar de novo" passa pelo escopo inteiro no motor ----------

import { FakeGitHub, device } from "./support/fakes.ts";

test("central retry (attack, engine): syncing only a forbidden path uploads nothing (plugin code, 8.3 name, excluded)", async () => {
	const gh = new FakeGitHub();
	const a = device("A", gh, { syncConfigDir: true, excludePatterns: "private/**" });
	a.fs.put("note.md", "ok\n");
	await a.sync();
	const forbidden = [".obsidian/plugins/evil/main.js", ".obsidian/plugins/gitferry/data.json", "PLUGIN~1/x.md", "private/secret.md"];
	for (const p of forbidden) a.fs.put(p, "x\n");
	for (const p of forbidden) await a.engine.run("sync", { only: new Set([p]) });
	const remote = gh.headFiles();
	for (const p of forbidden) assert.ok(!remote.has(p), `uploaded by retry: ${p}`);
});

test("central retry (engine): syncing only an allowed path that was skipped uploads it", async () => {
	const gh = new FakeGitHub();
	const a = device("A", gh);
	a.fs.put("note.md", "ok\n");
	await a.sync();
	a.fs.put("later.md", "now\n");
	await a.engine.run("sync", { only: new Set(["later.md"]) });
	assert.equal(gh.headFiles().get("later.md"), "now\n");
});
