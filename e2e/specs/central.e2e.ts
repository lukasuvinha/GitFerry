// Onde a Central abre, no PC (pedido do Lukas, 2026-12-25). Padrão: uma janela por cima das notas, como a
// de exclusão em massa, que fecha e volta para as notas e não aparece sozinha quando o Obsidian abre.
// Opção: o painel lateral de antes; aí "Abrir" revela a barra lateral e põe a aba em foco.
import { browser } from "@wdio/globals";
import { describe, it, before, after } from "mocha";
import assert from "node:assert/strict";
import * as path from "node:path";
import { centralView, collapseSides, openCentral, setPlace } from "../support/central.ts";

const RESULTS = process.env.E2E_RESULTS ?? path.resolve("e2e/results");

describe("Central no PC: janela por padrão, painel lateral como opção", function () {
	before(async function () {
		await browser.reloadObsidian({ vault: "e2e/vault" });
	});
	after(async function () {
		await setPlace("modal");
	});

	it("ao abrir o Obsidian, a Central não aparece sozinha (nem janela nem aba)", async function () {
		const v = await centralView();
		assert.equal(v.healthModal, false, JSON.stringify(v));
		assert.equal(v.leaves, 0, JSON.stringify(v));
	});

	it("clicar no ícone da Central na faixa abre a janela por cima das notas, visível; Esc fecha e volta para as notas", async function () {
		const ribbon = await browser.$('.side-dock-ribbon-action[aria-label^="Sync status"]');
		await ribbon.click();
		await browser.waitUntil(async () => (await centralView()).healthModal, { timeout: 5000, timeoutMsg: "a janela da Central não abriu" });
		await browser.pause(400);
		const v = await centralView();
		await browser.saveScreenshot(path.join(RESULTS, "central-janela-pc.png"));
		assert.equal(v.visible, true, JSON.stringify(v));
		assert.equal(v.leaves, 0, "abriu uma aba em vez da janela");
		assert.deepEqual(v.overflow, []);
		await browser.keys("Escape");
		await browser.waitUntil(async () => !(await centralView()).healthModal, { timeout: 5000, timeoutMsg: "Esc não fechou a janela" });
	});

	it("abrir duas vezes não empilha duas janelas", async function () {
		await openCentral();
		await openCentral();
		const v = await centralView();
		assert.equal(v.healthModal, true);
		assert.equal(await browser.executeObsidian(() => document.querySelectorAll(".modal.vsg-health-modal").length), 1);
	});

	it("quando uma ação da Central abre uma nota, a janela fecha para a nota ficar à vista", async function () {
		await browser.executeObsidian(async ({ app }) => {
			const f = app.vault.getMarkdownFiles()[0] ?? (await app.vault.create("central-e2e.md", "x"));
			await app.workspace.getLeaf(true).openFile(f);
		});
		await browser.waitUntil(async () => !(await centralView()).healthModal, { timeout: 5000, timeoutMsg: "a janela ficou por cima da nota" });
	});

	it("na janela, uma aba antiga do painel (do layout salvo) é fechada quando o app arruma as abas", async function () {
		await browser.executeObsidian(async ({ app }) => {
			await app.workspace.getRightLeaf(false)!.setViewState({ type: "gitferry-health" });
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			await (app as any).plugins.plugins.gitferry.ensureStatusTab();
		});
		assert.equal((await centralView()).leaves, 0);
	});

	it("painel lateral à direita: com a barra fechada, Abrir revela a barra, foca a aba e a Central fica à vista", async function () {
		await setPlace("right");
		let v = await centralView();
		assert.equal(v.side, "right", JSON.stringify(v));
		await collapseSides();
		v = await centralView();
		assert.equal(v.sideOpen, false, "a barra lateral não fechou para o teste");
		await openCentral();
		v = await centralView();
		await browser.saveScreenshot(path.join(RESULTS, "central-painel-direita-pc.png"));
		assert.equal(v.healthModal, false, "abriu a janela com o painel lateral escolhido");
		assert.equal(v.sideOpen, true, JSON.stringify(v));
		assert.equal(v.active, true, JSON.stringify(v));
		assert.equal(v.visible, true, JSON.stringify(v));
		assert.equal(v.leaves, 1);
	});

	it("voltar para a janela fecha a aba lateral, e Abrir volta a abrir a janela", async function () {
		await setPlace("modal");
		assert.equal((await centralView()).leaves, 0);
		await openCentral();
		assert.equal((await centralView()).healthModal, true);
		await browser.keys("Escape");
	});
});
