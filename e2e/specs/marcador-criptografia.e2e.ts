// A1 (relatório 091) no Obsidian de verdade: armazenamento do aparelho, janela e botões são os reais.
import { browser } from "@wdio/globals";
import { describe, it, before } from "mocha";
import assert from "node:assert/strict";
import { connectFakeGitHub, repoFiles } from "../support/gitferry.ts";

/* eslint-disable @typescript-eslint/no-explicit-any */
const leaked = () =>
	browser.executeObsidian(() => {
		const gh = (globalThis as any).__gh;
		return [...gh.blobs.values()].some((b: Uint8Array) => new TextDecoder().decode(b).includes("SEGREDO"));
	});
/** Sincroniza e devolve o código do erro (null quando deu certo). */
const sync = () =>
	browser.executeObsidian(async ({ app }) => {
		const p = (app as any).plugins.plugins.gitferry;
		p.lastError = p.lastErrorCause = null;
		await p.sync("manual");
		return (p.lastErrorCause?.code ?? p.lastError ?? null) as string | null;
	});
/** Alguém com acesso ao repositório apaga arquivos por fora do plugin. */
const drop = (all: boolean) =>
	browser.executeObsidian(async (_o, every: boolean) => {
		const gh = (globalThis as any).__gh;
		const parent = gh.refs.get("main");
		const deletes = [...gh.rawFiles().keys()].filter((p: string) => every || p.endsWith(".vault-sync/encryption.json"));
		await gh.commit({ branch: "main", parent, parentTree: gh.commits.get(parent).tree, message: "x", upserts: [], deletes });
	}, all);
const openDialog = async () => {
	await browser.executeObsidian(({ app }) => (app as any).plugins.plugins.gitferry.openEncryption());
	await browser.waitUntil(async () => (await buttons()).length > 0, { timeout: 5000 });
};
const buttons = () => browser.execute(() => [...document.querySelectorAll(".modal-container:last-of-type .modal button")].map((b) => b.textContent ?? "").filter(Boolean));
const click = (text: string) =>
	browser.execute((t: string) => {
		const all = [...document.querySelectorAll<HTMLElement>(".modal button")].filter((b) => b.textContent === t);
		all[all.length - 1].click();
	}, text);
const closeAll = () => browser.execute(() => document.querySelectorAll<HTMLElement>(".modal-close-button").forEach((b) => b.click()));

describe("o marcador da criptografia some do repositório", function () {
	before(async function () {
		await browser.reloadObsidian({ vault: "e2e/vault" });
		await connectFakeGitHub();
		await openDialog();
		await browser.execute(() => {
			const set = (i: HTMLInputElement) => {
				i.value = "senha de teste, inventada";
				i.dispatchEvent(new Event("input"));
			};
			document.querySelectorAll<HTMLInputElement>(".modal input[type=password]").forEach(set);
			document.querySelector<HTMLElement>(".modal .checkbox-container")!.click();
		});
		await click("Turn on encryption");
		await browser.waitUntil(() => browser.executeObsidian(({ app }) => (app as any).plugins.plugins.gitferry.isEncrypted() as boolean), { timeout: 20000 });
		await browser.executeObsidian(async ({ app }) => void (await app.vault.create("secreta.md", "SEGREDO")));
		assert.equal(await sync(), null);
		assert.ok(Object.keys(await repoFiles()).some((p) => p.startsWith("e/")), "o vault subiu cifrado");
	});

	it("sem a chave e sem o marcador: o sync para e a janela explica, sem oferecer uma chave nova", async function () {
		await browser.executeObsidian(async ({ app }) => void (await (app as any).plugins.plugins.gitferry.lockEncryption()));
		await drop(false);
		assert.equal(await sync(), "encMarkerMissing");
		assert.equal(await leaked(), false);
		await openDialog();
		assert.deepEqual(await buttons(), ["Close"]);
		await closeAll();
	});

	it("repositório esvaziado: o aparelho lembra; só volta a enviar depois da confirmação", async function () {
		await drop(true);
		assert.equal(await sync(), "encMarkerMissing");
		assert.equal(await leaked(), false);
		await openDialog();
		assert.deepEqual(await buttons(), ["Turn on encryption", "This vault is no longer encrypted", "Close"]);
		await click("This vault is no longer encrypted");
		await browser.pause(500);
		assert.equal(await sync(), "encMarkerMissing", "abrir a confirmação não basta");
		await click("This vault is no longer encrypted");
		await browser.pause(500);
		await closeAll();
		assert.equal(await sync(), null);
		assert.equal((await repoFiles())["secreta.md"], "SEGREDO", "agora foi escolha da pessoa");
	});
});
