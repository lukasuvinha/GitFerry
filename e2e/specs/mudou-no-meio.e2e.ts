// F1, F5 e L4 (relatórios 090 e 091) no Obsidian de verdade: a pergunta, o editor e a lixeira são os reais.
import { browser } from "@wdio/globals";
import { describe, it, before } from "mocha";
import assert from "node:assert/strict";
import { connectFakeGitHub, repoFiles, syncNow } from "../support/gitferry.ts";

/* eslint-disable @typescript-eslint/no-explicit-any */
const read = (path: string) =>
	browser.executeObsidian(async ({ app }, p: string) => ((await app.vault.adapter.exists(p)) ? await app.vault.adapter.read(p) : null), path);
const create = (path: string, text: string) => browser.executeObsidian(async ({ app }, p: string, s: string) => void (await app.vault.create(p, s)), path, text);
const waitDialog = () => browser.waitUntil(() => browser.execute(() => !!document.querySelector(".modal button.mod-cta, .modal button.mod-warning, .modal button.mod-destructive")), { timeout: 5000 });
const confirm = async () => {
	await waitDialog();
	await browser.execute(() => {
		const all = document.querySelectorAll<HTMLElement>(".modal button.mod-cta, .modal button.mod-warning, .modal button.mod-destructive");
		all[all.length - 1].click();
	});
};
/** Começa uma ação do plugin sem esperar por ela (ela para na pergunta). */
const start = (code: string) =>
	browser.executeObsidian(({ app, obsidian }, c: string) => {
		const p = (app as any).plugins.plugins.gitferry;
		void obsidian;
		(globalThis as any).__run = (new Function("p", "app", `return ${c}`) as any)(p, app);
	}, code);
const finish = () => browser.executeObsidian(async () => (await (globalThis as any).__run) as unknown);

describe("o arquivo mudou entre a pergunta e a ação", function () {
	before(async function () {
		await browser.reloadObsidian({ vault: "e2e/vault" });
		await connectFakeGitHub();
		// O container não tem lixeira do sistema: o Obsidian 1.16 avisa e deixa o arquivo (o 1.11 usava a .trash).
		await browser.executeObsidian(({ app }) => void (app.vault as any).setConfig("trashOption", "local"));
	});

	it("liberar espaço: o que foi digitado com a pergunta aberta fica; o resto é liberado", async function () {
		await create("digitada.md", "base");
		await create("parada.md", "base");
		await syncNow();
		await browser.executeObsidian(async ({ app }) => {
			const p = (app as any).plugins.plugins.gitferry;
			(globalThis as any).__scope = p.deviceScope;
			p.deviceScope = () => ({ include: ["fica/"], exclude: [], maxDownloadMB: 0 });
			await app.workspace.openLinkText("digitada.md", "", false);
		});
		await start("p.freeUpSpace()");
		await waitDialog();
		await browser.executeObsidian(({ app }) => app.workspace.activeEditor!.editor!.replaceRange("TEXTO NOVO ", { line: 0, ch: 0 }));
		await confirm();
		await finish();
		await browser.pause(2500);
		assert.equal(await read("digitada.md"), "TEXTO NOVO base");
		assert.equal(await read("parada.md"), null);
		assert.equal((await repoFiles())["parada.md"], "base", "no repositório continua");
		await browser.executeObsidian(({ app }) => void ((app as any).plugins.plugins.gitferry.deviceScope = (globalThis as any).__scope));
	});

	it("apagar cópia de conflito: editada com a pergunta aberta, fica; igual, é apagada", async function () {
		await create("copia.md", "cópia");
		const run = `p.deleteConflictCopy(app.vault.getAbstractFileByPath("copia.md"))`;
		await start(run);
		await waitDialog();
		await browser.executeObsidian(async ({ app }) => void (await app.vault.modify(app.vault.getAbstractFileByPath("copia.md") as any, "cópia editada")));
		await confirm();
		assert.equal(await finish(), false);
		assert.equal(await read("copia.md"), "cópia editada");
		await start(run);
		await confirm();
		assert.equal(await finish(), true);
		assert.equal(await read("copia.md"), null);
	});

	it("igualar ao repositório com a nota renomeada só na caixa das letras: fica a do repositório", async function () {
		await create("caixa.md", "do repositório");
		await syncNow();
		await browser.executeObsidian(async ({ app }) => {
			const f = app.vault.getAbstractFileByPath("caixa.md") as any;
			await app.vault.rename(f, "Caixa.md");
			await app.vault.modify(f, "minha edição");
		});
		await start("p.engine.resetToRemote(async () => true)");
		const plan = (await finish()) as { overwrite: string[]; remove: string[] };
		assert.ok(plan.overwrite.includes("caixa.md"));
		assert.equal(plan.remove.includes("Caixa.md"), false);
		assert.equal(await read("caixa.md"), "do repositório");
		assert.equal(await read("Caixa.md"), null);
	});
});
