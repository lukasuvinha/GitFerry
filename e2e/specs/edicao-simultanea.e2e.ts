// Relatório 089 (C, V1 e V2) no Obsidian de verdade: o vault.process, a lixeira e o editor são os reais.
import { browser } from "@wdio/globals";
import { describe, it, before, beforeEach, after } from "mocha";
import assert from "node:assert/strict";
import { connectFakeGitHub, syncNow } from "../support/gitferry.ts";

const NOTE = "Simultanea.md";
const COPY = "Simultanea (conflict PC 2026-10-13 1200).md";
const CHANGED = "A nota mudou, tente de novo.";

/* eslint-disable @typescript-eslint/no-explicit-any */
const write = (path: string, text: string) =>
	browser.executeObsidian(async ({ app, obsidian }, p: string, s: string) => {
		const f = app.vault.getAbstractFileByPath(p);
		if (f instanceof obsidian.TFile) await app.vault.modify(f, s);
		else await app.vault.create(p, s);
	}, path, text);
const read = (path: string) =>
	browser.executeObsidian(async ({ app }, p: string) => ((await app.vault.adapter.exists(p)) ? app.vault.adapter.read(p) : null), path);
const notices = () => browser.executeObsidian(() => [...document.querySelectorAll(".notice")].map((n) => n.textContent ?? ""));
const syncing = () => browser.executeObsidian(({ app }) => (app as any).plugins.plugins.gitferry.syncing as boolean);

/** Guarda o que vai para a lixeira; `edit` é salvo na nota logo depois (dentro da janela do C). */
const watchTrash = (edit: string | null) =>
	browser.executeObsidian(({ app }, note: string, s: string | null) => {
		const g = globalThis as any;
		const a = app.vault.adapter as any;
		g.__trashed = [];
		g.__trashSystem ??= a.trashSystem;
		a.trashSystem = async (p: string) => {
			g.__trashed.push(await a.read(p));
			const ok = await g.__trashSystem.call(a, p);
			if (!ok) await a.trashLocal(p);
			if (s !== null) await app.vault.modify(app.vault.getAbstractFileByPath(note) as any, s);
			return true;
		};
	}, NOTE, edit);
const trashed = () => browser.executeObsidian(() => (globalThis as any).__trashed as string[]);

/** Abre "Resolver" sem esperar o fim; o resultado fica em __done. */
async function openResolve() {
	await browser.executeObsidian(({ app }, n: string, c: string) => {
		const g = globalThis as any;
		g.__done = undefined;
		const file = (p: string) => app.vault.getAbstractFileByPath(p);
		void (app as any).plugins.plugins.gitferry.resolveConflictCopy(file(n), file(c)).then((r: boolean) => (g.__done = r));
	}, NOTE, COPY);
	await browser.waitUntil(() => browser.executeObsidian(() => !!document.querySelector(".modal .mod-cta")), { timeout: 4000 });
}
async function apply(): Promise<boolean> {
	await browser.executeObsidian(() => (document.querySelector(".modal .mod-cta") as HTMLElement).click());
	await browser.waitUntil(() => browser.executeObsidian(() => (globalThis as any).__done !== undefined), { timeout: 8000 });
	return browser.executeObsidian(() => (globalThis as any).__done as boolean);
}
/** "Usar a versão do repositório", confirmando a pergunta. */
async function useRepository() {
	await browser.executeObsidian(({ app }, n: string) => {
		const g = globalThis as any;
		g.__used = false;
		void (app as any).plugins.plugins.gitferry.useRepositoryVersion(n).then(() => (g.__used = true));
	}, NOTE);
	await browser.waitUntil(() => browser.executeObsidian(() => !!document.querySelector(".modal button.mod-cta, .modal button.mod-warning, .modal button.mod-destructive")), { timeout: 4000 });
	await browser.executeObsidian(() => (document.querySelector(".modal button.mod-cta, .modal button.mod-warning, .modal button.mod-destructive") as HTMLElement).click());
	await browser.waitUntil(() => browser.executeObsidian(() => (globalThis as any).__used as boolean), { timeout: 8000 });
}

describe("Edição simultânea: nada que mudou no meio é sobrescrito", function () {
	before(async function () {
		await browser.reloadObsidian({ vault: "e2e/vault" });
		await browser.executeObsidian(() => localStorage.setItem("language", "pt-BR"));
		await connectFakeGitHub();
		// Os syncs automáticos não podem entrar no meio dos passos; o do teste é manual.
		await browser.executeObsidian(({ app }) => {
			const s = (app as any).plugins.plugins.gitferry.settings;
			s.syncOnChange = false;
			s.intervalMin = 0;
		});
		await write(NOTE, "linha\nrepositório\n");
		await syncNow();
	});
	beforeEach(async function () {
		await browser.executeObsidian(({ app }) => {
			app.workspace.detachLeavesOfType("markdown");
			document.querySelectorAll(".notice").forEach((n) => n.remove());
		});
		await write(NOTE, "linha\nlocal\n");
		await write(COPY, "linha\ncópia\n");
		await watchTrash(null);
	});
	after(async function () {
		await browser.executeObsidian(({ app }) => {
			localStorage.removeItem("language");
			const g = globalThis as any;
			if (g.__trashSystem) (app.vault.adapter as any).trashSystem = g.__trashSystem;
		});
	});

	it("V2: a nota muda com a janela aberta: fica como está, a cópia também, e aparece o aviso", async function () {
		await openResolve();
		await write(NOTE, "linha\nlocal\nEDIÇÃO NOVA\n");
		assert.equal(await apply(), false);
		assert.equal(await read(NOTE), "linha\nlocal\nEDIÇÃO NOVA\n");
		assert.equal(await read(COPY), "linha\ncópia\n");
		assert.ok((await notices()).includes(CHANGED), JSON.stringify(await notices()));
		await browser.saveScreenshot(`${process.env.E2E_RESULTS ?? "e2e/results"}/edicao-aviso.png`);
		assert.equal(await syncing(), false);
	});

	it("V2: sem mudança no meio, resolve, e a versão que estava na nota vai para a lixeira", async function () {
		await openResolve();
		assert.equal(await apply(), true);
		assert.notEqual(await read(NOTE), "linha\nlocal\n");
		assert.equal(await read(COPY), null);
		assert.equal((await trashed())[0], "linha\nlocal\n");
	});

	it("C: nota salva entre a leitura e a gravação não é sobrescrita", async function () {
		await watchTrash("linha\nlocal\nEDIÇÃO NOVA\n");
		await useRepository();
		assert.equal(await read(NOTE), "linha\nlocal\nEDIÇÃO NOVA\n");
		assert.ok((await notices()).includes(CHANGED), JSON.stringify(await notices()));
		assert.equal(await syncing(), false);
	});

	it("C: sem mudança no meio, a nota aberta no editor passa a ter a versão do repositório", async function () {
		await browser.executeObsidian(async ({ app }, n: string) => app.workspace.openLinkText(n, "", false), NOTE);
		await useRepository();
		assert.equal(await read(NOTE), "linha\nrepositório\n");
		assert.deepEqual(await trashed(), ["linha\nlocal\n"]);
		await browser.waitUntil(() => browser.executeObsidian(({ app }) => (app.workspace.activeEditor?.editor?.getValue() ?? "") === "linha\nrepositório\n"), { timeout: 4000, timeoutMsg: "o editor não mostrou a versão nova" });
	});

	it("C: texto digitado e ainda não salvo não se perde: a troca é abandonada", async function () {
		await browser.executeObsidian(async ({ app }, n: string) => app.workspace.openLinkText(n, "", false), NOTE);
		// Digita só na hora da lixeira: o editor só salva 2 s depois, então o disco ainda tem o texto lido.
		await browser.executeObsidian(({ app }) => {
			const a = app.vault.adapter as any;
			const before = a.trashSystem;
			a.trashSystem = async (p: string) => {
				const r = await before(p);
				const ed = app.workspace.activeEditor!.editor!;
				ed.replaceRange("DIGITADO AGORA\n", { line: ed.lastLine(), ch: 0 });
				return r;
			};
		});
		await useRepository();
		await browser.pause(3000);
		assert.equal(await read(NOTE), "linha\nlocal\nDIGITADO AGORA\n");
		assert.ok((await notices()).includes(CHANGED), JSON.stringify(await notices()));
	});

	it("C: tentando de novo depois de salvo, troca, e o que foi digitado está na lixeira", async function () {
		await browser.executeObsidian(async ({ app }, n: string) => app.workspace.openLinkText(n, "", false), NOTE);
		await browser.executeObsidian(({ app }) => app.workspace.activeEditor!.editor!.replaceRange("DIGITADO ANTES\n", { line: 2, ch: 0 }));
		await browser.pause(3000);
		await useRepository();
		assert.equal(await read(NOTE), "linha\nrepositório\n");
		assert.deepEqual(await trashed(), ["linha\nlocal\nDIGITADO ANTES\n"]);
	});

	it("V1: restaurar do histórico durante um sync é recusado", async function () {
		await browser.executeObsidian(async ({ app }, n: string) => {
			const p = (app as any).plugins.plugins.gitferry;
			const sha = (globalThis as any).__gh.refs.get("main");
			await p.openVersion(n, { sha, message: "m", date: "2026-01-01T00:00:00Z" });
			p.syncing = true;
		}, NOTE);
		// "Restaurar esta versão" é o último botão da janela; depois vem a pergunta de confirmação.
		const last = () => browser.executeObsidian(() => ([...document.querySelectorAll(".modal button")].pop() as HTMLElement).click());
		await last();
		await browser.pause(500);
		await browser.executeObsidian(() => (document.querySelector(".modal button.mod-cta, .modal button.mod-warning, .modal button.mod-destructive") as HTMLElement).click());
		await browser.pause(500);
		const n = await notices();
		await browser.executeObsidian(({ app }) => void ((app as any).plugins.plugins.gitferry.syncing = false));
		assert.ok(n.some((x) => x.startsWith("Uma sincronização está em andamento")), JSON.stringify(n));
		assert.equal(await read(NOTE), "linha\nlocal\n");
	});
});
