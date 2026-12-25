// Botões da Central na janela larga do PC (pedido do Lukas na beta.12, 2026-12-25): na janela por cima das
// notas, Pausar e Revisar ficavam encostados à esquerda, embaixo de "Sincronizar agora", com uma coluna
// vazia à direita. Larga: todos lado a lado, mesma largura, ocupando a linha. Estreita: como estava.
import { browser } from "@wdio/globals";
import { describe, it, before, after } from "mocha";
import assert from "node:assert/strict";
import * as path from "node:path";
import { closeCentral, collapseSides, mainRow, openCentral, setPlace, sideBySide, stacked } from "../support/central.ts";
import { connectFakeGitHub } from "../support/gitferry.ts";

const RESULTS = process.env.E2E_RESULTS ?? path.resolve("e2e/results");

describe("Central no PC: botões principais na janela larga", function () {
	before(async function () {
		await browser.reloadObsidian({ vault: "e2e/vault" });
	});
	after(async function () {
		await setPlace("modal");
	});

	it("sem configuração (Sincronizar agora, Abrir configurações, Revisar): na janela, lado a lado na largura toda", async function () {
		await openCentral();
		const m = await mainRow();
		assert.ok(m, "a linha de botões não apareceu");
		assert.equal(sideBySide(m), null, JSON.stringify(m));
		await closeCentral();
	});

	it("conectado (Sincronizar agora, Pausar, Revisar): na janela, lado a lado na largura toda", async function () {
		await connectFakeGitHub();
		await openCentral();
		const m = await mainRow();
		assert.ok(m);
		assert.deepEqual(m.buttons.map((b) => b.text), ["Sync now", "Pause", "Review"], JSON.stringify(m));
		await browser.saveScreenshot(path.join(RESULTS, "central-botoes-janela-pc.png"));
		assert.equal(sideBySide(m), null, JSON.stringify(m));
		await closeCentral();
	});

	it("no painel lateral estreito, continua empilhado: Sincronizar agora na linha toda, os outros embaixo", async function () {
		await setPlace("right");
		await collapseSides();
		await openCentral();
		const m = await mainRow("leaf");
		assert.ok(m);
		assert.ok(m.rowRight - m.rowLeft < 480, `painel lateral largo demais para o teste: ${m.rowRight - m.rowLeft}`);
		await browser.saveScreenshot(path.join(RESULTS, "central-botoes-painel-pc.png"));
		assert.equal(stacked(m), null, JSON.stringify(m));
	});
});
