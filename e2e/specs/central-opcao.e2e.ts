// "Onde o painel de status abre", escolhido pela tela de configurações no PC (pedido do Lukas,
// 2026-12-25): janela ou painel lateral; o lado só aparece com o painel, com o nome de barra lateral.
import { browser } from "@wdio/globals";
import { describe, it, before, after } from "mocha";
import assert from "node:assert/strict";
import { centralView, collapseSides, openCentral, setPlace } from "../support/central.ts";
import { closeSettings, openDeviceSettings, pick, placeMenus, storedPlace } from "../support/settings.ts";

async function openAndLook() {
	await closeSettings();
	await collapseSides();
	await openCentral();
	return centralView();
}

describe("Central no PC: a opção nas configurações (janela ou painel; o lado só com o painel)", function () {
	before(async function () {
		await browser.reloadObsidian({ vault: "e2e/vault" });
	});
	after(async function () {
		await setPlace("modal");
	});

	it("padrão: janela, sem menu de lado", async function () {
		await openDeviceSettings();
		const m = await placeMenus();
		assert.equal(m.main?.value, "modal", JSON.stringify(m));
		assert.equal(m.side, null);
	});

	it("Painel lateral começa na barra da direita, com as barras como opções", async function () {
		await pick("Where the status panel opens", "panel");
		const m = await placeMenus();
		assert.deepEqual(m.side, { value: "right", options: ["right=Right sidebar", "left=Left sidebar"] }, JSON.stringify(m));
		assert.equal(await storedPlace(), "right");
		const v = await openAndLook();
		assert.equal(v.side, "right", JSON.stringify(v));
		assert.equal(v.sideOpen, true, JSON.stringify(v));
		assert.equal(v.active, true, JSON.stringify(v));
	});

	it("Barra da esquerda vale: a Central abre à esquerda; voltar para a janela esconde o lado", async function () {
		await openDeviceSettings();
		await pick("Panel side", "left");
		assert.equal(await storedPlace(), "left");
		let v = await openAndLook();
		assert.equal(v.side, "left", JSON.stringify(v));
		assert.equal(v.visible, true, JSON.stringify(v));
		await openDeviceSettings();
		await pick("Where the status panel opens", "modal");
		assert.equal((await placeMenus()).side, null);
		v = await openAndLook();
		assert.equal(v.healthModal, true, JSON.stringify(v));
		await browser.keys("Escape");
	});
});
