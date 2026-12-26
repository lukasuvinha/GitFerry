// Ferramentas → "Resolver divergência" no lugar dos dois "Igualar" (pedido do Lukas na beta.12,
// 2026-12-25). Mostra o que difere sem mudar nada; cancelar não apaga nada; o lado escolhido abre a
// confirmação antiga, com a lista exata.
import { browser } from "@wdio/globals";
import { describe, it, before, after } from "mocha";
import assert from "node:assert/strict";
import { clickTool, closeCentral, openCentral } from "../support/central.ts";
import { connectFakeGitHub, syncNow } from "../support/gitferry.ts";

async function modalTexts(): Promise<{ title: string; heads: string[]; items: string[]; buttons: { text: string; disabled: boolean }[] } | null> {
	return browser.executeObsidian(() => {
		const m = document.querySelector<HTMLElement>(".modal.vsg-divergence-modal");
		if (!m) return null;
		return {
			title: m.querySelector(".modal-title")?.textContent ?? "",
			heads: [...m.querySelectorAll("h4")].map((h) => h.textContent ?? ""),
			items: [...m.querySelectorAll("li")].map((l) => l.textContent ?? ""),
			buttons: [...m.querySelectorAll<HTMLButtonElement>("button")].filter((b) => b.textContent).map((b) => ({ text: b.textContent!.trim(), disabled: b.disabled })),
		};
	});
}

async function clickModalButton(cls: string, text: string): Promise<void> {
	await browser.executeObsidian(
		(_o, c, t) => {
			const b = [...document.querySelectorAll<HTMLButtonElement>(`.modal${c} button`)].find((x) => x.textContent?.trim() === t);
			if (!b) throw new Error(`botão não encontrado: ${t}`);
			b.click();
		},
		cls,
		text,
	);
	await browser.pause(400);
}

async function vaultHas(path: string): Promise<boolean> {
	return browser.executeObsidian(({ app }, p) => app.vault.adapter.exists(p), path);
}

describe("Resolver divergência: um botão, mostra o que difere e pergunta o lado", function () {
	before(async function () {
		await browser.reloadObsidian({ vault: "e2e/vault" });
		await browser.executeObsidian(() => localStorage.setItem("language", "pt-BR"));
		await connectFakeGitHub();
		await syncNow();
		// Diverge sem sincronizar: um arquivo só aqui.
		await browser.executeObsidian(({ app }) => app.vault.adapter.write("so-aqui.md", "só neste aparelho\n"));
	});
	after(async function () {
		await browser.executeObsidian(async ({ app }) => {
			if (await app.vault.adapter.exists("so-aqui.md")) await app.vault.adapter.remove("so-aqui.md");
			localStorage.removeItem("language");
		});
	});

	it("Ferramentas tem um só botão Resolver divergência, sem os dois Igualar", async function () {
		await openCentral();
		const labels = await browser.executeObsidian(() => [...document.querySelectorAll<HTMLButtonElement>(".vsg-h-section button")].map((b) => b.textContent?.trim() ?? ""));
		assert.ok(labels.includes("Resolver divergência"), JSON.stringify(labels));
		assert.ok(!labels.some((l) => l.startsWith("Igualar")), JSON.stringify(labels));
	});

	it("o botão mostra o arquivo que só está aqui e os dois lados para escolher", async function () {
		await clickTool("Resolver divergência");
		await browser.waitUntil(async () => !!(await modalTexts()), { timeout: 8000, timeoutMsg: "a janela de divergência não abriu" });
		const m = (await modalTexts())!;
		assert.equal(m.title, "Resolver divergência");
		assert.ok(m.heads.some((h) => h.startsWith("Só neste dispositivo: 1")), JSON.stringify(m));
		assert.ok(m.items.includes("so-aqui.md"), JSON.stringify(m));
		const texts = m.buttons.map((b) => b.text);
		assert.ok(texts.includes("Cancelar") && texts.includes("Este dispositivo vence") && texts.includes("O GitHub vence"), JSON.stringify(texts));
	});

	it("Cancelar fecha sem apagar nada", async function () {
		await clickModalButton(".vsg-divergence-modal", "Cancelar");
		assert.equal(await modalTexts(), null);
		assert.equal(await vaultHas("so-aqui.md"), true);
	});

	it("escolher O GitHub vence abre a confirmação antiga com a lista; cancelar ali também não apaga", async function () {
		await clickTool("Resolver divergência");
		await browser.waitUntil(async () => !!(await modalTexts()), { timeout: 8000 });
		await clickModalButton(".vsg-divergence-modal", "O GitHub vence");
		const confirm = await browser.waitUntil(
			() =>
				browser.executeObsidian(() => {
					const m = [...document.querySelectorAll<HTMLElement>(".modal")].find((x) => x.querySelector(".modal-title")?.textContent === "Igualar este dispositivo ao repositório");
					return m ? [...m.querySelectorAll("li")].map((l) => l.textContent) : null;
				}),
			{ timeout: 8000, timeoutMsg: "a confirmação antiga não abriu" },
		);
		assert.ok(confirm!.includes("so-aqui.md"), JSON.stringify(confirm));
		await clickModalButton("", "Cancelar");
		await browser.pause(500);
		assert.equal(await vaultHas("so-aqui.md"), true, "cancelar a confirmação apagou o arquivo");
		await closeCentral();
	});
});
