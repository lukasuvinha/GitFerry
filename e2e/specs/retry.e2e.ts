// 062: rede caindo no meio do sync, no Obsidian de verdade (computador).
// O log da beta.8 no Android mostrou: sem resposta do GitHub às 19:45, o "Tentar de novo" do cartão
// falhando de novo às 19:46 e o "Sincronizar agora" funcionando logo depois. Aqui:
// - a falha agenda a nova tentativa sozinha e o cartão diz quando (sem botão "Tentar de novo");
// - tentar de novo na hora, com a rede ainda fora, falha do mesmo jeito e não trava nada (a espera cresce);
// - a nova tentativa que acha o aparelho sem rede não desiste: agenda a próxima;
// - quando a rede volta (evento "online"), a nova tentativa roda em segundos e o cartão some;
// - pausado, não agenda e o cartão diz o porquê;
// - o diagnóstico mostra a última falha mesmo depois de resolvida.
import { browser } from "@wdio/globals";
import { describe, it, before, after } from "mocha";
import assert from "node:assert/strict";
import * as path from "node:path";
import { connectFakeGitHub, syncNow } from "../support/gitferry.ts";
import { diagnostics, githubFails, retryView, setOnline } from "../support/network.ts";

const RESULTS = process.env.E2E_RESULTS ?? path.resolve("e2e/results");

async function openPanel() {
	await browser.executeObsidian(async ({ app }) => {
		const leaf = app.workspace.getLeavesOfType("gitferry-health")[0] ?? app.workspace.getLeaf("tab");
		await leaf.setViewState({ type: "gitferry-health", active: true });
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		(leaf.view as any).refresh?.();
	});
	await browser.waitUntil(() => browser.executeObsidian(() => !!document.querySelector(".vsg-health .vsg-h-main")), { timeout: 10_000 });
}

/** Sync manual que pode falhar (o botão Sincronizar agora não lança: o erro vai para o cartão). */
async function manualSync() {
	await browser.executeObsidian(async ({ app }) => {
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		await (app as any).plugins.plugins.gitferry.sync("manual");
	});
}

describe("Rede caindo: nova tentativa automática", function () {
	before(async function () {
		await browser.reloadObsidian({ vault: "e2e/vault" });
		await connectFakeGitHub();
		await syncNow();
		await openPanel();
	});

	after(async function () {
		await githubFails(false);
		await setOnline(true);
	});

	it("queda de rede: o sync falha, o cartão diz quando tenta sozinho e não tem mais o botão Tentar de novo", async function () {
		const how = await setOnline(false);
		console.log(`[e2e] rede derrubada por: ${how}`);
		await githubFails(true);
		await manualSync();
		const v = await retryView();
		console.log(`[e2e] depois da falha: ${JSON.stringify(v)}`);
		assert.equal(v.plan.kind, "scheduled");
		assert.equal(v.plan.attempt, 1);
		assert.ok(v.inSec >= 55 && v.inSec <= 60, `primeira espera ~1 min (veio ${v.inSec} s)`);
		assert.match(v.card, /^It will try again by itself at .+\. To try now, tap Sync now at the top of the panel\.$/);
		assert.deepEqual(v.cardButtons.filter((b) => /try again/i.test(b)), [], "sem botão Tentar de novo no cartão");
		assert.match(v.next, /trying again after a failure/, "o Próximo sync diz que é a nova tentativa");
		// O erro do Android agora é "sem conexão", não "falha" genérica.
		const title = await browser.executeObsidian(() => document.querySelector(".vsg-health .vsg-h-error .vsg-h-title")?.textContent ?? "");
		assert.match(title, /connection|reach|offline/i, title);
		await browser.saveScreenshot(path.join(RESULTS, "rede-caiu-cartao-pc.png"));
	});

	it("tentar de novo na hora, com a rede ainda fora: falha igual, nada fica travado e a espera cresce", async function () {
		await manualSync();
		const v = await retryView();
		assert.equal(v.syncing, false, "a trava do sync foi liberada");
		assert.deepEqual(v.lastRuns.slice(-2).map((r) => r.result), ["error", "error"], "rodou de verdade (não ficou na fila)");
		assert.equal(v.plan.attempt, 2);
		assert.ok(v.inSec >= 115 && v.inSec <= 120, `segunda espera ~2 min (veio ${v.inSec} s)`);
	});

	it("a nova tentativa que acha o aparelho sem rede não desiste: agenda a próxima, com espera maior", async function () {
		// Antecipa o relógio da nova tentativa para daqui a 300 ms (o mesmo caminho do agendamento).
		await browser.executeObsidian(({ app }) => {
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			const p = (app as any).plugins.plugins.gitferry;
			p.applyRetry({ ...p.retryPlan, at: Date.now() + 300 });
		});
		await browser.waitUntil(async () => (await retryView()).plan.attempt === 3, { timeout: 5000, timeoutMsg: "a nova tentativa não reagendou" });
		const v = await retryView();
		assert.equal(v.plan.kind, "scheduled");
		assert.ok(v.inSec >= 295 && v.inSec <= 300, `terceira espera ~5 min (veio ${v.inSec} s)`);
		const status = await browser.executeObsidian(({ app }) => (app as any).plugins.plugins.gitferry.baseStatus as string); // eslint-disable-line @typescript-eslint/no-explicit-any
		assert.equal(status, "offline");
	});

	it("a rede volta: a nova tentativa roda sozinha em segundos, o sync funciona e o cartão some", async function () {
		await githubFails(false);
		const t0 = Date.now();
		await setOnline(true);
		await browser.waitUntil(async () => (await retryView()).lastRuns.at(-1)?.trigger === "retry", { timeout: 20_000, timeoutMsg: "a nova tentativa não rodou depois do evento online" });
		const took = Math.round((Date.now() - t0) / 1000);
		const v = await retryView();
		console.log(`[e2e] rede voltou: nova tentativa em ${took} s; ${JSON.stringify(v.lastRuns)}`);
		assert.ok(took <= 12, `veio em ${took} s`);
		assert.match(v.lastRuns.at(-1)!.result, /^(ok|upToDate)$/);
		assert.equal(v.plan.kind, "none");
		assert.equal(v.card, "", "o cartão de erro sumiu");
		const lastLabel = await browser.executeObsidian(() => document.querySelector(".vsg-health")?.textContent ?? "");
		assert.match(lastLabel, /automatic retry/, "o último sync aparece como nova tentativa automática");
	});

	it("diagnóstico: depois da falha resolvida, Last error mostra a última falha com hora (não só 'none')", async function () {
		const d = await diagnostics();
		const line = d.split("\n").find((l) => l.startsWith("Last error:")) ?? "";
		console.log(`[e2e] ${line}`);
		assert.match(line, /^Last error: none now · last failure \d{4}-\d\d-\d\dT[\d:.]+Z \((manual|retry)\): .*UnknownHostException/);
		assert.match(d, /^Auto retry: none$/m);
		assert.match(d, /Automatic retry at /, "o log registra o agendamento");
	});

	it("pausado: a falha de um sync manual não agenda nada e o cartão diz por quê", async function () {
		await browser.executeObsidian(({ app }) => (app as any).plugins.plugins.gitferry.pauseSync(null)); // eslint-disable-line @typescript-eslint/no-explicit-any
		await githubFails(true);
		await manualSync();
		const v = await retryView();
		assert.equal(v.plan.kind, "paused");
		assert.match(v.card, /^Sync is paused, so it won't try again by itself\./);
		await githubFails(false);
		await browser.executeObsidian(({ app }) => (app as any).plugins.plugins.gitferry.resumeSync()); // eslint-disable-line @typescript-eslint/no-explicit-any
		await browser.waitUntil(async () => (await retryView()).card === "", { timeout: 10_000, timeoutMsg: "o sync de retomada não limpou o cartão" });
	});
});
