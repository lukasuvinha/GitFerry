// Pausa com opções, no Obsidian de verdade: o botão "Pausar" abre um menu (30 min, 1 h, até amanhã, até eu
// retomar, personalizado); pausado, o cartão diz até quando e o botão vira "Retomar"; a pausa sobrevive a
// reiniciar o Obsidian. Larguras de celular (412 px) e PC (1100 px), com capturas em e2e/results/pausa-*.png.
import { browser } from "@wdio/globals";
import { describe, it, before } from "mocha";
import assert from "node:assert/strict";
import * as path from "node:path";
import { connectFakeGitHub, syncNow } from "../support/gitferry.ts";

const RESULTS = process.env.E2E_RESULTS ?? path.resolve("e2e/results");

async function openPanel(width: number) {
	await browser.executeObsidian(async ({ app }, w: number) => {
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		const ws = app.workspace as any;
		ws.leftSplit?.collapse?.();
		ws.rightSplit?.collapse?.();
		const leaf = app.workspace.getLeavesOfType("gitferry-health")[0] ?? app.workspace.getLeaf("tab");
		await leaf.setViewState({ type: "gitferry-health", active: true });
		// Redesenha o painel (ele pode ter sido aberto antes de o teste conectar o GitHub de mentira).
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		(leaf.view as any).refresh?.();
		const v = document.querySelector(".vsg-health") as HTMLElement | null;
		if (v) {
			v.style.width = `${w}px`;
			v.style.maxWidth = `${w}px`;
		}
	}, width);
	await browser.waitUntil(() => browser.executeObsidian(() => !!document.querySelector(".vsg-health .vsg-h-main")), { timeout: 10_000 });
}

/** Botão do grupo principal pelo texto. */
async function mainButton(text: string) {
	const buttons = await browser.$$(".vsg-health .vsg-h-main button");
	for (const b of buttons) if ((await b.getText()) === text) return b;
	throw new Error(`botão "${text}" não encontrado`);
}

const panelState = () =>
	browser.executeObsidian(() => ({
		paused: document.querySelector(".vsg-health .vsg-h-paused")?.textContent ?? null,
		buttons: [...document.querySelectorAll(".vsg-health .vsg-h-main button")].map((b) => b.textContent ?? ""),
	}));

async function pickMenu(title: string) {
	await (await browser.$(".menu")).waitForDisplayed({ timeout: 5000 });
	const items = await browser.$$(".menu .menu-item");
	for (const it of items) if ((await it.$(".menu-item-title").getText()) === title) return it.click();
	throw new Error(`item "${title}" não está no menu`);
}

describe("Pausa com opções", function () {
	before(async function () {
		await browser.reloadObsidian({ vault: "e2e/vault" });
		await connectFakeGitHub();
		await syncNow();
	});

	// Independe do idioma (roda também com E2E_LANG=pt_BR.UTF-8): mostra como o Obsidian desenha os campos nativos
	// de data e hora no idioma do sistema. No PC o formato segue o idioma (en-US 12 h, pt-BR 24 h).
	it("campos nativos: formato de data e hora no idioma do sistema (captura)", async function () {
		await openPanel(412);
		await (await browser.$('.vsg-health .vsg-h-main button[aria-haspopup="menu"]')).click();
		await (await browser.$(".menu")).waitForDisplayed({ timeout: 5000 });
		await (await browser.$$(".menu .menu-item"))[4].click();
		const modal = await browser.$(".vsg-pause-modal");
		await modal.waitForDisplayed({ timeout: 5000 });
		const shown = await browser.executeObsidian(() => {
			const [d, t] = [...document.querySelectorAll(".vsg-pause-modal input")] as HTMLInputElement[];
			d.value = "2026-12-24";
			t.value = "15:30";
			return {
				lang: navigator.language,
				intlHour: new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions().hourCycle,
				valueSent: `${d.value} ${t.value}`,
			};
		});
		console.log(`[e2e] campos nativos no idioma do sistema: ${JSON.stringify(shown)}`);
		assert.equal(shown.valueSent, "2026-12-24 15:30", "o valor entregue não depende do formato da tela");
		await browser.saveScreenshot(path.join(RESULTS, `pausa-personalizado-formato-${shown.lang}.png`));
		await browser.keys("Escape");
		await browser.waitUntil(async () => !(await modal.isExisting()) || !(await modal.isDisplayed()), { timeout: 5000 });
	});

	for (const size of [
		{ name: "celular", w: 412 },
		{ name: "pc", w: 1100 },
	]) {
		it(`${size.name}: Pausar abre o menu com as 5 opções e 1 hora mostra "Paused until"`, async function () {
			await openPanel(size.w);
			await (await mainButton("Pause")).click();
			await (await browser.$(".menu")).waitForDisplayed({ timeout: 5000 });
			const titles = await browser.executeObsidian(() => [...document.querySelectorAll(".menu .menu-item-title")].map((e) => e.textContent));
			await browser.saveScreenshot(path.join(RESULTS, `pausa-menu-${size.name}.png`));
			// De madrugada (antes das 8h no relógio do aparelho) o 3º item é "Until 8:00"; depois, "Until tomorrow (8:00)".
			const third = new Date().getHours() < 8 ? "Until 8:00" : "Until tomorrow (8:00)";
			assert.deepEqual(titles, ["30 minutes", "1 hour", third, "Until I resume", "Custom…"]);
			await pickMenu("1 hour");
			await browser.waitUntil(async () => (await panelState()).paused !== null, { timeout: 5000, timeoutMsg: "o cartão não mostrou a pausa" });
			const st = await panelState();
			assert.match(st.paused ?? "", /^Paused until \d{1,2}:\d{2}/);
			assert.ok(st.buttons.includes("Resume"), JSON.stringify(st.buttons));
			assert.ok(!st.buttons.includes("Pause"), "Pause vira Resume");
			await browser.saveScreenshot(path.join(RESULTS, `pausa-pausado-${size.name}.png`));
			await (await mainButton("Resume")).click();
			await browser.waitUntil(async () => (await panelState()).paused === null, { timeout: 5000, timeoutMsg: "Retomar não tirou a pausa" });
		});
	}

	it("Até amanhã / Até as 8h: acaba às 8:00 no relógio do aparelho (hoje de madrugada, senão amanhã)", async function () {
		await openPanel(412);
		await (await mainButton("Pause")).click();
		const early = new Date().getHours() < 8;
		await pickMenu(early ? "Until 8:00" : "Until tomorrow (8:00)");
		await browser.waitUntil(async () => (await panelState()).paused !== null, { timeout: 5000 });
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		const r = await browser.executeObsidian(({ app }) => { const u = (app as any).plugins.plugins.gitferry.pausedUntil() as number; const d = new Date(u); const n = new Date(); return { h: d.getHours(), m: d.getMinutes(), sameDay: d.toDateString() === n.toDateString(), tz: Intl.DateTimeFormat().resolvedOptions().timeZone }; });
		await browser.saveScreenshot(path.join(RESULTS, `pausa-8h-${early ? "madrugada" : "dia"}.png`));
		assert.deepEqual([r.h, r.m], [8, 0], JSON.stringify(r));
		assert.equal(r.sameDay, early, `madrugada = mesmo dia (${r.tz})`);
		await (await mainButton("Resume")).click();
		await browser.waitUntil(async () => (await panelState()).paused === null, { timeout: 5000 });
	});

	for (const size of [
		{ name: "celular", w: 412 },
		{ name: "pc", w: 1100 },
	]) {
		it(`${size.name}: Personalizado abre campos nativos de data e hora, recusa passado e mais de 7 dias, e pausa até o horário escolhido`, async function () {
			await openPanel(size.w);
			await (await mainButton("Pause")).click();
			await pickMenu("Custom…");
			const modal = await browser.$(".vsg-pause-modal");
			await modal.waitForDisplayed({ timeout: 5000 });
			// O que o Obsidian desenhou: tipos nativos, limites do calendário e se o seletor do sistema pode ser aberto.
			const info = await browser.executeObsidian(() => {
				const [d, t] = [...document.querySelectorAll(".vsg-pause-modal input")] as HTMLInputElement[];
				return {
					types: [d.type, t.type],
					min: d.min,
					max: d.max,
					showPicker: typeof (d as HTMLInputElement & { showPicker?: unknown }).showPicker === "function",
					lang: navigator.language,
					ua: navigator.userAgent.replace(/.*(Obsidian\/[0-9.]+).*(Chrome\/[0-9]+).*/, "$1 $2"),
					width: Math.round(d.getBoundingClientRect().width),
				};
			});
			console.log(`[e2e] campos nativos (${size.name}): ${JSON.stringify(info)}`);
			assert.deepEqual(info.types, ["date", "time"]);
			const today = await browser.executeObsidian(() => {
				const n = new Date();
				return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`;
			});
			assert.equal(info.min, today, "o calendário começa hoje");
			// Tocar no campo de hora (o seletor nativo abre por cima; a captura mostra o campo como o Obsidian o desenha).
			await (await modal.$('input[type="time"]')).click();
			await browser.saveScreenshot(path.join(RESULTS, `pausa-personalizado-${size.name}.png`));
			await browser.keys("Escape");
			if (!(await modal.isDisplayed())) {
				await (await mainButton("Pause")).click();
				await pickMenu("Custom…");
				await modal.waitForDisplayed({ timeout: 5000 });
			}
			// Preenche como o seletor do sistema entrega: "AAAA-MM-DD" e "HH:MM" (24 h), qualquer que seja o formato na tela.
			const fill = (date: string, time: string) =>
				browser.executeObsidian((_o, dv: string, tv: string) => {
					const [d, t] = [...document.querySelectorAll(".vsg-pause-modal input")] as HTMLInputElement[];
					for (const [el, v] of [[d, dv], [t, tv]] as const) {
						el.value = v;
						el.dispatchEvent(new Event("input", { bubbles: true }));
						el.dispatchEvent(new Event("change", { bubbles: true }));
					}
					t.focus();
				}, date, time);
			const at = (minutesFromNow: number) =>
				browser.executeObsidian((_o, m: number) => {
					const x = new Date(Date.now() + m * 60_000);
					const p2 = (n: number) => String(n).padStart(2, "0");
					return [`${x.getFullYear()}-${p2(x.getMonth() + 1)}-${p2(x.getDate())}`, `${p2(x.getHours())}:${p2(x.getMinutes())}`];
				}, minutesFromNow);
			const submit = async () => {
				await browser.keys("Enter");
				return browser.$(".vsg-pause-error").getText();
			};
			await fill("", "");
			assert.equal(await submit(), "Choose a time.");
			const [pd, pt] = await at(-5);
			await fill(pd, pt);
			assert.equal(await submit(), "Choose a time in the future.");
			const [fd, ft] = await at(8 * 24 * 60);
			await fill(fd, ft);
			assert.match(await submit(), /^That is more than 7 days from now\. The latest is .+\.$/);
			await browser.saveScreenshot(path.join(RESULTS, `pausa-personalizado-erro-${size.name}.png`));
			assert.equal((await panelState()).paused, null, "nada foi pausado com valor inválido");
			const [od, ot] = await at(150);
			// No PC testa "data vazia = hoje" (só quando daqui a 2h30 ainda é hoje); no celular, data preenchida.
			const emptyDate = size.name === "pc" && od === today;
			await fill(emptyDate ? "" : od, ot);
			await browser.keys("Enter");
			await browser.waitUntil(async () => (await panelState()).paused !== null, { timeout: 5000, timeoutMsg: "o personalizado não pausou" });
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			const until = await browser.executeObsidian(({ app }) => (app as any).plugins.plugins.gitferry.pausedUntil() as number);
			const end = await browser.executeObsidian((_o, u: number) => {
				const x = new Date(u);
				return `${String(x.getHours()).padStart(2, "0")}:${String(x.getMinutes()).padStart(2, "0")} ${x.getSeconds()}`;
			}, until);
			assert.equal(end, `${ot} 0`, "acaba exatamente na hora escolhida, segundo zero");
			const state = await panelState();
			assert.match(state.paused ?? "", /^Paused until /);
			await browser.saveScreenshot(path.join(RESULTS, `pausa-personalizado-pausado-${size.name}.png`));
			await (await mainButton("Resume")).click();
			await browser.waitUntil(async () => (await panelState()).paused === null, { timeout: 5000 });
		});
	}

	it("reinício: a pausa continua depois de reiniciar o Obsidian; Até eu retomar mostra sem prazo", async function () {
		await openPanel(1100);
		// Não depende do teste anterior: se ainda houver uma pausa, retoma antes de começar.
		if ((await panelState()).buttons.includes("Resume")) await (await mainButton("Resume")).click();
		await (await mainButton("Pause")).click();
		await pickMenu("Until I resume");
		await browser.waitUntil(async () => (await panelState()).paused === "Paused until you resume", { timeout: 5000 });
		// Reinicia o Obsidian no mesmo cofre (sem recopiar o cofre de teste): o armazenamento do aparelho fica.
		await browser.reloadObsidian();
		// Antes de reconectar: o próprio plugin já sabe que está pausado (veio do armazenamento do aparelho).
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		const pausedAfter = await browser.executeObsidian(({ app }) => (app as any).plugins.plugins.gitferry.isPaused() as boolean);
		assert.equal(pausedAfter, true, "a pausa sobreviveu ao reinício");
		// O token de mentira vive só na memória do teste: sem ele o painel não mostra Pausar/Retomar.
		await connectFakeGitHub();
		await openPanel(1100);
		await browser.waitUntil(async () => (await panelState()).paused !== null, { timeout: 10_000, timeoutMsg: "o painel não mostrou a pausa depois do reinício" }).catch(async (e: unknown) => {
			throw new Error(`${String(e)} · ${JSON.stringify(await panelState())}`);
		});
		const st = await panelState();
		assert.equal(st.paused, "Paused until you resume");
		assert.ok(st.buttons.includes("Resume"));
		await (await mainButton("Resume")).click();
		await browser.waitUntil(async () => (await panelState()).paused === null, { timeout: 5000 });
	});
});
