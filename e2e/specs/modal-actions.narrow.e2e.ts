// PC numa tela de 360 px (interface de computador; configuração "narrow" do wdio.conf.mts): os botões das
// janelas empilham, sem sair da tela nem cortar texto, e o clique funciona. Mesmo caso do S25, em português.
import { browser } from "@wdio/globals";
import { describe, it, before, after } from "mocha";
import assert from "node:assert/strict";
import * as path from "node:path";
import { closeModals, modalFit, openConflict, openDeleteGuard } from "../support/modal-fit.ts";

const RESULTS = process.env.E2E_RESULTS ?? path.resolve("e2e/results");

describe("Janelas no PC estreito (360 px): botões cabem na tela", function () {
	before(async function () {
		await browser.reloadObsidian({ vault: "e2e/vault" });
		await browser.executeObsidian(() => localStorage.setItem("language", "pt-BR"));
	});
	after(async function () {
		await browser.executeObsidian(() => localStorage.removeItem("language"));
	});

	it("estreito: a tela tem 360 px e a interface é a de computador", async function () {
		const info = await browser.executeObsidian(({ app }) => ({ w: document.documentElement.clientWidth, mobile: (app as unknown as { isMobile: boolean }).isMobile }));
		console.log(`[e2e] PC estreito: ${JSON.stringify(info)}`);
		assert.ok(info.w <= 360, `largura ${info.w}`);
		assert.equal(info.mobile, false);
	});

	it("exclusão em massa: botões empilhados dentro da tela, sem texto cortado; Sincronizar sem as exclusões funciona", async function () {
		await openDeleteGuard();
		const fit = await modalFit();
		await browser.saveScreenshot(path.join(RESULTS, "janela-exclusao-pc-estreito.png"));
		console.log(`[e2e] exclusão em massa no PC estreito: ${JSON.stringify(fit)}`);
		assert.ok(fit.buttons.includes("Sincronizar sem as exclusões"), `rótulos: ${fit.buttons.join(" | ")}`);
		assert.deepEqual(fit.problems, []);
		await browser.$("button=Sincronizar sem as exclusões").click();
		await browser.waitUntil(() => browser.executeObsidian(() => (globalThis as Record<string, unknown>).__guard === "skip"), { timeout: 5000, timeoutMsg: "o clique em Sincronizar sem as exclusões não funcionou" });
	});

	it("conflito: os quatro botões de Arquivo inteiro cabem na tela", async function () {
		await openConflict();
		const fit = await modalFit();
		await browser.saveScreenshot(path.join(RESULTS, "janela-conflito-pc-estreito.png"));
		assert.deepEqual(fit.problems, []);
		await closeModals();
	});
});
