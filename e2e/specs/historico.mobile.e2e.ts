// Ferramentas → Histórico de sincronização no celular emulado. No S25 (beta.12) o botão abria uma aba na
// gaveta da esquerda, atrás da Central, e parecia não fazer nada. Agora é uma folha por cima, abaixo da
// barra de status, que fecha arrastando para baixo como a Central.
import { browser } from "@wdio/globals";
import { describe, it, before, after } from "mocha";
import assert from "node:assert/strict";
import { clickTool, fakeStatusBar, historyState, historyTitlePoint, openCentral, touchDrag } from "../support/central.ts";
import { connectFakeGitHub } from "../support/gitferry.ts";

describe("Histórico de sincronização no celular emulado: folha por cima", function () {
	before(async function () {
		await browser.reloadObsidian({ vault: "e2e/vault" });
		await browser.executeObsidian(() => localStorage.setItem("language", "pt-BR"));
		// Sem repositório a Central mostra só o "conectar"; Ferramentas aparece depois de conectar.
		await connectFakeGitHub();
	});
	after(async function () {
		await fakeStatusBar(null);
		await browser.executeObsidian(() => localStorage.removeItem("language"));
	});

	it("o botão de Ferramentas abre a folha do histórico na tela, abaixo da barra de status, sem aba na gaveta", async function () {
		await fakeStatusBar(32);
		await openCentral();
		await clickTool("Histórico de sincronização");
		await browser.waitUntil(async () => (await historyState()).modal, { timeout: 4000, timeoutMsg: "o histórico não abriu" });
		await browser.pause(400);
		const h = await historyState();
		const vh = await browser.executeObsidian(() => window.innerHeight);
		assert.equal(h.leaves, 0, JSON.stringify(h));
		assert.equal(h.onTop, true);
		assert.ok(h.top >= 32 - 1, `a folha passa da barra de status: ${JSON.stringify(h)}`);
		assert.ok(h.titleTop >= 32, `título embaixo da barra de status: ${JSON.stringify(h)}`);
		assert.ok(Math.abs(h.bottom - vh) <= 2, `a folha não vai até o fim da tela: ${JSON.stringify(h)} vh=${vh}`);
		assert.ok(h.left <= 1 && h.right >= 411, `a folha não ocupa a largura: ${JSON.stringify(h)}`);
	});

	it("arrastar o título para baixo fecha o histórico e volta para a Central", async function () {
		const p = await historyTitlePoint();
		await touchDrag(p.x, p.y, 320);
		await browser.waitUntil(async () => !(await historyState()).modal, { timeout: 4000, timeoutMsg: "arrastar não fechou o histórico" });
		const central = await browser.executeObsidian(() => !!document.querySelector(".modal.vsg-health-modal"));
		assert.equal(central, true);
		await browser.keys("Escape");
	});
});
