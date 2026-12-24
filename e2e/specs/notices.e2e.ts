// Avisos do painel de status curtos e sem cara de link (pedido do Lukas, 2026-12-24). No PC, "Não
// configurado" mostrava "Adicione um token de acesso em Configurações → GitFerry." na cor de link (sem
// fazer nada) e, embaixo, "Execute o assistente de configuração…", repetindo a ideia. Agora: a causa numa
// frase curta e "Clique em <botão>", com o nome exato do botão ao lado; um botão só faz a ação.
import { browser } from "@wdio/globals";
import { describe, it, before } from "mocha";
import assert from "node:assert/strict";
import { connectFakeGitHub } from "../support/gitferry.ts";

async function openPanel(): Promise<void> {
	await browser.executeObsidian(async ({ app }) => {
		// O plugin também abre um painel na barra lateral, que pode estar recolhida: o teste marca o painel
		// da aba que ele abriu e só procura dentro dele.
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
		for (const el of view.querySelectorAll<HTMLElement>("div, span, p, strong")) {
			const own = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim() !== "");
			if (!own || getComputedStyle(el).color !== accent) continue;
			if (!el.closest("button, a, [role='button']")) out.push((el.textContent ?? "").trim().slice(0, 60));
		}
		return out;
	});
}

describe("Painel de status: avisos curtos, sem cara de link, um botão faz a ação", function () {
	before(async function () {
		await browser.reloadObsidian({ vault: "e2e/vault" });
	});

	it("sem token: 'No access token set. Click Open settings.', com o nome do botão igual ao botão ao lado, e sem a linha repetida do assistente", async function () {
		await openPanel();
		const info = await browser.executeObsidian(() => {
			const card = document.querySelector<HTMLElement>(".e2e-panel .vsg-h-status .vsg-h-accent");
			const buttons = [...document.querySelectorAll<HTMLButtonElement>(".e2e-panel .vsg-h-main button")].map((b) => b.textContent ?? "");
			return {
				text: card?.textContent ?? null,
				bold: card?.querySelector("strong")?.textContent ?? null,
				role: card?.getAttribute("role") ?? null,
				tab: card?.getAttribute("tabindex") ?? null,
				cursor: card ? getComputedStyle(card).cursor : null,
				buttons,
				panel: document.querySelector(".e2e-panel .vsg-health")?.textContent ?? "",
			};
		});
		assert.equal(info.text, "No access token set. Click Open settings.");
		assert.equal(info.bold, "Open settings");
		assert.ok(info.buttons.includes("Open settings"), `botões: ${info.buttons.join(" | ")}`);
		// Só o botão faz a ação: o texto não é botão nem link.
		assert.equal(info.role, null);
		assert.equal(info.tab, null);
		assert.notEqual(info.cursor, "pointer");
		assert.doesNotMatch(info.panel, /Run the setup wizard to connect/, "a linha do assistente ainda repete o aviso");
		assert.doesNotMatch(info.panel, /Settings → GitFerry/, "ainda manda navegar por menu");
	});

	it("sem token: o botão Open settings faz a ação; clicar no texto não faz nada", async function () {
		await browser.executeObsidian(({ app }) => {
			const g = globalThis as Record<string, unknown>;
			g.__opened = 0;
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			const p = (app as any).plugins.plugins.gitferry;
			p.openSettings = () => (g.__opened as number)++;
			document.querySelectorAll(".notice").forEach((n) => n.remove());
		});
		const opened = () => browser.executeObsidian(() => (globalThis as Record<string, number>).__opened);
		await browser.$(".e2e-panel .vsg-h-status .vsg-h-accent").click();
		await browser.pause(500);
		assert.equal(await opened(), 0, "clicar no texto fez alguma coisa");
		const btn = await browser.$$(".e2e-panel .vsg-h-main button.mod-cta");
		await btn[btn.length - 1].click();
		await browser.waitUntil(async () => (await opened()) === 1, { timeout: 5000, timeoutMsg: "o botão Open settings não chamou a ação" });
	});

	it("sem token: nenhum texto do painel tem cor de link sem ser clicável", async function () {
		assert.deepEqual(await fakeLinks(), []);
	});

	it("token perto de vencer: aviso curto que cita o botão Create a new token, que está logo abaixo", async function () {
		await connectFakeGitHub();
		await browser.executeObsidian(({ app }) => {
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			(app as any).plugins.plugins.gitferry.tokenExpiryDays = () => 5;
		});
		await refreshPanel();
		await browser.waitUntil(() => browser.executeObsidian(() => (document.querySelector(".e2e-panel .vsg-health")?.textContent ?? "").includes("expires in 5")), { timeout: 10_000, timeoutMsg: "o aviso de validade do token não apareceu" });
		const info = await browser.executeObsidian(() => {
			const el = [...document.querySelectorAll<HTMLElement>(".e2e-panel .vsg-h-accent")].find((e) => /expires in 5/.test(e.textContent ?? ""));
			const buttons = [...document.querySelectorAll<HTMLButtonElement>(".e2e-panel .vsg-health button")].map((b) => b.textContent ?? "");
			return { text: el?.textContent ?? null, bold: el?.querySelector("strong")?.textContent ?? null, role: el?.getAttribute("role") ?? null, buttons };
		});
		assert.equal(info.text, "Your token expires in 5 day(s). Click Create a new token.");
		assert.equal(info.bold, "Create a new token");
		assert.equal(info.role, null);
		assert.ok(info.buttons.includes("Create a new token"), `botões: ${info.buttons.join(" | ")}`);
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
