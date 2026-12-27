// Celular emulado (Obsidian em modo celular, 412x915, toque): o "Personalizado…" da pausa com o dedo.
// Roda só na configuração de celular do wdio.conf.mts.
import { browser } from "@wdio/globals";
import { describe, it, before } from "mocha";
import assert from "node:assert/strict";
import * as path from "node:path";
import { smallTargets } from "../support/central.ts";
import { connectFakeGitHub, syncNow } from "../support/gitferry.ts";
import { minuteOf, pickerState, settle, wheel, wheelHour24 } from "../support/picker.ts";
import { modalStill } from "../support/modal-fit.ts";

const RESULTS = process.env.E2E_RESULTS ?? path.resolve("e2e/results");

/** Um toque de dedo no meio do elemento (antes, rola até ele ficar na tela, como uma pessoa faria). */
async function tap(el: WebdriverIO.Element) {
	await el.scrollIntoView({ block: "center" });
	await browser.action("pointer", { parameters: { pointerType: "touch" } }).move({ origin: el }).down().pause(60).up().perform();
}

describe("Pausa no celular emulado", function () {
	before(async function () {
		await browser.reloadObsidian({ vault: "e2e/vault" });
		await connectFakeGitHub();
		await syncNow();
	});

	it("celular: o Obsidian está na interface de celular e a janela cabe na tela", async function () {
		const info = await browser.executeObsidian(({ app }) => ({
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			mobile: (app as any).isMobile as boolean,
			w: window.innerWidth,
			touch: navigator.maxTouchPoints,
		}));
		console.log(`[e2e] celular emulado: ${JSON.stringify(info)}`);
		assert.equal(info.mobile, true);
		assert.equal(info.w, 412);
	});

	it("celular: tocar abre o Personalizado; dia e minuto escolhidos com o dedo; pausa até o horário escolhido", async function () {
		// Como a pessoa abre no celular: o botão da Central (openHealth), que abre a janela por cima das notas.
		await browser.executeObsidian(async ({ app }) => {
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			const p = (app as any).plugins.plugins.gitferry;
			await p.openHealth();
			// Redesenha (o painel pode ter sido criado antes de o teste conectar o GitHub de mentira).
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			for (const leaf of app.workspace.getLeavesOfType("gitferry-health")) (leaf.view as any).refresh?.();
		});
		// A janela sobe de baixo com animação: tocar antes de ela parar erra o botão.
		await modalStill();
		const pause = await browser.$('.vsg-health .vsg-h-main button[aria-haspopup="menu"]');
		await pause.waitForDisplayed({ timeout: 10_000 });
		await tap(pause);
		await (await browser.$(".menu")).waitForDisplayed({ timeout: 5000 });
		// No celular o menu sobe de baixo da tela com animação: espera o último item (Personalizado…) entrar na tela.
		const items = await browser.$$(".menu .menu-item");
		const custom = items[items.length - 1];
		await browser.waitUntil(() => custom.isDisplayed({ withinViewport: true }), { timeout: 5000, timeoutMsg: "o menu não subiu" });
		await browser.pause(300);
		await browser.saveScreenshot(path.join(RESULTS, "pausa-menu-celular-emulado.png"));
		await tap(custom);
		const modal = await browser.$(".vsg-pause-modal");
		await modal.waitForDisplayed({ timeout: 5000 });
		await settle();

		// Cabe na tela: nada do calendário nem das roletas passa da largura do celular.
		const fit = await browser.executeObsidian(() => {
			const right = (sel: string) => Math.round(document.querySelector(`.vsg-pause-modal ${sel}`)!.getBoundingClientRect().right);
			const day = document.querySelector(".vsg-pause-modal .vsg-cal-day")!.getBoundingClientRect();
			return { w: window.innerWidth, grid: right(".vsg-cal-grid"), wheels: right(".vsg-wheels"), day: Math.round(day.width) };
		});
		assert.ok(fit.grid <= fit.w && fit.wheels <= fit.w, JSON.stringify(fit));
		assert.ok(fit.day >= 48, `alvo de toque de pelo menos 48 px (veio ${fit.day})`);
		assert.deepEqual(await smallTargets(".vsg-pause-modal", 48), []);
		await browser.saveScreenshot(path.join(RESULTS, "pausa-calendario-celular-emulado.png"));

		// Dedo no calendário: o segundo dia permitido.
		const days = await modal.$$(".vsg-cal-day:not([disabled])");
		await tap(days[1]);
		let s = await pickerState();
		const chosenDay = s.selectedDay;
		assert.notEqual(chosenDay, "");

		// Dedo na roleta dos minutos: arrastar para cima rola a lista (o próprio navegador) e ela encaixa num item.
		const m0 = minuteOf(s);
		const mw = await wheel("Minute");
		await mw.scrollIntoView({ block: "center" });
		await browser
			.action("pointer", { parameters: { pointerType: "touch" } })
			.move({ origin: mw })
			.down()
			.move({ origin: mw, y: -40, duration: 150 })
			.move({ origin: mw, y: -90, duration: 150 })
			.pause(150)
			.up()
			.perform();
		await settle();
		s = await pickerState();
		assert.ok(minuteOf(s) > m0, `o dedo mudou o minuto (${m0} → ${minuteOf(s)})`);
		// Encaixe: a rolagem para exatamente num item (múltiplo da altura do item).
		const snapped = await browser.executeObsidian(() => {
			const w = document.querySelector<HTMLElement>('.vsg-pause-modal .vsg-wheel[aria-label="Minute"]')!;
			const h = w.querySelector<HTMLElement>(".vsg-wheel-item")!.offsetHeight;
			return Math.abs(w.scrollTop / h - Math.round(w.scrollTop / h)) < 0.05;
		});
		assert.equal(snapped, true, "a roleta encaixou num item");

		const want = { day: chosenDay, h: wheelHour24(s), m: minuteOf(s) };
		await tap(await modal.$("button.mod-cta"));
		await browser.waitUntil(() => browser.executeObsidian(() => !!document.querySelector(".vsg-health .vsg-h-paused")), { timeout: 5000, timeoutMsg: "não pausou" });
		const end = await browser.executeObsidian(({ app }) => {
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			const d = new Date((app as any).plugins.plugins.gitferry.pausedUntil() as number);
			return { day: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`, h: d.getHours(), m: d.getMinutes() };
		});
		assert.deepEqual(end, want);
		await browser.saveScreenshot(path.join(RESULTS, "pausa-calendario-celular-emulado-pausado.png"));
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		await browser.executeObsidian(({ app }) => (app as any).plugins.plugins.gitferry.pauseSync(null));
	});
});
