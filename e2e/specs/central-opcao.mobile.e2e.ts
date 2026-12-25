// "Onde o painel de status abre", escolhido pela tela de configurações no celular (pedido do Lukas,
// 2026-12-25). Primeiro janela ou painel lateral; o lado só aparece com o painel, com o nome de gaveta
// (no celular as barras laterais abrem puxando da borda). Na beta.12, no Android, escolher esquerda
// ou direita parecia sempre deixar a aba na direita: aqui cada escolha precisa valer, pela tela.
import { browser } from "@wdio/globals";
import { describe, it, before, after } from "mocha";
import assert from "node:assert/strict";
import * as path from "node:path";
import { centralView, collapseSides, openCentral, setPlace } from "../support/central.ts";
import { closeSettings, openDeviceSettings, pick, placeLog, placeMenus, storedPlace } from "../support/settings.ts";

const RESULTS = process.env.E2E_RESULTS ?? path.resolve("e2e/results");

async function openAndLook() {
	await closeSettings();
	await collapseSides();
	await openCentral();
	return centralView();
}

describe("Central no celular: a opção nas configurações (janela ou painel; o lado só com o painel)", function () {
	before(async function () {
		await browser.reloadObsidian({ vault: "e2e/vault" });
	});
	after(async function () {
		await setPlace("modal");
	});

	it("padrão: o menu principal mostra a janela e não há menu de lado; a explicação é curta", async function () {
		await openDeviceSettings();
		const m = await placeMenus();
		assert.deepEqual(m.main, { value: "modal", options: ["modal=Window over the notes (default)", "panel=Side panel"] }, JSON.stringify(m));
		assert.equal(m.side, null, "o menu do lado apareceu sem o painel");
		assert.ok(m.desc.length <= 90, `explicação longa (${m.desc.length}): ${m.desc}`);
	});

	it("escolher Painel lateral mostra o menu do lado com as gavetas; o celular começa na gaveta da esquerda", async function () {
		await pick("Where the status panel opens", "panel");
		const m = await placeMenus();
		await browser.saveScreenshot(path.join(RESULTS, "central-opcao-celular.png"));
		assert.equal(m.main?.value, "panel");
		assert.deepEqual(m.side, { value: "left", options: ["left=Left drawer", "right=Right drawer"] }, JSON.stringify(m));
		assert.equal(await storedPlace(), "left");
		const v = await openAndLook();
		assert.equal(v.side, "left", JSON.stringify(v));
		assert.equal(v.sideOpen, true, JSON.stringify(v));
		assert.equal(v.visible, true, JSON.stringify(v));
	});

	it("escolher Gaveta da direita vale: guarda right e a Central abre na gaveta da direita", async function () {
		await openDeviceSettings();
		await pick("Panel side", "right");
		assert.equal(await storedPlace(), "right");
		const mr = await placeMenus();
		assert.equal(mr.side?.value, "right", JSON.stringify(mr));
		const v = await openAndLook();
		assert.equal(v.side, "right", JSON.stringify(v));
		assert.equal(v.sideOpen, true, JSON.stringify(v));
		assert.equal(v.visible, true, JSON.stringify(v));
	});

	it("voltar para Gaveta da esquerda vale também (não fica preso na direita), e o log registra o pedido e o lugar", async function () {
		await openDeviceSettings();
		await pick("Panel side", "left");
		assert.equal(await storedPlace(), "left");
		const v = await openAndLook();
		assert.equal(v.side, "left", JSON.stringify(v));
		assert.equal(v.visible, true, JSON.stringify(v));
		const log = await placeLog();
		assert.ok(log.some((l) => l.includes("asked left, stored left")), log.join("\n"));
		assert.ok(log.some((l) => l.includes("placed in the left area")), log.join("\n"));
	});

	it("reabrir as configurações mostra o que foi escolhido", async function () {
		await openDeviceSettings();
		const m = await placeMenus();
		assert.equal(m.main?.value, "panel");
		assert.equal(m.side?.value, "left");
	});

	it("voltar para a janela esconde o menu do lado, fecha a aba e Abrir mostra a janela", async function () {
		await pick("Where the status panel opens", "modal");
		const m = await placeMenus();
		assert.equal(m.side, null);
		assert.equal(await storedPlace(), "modal");
		const v = await openAndLook();
		assert.equal(v.healthModal, true, JSON.stringify(v));
		assert.equal(v.leaves, 0, JSON.stringify(v));
		await browser.keys("Escape");
	});
});
