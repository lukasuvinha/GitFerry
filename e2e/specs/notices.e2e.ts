// Avisos do painel de status que têm cara de link precisam fazer alguma coisa (pedido do Lukas,
// 2026-12-24): no PC, "Adicione um token de acesso em Configurações → GitFerry" aparecia na cor de
// link, mas só o botão "Abrir configurações" funcionava. Agora o texto faz a mesma ação do botão, com
// mouse, teclado (Tab + Enter ou Espaço) e leitor de tela; e um aviso sem ação não usa mais a cor de link.
import { browser } from "@wdio/globals";
import { describe, it, before } from "mocha";
import assert from "node:assert/strict";
import { connectFakeGitHub } from "../support/gitferry.ts";

async function openPanel(): Promise<void> {
	await browser.executeObsidian(async ({ app }) => {
		// O plugin também abre um painel na barra lateral, que pode estar recolhida (escondida embaixo do
		// botão da barra): o teste marca o painel da aba que ele abriu e só procura dentro dele.
		document.querySelectorAll(".e2e-panel").forEach((e) => e.classList.remove("e2e-panel"));
		const leaf = app.workspace.getLeaf("tab");
		await leaf.setViewState({ type: "gitferry-health", active: true });
		leaf.view.containerEl.classList.add("e2e-panel");
	});
	await browser.waitUntil(() => browser.executeObsidian(() => !!document.querySelector(".e2e-panel .vsg-health .vsg-h-headline")), { timeout: 15_000, timeoutMsg: "o painel não abriu" });
}

/** Redesenha o painel aberto (o mesmo que o botão de atualizar faz). */
async function refreshPanel(): Promise<void> {
	await browser.executeObsidian(({ app }) => {
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		for (const leaf of app.workspace.getLeavesOfType("gitferry-health")) (leaf.view as any).refresh?.();
	});
}

/** Tira as notificações do Obsidian da tela (uma delas pode cobrir o texto e receber o clique). */
async function clearNotices(): Promise<void> {
	await browser.executeObsidian(() => document.querySelectorAll(".notice").forEach((n) => n.remove()));
}

/** O que está na tela no centro do elemento: prova que um clique de verdade cai nele. */
async function hitTarget(sel: string): Promise<string> {
	return browser.executeObsidian((_o, q: string) => {
		const el = document.querySelector<HTMLElement>(q);
		if (!el) return "elemento não existe";
		el.scrollIntoView({ block: "center" });
		const r = el.getBoundingClientRect();
		const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
		return hit === el || el.contains(hit) ? "ok" : `coberto por ${hit?.className || hit?.tagName}`;
	}, sel);
}

async function closeSettings(): Promise<void> {
	await browser.executeObsidian(({ app }) => {
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		(app as any).setting?.close?.();
	});
}

/** Textos do painel pintados com a cor de link do tema que não são clicáveis: devem ser zero. */
async function fakeLinks(): Promise<string[]> {
	return browser.executeObsidian(() => {
		const view = document.querySelector(".e2e-panel .vsg-health") as HTMLElement | null;
		if (!view) return ["painel não encontrado"];
		const probe = view.createDiv();
		probe.style.color = "var(--text-accent)";
		const accent = getComputedStyle(probe).color;
		probe.remove();
		const out: string[] = [];
		for (const el of view.querySelectorAll<HTMLElement>("div, span, p")) {
			const own = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim() !== "");
			if (!own || getComputedStyle(el).color !== accent) continue;
			const clickable = el.closest("button, a, [role='button']");
			if (!clickable) out.push((el.textContent ?? "").trim().slice(0, 60));
		}
		return out;
	});
}

describe("Painel de status: avisos com cara de link funcionam", function () {
	before(async function () {
		await browser.reloadObsidian({ vault: "e2e/vault" });
		await closeSettings();
	});

	it("sem token: o texto do aviso é um botão acessível que faz a mesma ação do botão Abrir configurações", async function () {
		await openPanel();
		const info = await browser.executeObsidian(() => {
			const el = document.querySelector<HTMLElement>(".e2e-panel .vsg-h-status .vsg-h-link");
			if (!el) return null;
			return { text: el.textContent ?? "", role: el.getAttribute("role"), tab: el.tabIndex, cursor: getComputedStyle(el).cursor };
		});
		assert.ok(info, "o aviso do cartão não é clicável (.vsg-h-link não existe)");
		assert.match(info.text, /token/i);
		assert.equal(info.role, "button");
		assert.equal(info.tab, 0);
		assert.equal(info.cursor, "pointer");

		// Conta quantas vezes a ação de abrir as configurações do GitFerry roda. A janela de configurações
		// não é procurada na tela: no Obsidian 1.16 dentro do container de teste nem o botão "Abrir
		// configurações" mostra uma janela detectável (a ação roda e a aba ativa vira a do GitFerry).
		await browser.executeObsidian(({ app }) => {
			const g = globalThis as Record<string, unknown>;
			g.__opened = [];
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			const p = (app as any).plugins.plugins.gitferry;
			p.openSettings = () => (g.__opened as string[]).push("settings");
		});
		const opened = () => browser.executeObsidian(() => ((globalThis as Record<string, unknown>).__opened as string[]).length);

		// 1. O botão ao lado (referência).
		await clearNotices();
		const btn = await browser.$$(".e2e-panel .vsg-h-main button.mod-cta");
		assert.ok(btn.length > 0, "o botão Abrir configurações não apareceu");
		await btn[btn.length - 1].click();
		await browser.waitUntil(async () => (await opened()) === 1, { timeout: 5000, timeoutMsg: "o botão Abrir configurações não chamou a ação" });

		// 2. Clique de mouse no texto (sem notificação por cima, e conferindo que nada cobre o texto).
		await clearNotices();
		assert.equal(await hitTarget(".e2e-panel .vsg-h-status .vsg-h-link"), "ok");
		await browser.$(".e2e-panel .vsg-h-status .vsg-h-link").click();
		await browser.waitUntil(async () => (await opened()) === 2, { timeout: 5000, timeoutMsg: "clicar no texto não abriu as configurações" });

		// 3 e 4. Teclado: foco no texto e Enter; depois Espaço.
		let n = 2;
		for (const key of ["Enter", " "]) {
			await browser.executeObsidian(() => document.querySelector<HTMLElement>(".e2e-panel .vsg-h-status .vsg-h-link")?.focus());
			assert.equal(await browser.executeObsidian(() => document.activeElement?.classList.contains("vsg-h-link") ?? false), true, "o texto não recebe foco");
			await browser.keys(key);
			n++;
			await browser.waitUntil(async () => (await opened()) === n, { timeout: 5000, timeoutMsg: `a tecla ${JSON.stringify(key)} não abriu as configurações` });
		}
	});

	it("sem token: nenhum texto do painel tem cor de link sem ser clicável", async function () {
		await openPanel();
		assert.deepEqual(await fakeLinks(), []);
	});

	it("token perto de vencer: o aviso abre a página de novo token, como o botão Novo token", async function () {
		await connectFakeGitHub();
		await browser.executeObsidian(({ app }) => {
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			const p = (app as any).plugins.plugins.gitferry;
			p.tokenExpiryDays = () => 5;
			(globalThis as Record<string, unknown>).__tokenPage = 0;
			p.openTokenPage = () => {
				(globalThis as Record<string, number>).__tokenPage++;
			};
		});
		await refreshPanel();
		await browser.waitUntil(() => browser.executeObsidian(() => [...document.querySelectorAll(".e2e-panel .vsg-health .vsg-h-link")].some((e) => /5/.test(e.textContent ?? ""))), { timeout: 10_000, timeoutMsg: "o aviso de validade do token não é clicável" });
		const count = () => browser.executeObsidian(() => (globalThis as Record<string, number>).__tokenPage);
		const find = () =>
			browser.executeObsidian(() => {
				const el = [...document.querySelectorAll<HTMLElement>(".e2e-panel .vsg-health .vsg-h-link")].find((e) => /5/.test(e.textContent ?? ""));
				if (!el) return false;
				el.classList.add("e2e-token-link");
				return true;
			});
		// Clique com o mouse.
		await clearNotices();
		assert.equal(await find(), true);
		assert.equal(await hitTarget(".e2e-token-link"), "ok");
		await browser.$(".e2e-token-link").click();
		await browser.waitUntil(async () => (await count()) === 1, { timeout: 5000, timeoutMsg: "clicar no aviso do token não abriu a página" });
		// Teclado: foco e Enter (o elemento é procurado de novo, caso o painel tenha se redesenhado).
		assert.equal(await find(), true);
		await browser.executeObsidian(() => document.querySelector<HTMLElement>(".e2e-token-link")?.focus());
		assert.equal(await browser.executeObsidian(() => document.activeElement?.classList.contains("e2e-token-link") ?? false), true, "o aviso do token não recebe foco");
		await browser.keys("Enter");
		await browser.waitUntil(async () => (await count()) === 2, { timeout: 5000, timeoutMsg: "Enter no aviso do token não abriu a página" });
		assert.deepEqual(await fakeLinks(), []);
	});

	it("pausado: a linha Pausado até… e o próximo sync não têm cor de link (não são clicáveis)", async function () {
		await browser.executeObsidian(({ app }) => {
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			(app as any).plugins.plugins.gitferry.pauseSync(30);
		});
		await refreshPanel();
		await browser.waitUntil(() => browser.executeObsidian(() => !!document.querySelector(".e2e-panel .vsg-health .vsg-h-paused")), { timeout: 10_000, timeoutMsg: "a linha de pausa não apareceu" });
		assert.deepEqual(await fakeLinks(), []);
		await browser.executeObsidian(({ app }) => {
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			(app as any).plugins.plugins.gitferry.resumeSync();
		});
	});
});
