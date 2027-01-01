// N1 (relatórios 095 e 096) no Obsidian de verdade: o container não tem lixeira do sistema, então a falha é real.
// O 1.11 já usava a .trash do cofre sozinho; o 1.16 avisa e deixa o arquivo no lugar.
import { browser } from "@wdio/globals";
import { describe, it, before } from "mocha";
import assert from "node:assert/strict";
import { connectFakeGitHub, repoFiles, syncNow } from "../support/gitferry.ts";

/* eslint-disable @typescript-eslint/no-explicit-any */
const exists = (path: string) => browser.executeObsidian(({ app }, p: string) => app.vault.adapter.exists(p), path);

describe("a lixeira do sistema não funciona", function () {
	before(async function () {
		await browser.reloadObsidian({ vault: "e2e/vault" });
		await connectFakeGitHub();
		await browser.executeObsidian(({ app }) => void (app.vault as any).setConfig("trashOption", "system"));
	});

	it("nota apagada em outro aparelho: sai daqui, fica na .trash do cofre e não volta ao repositório", async function () {
		await browser.executeObsidian(async ({ app }) => {
			await app.vault.createFolder("some");
			await app.vault.create("some/apagada.md", "texto");
			await app.vault.create("continua.md", "texto 2");
		});
		await syncNow();
		assert.equal((await repoFiles())["some/apagada.md"], "texto");
		assert.equal(await browser.executeObsidian(({ app }) => app.vault.adapter.trashSystem("continua.md")), false, "a lixeira do sistema falha mesmo neste container");
		// Outro aparelho apaga a nota.
		await browser.executeObsidian(async () => {
			const gh = (globalThis as any).__gh;
			const parent = gh.refs.get("main");
			await gh.commit({ branch: "main", parent, parentTree: gh.commits.get(parent).tree, message: "Phone: 1 file deleted\n\nDevice: Phone\nPlugin: 0.1.1", upserts: [], deletes: ["some/apagada.md"] });
		});
		await syncNow();
		assert.equal(await exists("some/apagada.md"), false);
		assert.equal(await exists("some"), false, "a pasta que ficou vazia também sai");
		assert.equal(await browser.executeObsidian(({ app }) => app.vault.adapter.read(".trash/apagada.md")), "texto");
		await syncNow();
		const files = await repoFiles();
		assert.equal("some/apagada.md" in files, false);
		assert.equal(files["continua.md"], "texto 2");
	});
});
