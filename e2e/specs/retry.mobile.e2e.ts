// 062: rede caindo no celular emulado (Obsidian em modo celular, 412x915, toque), o caso do log da beta.8
// no Android: o Wi-Fi cai por um instante, o sync falha, e a pessoa vê no painel (gaveta lateral) quando
// o plugin vai tentar de novo; quando a rede volta, ele tenta sozinho. Roda só na configuração de celular.
import { browser } from "@wdio/globals";
import { describe, it, before, after } from "mocha";
import assert from "node:assert/strict";
import * as path from "node:path";
import { connectFakeGitHub, syncNow } from "../support/gitferry.ts";
import { githubFails, retryView, setOnline } from "../support/network.ts";
import { modalStill } from "../support/modal-fit.ts";

const RESULTS = process.env.E2E_RESULTS ?? path.resolve("e2e/results");

/** Um toque de dedo no meio do elemento (antes, rola até ele ficar na tela). */
async function tap(el: WebdriverIO.Element) {
	await el.scrollIntoView({ block: "center" });
	await browser.action("pointer", { parameters: { pointerType: "touch" } }).move({ origin: el }).down().pause(60).up().perform();
}

describe("Rede caindo no celular emulado", function () {
	before(async function () {
		await browser.reloadObsidian({ vault: "e2e/vault" });
		await connectFakeGitHub();
		await syncNow();
		await browser.executeObsidian(async ({ app }) => {
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			await (app as any).plugins.plugins.gitferry.openHealth();
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			for (const leaf of app.workspace.getLeavesOfType("gitferry-health")) (leaf.view as any).refresh?.();
		});
		await (await browser.$(".vsg-health .vsg-h-main")).waitForDisplayed({ timeout: 10_000 });
		// A Central abre como janela que sobe de baixo: espera parar antes de tocar.
		await modalStill();
	});

	after(async function () {
		await githubFails(false);
		await setOnline(true);
	});

	it("celular: Wi-Fi cai, o toque em Sincronizar agora falha, e o cartão diz quando tenta sozinho (cabe na tela)", async function () {
		const how = await setOnline(false);
		console.log(`[e2e] celular: rede derrubada por ${how}`);
		await githubFails(true);
		// O botão Sincronizar agora do painel, com o dedo.
		const syncBtn = await (await browser.$(".vsg-health")).$("button=Sync now");
		await tap(syncBtn);
		await browser.waitUntil(async () => (await retryView()).plan.kind === "scheduled", { timeout: 10_000, timeoutMsg: "a falha não agendou a nova tentativa" });
		const v = await retryView();
		assert.match(v.card, /^It will try again by itself at /);
		assert.deepEqual(v.cardButtons.filter((b) => /try again/i.test(b)), []);
		const card = await browser.$(".vsg-health .vsg-h-error .vsg-h-retry");
		await card.scrollIntoView({ block: "center" });
		const fit = await browser.executeObsidian(() => {
			const r = document.querySelector(".vsg-health .vsg-h-error")!.getBoundingClientRect();
			return { w: window.innerWidth, left: Math.round(r.left), right: Math.round(r.right) };
		});
		assert.ok(fit.left >= 0 && fit.right <= fit.w, `o cartão cabe na largura do celular: ${JSON.stringify(fit)}`);
		await browser.pause(300);
		await browser.saveScreenshot(path.join(RESULTS, "rede-caiu-cartao-celular-emulado.png"));
	});

	it("celular: a rede volta e a nova tentativa roda sozinha; o cartão some", async function () {
		await githubFails(false);
		await setOnline(true);
		await browser.waitUntil(async () => (await retryView()).lastRuns.at(-1)?.trigger === "retry", { timeout: 20_000, timeoutMsg: "a nova tentativa não rodou" });
		const v = await retryView();
		assert.match(v.lastRuns.at(-1)!.result, /^(ok|upToDate)$/);
		assert.equal(v.card, "");
		await browser.saveScreenshot(path.join(RESULTS, "rede-voltou-celular-emulado.png"));
	});
});
