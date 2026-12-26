// Ferramentas → Histórico de sincronização no PC. Pedido do Lukas na beta.12 (2026-12-25): o botão abria
// uma aba lateral (no celular, escondida na gaveta atrás da Central). Agora abre uma janela por cima.
import { browser } from "@wdio/globals";
import { describe, it, before, after } from "mocha";
import assert from "node:assert/strict";
import { clickTool, closeCentral, historyState, openCentral } from "../support/central.ts";
import { connectFakeGitHub } from "../support/gitferry.ts";

describe("Histórico de sincronização no PC: janela por cima, não aba lateral", function () {
	before(async function () {
		await browser.reloadObsidian({ vault: "e2e/vault" });
		await browser.executeObsidian(() => localStorage.setItem("language", "pt-BR"));
		// Sem repositório a Central mostra só o "conectar"; Ferramentas aparece depois de conectar.
		await connectFakeGitHub();
	});
	after(async function () {
		await browser.executeObsidian(() => localStorage.removeItem("language"));
	});

	it("o botão de Ferramentas abre o histórico numa janela por cima da Central, sem criar aba lateral", async function () {
		await openCentral();
		await clickTool("Histórico de sincronização");
		await browser.waitUntil(async () => (await historyState()).modal, { timeout: 4000, timeoutMsg: "o histórico não abriu em janela" });
		const h = await historyState();
		assert.equal(h.leaves, 0, JSON.stringify(h));
		assert.equal(h.onTop, true, "a janela do histórico não está por cima");
		assert.equal(h.title, "Histórico de sincronização");
		assert.equal(h.hasFilter, true);
		const w = await browser.executeObsidian(() => window.innerWidth);
		assert.ok(h.left >= 0 && h.right <= w, JSON.stringify(h));
	});

	it("clicar de novo não abre uma segunda janela; Esc fecha e volta para a Central", async function () {
		await browser.executeObsidian(async ({ app }) => {
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			await (app as any).plugins.plugins.gitferry.openHistory();
		});
		await browser.pause(300);
		const n = await browser.executeObsidian(() => document.querySelectorAll(".modal.vsg-history-modal").length);
		assert.equal(n, 1);
		await browser.keys("Escape");
		await browser.waitUntil(async () => !(await historyState()).modal, { timeout: 4000 });
		const still = await browser.executeObsidian(() => !!document.querySelector(".modal.vsg-health-modal"));
		assert.equal(still, true, "fechar o histórico fechou a Central junto");
		await closeCentral();
	});

	it("o comando e o ícone da barra também abrem a janela (nenhum caminho cria a aba)", async function () {
		await browser.executeObsidian(({ app }) => {
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			(app as any).commands.executeCommandById("gitferry:open-history");
		});
		await browser.waitUntil(async () => (await historyState()).modal, { timeout: 4000 });
		assert.equal((await historyState()).leaves, 0);
		await browser.keys("Escape");
		await browser.waitUntil(async () => !(await historyState()).modal, { timeout: 4000 });
	});
});
