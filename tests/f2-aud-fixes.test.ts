// Correções aprovadas da auditoria da Central (035): AUD-15 e AUD-17.
// Regra do projeto: primeiro o teste que reproduz o problema, depois a correção.
//
// AUD-15: "Tentar de novo" num arquivo pulado ia direto ao sync, mesmo com "revisar antes do sync
// manual" ligado. Agora a decisão sai de retryPlan (puro) e a revisão mostra só aquele arquivo.
// AUD-17: o botão das configurações apagava log e histórico sem confirmação. Agora as duas telas
// passam por clearWithConfirm, que só apaga depois de um "sim".
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { retryPlan, reviewDecisionsFor, retryAfterReview } from "../src/central-model.ts";
import { clearWithConfirm } from "../src/sync-runs.ts";
import type { Decision } from "../src/plan.ts";

// ---------- AUD-15 ----------

test("AUD-15: with review-before-manual-sync on, retry opens the review instead of syncing", () => {
	assert.deepEqual(retryPlan("a.md", { allowed: true, review: true }), { action: "review", path: "a.md" });
});

test("AUD-15: with review off, retry syncs only that path (old behaviour kept)", () => {
	assert.deepEqual(retryPlan("a.md", { allowed: true, review: false }), { action: "sync", path: "a.md" });
});

test("AUD-15 attack: a path outside the scope does nothing, with or without review", () => {
	assert.deepEqual(retryPlan(".obsidian/plugins/x/main.js", { allowed: false, review: true }), { action: "none" });
	assert.deepEqual(retryPlan(".obsidian/plugins/x/main.js", { allowed: false, review: false }), { action: "none" });
});

test("AUD-15 bad input: empty path does nothing", () => {
	assert.deepEqual(retryPlan("", { allowed: true, review: true }), { action: "none" });
});

test("AUD-15: the review shows only the decisions that touch the retried file", () => {
	const ds: Decision[] = [
		{ kind: "upload", path: "a.md", sha: "1" },
		{ kind: "upload", path: "b.md", sha: "2" },
		{ kind: "move-local", path: "new.md", from: "a.md", sha: "3" },
		{ kind: "delete-remote", path: "c.md" },
	];
	const only = reviewDecisionsFor(ds, "a.md");
	assert.deepEqual(
		only.map((d) => d.path),
		["a.md", "new.md"],
	);
	// Não muta a lista original.
	assert.equal(ds.length, 4);
	assert.deepEqual(reviewDecisionsFor(ds, "zzz.md"), []);
});

test("AUD-15: confirming the review syncs only that path; deferring it syncs nothing", () => {
	assert.deepEqual([...(retryAfterReview("a.md", new Set())?.only ?? [])], ["a.md"]);
	assert.equal(retryAfterReview("a.md", new Set(["a.md"])), null);
	// Adiar outro arquivo não muda nada: a revisão só tinha este.
	assert.deepEqual([...(retryAfterReview("a.md", new Set(["b.md"]))?.only ?? [])], ["a.md"]);
});

test("AUD-15 wiring: retrySkipped decides through retryPlan and never calls sync before it", () => {
	const src = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
	const start = src.indexOf("retrySkipped(path: string)");
	assert.ok(start > 0, "retrySkipped not found");
	const body = src.slice(start, src.indexOf("\n\t}\n", start));
	assert.match(body, /retryPlan\(/);
	assert.ok(body.indexOf("retryPlan(") < body.indexOf("this.sync("), "sync must come after the decision");
	assert.match(body, /reviewBeforeManualSync/);
});

// ---------- AUD-17 ----------

test("AUD-17: clear runs only after the person confirms", async () => {
	let cleared = 0;
	assert.equal(await clearWithConfirm(async () => true, async () => void cleared++), true);
	assert.equal(cleared, 1);
});

test("AUD-17: saying no (or closing the dialog) clears nothing", async () => {
	let cleared = 0;
	assert.equal(await clearWithConfirm(async () => false, async () => void cleared++), false);
	assert.equal(cleared, 0);
});

test("AUD-17 bad input: a dialog that fails counts as no", async () => {
	let cleared = 0;
	assert.equal(
		await clearWithConfirm(
			async () => {
				throw new Error("modal broke");
			},
			async () => void cleared++,
		),
		false,
	);
	assert.equal(cleared, 0);
});

test("AUD-17 attack: two quick taps ask twice and never clear without a yes", async () => {
	let cleared = 0;
	const answers = [false, false];
	const ask = async () => answers.shift() ?? false;
	await Promise.all([clearWithConfirm(ask, async () => void cleared++), clearWithConfirm(ask, async () => void cleared++)]);
	assert.equal(cleared, 0);
});

test("AUD-17 wiring: both screens clear through the confirmed path, none calls clearLog directly", () => {
	for (const f of ["settings-tab.ts", "health.ts"]) {
		const src = readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
		assert.doesNotMatch(src, /\.clearLog\(\)/, `${f} clears without asking`);
		assert.match(src, /clearLogConfirmed\(\)/, `${f} must use clearLogConfirmed`);
	}
});
