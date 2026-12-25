// Pausa com opções, no Obsidian de verdade: o botão "Pausar" abre um menu (30 min, 1 h, até amanhã, até eu
// retomar, personalizado); pausado, o cartão diz até quando e o botão vira "Retomar"; a pausa sobrevive a
// reiniciar o Obsidian. Larguras de celular (412 px) e PC (1100 px), com capturas em e2e/results/pausa-*.png.
import { browser } from "@wdio/globals";
import { describe, it, before } from "mocha";
import assert from "node:assert/strict";
import * as path from "node:path";
import { connectFakeGitHub, syncNow } from "../support/gitferry.ts";
import { minuteOf, pickerState, settle, wheel, wheelHour24 } from "../support/picker.ts";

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

	// Independe do idioma (roda também com E2E_LANG=pt_BR.UTF-8): a roleta de AM/PM só aparece quando o idioma
	// do sistema usa 12 horas (en-US sim, pt-BR não), e os dias da semana seguem o idioma.
	it("seletor: formato 12/24 h e dias da semana no idioma do sistema (captura)", async function () {
		await openPanel(412);
		await (await browser.$('.vsg-health .vsg-h-main button[aria-haspopup="menu"]')).click();
		await (await browser.$(".menu")).waitForDisplayed({ timeout: 5000 });
		await (await browser.$$(".menu .menu-item"))[4].click();
		const modal = await browser.$(".vsg-pause-modal");
		await modal.waitForDisplayed({ timeout: 5000 });
		await settle();
		const shown = await browser.executeObsidian(() => ({
			lang: navigator.language,
			hourCycle: (new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions() as { hourCycle?: string }).hourCycle,
			wheels: document.querySelectorAll(".vsg-pause-modal .vsg-wheel").length,
			weekdays: [...document.querySelectorAll(".vsg-pause-modal .vsg-cal-wd")].map((e) => e.textContent ?? "").join(""),
		}));
		console.log(`[e2e] seletor no idioma do sistema: ${JSON.stringify(shown)}`);
		assert.equal(shown.wheels, shown.hourCycle === "h12" || shown.hourCycle === "h11" ? 3 : 2, "AM/PM só com 12 horas");
		await browser.saveScreenshot(path.join(RESULTS, `pausa-calendario-formato-${shown.lang}.png`));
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
			// 062: o teste quebrava das 23h à meia-noite (relógio do container): "1 hora" acaba amanhã, e
			// o cartão mostra o dia junto (regra da beta.8). Cada caso exige o seu formato exato.
			const endsTomorrow = new Date(Date.now() + 3600_000).getDate() !== new Date().getDate();
			assert.match(st.paused ?? "", endsTomorrow ? /^Paused until [A-Z][a-z]{2}, [A-Z][a-z]{2} \d{1,2}, \d{1,2}:\d{2}/ : /^Paused until \d{1,2}:\d{2}/);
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
		it(`${size.name}: Personalizado mostra o calendário e as roletas; teclado, roda do mouse e arrastar escolhem; pausa até o horário escolhido`, async function () {
			await openPanel(size.w);
			await (await mainButton("Pause")).click();
			await pickMenu("Custom…");
			const modal = await browser.$(".vsg-pause-modal");
			await modal.waitForDisplayed({ timeout: 5000 });
			await settle();
			let s = await pickerState();
			// Ao abrir: hoje selecionado (ou amanhã, se a próxima hora cheia já é amanhã), próxima hora cheia.
			const nextHour = await browser.executeObsidian(() => {
				const d = new Date();
				d.setMinutes(0, 0, 0);
				d.setHours(d.getHours() + 1);
				return { h: d.getHours(), day: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` };
			});
			assert.equal(s.selectedDay, nextHour.day, "dia inicial");
			assert.equal(wheelHour24(s), nextHour.h, "hora inicial");
			assert.equal(minuteOf(s), 0);
			assert.deepEqual(s.wheels.map((w) => w.label), ["Hour", "Minute", "AM or PM"], "en-US: 12 h com AM/PM depois da hora");
			assert.match(s.summary, /^Until /);
			// Dias: só de hoje até 7 dias à frente ficam habilitados; o mês anterior não abre.
			assert.deepEqual(s.enabled, s.expected, "dias habilitados = hoje até 7 dias");
			assert.equal(s.prevDisabled, true, "não dá para voltar ao mês passado");
			await browser.saveScreenshot(path.join(RESULTS, `pausa-calendario-${size.name}.png`));

			// Teclado no calendário: seta para a direita escolhe o dia seguinte.
			await (await modal.$(".vsg-cal-day.is-selected")).click();
			const before = (await pickerState()).selectedDay;
			await browser.keys("ArrowRight");
			s = await pickerState();
			assert.notEqual(s.selectedDay, before, "a seta mudou o dia");
			const tomorrowOrNext = s.selectedDay;

			// Teclado na roleta da hora: seta para baixo = próxima hora.
			const i0 = s.wheels.find((w) => w.label === "Hour")!.now;
			await (await wheel("Hour")).click();
			await browser.keys("ArrowDown");
			await settle();
			s = await pickerState();
			assert.equal(s.wheels.find((w) => w.label === "Hour")!.now, Math.min(i0 + 1, 11), "seta para baixo anda 1 hora");

			// Roda do mouse na roleta dos minutos: um "clique" da roda = 1 minuto.
			const m0 = minuteOf(s);
			await browser.action("wheel").scroll({ origin: await wheel("Minute"), deltaY: 100 }).perform();
			await settle();
			s = await pickerState();
			assert.equal(minuteOf(s), m0 + 1, "a roda anda 1 minuto");

			// Arrastar com o mouse na roleta dos minutos: 2 itens (80 px) para cima = +2 minutos.
			const m1 = minuteOf(s);
			const mw = await wheel("Minute");
			await browser
				.action("pointer", { parameters: { pointerType: "mouse" } })
				.move({ origin: mw })
				.down()
				.move({ origin: mw, y: -40, duration: 100 })
				.move({ origin: mw, y: -80, duration: 100 })
				.up()
				.perform();
			await settle();
			s = await pickerState();
			assert.equal(minuteOf(s), m1 + 2, "arrastar 80 px sobe 2 itens");

			// Pausa: o fim é exatamente o dia e a hora das roletas.
			const wantH = wheelHour24(s);
			const wantM = minuteOf(s);
			await (await modal.$("button.mod-cta")).click();
			await browser.waitUntil(async () => (await panelState()).paused !== null, { timeout: 5000, timeoutMsg: "o personalizado não pausou" });
			const end = await browser.executeObsidian(({ app }) => {
				// eslint-disable-next-line @typescript-eslint/no-explicit-any
				const d = new Date((app as any).plugins.plugins.gitferry.pausedUntil() as number);
				return { day: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`, h: d.getHours(), m: d.getMinutes(), s: d.getSeconds() };
			});
			assert.deepEqual(end, { day: tomorrowOrNext, h: wantH, m: wantM, s: 0 });
			await browser.saveScreenshot(path.join(RESULTS, `pausa-calendario-pausado-${size.name}.png`));
			await (await mainButton("Resume")).click();
			await browser.waitUntil(async () => (await panelState()).paused === null, { timeout: 5000 });
		});
	}

	it("Personalizado: hora no passado e mais de 7 dias são recusados com mensagem, sem pausar", async function () {
		await openPanel(412);
		await (await mainButton("Pause")).click();
		await pickMenu("Custom…");
		const modal = await browser.$(".vsg-pause-modal");
		await modal.waitForDisplayed({ timeout: 5000 });
		await settle();
		// Hoje às 12:00 AM (meia-noite) já passou: Home em todas as roletas.
		await (await modal.$$(".vsg-cal-day:not([disabled])"))[0].click();
		for (const label of ["Hour", "Minute", "AM or PM"]) {
			await (await wheel(label)).click();
			await browser.keys("Home");
		}
		await settle();
		await (await modal.$("button.mod-cta")).click();
		assert.equal((await pickerState()).errorText, "Choose a time in the future.");
		// O último dia permitido às 11:59 PM passa de 7 dias.
		if (!(await pickerState()).nextDisabled) await (await modal.$$(".vsg-cal-arrow"))[1].click();
		const enabled = await modal.$$(".vsg-cal-day:not([disabled])");
		await enabled[enabled.length - 1].click();
		for (const label of ["Hour", "Minute", "AM or PM"]) {
			await (await wheel(label)).click();
			await browser.keys("End");
		}
		await settle();
		await (await modal.$("button.mod-cta")).click();
		assert.match((await pickerState()).errorText, /^That is more than 7 days from now\. The latest is .+\.$/);
		await browser.saveScreenshot(path.join(RESULTS, "pausa-calendario-erro.png"));
		assert.equal((await panelState()).paused, null, "nada foi pausado");
		// Tema escuro: as cores vêm do tema do Obsidian; o texto do dia escolhido e dos dias comuns tem contraste AA.
		// Precisa de um dia escolhido e de outro dia liberado na mesma página do calendário. Perto da virada do
		// mês (ex.: 25/12, limite em 1/1) a página do último dia permitido só tem esse dia: vai para a página com
		// mais dias liberados (a janela de 8 dias sempre deixa uma com 4 ou mais) e escolhe o primeiro.
		const enabledNow = async () => (await modal.$$(".vsg-cal-day:not([disabled])")).length;
		const arrows = await modal.$$(".vsg-cal-arrow");
		if ((await enabledNow()) < 2 && !(await pickerState()).prevDisabled) await arrows[0].click();
		if ((await enabledNow()) < 2 && !(await pickerState()).nextDisabled) await arrows[1].click();
		await (await modal.$$(".vsg-cal-day:not([disabled])"))[0].click();
		// Tira o mouse de cima do dia (o hover muda o fundo) e espera a transição de cor acabar antes de medir.
		await (await modal.$(".vsg-cal-title, .modal-title")).moveTo();
		await settle();
		const contrast = await browser.executeObsidian(({ app }) => {
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			(app as any).changeTheme("obsidian");
			const rgb = (c: string) => (c.match(/[0-9.]+/g) ?? ["0", "0", "0"]).slice(0, 3).map(Number);
			const lum = (c: string) => {
				const [r, g, b] = rgb(c).map((v) => {
					const x = v / 255;
					return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
				});
				return 0.2126 * r + 0.7152 * g + 0.0722 * b;
			};
			const ratio = (a: string, b: string) => {
				const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
				return Math.round(((x + 0.05) / (y + 0.05)) * 10) / 10;
			};
			const modalBg = getComputedStyle(document.querySelector(".modal") as HTMLElement).backgroundColor;
			const sel = getComputedStyle(document.querySelector(".vsg-pause-modal .vsg-cal-day.is-selected") as HTMLElement);
			const day = getComputedStyle(document.querySelector(".vsg-pause-modal .vsg-cal-day:not([disabled]):not(.is-selected)") as HTMLElement);
			return { dark: document.body.classList.contains("theme-dark"), selected: ratio(sel.color, sel.backgroundColor), day: ratio(day.color, modalBg) };
		});
		await browser.pause(300);
		await browser.saveScreenshot(path.join(RESULTS, "pausa-calendario-escuro.png"));
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		await browser.executeObsidian(({ app }) => (app as any).changeTheme("moonstone"));
		console.log(`[e2e] contraste no tema escuro: ${JSON.stringify(contrast)}`);
		assert.equal(contrast.dark, true);
		assert.ok(contrast.day >= 4.5, `dia comum: ${contrast.day}:1`);
		assert.ok(contrast.selected >= 3, `dia escolhido: ${contrast.selected}:1`);
		await browser.keys("Escape");
	});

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
