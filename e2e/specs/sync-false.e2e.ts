// F14 (relatório 091) no Obsidian de verdade: o atraso do índice e a espera do editor para salvar são os reais.
import { browser } from "@wdio/globals";
import { describe, it, before } from "mocha";
import assert from "node:assert/strict";
import { connectFakeGitHub, repoFiles } from "../support/gitferry.ts";

/* eslint-disable @typescript-eslint/no-explicit-any */
const OFF = "---\nsync: false\n---\nSEGREDO";

/** Tudo o que chegou ao repositório, em qualquer commit. */
const leaked = () =>
	browser.executeObsidian(() => {
		const gh = (globalThis as any).__gh;
		return [...gh.blobs.values()].some((b: Uint8Array) => new TextDecoder().decode(b).includes("SEGREDO"));
	});

describe("sync: false vale na hora", function () {
	before(async function () {
		await browser.reloadObsidian({ vault: "e2e/vault" });
		await connectFakeGitHub();
		await browser.executeObsidian(({ app }) => void ((app as any).plugins.plugins.gitferry.settings.respectFrontmatter = true));
	});

	it("nota criada já com o campo, e sync em seguida", async function () {
		await browser.executeObsidian(async ({ app }, s: string) => {
			await app.vault.create("criada.md", s);
			await app.vault.create("comum.md", "vai");
			await (app as any).plugins.plugins.gitferry.sync("manual");
		}, OFF);
		const files = await repoFiles();
		assert.equal(files["comum.md"], "vai", "o sync rodou");
		assert.equal(files["criada.md"], undefined);
		assert.equal(await leaked(), false);
	});

	it("nota que ganha o campo, com uma decisão guardada há instantes, e sync em seguida", async function () {
		await browser.executeObsidian(async ({ app }, s: string) => {
			const p = (app as any).plugins.plugins.gitferry;
			const f = await app.vault.create("ganha.md", "v1");
			await p.sync("manual");
			p.frontmatterScope();
			await app.vault.modify(f, s);
			await p.sync("manual");
		}, OFF);
		assert.equal((await repoFiles())["ganha.md"], "v1", "a cópia do repositório fica como estava");
		assert.equal(await leaked(), false);
	});

	it("campo digitado no editor e ainda não salvo, e sync em seguida", async function () {
		const onDisk = await browser.executeObsidian(async ({ app }) => {
			const p = (app as any).plugins.plugins.gitferry;
			await app.vault.create("digitada.md", "SEGREDO");
			await app.workspace.openLinkText("digitada.md", "", false);
			const ed = app.workspace.activeEditor!.editor!;
			ed.replaceRange("---\nsync: false\n---\n", { line: 0, ch: 0 });
			const disk = await app.vault.adapter.read("digitada.md");
			await p.sync("manual");
			return disk;
		});
		assert.equal(onDisk, "SEGREDO", "o editor ainda não tinha salvado");
		assert.equal((await repoFiles())["digitada.md"], undefined);
		assert.equal(await leaked(), false);
	});

	it("com o índice em dia, continua de fora; tirando o campo, sobe", async function () {
		await browser.pause(3000);
		const run = (s: string | null) =>
			browser.executeObsidian(async ({ app }, text: string | null) => {
				if (text !== null) await app.vault.modify(app.vault.getAbstractFileByPath("criada.md") as any, text);
				await (app as any).plugins.plugins.gitferry.sync("manual");
			}, s);
		await run(null);
		assert.equal(await leaked(), false);
		await run("agora pode");
		// O índice ainda pode dizer "de fora" no primeiro sync: atraso para o lado seguro.
		await browser.pause(1000);
		await run(null);
		assert.equal((await repoFiles())["criada.md"], "agora pode");
	});
});
