// Fase 1: identidade GitFerry. O id do plugin muda (gitferry), mas o FORMATO gravado no repositório
// não pode mudar: um repositório cifrado pelo Vault Sync for Git 1.8.0 tem de continuar abrindo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SELF_PLUGIN_ID } from "../src/io.ts";
import { SELF_FOLDER as SELF_ID } from "../src/config-guard.ts";
import { buildSetupLink, parseSetupPayload, SETUP_ACTION } from "../src/setuplink.ts";
import { SYNC_DONE_EVENT, SYNC_START_EVENT } from "../src/events.ts";
import { GITHUB_APP } from "../src/ghapp.ts";
import { MARKER_PATH, unlockEncryption, unb64 } from "../src/crypto.ts";
import type { EncryptionMeta } from "../src/crypto.ts";

const manifest = JSON.parse(readFileSync(new URL("../manifest.json", import.meta.url), "utf8")) as Record<string, unknown>;
const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as Record<string, unknown>;
const versions = JSON.parse(readFileSync(new URL("../versions.json", import.meta.url), "utf8")) as Record<string, string>;

// ---------- caminho feliz ----------

test("identity: manifest, package and versions describe GitFerry 0.1.1-beta.10 by lukasuvinha", () => {
	assert.equal(manifest.id, "gitferry");
	assert.equal(manifest.name, "GitFerry");
	assert.equal(manifest.version, "0.1.1-beta.10");
	assert.equal(manifest.author, "lukasuvinha");
	assert.equal(manifest.authorUrl, "https://github.com/lukasuvinha");
	assert.equal(pkg.name, "gitferry");
	assert.equal(pkg.version, manifest.version, "package.json and manifest.json versions match");
	assert.equal(versions[manifest.version as string], manifest.minAppVersion, "versions.json lists this version");
	// Regras da loja de plugins do Obsidian: id e nome sem "obsidian", descrição curta.
	assert.ok(!/obsidian/i.test(String(manifest.id)) && !/obsidian/i.test(String(manifest.name)));
	assert.ok(!/gitlab|gitea|codeberg|forgejo|bitbucket/i.test(String(manifest.description)), "GitHub only");
});

test("identity: every constant tied to the plugin id follows the manifest", () => {
	// Se divergirem, o sync poderia desligar o próprio plugin em outro aparelho (keepSelfEnabled).
	assert.equal(SELF_PLUGIN_ID, manifest.id);
	assert.equal(SELF_ID, manifest.id);
	assert.equal(SETUP_ACTION, manifest.id);
	assert.equal(SYNC_START_EVENT, "gitferry:sync-start");
	assert.equal(SYNC_DONE_EVENT, "gitferry:sync-done");
	const link = buildSetupLink({ v: 1, provider: "github", owner: "me", repo: "vault", branch: "main" });
	assert.ok(link.startsWith("obsidian://gitferry?s="), link);
});

// ---------- entradas ruins ----------

test("identity: a link built for the old plugin id is not a GitFerry link", () => {
	const link = buildSetupLink({ v: 1, provider: "github", owner: "me", repo: "vault", branch: "main" });
	const old = link.replace("obsidian://gitferry?", "obsidian://vault-sync-git?");
	assert.notEqual(new URL(old.replace("obsidian://", "https://x/")).pathname.slice(1), SETUP_ACTION);
	// O conteúdo continua válido (mesmo formato); o que muda é só quem o Obsidian chama.
	assert.ok(parseSetupPayload(new URL(old.replace("obsidian://", "https://x/")).searchParams.get("s") ?? ""));
});

// ---------- ataque / compatibilidade ----------

test("identity (security): the original author's GitHub App is gone; sign-in stays hidden until GitFerry's own App exists", () => {
	assert.notEqual(GITHUB_APP.clientId, "Iv23liCUx3SAwwfdSnPg");
	assert.notEqual(GITHUB_APP.slug, "vault-sync-for-github");
	// Enquanto o App do GitFerry não for registrado, clientId vazio = botão de login escondido (main.ts githubApp()).
	assert.ok(GITHUB_APP.clientId === "" || /^Iv[0-9A-Za-z.]{8,}$/.test(GITHUB_APP.clientId));
});

// Vetor gerado em 2026-12-11 com o código do Vault Sync for Git 1.8.0 (antes da troca de nome).
const GOLDEN = {
	passphrase: "vetor dourado do gitferry 2026",
	meta: { v: 2, kdf: "PBKDF2-SHA256", iterations: 600000, salt: "275mQGSjARf9ZoHtkmRV6g==", check: "VlNHMrPls8otX9J4l25Q2bNc9t8Ggvq6/DkiYuQLTLHTcy2JcOyHKNwqmeyuUXSF" } as EncryptionMeta,
	blob: "VlNHMjcedPEC4p4/OyDVL22CG3NFOvsN4Lh069D63WyUt3U7pHCOIb7MSqWvRe3GKWtS3+eiKGrfEA==",
	path: "e/eDXYsgY2BNqx2--YGEkOV_l7-PX_ILvDe2VFF6YILGZKCtMeMC6P5Q0",
	plain: "# Nota\nconteúdo de teste\n",
};

test("identity (compatibility): a repository encrypted by Vault Sync for Git 1.8.0 still decrypts, byte for byte", async () => {
	assert.equal(MARKER_PATH, ".vault-sync/encryption.json", "the marker path in the repository is unchanged");
	const { layer } = await unlockEncryption(GOLDEN.passphrase, GOLDEN.meta);
	const blob = unb64(GOLDEN.blob);
	const plain = await layer.decode("Pasta/nota.md", blob.buffer.slice(blob.byteOffset, blob.byteOffset + blob.byteLength) as ArrayBuffer);
	assert.equal(new TextDecoder().decode(plain), GOLDEN.plain);
	assert.equal(await layer.encodePath("Pasta/nota.md"), GOLDEN.path, "encrypted names are unchanged");
	assert.equal(await layer.decodePath(GOLDEN.path), "Pasta/nota.md");
	// Determinístico: cifrar de novo dá exatamente o mesmo blob (senão todo arquivo pareceria alterado).
	const again = new Uint8Array(await layer.encode("Pasta/nota.md", new TextEncoder().encode(GOLDEN.plain).buffer as ArrayBuffer));
	assert.equal(Buffer.from(again).toString("base64"), GOLDEN.blob);
});

test("identity (compatibility): the golden vector refuses a wrong passphrase", async () => {
	await assert.rejects(unlockEncryption("outra senha qualquer 2026", GOLDEN.meta), /passphrase|wrong/i);
});
