// PC com janela larga: os botões das janelas continuam lado a lado, numa linha, e funcionam. Mesmo caso
// do S25 (2026-12-24), em português. A janela estreita está em modal-actions.narrow.e2e.ts.
import { browser } from "@wdio/globals";
import { describe, it, before, after } from "mocha";
import assert from "node:assert/strict";
import * as path from "node:path";
import { closeModals, modalFit, openConflict, openDeleteGuard } from "../support/modal-fit.ts";

const RESULTS = process.env.E2E_RESULTS ?? path.resolve("e2e/results");

describe("Janelas no PC largo: botões numa linha e clicáveis", function () {
	before(async function () {
		await browser.reloadObsidian({ vault: "e2e/vault" });
		await browser.executeObsidian(() => localStorage.setItem("language", "pt-BR"));
	});
	after(async function () {
		await browser.executeObsidian(() => localStorage.removeItem("language"));
	});

	it("exclusão em massa: três botões lado a lado numa linha, nada fora da janela; Excluir funciona", async function () {
		const w = await browser.executeObsidian(() => document.documentElement.clientWidth);
		assert.ok(w > 600, `largura ${w}`);
		await openDeleteGuard();
		const fit = await modalFit();
		await browser.saveScreenshot(path.join(RESULTS, "janela-exclusao-pc.png"));
		assert.ok(fit.buttons.includes("Sincronizar sem as exclusões"), `rótulos: ${fit.buttons.join(" | ")}`);
		assert.deepEqual(fit.problems, []);
		const tops = await browser.executeObsidian(() => new Set([...document.querySelectorAll<HTMLElement>(".modal-container .modal .setting-item-control button")].map((b) => Math.round(b.getBoundingClientRect().top))).size);
		assert.equal(tops, 1, "no PC largo os botões deveriam ficar numa linha");
		await browser.$("button=Excluir").click();
		await browser.waitUntil(() => browser.executeObsidian(() => (globalThis as Record<string, unknown>).__guard === "proceed"), { timeout: 5000, timeoutMsg: "o clique em Excluir não funcionou" });
	});

	it("conflito: os quatro botões de Arquivo inteiro cabem na janela", async function () {
		await openConflict();
		assert.deepEqual((await modalFit()).problems, []);
		await closeModals();
	});
});
