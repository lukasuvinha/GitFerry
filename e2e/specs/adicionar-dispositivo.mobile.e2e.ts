// "Adicionar outro dispositivo" no celular emulado: botão "Mostrar QR code" ao lado de "Copiar link". Pedido do Lukas
// na beta.12 (2026-12-25): no Android não aparecia QR nenhum (o original escondia no celular).
import { browser } from "@wdio/globals";
import { describe, it, before, after } from "mocha";
import assert from "node:assert/strict";
import { connectFakeGitHub } from "../support/gitferry.ts";
import { clickQrButton, closeModal, includeToken, openAddDevice, qrState } from "../support/setuplink.ts";

describe("Adicionar outro dispositivo no celular emulado: QR code por botão", function () {
	before(async function () {
		await browser.reloadObsidian({ vault: "e2e/vault" });
		await browser.executeObsidian(() => localStorage.setItem("language", "pt-BR"));
		await connectFakeGitHub();
	});
	after(async function () {
		await browser.executeObsidian(() => localStorage.removeItem("language"));
	});

	it("a janela abre sem QR e com o botão Mostrar QR code (ícone de QR) ao lado de Copiar link", async function () {
		await openAddDevice();
		const s = await qrState();
		assert.equal(s.modal, true);
		assert.equal(s.button, "Mostrar QR code");
		assert.equal(s.buttonIcon, true, "o botão não tem o ícone de QR");
		assert.equal(s.expanded, "false");
		assert.equal(s.qr, false, "o QR já aparece sem clicar");
		assert.equal(s.copyNext, true, "Copiar link não está ao lado");
	});

	it("clicar mostra o QR, dentro da tela; clicar de novo esconde", async function () {
		await clickQrButton();
		let s = await qrState();
		assert.equal(s.qr, true, "o QR não apareceu");
		assert.equal(s.button, "Esconder QR code");
		assert.equal(s.expanded, "true");
		assert.ok(s.qrWidth >= 150, `QR pequeno demais para a câmera: ${s.qrWidth}`);
		assert.ok(s.qrRight <= s.viewport, JSON.stringify(s));
		await clickQrButton();
		s = await qrState();
		assert.equal(s.qr, false);
		assert.equal(s.button, "Mostrar QR code");
	});

	it("com o token incluído, o QR continua disponível e o código de uso único fica só na tela, separado", async function () {
		await includeToken();
		let s = await qrState();
		assert.equal(s.codeShown, true);
		assert.equal(s.qr, false, "o QR apareceu sozinho depois de incluir o token");
		await clickQrButton();
		s = await qrState();
		assert.equal(s.qr, true);
		const codeInsideQrBox = await browser.executeObsidian(() => !!document.querySelector(".vsg-qr-box .vsg-device-code"));
		assert.equal(codeInsideQrBox, false);
		await closeModal();
	});
});
