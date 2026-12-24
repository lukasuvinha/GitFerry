// Celular emulado (412 px, interface de celular, toque): os botões das janelas cabem na tela, sem corte,
// e o toque cai neles. Caso do S25 (2026-12-24): "Exclusão em massa detectada" em português, com o
// primeiro botão cortado pela esquerda e "Sincronizar sem as exclusões" e "Excluir" passando da borda.
import { browser } from "@wdio/globals";
import { describe, it, before, after } from "mocha";
import assert from "node:assert/strict";
import * as path from "node:path";
import { closeModals, modalFit, openConflict, openDeleteGuard } from "../support/modal-fit.ts";

const RESULTS = process.env.E2E_RESULTS ?? path.resolve("e2e/results");

describe("Janelas no celular emulado: botões cabem na tela", function () {
	before(async function () {
		await browser.reloadObsidian({ vault: "e2e/vault" });
		// Português, como no S25: os rótulos mais longos ("Sincronizar sem as exclusões").
		await browser.executeObsidian(() => localStorage.setItem("language", "pt-BR"));
	});
	after(async function () {
		await browser.executeObsidian(() => localStorage.removeItem("language"));
	});

	it("exclusão em massa (38 arquivos): três botões dentro da tela, empilhados, sem texto cortado, e o toque funciona", async function () {
		await openDeleteGuard();
		const fit = await modalFit();
		await browser.saveScreenshot(path.join(RESULTS, "janela-exclusao-celular.png"));
		console.log(`[e2e] exclusão em massa no celular: ${JSON.stringify(fit)}`);
		assert.ok(fit.width <= 412, `largura ${fit.width}`);
		assert.ok(fit.buttons.includes("Sincronizar sem as exclusões"), `rótulos: ${fit.buttons.join(" | ")}`);
		assert.deepEqual(fit.problems, []);
		// Empilhados: cada botão da linha numa altura diferente, todos com a mesma largura.
		const rows = await browser.executeObsidian(() => {
			const bs = [...document.querySelectorAll<HTMLElement>(".modal-container .modal .setting-item-control button")];
			return { tops: new Set(bs.map((b) => Math.round(b.getBoundingClientRect().top))).size, widths: new Set(bs.map((b) => Math.round(b.getBoundingClientRect().width))).size, n: bs.length };
		});
		assert.equal(rows.n, 3);
		assert.equal(rows.tops, 3, "os botões não estão empilhados");
		assert.equal(rows.widths, 1, "os botões empilhados têm larguras diferentes");
		// Toque de dedo no primeiro botão (o que aparecia cortado): cancela.
		const first = (await browser.$$(".modal-container .modal .setting-item-control button"))[0];
		await first.scrollIntoView({ block: "center" });
		await browser.action("pointer", { parameters: { pointerType: "touch" } }).move({ origin: first }).down().pause(60).up().perform();
		await browser.waitUntil(() => browser.executeObsidian(() => (globalThis as Record<string, unknown>).__guard === "cancel"), { timeout: 5000, timeoutMsg: "o toque no primeiro botão não cancelou" });
	});

	it("conflito: os quatro botões de Arquivo inteiro cabem na tela", async function () {
		await openConflict();
		const fit = await modalFit();
		await browser.saveScreenshot(path.join(RESULTS, "janela-conflito-celular.png"));
		assert.ok(fit.buttons.length >= 4, `botões: ${fit.buttons.join(" | ")}`);
		assert.deepEqual(fit.problems, []);
		await closeModals();
	});
});
