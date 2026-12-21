// Central, etapa 4 (025 §5): bloco "Próximo sync", que diz quando e por quê.
import { test } from "node:test";
import assert from "node:assert/strict";
import { nextSync, type NextInput } from "../src/next-sync.ts";

const NOW = 1_800_000_000_000;
const base: NextInput = {
	now: NOW,
	blocked: false,
	pausedUntil: 0,
	batterySaver: false,
	intervalMin: 0,
	nextIntervalAt: 0,
	syncOnChange: false,
	changeDebounceSec: 30,
	changeDueAt: 0,
	syncOnStartup: false,
	syncOnResume: false,
};

// ---------- caminho feliz ----------

test("next sync: periodic, N minutes from now", () => {
	assert.deepEqual(nextSync({ ...base, intervalMin: 10, nextIntervalAt: NOW + 4 * 60_000 }), { kind: "interval", at: NOW + 4 * 60_000 });
});

test("next sync: after editing, it says '30 s after you stop'", () => {
	assert.deepEqual(nextSync({ ...base, syncOnChange: true }), { kind: "onEdit", seconds: 30 });
});

test("next sync: an edit waiting for its delay shows the exact time, before the periodic one", () => {
	const r = nextSync({ ...base, syncOnChange: true, changeDueAt: NOW + 12_000, intervalMin: 10, nextIntervalAt: NOW + 9 * 60_000 });
	assert.deepEqual(r, { kind: "afterEdit", at: NOW + 12_000 });
	// Mas um periódico que vem antes ganha.
	const p = nextSync({ ...base, syncOnChange: true, changeDueAt: NOW + 50_000, intervalMin: 1, nextIntervalAt: NOW + 20_000 });
	assert.deepEqual(p, { kind: "interval", at: NOW + 20_000 });
});

test("next sync: only on startup or when coming back to the app", () => {
	assert.deepEqual(nextSync({ ...base, syncOnResume: true }), { kind: "onStartOrResume" });
	assert.deepEqual(nextSync({ ...base, syncOnStartup: true }), { kind: "onStartOrResume" });
});

test("next sync: nothing automatic is 'manual only'", () => {
	assert.deepEqual(nextSync(base), { kind: "manualOnly" });
});

// ---------- entradas ruins ----------

test("next sync (bad input): interval 0, negative or NaN isn't periodic", () => {
	for (const intervalMin of [0, -5, Number.NaN, Infinity]) {
		assert.equal(nextSync({ ...base, intervalMin, nextIntervalAt: NOW + 1000 }).kind, "manualOnly", String(intervalMin));
	}
});

test("next sync (bad input): device clock moved backwards doesn't show a time hours away", () => {
	// O horário guardado ficou 3 horas no futuro porque o relógio voltou: o próximo é no máximo 1 intervalo.
	const r = nextSync({ ...base, intervalMin: 10, nextIntervalAt: NOW + 3 * 3600_000 });
	assert.deepEqual(r, { kind: "interval", at: NOW + 10 * 60_000 });
});

test("next sync (bad input): a time already in the past shows 'now', not a past time", () => {
	const r = nextSync({ ...base, intervalMin: 10, nextIntervalAt: NOW - 60_000 });
	assert.deepEqual(r, { kind: "interval", at: NOW });
});

test("next sync (bad input): a stale edit deadline is ignored", () => {
	assert.deepEqual(nextSync({ ...base, syncOnChange: true, changeDueAt: NOW - 5000 }), { kind: "onEdit", seconds: 30 });
	// Edição pendente com o sync ao editar desligado não agenda nada.
	assert.deepEqual(nextSync({ ...base, changeDueAt: NOW + 5000 }), { kind: "manualOnly" });
});

// ---------- regra ----------

test("next sync (rule): paused shows 'not scheduled' with the reason and when it ends", () => {
	assert.deepEqual(nextSync({ ...base, intervalMin: 5, nextIntervalAt: NOW + 1000, pausedUntil: NOW + 3600_000 }), { kind: "paused", until: NOW + 3600_000 });
	assert.deepEqual(nextSync({ ...base, pausedUntil: Infinity }), { kind: "paused", until: Infinity });
	// Uma pausa que já acabou não conta.
	assert.equal(nextSync({ ...base, pausedUntil: NOW - 1 }).kind, "manualOnly");
});

test("next sync (rule): battery saver shows 'not scheduled' with the reason", () => {
	assert.deepEqual(nextSync({ ...base, batterySaver: true, intervalMin: 5, nextIntervalAt: NOW + 1000, syncOnChange: true }), { kind: "batterySaver" });
});

test("next sync (rule): a configuration problem blocks every schedule", () => {
	assert.deepEqual(nextSync({ ...base, blocked: true, intervalMin: 5, nextIntervalAt: NOW + 1000 }), { kind: "blocked" });
});
