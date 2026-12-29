// A1 do relatório 091: o que diz "este vault é criptografado" é um arquivo no repositório, que qualquer
// um com escrita lá pode apagar. Sem ele, um aparelho sem a chave enviava as notas em texto aberto.
// "Não achei o marcador" não pode ser lido como "não é criptografado".
import { test } from "node:test";
import assert from "node:assert/strict";
import { Codec, RepoSubdirLayer } from "../src/codec.ts";
import type { Layer } from "../src/codec.ts";
import { createEncryption, looksEncryptedName, MARKER_PATH, markerPathFor } from "../src/crypto.ts";
import type { EncryptionMeta } from "../src/crypto.ts";
import { device, FakeGitHub } from "./support/fakes.ts";
import { makePlugin } from "./support/plugin-harness.ts";

const dec = new TextDecoder();
const ours = await createEncryption("senha de teste, inventada");
const other = await createEncryption("outra senha, também inventada");
type Key = { meta: EncryptionMeta; master: Uint8Array };

/** Aparelho com o plugin de verdade decidindo (chave, memória e marcador) e o sync contra o GitHub falso. */
async function phone(g: FakeGitHub, key: Key | null, over: Record<string, unknown> = {}) {
	const h = await makePlugin(over);
	const { plugin } = h;
	plugin.refreshHealth = () => {};
	plugin.gh.getBlob = (sha: string) => g.getBlob(sha);
	const d = device("Celular", g, over);
	// O plugin vem empacotado, com a cópia dele de RepoSubdirLayer; o motor daqui só reconhece a do teste.
	d.host.codec = () => new Codec(plugin.codec().layers.map((l: Layer) => (l.id.startsWith("subdir:") ? new RepoSubdirLayer(l.id.slice(7)) : l)));
	d.host.checkEncryption = plugin.checkEncryption;
	if (key) await plugin.saveEncryption(key);
	return { ...d, plugin, h };
}
/** Alguém com acesso de escrita apaga arquivos do repositório, por fora do plugin. */
async function drop(g: FakeGitHub, which: (p: string) => boolean) {
	const parent = g.refs.get("main")!;
	await g.commit({ branch: "main", parent, parentTree: g.commits.get(parent)!.tree, message: "x", upserts: [], deletes: [...g.rawFiles().keys()].filter(which) });
}
const isMarker = (p: string) => p.endsWith(MARKER_PATH);
const leaked = (g: FakeGitHub) => [...g.blobs.values()].some((b) => dec.decode(b).includes("SEGREDO")) || [...g.commits.values()].some((c) => c.message.includes("SEGREDO"));
const missing = { code: "encMarkerMissing" };

/** Um repositório criptografado por outro aparelho, com uma nota. */
async function encryptedRepo(over: Record<string, unknown> = {}) {
	const g = new FakeGitHub();
	const a = await phone(g, ours, over);
	a.fs.put("nota.md", "SEGREDO da nota");
	await a.sync();
	assert.equal(leaked(g), false);
	assert.ok([...g.rawFiles().keys()].some(isMarker));
	return { g, a };
}

for (const mode of ["sync", "push", "pull"] as const)
	test(`A1 (ataque): marcador apagado, aparelho novo sem a chave (${mode}): para, sem enviar nem baixar nada`, async () => {
		const { g } = await encryptedRepo();
		await drop(g, isMarker);
		const before = g.refs.get("main");
		const c = await phone(g, null);
		c.fs.put("minha.md", "SEGREDO do aparelho novo");
		await assert.rejects(c.sync(mode), missing);
		assert.equal(g.refs.get("main"), before);
		assert.equal(leaked(g), false);
		assert.deepEqual([...c.fs.files.keys()], ["minha.md"]);
	});

test("A1 (ataque): o mesmo com \"Igualar o repositório a este aparelho\", o contrário e a prévia", async () => {
	const { g } = await encryptedRepo();
	await drop(g, isMarker);
	const c = await phone(g, null);
	c.fs.put("minha.md", "SEGREDO do aparelho novo");
	await assert.rejects(c.engine.overwriteRemote(async () => true), missing);
	await assert.rejects(c.engine.resetToRemote(async () => true), missing);
	await assert.rejects(c.engine.preview("sync"), missing);
	assert.equal(leaked(g), false);
	assert.equal(c.fs.text("minha.md"), "SEGREDO do aparelho novo");
});

test("A1 (ataque): aparelho que usava criptografia e teve a chave removida: para, mesmo se apagarem tudo do repositório", async () => {
	for (const which of [isMarker, () => true]) {
		const { g, a } = await encryptedRepo();
		await a.plugin.lockEncryption();
		await drop(g, which);
		await assert.rejects(a.sync(), missing);
		assert.equal(leaked(g), false);
	}
});

test("A1 (ataque): a chave sumiu do armazenamento seguro, sem passar pelo botão: a memória continua", async () => {
	const { g, a } = await encryptedRepo();
	a.plugin.setSecret("encryption", "");
	await a.plugin.loadEncryption();
	await drop(g, () => true);
	await assert.rejects(a.sync(), missing);
	assert.equal(leaked(g), false);
});

test("A1 (ataque): aparelho que nunca teve a chave, mas já viu o marcador, também lembra", async () => {
	const { g } = await encryptedRepo();
	const c = await phone(g, null);
	c.fs.put("minha.md", "SEGREDO");
	await assert.rejects(c.sync(), { code: "encLocked" });
	await drop(g, () => true);
	await assert.rejects(c.sync(), missing);
	assert.equal(leaked(g), false);
});

test("A1: quem tem a chave recoloca o marcador, e o aparelho sem ela volta a pedir a senha", async () => {
	const { g, a } = await encryptedRepo();
	await drop(g, isMarker);
	const c = await phone(g, null);
	await assert.rejects(c.sync(), missing);
	a.fs.put("outra.md", "SEGREDO 2");
	await a.sync();
	assert.ok([...g.rawFiles().keys()].some(isMarker));
	await assert.rejects(c.sync(), { code: "encLocked" });
	await c.plugin.saveEncryption(ours);
	await c.sync();
	assert.equal(c.fs.text("nota.md"), "SEGREDO da nota");
	assert.equal(leaked(g), false);
});

test("A1: marcador apagado e OUTRA chave neste aparelho: não publica um marcador que trancaria os outros de fora", async () => {
	const { g, a } = await encryptedRepo();
	await drop(g, isMarker);
	const c = await phone(g, other);
	c.fs.put("minha.md", "SEGREDO");
	await assert.rejects(c.sync(), missing);
	assert.equal([...g.rawFiles().keys()].some(isMarker), false);
	a.fs.put("nota.md", "SEGREDO editado");
	await a.sync();
	assert.equal(leaked(g), false);
});

test("A1: vault numa pasta do repositório: a pasta dele é que conta, e a do vizinho não atrapalha", async () => {
	const sub = { repoSubdir: "vaults/a" };
	const { g } = await encryptedRepo(sub);
	const mine = markerPathFor("vaults/a");
	assert.ok(g.rawFiles().has(mine));
	await drop(g, isMarker);
	const c = await phone(g, null, sub);
	c.fs.put("minha.md", "SEGREDO");
	await assert.rejects(c.sync(), missing);
	assert.equal(leaked(g), false);
	// Outro vault, sem criptografia, em outra pasta do mesmo repositório.
	const b = await phone(g, null, { repoSubdir: "vaults/b" });
	b.fs.put("aberta.md", "texto comum");
	await b.sync();
	assert.equal(dec.decode(g.rawFiles().get("vaults/b/aberta.md")), "texto comum");
});

test("A1: vault comum com uma pasta \"e\" sincroniza como sempre", async () => {
	const g = new FakeGitHub(), a = await phone(g, null), b = await phone(g, null);
	for (const p of ["e/nota.md", "e/sub/outra nota.md", "e/arquivo-sem-extensao", "n.md"]) a.fs.put(p, "x");
	await a.sync();
	await b.sync();
	assert.equal(b.fs.files.size, 4);
	b.fs.put("e/nota.md", "y");
	await b.sync();
	assert.equal(g.headFiles().get("e/nota.md"), "y");
});

test("A1: o nome cifrado é reconhecido em qualquer tamanho de caminho, e nomes comuns não", async () => {
	for (const { layer } of [ours, other])
		for (const n of [1, 2, 3, 20, 100, 107, 108, 150, 400, 1000]) {
			const raw = await layer.encodePath("a".repeat(n));
			assert.ok(looksEncryptedName(raw), `${n}: ${raw}`);
		}
	for (const p of ["e/", "e", "e/nota.md", "e/curto", `e/${"a".repeat(37)}`, `x/e/${"a".repeat(60)}`, `e/${"a".repeat(60)}.md`, `e/${"a".repeat(60)}/${"b".repeat(60)}`, `e/${"a".repeat(181)}`, `e/${"ç".repeat(60)}`])
		assert.equal(looksEncryptedName(p), false, p);
});

test("A1: a memória é de cada repositório: trocar para um repositório novo não fica travado", async () => {
	const { a } = await encryptedRepo();
	await a.plugin.lockEncryption();
	assert.equal(a.plugin.rememberedEncrypted(), true);
	for (const over of [{ repo: "outro" }, { owner: "alguem" }, { branch: "dev" }, { repoSubdir: "x" }]) {
		const saved = { ...a.plugin.settings };
		Object.assign(a.plugin.settings, over);
		assert.equal(a.plugin.rememberedEncrypted(), false, JSON.stringify(over));
		assert.equal(await a.plugin.checkEncryption(null), null);
		a.plugin.settings = saved;
	}
	// O GitHub não diferencia maiúsculas no dono e no repositório.
	Object.assign(a.plugin.settings, { owner: "ME", repo: "Vault" });
	assert.equal(a.plugin.rememberedEncrypted(), true);
});

test("A1: aparelho atualizado depois de já ter perdido a chave: o estado do último sync serve de memória", async () => {
	for (const [repoKey, want] of [["me/vault@main#enc:0a1b2c3d:v2", true], ["me/vault@main#enc:0a1b2c3d+subdir:x/", true], ["me/vault@main", false], ["me/outro@main#enc:0a1b2c3d", false], ["", false]] as const) {
		const { plugin } = await makePlugin();
		plugin.state.repoKey = repoKey;
		plugin.seedEncryptionMemory();
		assert.equal(plugin.rememberedEncrypted(), want, repoKey);
	}
});

test("A1: quem deixou de criptografar de propósito confirma, e volta a sincronizar", async () => {
	const { g, a } = await encryptedRepo();
	await a.plugin.lockEncryption();
	await drop(g, () => true);
	await assert.rejects(a.sync(), missing);
	a.h.confirmEverything();
	assert.equal(await a.plugin.forgetEncrypted(), true);
	a.fs.files.clear();
	a.fs.put("aberta.md", "texto comum");
	await a.sync();
	assert.equal(g.headFiles().get("aberta.md"), "texto comum");
});

test("A1 (ataque): confirmar isso não libera nada enquanto houver nomes cifrados no repositório", async () => {
	const { g, a } = await encryptedRepo();
	await a.plugin.lockEncryption();
	await drop(g, isMarker);
	a.h.confirmEverything();
	await a.plugin.forgetEncrypted();
	await assert.rejects(a.sync(), missing);
	assert.equal(leaked(g), false);
});
