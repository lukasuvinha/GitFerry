// Onde a Central abre, no celular emulado (412 px, interface de celular, toque). Pedido do Lukas
// (2026-12-25): no Android, "Abrir" mexia na aba escondida na gaveta lateral e nada mudava na tela.
// Padrão agora: janela por cima das notas. Com o painel lateral escolhido, "Abrir" abre a gaveta e foca a aba.
import { browser } from "@wdio/globals";
import { describe, it, before, after } from "mocha";
import assert from "node:assert/strict";
import * as path from "node:path";
import { centralView, collapseSides, mainRow, openCentral, setPlace, stacked } from "../support/central.ts";
import { connectFakeGitHub } from "../support/gitferry.ts";

const RESULTS = process.env.E2E_RESULTS ?? path.resolve("e2e/results");

describe("Central no celular emulado: janela por padrão; painel lateral revelado", function () {
	before(async function () {
		await browser.reloadObsidian({ vault: "e2e/vault" });
		await browser.executeObsidian(() => localStorage.setItem("language", "pt-BR"));
	});
	after(async function () {
		await setPlace("modal");
		await browser.executeObsidian(() => localStorage.removeItem("language"));
	});

	it("ao abrir o Obsidian no celular, a Central não aparece sozinha e não há aba dela na gaveta", async function () {
		const v = await centralView();
		assert.equal(v.width, 412);
		assert.equal(v.healthModal, false, JSON.stringify(v));
		assert.equal(v.leaves, 0, JSON.stringify(v));
	});

	it("Abrir mostra a janela na tela, sem nada passar da largura; o X fecha e volta para as notas", async function () {
		await collapseSides();
		await openCentral();
		const v = await centralView();
		await browser.saveScreenshot(path.join(RESULTS, "central-janela-celular.png"));
		console.log(`[e2e] central no celular (janela): ${JSON.stringify(v)}`);
		assert.equal(v.healthModal, true, JSON.stringify(v));
		assert.equal(v.visible, true, JSON.stringify(v));
		assert.deepEqual(v.overflow, []);
		// Toca onde o X aparece (canto de cima, à direita da janela), como o dedo faria.
		const x = await browser.executeObsidian(() => {
			const m = document.querySelector<HTMLElement>(".modal.vsg-health-modal")!.getBoundingClientRect();
			const cands = [...document.querySelectorAll<HTMLElement>(".modal-container .modal-close-button, .modal-container [aria-label='Close'], .modal-container .modal-header-button")];
			const el = cands.find((c) => c.getBoundingClientRect().width > 0) ?? null;
			const r = el?.getBoundingClientRect();
			return r ? { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), cls: el!.className } : { x: Math.round(m.right - 34), y: Math.round(m.top + 34), cls: "(posição do X na captura)" };
		});
		console.log(`[e2e] central no celular: X em ${JSON.stringify(x)}`);
		await browser.action("pointer", { parameters: { pointerType: "touch" } }).move({ x: x.x, y: x.y, origin: "viewport" }).down().pause(60).up().perform();
		await browser.waitUntil(async () => !(await centralView()).healthModal, { timeout: 5000, timeoutMsg: "o X não fechou a janela" });
	});

	it("na janela do celular os botões continuam empilhados: Sincronizar agora na linha toda, Pausar e Revisar embaixo", async function () {
		await connectFakeGitHub();
		await openCentral();
		const m = await mainRow();
		assert.ok(m);
		await browser.saveScreenshot(path.join(RESULTS, "central-botoes-celular.png"));
		assert.equal(stacked(m), null, JSON.stringify(m));
		await browser.keys("Escape");
		await browser.waitUntil(async () => !(await centralView()).healthModal, { timeout: 5000 });
	});

	it("painel lateral à esquerda: com a gaveta fechada, Abrir abre a gaveta, foca a aba e a Central fica à vista", async function () {
		await setPlace("left");
		await collapseSides();
		let v = await centralView();
		assert.equal(v.side, "left", JSON.stringify(v));
		assert.equal(v.sideOpen, false, "a gaveta não fechou para o teste");
		await openCentral();
		v = await centralView();
		await browser.saveScreenshot(path.join(RESULTS, "central-painel-celular.png"));
		console.log(`[e2e] central no celular (painel lateral): ${JSON.stringify(v)}`);
		assert.equal(v.healthModal, false);
		assert.equal(v.sideOpen, true, JSON.stringify(v));
		assert.equal(v.active, true, JSON.stringify(v));
		assert.equal(v.visible, true, JSON.stringify(v));
	});
});
