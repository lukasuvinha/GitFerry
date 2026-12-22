// Envio, recebimento, conflito, arquivo grande, "Pendentes" (issue #3) e a Central, num Obsidian de
// verdade com o build do GitFerry. Cada teste começa num cofre e num repositório de mentira novos.
import { browser } from "@wdio/globals";
import { describe, it, beforeEach } from "mocha";
import { obsidianPage } from "wdio-obsidian-service";
import assert from "node:assert/strict";
import { connectFakeGitHub, measured, remoteWrite, repoFiles, repoSize, syncNow } from "../support/gitferry.ts";

const MB = 1024 * 1024;

describe("GitFerry no Obsidian de verdade", function () {
	beforeEach(async function () {
		// Obsidian reaberto num cofre novo: o estado do plugin (pendentes, base) não passa de um teste ao outro.
		await browser.reloadObsidian({ vault: "e2e/vault" });
		await connectFakeGitHub();
	});

	it("o plugin carrega e está ligado", async function () {
		const loaded = await browser.executeObsidian(({ app }) => !!(app as never as { plugins: { plugins: Record<string, unknown> } }).plugins.plugins.gitferry);
		assert.equal(loaded, true);
	});

	it("envio: uma nota criada no cofre chega ao repositório", async function () {
		await measured("envio", async () => {
			await browser.executeObsidian(async ({ app }) => {
				await app.vault.createFolder("Notas");
				await app.vault.create("Notas/Ideia.md", "primeira linha\n");
			});
			await syncNow();
		});
		const files = await repoFiles();
		assert.equal(files["Notas/Ideia.md"], "primeira linha\n");
		assert.equal(files["Bem-vindo.md"]?.startsWith("# Cofre de teste"), true);
	});

	it("recebimento: um arquivo novo no repositório aparece no cofre", async function () {
		await syncNow();
		await remoteWrite("Do celular.md", "escrito no celular\n");
		await measured("recebimento", syncNow);
		const text = await obsidianPage.read("Do celular.md");
		assert.equal(text, "escrito no celular\n");
	});

	it("conflito: a mesma linha editada nos dois lados não perde nenhuma versão", async function () {
		await browser.executeObsidian(async ({ app }) => {
			await app.vault.create("Lista.md", "item A\nitem B\nitem C\n");
		});
		await syncNow();
		await remoteWrite("Lista.md", "item A\nitem B do celular\nitem C\n");
		await browser.executeObsidian(async ({ app }) => {
			const f = app.vault.getFileByPath("Lista.md")!;
			await app.vault.modify(f, "item A\nitem B do PC\nitem C\n");
		});
		await measured("conflito", syncNow);
		const local = await obsidianPage.read("Lista.md");
		const all = await browser.executeObsidian(({ app }) => app.vault.getFiles().map((f) => f.path));
		const copies = all.filter((p) => p !== "Lista.md" && p.startsWith("Lista"));
		const texts = [local, ...(await Promise.all(copies.map((c) => obsidianPage.read(c))))].join("\n---\n");
		assert.match(texts, /item B do PC/, "a versão do PC continua em algum lugar");
		assert.match(texts, /item B do celular/, "a versão do celular continua em algum lugar");
		const repo = await repoFiles();
		assert.ok(repo["Lista.md"], "o repositório continua com a nota");
	});

	it("arquivo grande: 40 MB sobem sem fechar o Obsidian", async function () {
		const size = 40 * MB;
		await measured("arquivo grande 40 MB", async () => {
			await browser.executeObsidian(async ({ app }, n: number) => {
				const b = new Uint8Array(n);
				for (let i = 0; i < n; i += 65536) crypto.getRandomValues(b.subarray(i, Math.min(n, i + 65536)));
				await app.vault.createFolder("Biblioteca");
				await app.vault.createBinary("Biblioteca/livro.pdf", b.buffer);
			}, size);
			await syncNow();
		});
		assert.equal(await repoSize("Biblioteca/livro.pdf"), size);
		// O Obsidian continua respondendo (não fechou nem travou).
		const alive = await browser.executeObsidian(({ app }) => app.vault.getName().length > 0);
		assert.equal(alive, true);
	});

	it("issue #1: a revisão de um arquivo de 40 MB renomeado abre sem fechar o Obsidian", async function () {
		const size = 40 * MB;
		await browser.executeObsidian(async ({ app }, n: number) => {
			const b = new Uint8Array(n);
			for (let i = 0; i < n; i += 65536) crypto.getRandomValues(b.subarray(i, Math.min(n, i + 65536)));
			await app.vault.createBinary("livro.pdf", b.buffer);
		}, size);
		await syncNow();
		const planned = await measured("revisão 40 MB renomeado (#1)", () =>
			browser.executeObsidian(async ({ app }) => {
				await app.fileManager.renameFile(app.vault.getFileByPath("livro.pdf")!, "livro-renomeado.pdf");
				// eslint-disable-next-line @typescript-eslint/no-explicit-any
				const preview = await (app as any).plugins.plugins.gitferry.engine.preview("sync");
				return JSON.stringify(preview).length;
			}),
		);
		assert.ok(planned > 0, "a revisão foi preparada");
		const alive = await browser.executeObsidian(({ app }) => app.vault.getName().length > 0);
		assert.equal(alive, true);
	});

	it("issue #3: uma nota criada e apagada antes do sync não fica em Pendentes", async function () {
		await syncNow();
		const pending = await measured("pendentes (#3)", () =>
			browser.executeObsidian(async ({ app }) => {
				const f = await app.vault.create("Rascunho.md", "x\n");
				await app.vault.delete(f);
				await new Promise((r) => setTimeout(r, 300));
				// eslint-disable-next-line @typescript-eslint/no-explicit-any
				return [...(app as any).plugins.plugins.gitferry.pendingLocalPaths()] as string[];
			}),
		);
		assert.deepEqual(pending, []);
	});

	it("Central: abre e mostra este aparelho na lista de dispositivos", async function () {
		await syncNow();
		await measured("central", async () => {
			await browser.executeObsidianCommand("gitferry:open-status");
			await browser.waitUntil(async () => (await browser.$$(".vsg-h-path, .vsg-health, [data-type^='gitferry']")).length > 0, { timeoutMsg: "a Central não apareceu" });
		});
		const text = await browser.executeObsidian(() => document.body.innerText);
		assert.match(text, /E2E/, "o nome deste aparelho aparece");
	});
});
