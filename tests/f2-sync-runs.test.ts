// Central, etapas 5 e 8 (025 §5, 026): registro das últimas execuções em sync-runs.json, na pasta do
// plugin (nunca sincroniza), e o botão único "Apagar log e histórico".
import { test } from "node:test";
import assert from "node:assert/strict";
import { RUNS_MAX, SKIPPED_PER_RUN, SyncRuns, clearLogAndHistory, type RunInput } from "../src/sync-runs.ts";
import { PersistentLog } from "../src/sync-log.ts";
import { configPathAllowed, writeBlocked } from "../src/config-guard.ts";

const PATH = ".obsidian/plugins/gitferry/sync-runs.json";
const LOG = ".obsidian/plugins/gitferry/sync-log.json";
const TOKEN = "github_pat_11CCCCCCC0abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGHIJ";
const ODD = "zz9-plural-z-alpha-0123456789abcdef";

function memStore(initial: Record<string, string> = {}) {
	const files = new Map(Object.entries(initial));
	return {
		files,
		exists: async (p: string) => files.has(p),
		read: async (p: string) => {
			const v = files.get(p);
			if (v === undefined) throw new Error("ENOENT");
			return v;
		},
		write: async (p: string, text: string) => void files.set(p, text),
		remove: async (p: string) => void files.delete(p),
	};
}

const run = (over: Partial<RunInput> = {}): RunInput => ({
	start: 1000,
	end: 2000,
	trigger: "manual",
	mode: "sync",
	result: "ok",
	up: 1,
	down: 2,
	deleted: 0,
	conflicts: 0,
	errors: 0,
	skipped: [],
	...over,
});

// ---------- caminho feliz ----------

test("sync runs: a run is recorded and survives a restart", async () => {
	const store = memStore();
	const a = new SyncRuns(store, PATH, () => []);
	a.add(run({ trigger: "interval", up: 3 }));
	await a.flush();
	const b = new SyncRuns(store, PATH, () => []);
	await b.load();
	assert.equal(b.runs.length, 1);
	assert.equal(b.runs[0].trigger, "interval");
	assert.equal(b.runs[0].up, 3);
});

test("sync runs: only the last 20 are kept, oldest dropped first", async () => {
	const r = new SyncRuns(memStore(), PATH, () => []);
	for (let i = 0; i < RUNS_MAX + 7; i++) r.add(run({ start: i, end: i + 1 }));
	assert.equal(r.runs.length, RUNS_MAX);
	assert.equal(r.runs[0].start, 7);
	assert.equal(r.runs.at(-1)?.start, RUNS_MAX + 6);
});

test("sync runs: the file lives in the plugin folder, which never syncs nor gets written by a sync", () => {
	assert.equal(configPathAllowed(PATH, ".obsidian", { pluginSettings: true }), false);
	assert.equal(writeBlocked(PATH, ".obsidian"), true);
});

// ---------- entradas ruins ----------

test("sync runs (bad input): corrupted, huge or wrong-shaped files become an empty history without throwing", async () => {
	// O "grande demais" é um JSON válido, com um registro bom, mas acima do limite: nem é lido.
	const okRun = { id: 1, start: 1, end: 2, trigger: "manual", mode: "sync", result: "ok", up: 0, down: 0, deleted: 0, conflicts: 0, errors: 0, skipped: [], skippedMore: 0 };
	const huge = JSON.stringify({ version: 1, runs: [okRun] }) + " ".repeat(1_100_000);
	const cases = ["{not json", huge, "null", "[]", JSON.stringify({ version: 2, runs: [] }), JSON.stringify({ version: 1, runs: "no" })];
	for (const text of cases) {
		const r = new SyncRuns(memStore({ [PATH]: text }), PATH, () => []);
		await r.load();
		assert.deepEqual(r.runs, [], text.slice(0, 30));
	}
});

test("sync runs (bad input): records with wrong fields are dropped, the good ones stay", async () => {
	const good = { id: 1, start: 1, end: 2, trigger: "manual", mode: "sync", result: "ok", up: 0, down: 0, deleted: 0, conflicts: 0, errors: 0, skipped: [], skippedMore: 0 };
	const text = JSON.stringify({
		version: 1,
		runs: [good, { ...good, trigger: "evil" }, { ...good, up: "9" }, { ...good, result: "hacked" }, { ...good, skipped: [{ path: 1, code: "x" }] }, null, 7, { ...good, start: Number.MAX_VALUE * 2 }],
	});
	const r = new SyncRuns(memStore({ [PATH]: text }), PATH, () => []);
	await r.load();
	assert.equal(r.runs.length, 1);
});

test("sync runs (bad input): a missing file is an empty history", async () => {
	const r = new SyncRuns(memStore(), PATH, () => []);
	await r.load();
	assert.deepEqual(r.runs, []);
});

test("sync runs (bad input): a huge list of skipped files is capped per run", () => {
	const r = new SyncRuns(memStore(), PATH, () => []);
	const skipped = Array.from({ length: 500 }, (_, i) => ({ path: `n${i}.md`, code: "localTooLarge" }));
	r.add(run({ skipped }));
	assert.equal(r.runs[0].skipped.length, SKIPPED_PER_RUN);
	assert.equal(r.runs[0].skippedMore, 500 - SKIPPED_PER_RUN);
});

// ---------- ataque ----------

test("sync runs (attack): the token never reaches memory or disk, not even an unknown format", async () => {
	const store = memStore();
	const r = new SyncRuns(store, PATH, () => [ODD]);
	r.add(run({ result: "error", error: `401 for token ${TOKEN} / ${ODD}`, skipped: [{ path: `notes/${TOKEN}.md`, code: "windowsName" }] }));
	await r.flush();
	const disk = store.files.get(PATH) ?? "";
	for (const s of [TOKEN, ODD]) {
		assert.ok(!disk.includes(s), "token on disk");
		assert.ok(!JSON.stringify(r.runs).includes(s), "token in memory");
	}
});

test("sync runs (attack): a file name with a line break can't forge a record", async () => {
	const store = memStore();
	const r = new SyncRuns(store, PATH, () => []);
	r.add(run({ skipped: [{ path: 'a\n{"trigger":"manual","result":"ok"}\r\u2028.md', code: "windowsName" }] }));
	await r.flush();
	const b = new SyncRuns(store, PATH, () => []);
	await b.load();
	assert.equal(b.runs.length, 1);
	assert.ok(!/[\n\r\u2028]/.test(b.runs[0].skipped[0].path));
});

test("sync runs (attack): a hand-edited file with a token is cleaned when read back", async () => {
	const good = { id: 1, start: 1, end: 2, trigger: "manual", mode: "sync", result: "error", up: 0, down: 0, deleted: 0, conflicts: 0, errors: 0, skipped: [], skippedMore: 0, error: `bad ${TOKEN}` };
	const r = new SyncRuns(memStore({ [PATH]: JSON.stringify({ version: 1, runs: [good] }) }), PATH, () => []);
	await r.load();
	assert.ok(!r.runs[0].error?.includes(TOKEN));
});

test("sync runs (attack): two syncs finishing together lose nothing and duplicate nothing", async () => {
	const store = memStore();
	const r = new SyncRuns(store, PATH, () => []);
	r.add(run({ start: 1 }));
	const f1 = r.flush();
	r.add(run({ start: 2 }));
	const f2 = r.flush();
	await Promise.all([f1, f2]);
	const b = new SyncRuns(store, PATH, () => []);
	await b.load();
	assert.deepEqual(b.runs.map((x) => x.start), [1, 2]);
	assert.equal(new Set(b.runs.map((x) => x.id)).size, 2);
});

test("sync runs (attack): loading while runs were already added keeps both, without duplicates", async () => {
	const store = memStore();
	const a = new SyncRuns(store, PATH, () => []);
	a.add(run({ start: 1 }));
	await a.flush();
	const b = new SyncRuns(store, PATH, () => []);
	b.add(run({ start: 2 }));
	await b.load();
	assert.deepEqual(b.runs.map((x) => x.start), [1, 2]);
	assert.equal(new Set(b.runs.map((x) => x.id)).size, 2);
});

// ---------- etapa 8: "Apagar log e histórico" ----------

test("clear log and history: one button empties both files", async () => {
	const store = memStore();
	const log = new PersistentLog(store, LOG, () => []);
	const runs = new SyncRuns(store, PATH, () => []);
	log.add("line");
	runs.add(run());
	await log.flush();
	await runs.flush();
	await clearLogAndHistory(log, runs);
	assert.deepEqual(log.lines, []);
	assert.deepEqual(runs.runs, []);
	assert.equal(store.files.has(LOG), false);
	assert.equal(store.files.has(PATH), false);
});

test("clear log and history (bad input): a missing or corrupted file doesn't stop the other from being cleared", async () => {
	const store = memStore({ [PATH]: "{corrupted" });
	const log = new PersistentLog(store, LOG, () => []);
	const runs = new SyncRuns(store, PATH, () => []);
	log.add("line");
	await log.flush();
	await runs.load();
	await clearLogAndHistory(log, runs);
	assert.equal(store.files.has(LOG), false);
	assert.equal(store.files.has(PATH), false);
	// Um que lança erro também não impede o outro.
	const boom = { clear: async () => { throw new Error("disk"); } };
	runs.add(run());
	await clearLogAndHistory(boom, runs);
	assert.deepEqual(runs.runs, []);
});

test("clear log and history (attack): a sync running during the clear writes its record afterwards, to a new valid file", async () => {
	const store = memStore();
	const runs = new SyncRuns(store, PATH, () => []);
	runs.add(run({ start: 1 }));
	await runs.flush();
	// O sync começou antes da limpeza e termina depois: grava só o próprio registro, num arquivo válido.
	const pendingFlush = (async () => {
		await new Promise((r) => setTimeout(r, 5));
		runs.add(run({ start: 99 }));
		await runs.flush();
	})();
	await runs.clear();
	await pendingFlush;
	const b = new SyncRuns(store, PATH, () => []);
	await b.load();
	assert.deepEqual(b.runs.map((x) => x.start), [99]);
});

test("clear log and history (attack): a write that started before the clear can't bring old records back", async () => {
	const files = new Map<string, string>();
	let release: () => void = () => {};
	const gate = new Promise<void>((r) => (release = r));
	const store = {
		exists: async (p: string) => files.has(p),
		read: async (p: string) => files.get(p) ?? "",
		// A gravação fica presa até a limpeza terminar: simula um disco lento.
		write: async (p: string, text: string) => {
			await gate;
			files.set(p, text);
		},
		remove: async (p: string) => void files.delete(p),
	};
	const runs = new SyncRuns(store, PATH, () => []);
	runs.add(run({ start: 1 }));
	const slow = runs.flush();
	const cleared = runs.clear();
	release();
	await Promise.all([slow, cleared]);
	const b = new SyncRuns(store, PATH, () => []);
	await b.load();
	assert.deepEqual(b.runs, []);
});

// ---------- etapa 8: "Copiar diagnóstico" continua sem token ----------

import { diagnosticsText } from "../src/sync-log.ts";

test("diagnostics (attack): no token in the copied text, also in an unknown format and inside log lines", () => {
	const text = diagnosticsText(["GitFerry 0.1.1-beta.2", `Last error: 401 Bearer ${TOKEN}`, "", "Recent log:", `12:00  failed with ${ODD}`], [ODD]);
	assert.ok(!text.includes(TOKEN), text);
	assert.ok(!text.includes(ODD), text);
	assert.equal(text.split("\n").length, 5);
});

test("diagnostics (attack): a log line with a line break doesn't add a forged line", () => {
	const text = diagnosticsText(["a", "b\nLast error: none"], []);
	assert.equal(text.split("\n").length, 2);
});
