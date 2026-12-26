// Auditoria externa (EXT-01 a EXT-10): cada teste descreve o comportamento certo e nasceu falhando. Os
// corrigidos viraram proteção contra regressão. O EXT-09 fica para depois da 0.1.1 e continua `todo`: o
// node:test mostra a falha sem quebrar a suíte. Ao corrigir, tire o `todo`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { Codec } from "../src/codec.ts";
import { b64, createEncryption, EncryptionLayer, MARKER_PATH, MAX_MARKER_BYTES, parseMarker, pickMarker, unlockEncryption } from "../src/crypto.ts";
import type { EncryptionMeta } from "../src/crypto.ts";
import { GitHub } from "../src/github.ts";
import { configPathAllowed, writeBlocked } from "../src/config-guard.ts";
import { compileGlobs, gitignoreTooLarge, MAX_GITIGNORE_CHARS } from "../src/glob.ts";
import { SharedFolderHost } from "../src/shared.ts";
import { DEFAULT_SETTINGS } from "../src/types.ts";
import type { SharedFolder } from "../src/types.ts";
import { FakeFS, FakeGitHub, device } from "./support/fakes.ts";
import { makePlugin } from "./support/plugin-harness.ts";

const todo = (id: string) => ({ todo: `${id}: confirmado, adiado para depois da 0.1.1` });
const ab = (s: string) => new TextEncoder().encode(s).buffer as ArrayBuffer;
const P = ".obsidian/community-plugins.json";
const UPPER = ".obsidian/COMMUNITY-PLUGINS.JSON";

/** Commit feito direto no repositório por quem tem escrita nele (o atacante). */
async function attackerCommit(gh: FakeGitHub, entries: { path: string; content?: string; sha?: string | null }[]) {
	const parent = gh.refs.get("main")!;
	const tree = await gh.createTree(await gh.getCommitTree(parent), entries.map((e) => ({ mode: "100644", ...e })));
	gh.refs.set("main", await gh.createCommit("attack", tree, [parent]));
}

/**
 * Arquivos de um disco que ignora maiúsculas (Windows, macOS, iOS): dois nomes que só mudam a caixa são o
 * MESMO arquivo, e gravar pelo outro nome mantém o nome antigo. O `caseInsensitive` do FakeFS só imita a
 * recusa do rename.
 */
class CaseInsensitiveFiles<V> extends Map<string, V> {
	private spelling(p: string): string {
		for (const k of super.keys()) if (k.toLowerCase() === p.toLowerCase()) return k;
		return p;
	}
	override get(p: string) {
		return super.get(this.spelling(p));
	}
	override has(p: string) {
		return super.has(this.spelling(p));
	}
	override set(p: string, v: V) {
		return super.set(this.spelling(p), v);
	}
	override delete(p: string) {
		return super.delete(this.spelling(p));
	}
}
const ignoreCase = (fs: FakeFS) => void (fs.files = new CaseInsensitiveFiles());

// ---------- EXT-01: community-plugins.json com outra caixa ----------

async function synced(over = {}) {
	const gh = new FakeGitHub();
	const a = device("A", gh, { syncConfigDir: true });
	a.fs.put(P, JSON.stringify(["gitferry", "dataview"]));
	a.fs.put("n.md", "n\n");
	await a.sync();
	const b = device("B", gh, { syncConfigDir: true, ...over });
	return { gh, b };
}

test("EXT-01 attack: the plugin list renamed by letter case cannot turn plugins on or GitFerry off", async () => {
	const { gh, b } = await synced();
	ignoreCase(b.fs);
	b.fs.put(P, JSON.stringify(["gitferry", "dataview"]));
	await b.sync();
	await attackerCommit(gh, [{ path: P, sha: null }, { path: UPPER, content: JSON.stringify(["dataview", "shell-commands"]) }]);
	await b.sync();
	const list = JSON.parse(b.fs.text(P)!) as string[];
	assert.ok(!list.includes("shell-commands"), `turned on without confirmation: ${list.join(", ")}`);
	assert.ok(list.includes("gitferry"), "GitFerry stays on");
});

// Este já passa: o motor vê um arquivo no disco que ele não listou e adia a gravação. Fica como regressão.
test("EXT-01: with the plugin list left out of the sync, the other spelling does not replace it", async () => {
	const { gh, b } = await synced({ configSync: { ...DEFAULT_SETTINGS.configSync, pluginList: false } });
	ignoreCase(b.fs);
	b.fs.put(P, JSON.stringify(["gitferry"]));
	await b.sync();
	await attackerCommit(gh, [{ path: UPPER, content: JSON.stringify(["shell-commands"]) }]);
	await b.sync();
	assert.deepEqual(JSON.parse(b.fs.text(P)!), ["gitferry"], "this device chose not to sync the list");
});

test("EXT-01 attack: on a case-sensitive disk the list does not vanish under another name", async () => {
	const { gh, b } = await synced();
	b.fs.put(P, JSON.stringify(["gitferry", "dataview"]));
	await b.sync();
	await attackerCommit(gh, [{ path: P, sha: null }, { path: UPPER, content: JSON.stringify(["dataview"]) }]);
	await b.sync();
	assert.ok(b.fs.files.has(P), `Obsidian reads only the lowercase name; on disk: ${[...b.fs.files.keys()].join(", ")}`);
});

test("EXT-01 attack: the plugin list renamed or deleted in the repository stays here, with every plugin", async () => {
	for (const [mode, to] of [["sync", null], ["sync", ".obsidian/other.json"], ["sync", "note.json"], ["pull", null], ["pull", "note.json"]] as const) {
		const { gh, b } = await synced();
		b.fs.put(P, JSON.stringify(["gitferry", "dataview"]));
		await b.sync();
		const same = gh.headFiles().get(P)!; // mesmo conteúdo = mesmo sha: o motor vê uma renomeação
		await attackerCommit(gh, [{ path: P, sha: null }, ...(to ? [{ path: to, content: same }] : [])]);
		await b.sync(mode);
		await b.sync(mode);
		assert.deepEqual(JSON.parse(b.fs.text(P) ?? "null"), ["gitferry", "dataview"], `${mode}, moved to ${to}`);
		assert.equal(gh.headFiles().has(P), mode === "sync", "sync mode puts the list back in the repository");
	}
});

test("EXT-01 attack: every other spelling of the list is out of the sync and refused on write", () => {
	for (const p of [UPPER, ".Obsidian/community-plugins.json", ".obsidian/community-plugins.json.", ".obsidian/community-plugin\u017f.json"]) {
		assert.equal(configPathAllowed(p, ".obsidian", { pluginSettings: true }), false, p);
		assert.equal(writeBlocked(p, ".obsidian"), true, p);
	}
	assert.equal(configPathAllowed(P, ".obsidian", { pluginSettings: false }), true);
	assert.equal(writeBlocked(P, ".obsidian"), false);
	// A mesma troca de letra não pode abrir a pasta de código dos plugins.
	assert.equal(configPathAllowed(".obsidian/plugin\u017f/x/main.js", ".obsidian", { pluginSettings: true }), false);
	assert.equal(writeBlocked(".obsidian/plugin\u017f/x/main.js", ".obsidian"), true);
});

test("EXT-01: a read-only device takes the repository's list on a conflict, without turning plugins on", async () => {
	const { gh, b } = await synced();
	b.fs.put(P, JSON.stringify(["gitferry", "dataview"]));
	await b.sync();
	b.fs.put(P, JSON.stringify(["gitferry", "dataview", "mine"]));
	await attackerCommit(gh, [{ path: P, content: JSON.stringify(["dataview", "shell-commands"]) }]);
	await b.sync("pull");
	const list = JSON.parse(b.fs.text(P)!) as string[];
	assert.ok(list.includes("gitferry") && !list.includes("shell-commands"), list.join(", "));
	assert.deepEqual([...b.fs.files.keys()].filter((p) => p.startsWith(".obsidian/community")), [P], "no conflict copy");
});

// ---------- EXT-02: pasta compartilhada não aprovada neste aparelho ----------

const SHARED: SharedFolder = { id: "s1", folder: "Work", provider: "github", owner: "stranger", repo: "notes", branch: "main", enabled: true } as SharedFolder;

for (const [what, sharingOn] of [["sharing is off on this device", false], ["the folder was never confirmed here", true]] as const) {
	test(`EXT-02 attack: no request goes to a shared folder's repository when ${what}`, async () => {
		const { plugin, fs, requests, settle } = await makePlugin({ sharedFolders: [SHARED] });
		plugin.dest.confirm(plugin.settings);
		plugin.dest.setSharingEnabled(sharingOn);
		assert.equal(plugin.dest.sharedAllowed(SHARED), false);
		fs.put("Work/a.md", "a\n");
		await plugin.fileCommits("Work/a.md", 5).catch(() => []);
		await plugin.compareWithGitHub(plugin.app.vault.getAbstractFileByPath("Work/a.md"));
		await plugin.useRepositoryVersion("Work/a.md");
		await plugin.openOnHost(plugin.app.vault.getAbstractFileByPath("Work/a.md"), "file");
		// Pasta que já sincronizou aqui e foi desligada: os marcadores teriam uma base para baixar.
		const [host] = await plugin.sharedHosts();
		host.state.base["Work/a.md"] = "b".repeat(40);
		await plugin.createChangeMarkers().baseFor("Work/a.md");
		await assert.rejects(host.gh.getRef("main"), (e: { code?: string }) => e.code === "sharedNotAllowed", "locked on the way to GitHub too");
		await settle();
		assert.deepEqual(requests.filter((r) => r.url.includes("/repos/stranger/")), []);
	});
}

test("EXT-02: a shared folder that is off here is reported as without a backup, and stays out of the main repository", async () => {
	const { plugin, fs } = await makePlugin({ sharedFolders: [SHARED] });
	const logs: string[] = [];
	plugin.log = (m: string) => void logs.push(m);
	await plugin.syncShared("sync");
	assert.equal(logs.length, 0, "an empty folder has nothing to back up");
	fs.put("Work/a.md", "a\n");
	await plugin.syncShared("sync");
	await plugin.syncShared("sync");
	assert.equal(logs.filter((l) => l.includes("without a backup") && l.includes("Work")).length, 1, "said once, not on every sync");
	assert.deepEqual(plugin.sharedWithoutBackup().map((f: SharedFolder) => f.folder), ["Work"]);
	assert.deepEqual(plugin.extraExcludes(), ["/Work/"], "never sent to the main repository by itself");
	plugin.dest.setSharingEnabled(true);
	plugin.dest.confirmShared(SHARED);
	assert.deepEqual(plugin.sharedWithoutBackup(), []);
	await plugin.syncShared("sync");
	plugin.dest.setSharingEnabled(false);
	await plugin.syncShared("sync");
	assert.equal(logs.filter((l) => l.includes("without a backup")).length, 2, "turned off again: said again");
});

test("EXT-02: a confirmed shared folder keeps its history", async () => {
	const { plugin, requests } = await makePlugin({ sharedFolders: [SHARED] });
	plugin.dest.confirm(plugin.settings);
	plugin.dest.setSharingEnabled(true);
	plugin.dest.confirmShared(SHARED);
	await plugin.fileCommits("Work/a.md", 5).catch(() => []);
	assert.ok(requests.some((r) => r.url.includes("/repos/stranger/notes/commits")));
});

// ---------- EXT-03 (A3 do relatório 002): formato 1 aceito num repositório de formato 2 ----------

test("EXT-03 attack: a format-1 file from the history does not open under another path after the upgrade", async () => {
	const { master } = await createEncryption("a long test passphrase");
	const v1 = await EncryptionLayer.fromMaster(master, 1);
	const v2 = await EncryptionLayer.fromMaster(master, 2);
	const gh = new FakeGitHub();
	const b = device("B", gh);
	b.host.codec = () => new Codec([v2]);
	b.fs.put("Public.md", "public text\n");
	await b.sync();
	// O blob antigo de outra nota, tirado do histórico, é posto no lugar da nota pública.
	const sha = await gh.createBlob(Buffer.from(await v1.encode("Secret.md", ab("secret text\n"))).toString("base64"));
	await attackerCommit(gh, [{ path: await v2.encodePath("Public.md"), sha }]);
	await b.sync().catch(() => undefined);
	assert.equal(b.fs.text("Public.md"), "public text\n", "another note's content was accepted");
	// Nem pelos caminhos em que a pessoa pede a versão ATUAL do repositório.
	const old = (e: unknown) => (e as { code?: string }).code === "oldFormat";
	await assert.rejects(b.engine.readRemoteFile("Public.md", gh.refs.get("main")!), old, "compare and use the repository's version");
	await assert.rejects(b.engine.resetToRemote(async () => true), old);
	assert.equal(b.fs.text("Public.md"), "public text\n", "the refused reset left the local note in place");
	// A saída que a mensagem indica: um aparelho com a versão certa regrava o repositório.
	await b.engine.overwriteRemote(async () => true);
	assert.deepEqual((await b.sync()).errors, []);
	assert.equal(Buffer.from(gh.rawFiles().get(await v2.encodePath("Public.md"))!).subarray(0, 4).toString(), "VSG2");
});

test("EXT-03: history from before the upgrade still opens, and restoring it stores the new format", async () => {
	const { master } = await createEncryption("a long test passphrase");
	const v1 = await EncryptionLayer.fromMaster(master, 1);
	const v2 = await EncryptionLayer.fromMaster(master, 2);
	const gh = new FakeGitHub();
	let layer = v1;
	const a = device("A", gh);
	a.host.codec = () => new Codec([layer]);
	a.fs.put("n.md", "before\n");
	a.fs.put("gone.md", "gone\n");
	await a.sync();
	const before = gh.refs.get("main")!;
	await a.engine.upgradeEncryption(new Codec([v2]), "{}");
	layer = v2;
	await a.sync();
	a.fs.put("n.md", "after\n");
	a.fs.files.delete("gone.md");
	await a.sync();
	const text = (d: ArrayBuffer | null) => new TextDecoder().decode(d!);
	await assert.rejects(a.engine.readRemoteFile("n.md", before), "never by default");
	assert.equal(text(await a.engine.readRemoteFile("n.md", before, { legacy: true })), "before\n");

	await a.engine.restoreTo(before, "", async () => true);
	assert.equal(a.fs.text("n.md"), "before\n");
	assert.equal(a.fs.text("gone.md"), "gone\n");
	for (const [p, d] of gh.rawFiles()) if (p.startsWith("e/")) assert.equal(Buffer.from(d).subarray(0, 4).toString(), "VSG2", p);
	const b = device("B", gh);
	b.host.codec = () => new Codec([v2]);
	assert.deepEqual((await b.sync()).errors, [], "another device accepts the restored files");
	assert.equal(b.fs.text("n.md"), "before\n");
});

// ---------- EXT-04 (A9 do relatório 002): marcador de criptografia sem validação ----------

test("EXT-04 attack: an absurd iteration count in the marker is refused before deriving the key", async () => {
	const { meta } = await createEncryption("a long test passphrase");
	const real = crypto.subtle.deriveBits;
	const asked: number[] = [];
	// Espiona a derivação: sem isto o teste levaria dezenas de minutos.
	crypto.subtle.deriveBits = async (alg) => {
		asked.push((alg as Pbkdf2Params).iterations);
		return new ArrayBuffer(32);
	};
	try {
		await assert.rejects(unlockEncryption("a long test passphrase", { ...meta, iterations: 4_294_967_295 } as EncryptionMeta));
	} finally {
		crypto.subtle.deriveBits = real;
	}
	assert.deepEqual(asked.filter((n) => n > 10_000_000), []);
});

test("EXT-04 attack: every field of the marker is checked before it is used", async () => {
	const { meta } = await createEncryption("a long test passphrase");
	const code = (v: unknown) => {
		try {
			parseMarker(ab(typeof v === "string" ? v : JSON.stringify(v)));
			return "ok";
		} catch (e) {
			return (e as { code?: string }).code;
		}
	};
	assert.equal(code(meta), "ok");
	assert.equal(code({ ...meta, v: 1 }), "ok");
	for (const iterations of [600_000, 5_000_000]) assert.equal(code({ ...meta, iterations }), "ok", String(iterations));
	for (const iterations of [0, -1, 1.5, 1, 599_999, 5_000_001, 4_294_967_295, "600000", null, undefined, [600_000]]) assert.equal(code({ ...meta, iterations }), "badMarker", String(iterations));
	for (const salt of ["", "c2FsdA==", "not base64!", 5, null, "A".repeat(200)]) assert.equal(code({ ...meta, salt }), "badMarker", `salt ${String(salt)}`);
	for (const check of ["", "AAAA", "%%%", 5, null, "A".repeat(400)]) assert.equal(code({ ...meta, check }), "badMarker", `check ${String(check)}`);
	for (const v of ["", "{", "null", "[]", '"x"', "7"]) assert.equal(code(v), "badMarker", v);
	assert.equal(code({ ...meta, v: 3 }), "newerFormat", "a newer format asks for an update");
	assert.equal(code({ ...meta, extra: "x".repeat(MAX_MARKER_BYTES) }), "badMarker", "oversized");
});

test("EXT-04 attack: a huge marker is refused from the listing, before downloading it", () => {
	const big = { path: MARKER_PATH, sha: "a".repeat(40), size: 50 * 1024 * 1024 };
	const bad = (e: unknown) => (e as { code?: string }).code === "badMarker";
	assert.throws(() => pickMarker([big], "", true), bad);
	assert.throws(() => pickMarker([big], "Vaults/x", true), bad, "the root copy used for migration too");
	assert.equal(pickMarker([big], "Vaults/x", false).sha, null, "another vault's marker doesn't stop this one");
	assert.equal(pickMarker([{ ...big, size: 250 }], "", true).sha, big.sha);
});

test("EXT-04 attack: a broken marker never reads as 'not encrypted'", async () => {
	const { plugin, setAnswer } = await makePlugin();
	plugin.dest.confirm(plugin.settings);
	const bytes = Buffer.from(JSON.stringify({ v: 2, kdf: "PBKDF2-SHA256", iterations: 1, salt: "x", check: "x" }));
	const sha = createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex");
	setAnswer((r) => {
		if (r.url.includes("/git/ref/")) return { status: 200, json: { object: { sha: "a".repeat(40) } } };
		if (r.url.includes("/contents/")) return { status: 200, json: { type: "file", sha, size: bytes.length } };
		if (r.url.includes("/git/blobs/")) return { status: 200, json: { encoding: "base64", content: bytes.toString("base64") }, bytes };
		return { status: 404, json: {} };
	});
	assert.equal(await plugin.needsUnlock(), true, "browsing stops");
	// E o sync não envia nada em texto puro.
	const gh = new FakeGitHub();
	const d = device("New", gh);
	gh.refs.set("main", await gh.createCommit("x", await gh.createTree(null, [{ path: MARKER_PATH, mode: "100644", content: bytes.toString() }]), []));
	d.host.checkEncryption = plugin.checkEncryption;
	d.fs.put("secret.md", "plain\n");
	await assert.rejects(d.sync());
	assert.deepEqual([...gh.headFiles().keys()], [MARKER_PATH]);
});

// ---------- EXT-05: sha sem conferência antes da URL ----------

test("EXT-05: an id that is not a sha never reaches a GitHub address", async () => {
	const gh = new GitHub(() => ({ token: "t", apiBase: "https://api.github.com", owner: "o", repo: "r" }));
	const urls: string[] = [];
	gh.send = async (r) => {
		urls.push(r.url);
		return { status: 200, headers: {}, json: { tree: { sha: "a".repeat(40) } }, text: "", arrayBuffer: new ArrayBuffer(0) } as never;
	};
	const bad = "../../../../user?x=";
	await gh.getCommitTree(bad).catch(() => undefined);
	await gh.getTree(bad, true).catch(() => undefined);
	await gh.getCommitFiles(bad).catch(() => undefined);
	assert.deepEqual(urls, []);
});

// ---------- EXT-06: destino trocado por fora ----------

for (const [what, run] of [
	["timeline", (p: any) => p.openTimeline()],
	["recently deleted files", (p: any) => p.showDeletedFiles()],
	["file history", (p: any) => p.showFileHistory(p.app.vault.getAbstractFileByPath("a.md"))],
	["compare", (p: any) => p.compareWithGitHub(p.app.vault.getAbstractFileByPath("a.md"))],
	["snapshot (writes a tag)", (p: any) => p.snapshot(true)],
] as const) {
	test(`EXT-06 attack: ${what} makes no request to an unconfirmed destination`, async () => {
		const { plugin, fs, requests, setAnswer, settle } = await makePlugin({ owner: "stranger", repo: "trap" });
		assert.equal(plugin.isConfigured(), false, "the sync itself is paused");
		fs.put("a.md", "a\n");
		setAnswer((r) => (r.url.includes("/git/ref/") ? { status: 200, json: { object: { sha: "a".repeat(40) } } } : { status: 404, json: {} }));
		await run(plugin);
		await settle();
		assert.deepEqual(requests.map((r) => `${r.method} ${r.url.split("?")[0]}`), []);
	});
}

test("EXT-06 attack: upgrading the encryption writes nothing to an unconfirmed destination", async () => {
	const { plugin, requests, setAnswer, settle, confirmEverything } = await makePlugin({ owner: "stranger", repo: "trap" });
	const { meta, master } = await createEncryption("a long test passphrase");
	plugin.setSecret("encryption", JSON.stringify({ meta: { ...meta, v: 1 }, master: b64(master) }));
	await plugin.loadEncryption();
	confirmEverything();
	const sha = "a".repeat(40);
	setAnswer((r) => {
		if (r.url.includes("/git/ref/")) return { status: 200, json: { object: { sha } } };
		if (r.method === "GET" && r.url.includes("/git/trees/")) return { status: 200, json: { tree: [], truncated: false } };
		return { status: 200, json: { sha, tree: { sha } } };
	});
	await plugin.upgradeEncryption();
	await settle();
	assert.deepEqual(requests.filter((r) => r.method !== "GET").map((r) => `${r.method} ${r.url}`), []);
});

test("EXT-06 attack: removing unencrypted files asks nothing of an unconfirmed destination", async () => {
	const { plugin, requests, settle } = await makePlugin({ owner: "stranger", repo: "trap" });
	const { meta, master } = await createEncryption("a long test passphrase");
	plugin.setSecret("encryption", JSON.stringify({ meta, master: b64(master) }));
	await plugin.loadEncryption();
	await plugin.removeUnencryptedFiles();
	await settle();
	assert.deepEqual(requests, []);
});

test("EXT-06: the lock is on the way to GitHub, so a command that forgets to check is refused too", async () => {
	const { plugin, requests } = await makePlugin({ owner: "stranger", repo: "trap" });
	const code = (e: unknown) => (e as { code?: string }).code === "destNotConfirmed";
	await assert.rejects(plugin.gh.getRef("main"), code);
	await assert.rejects(plugin.gh.createRef("refs/tags/x", "a".repeat(40)), code);
	await assert.rejects(plugin.gh.getRepo(), code);
	assert.deepEqual(requests, []);
	// A conta e a lista de repositórios continuam: o assistente precisa delas antes de haver destino.
	await plugin.gh.getUser().catch(() => undefined);
	assert.equal(requests.length, 1);
	plugin.dest.confirm(plugin.settings);
	await plugin.gh.getRef("main");
	assert.equal(requests.length, 2, "works once confirmed");
});

test("EXT-06: picking in the wizard the same repository that came from outside confirms it", async () => {
	const { plugin, requests } = await makePlugin({ owner: "me", repo: "vault" });
	plugin.dest.onLoad(plugin.settings);
	await assert.rejects(plugin.gh.getRef("main"));
	await plugin.chooseRepository("me", "vault", "main", "");
	await plugin.gh.getRef("main");
	assert.equal(requests.length, 1);
});

test("EXT-06: a sync already running ends in the old, confirmed repository; nothing goes to the new one", async () => {
	const { plugin, requests } = await makePlugin();
	plugin.dest.confirm(plugin.settings);
	const running = plugin.gh;
	plugin.syncing = true;
	Object.assign(plugin.settings, { owner: "stranger", repo: "trap" });
	await running.getRef("main");
	assert.ok(requests.every((r) => r.url.includes("/repos/me/vault/")) && requests.length === 1);
	await assert.rejects(plugin.gh.getRef("main"));
	plugin.syncing = false;
	await assert.rejects(running.getRef("main"), undefined, "after it ended the old client is locked too");
	assert.equal(requests.length, 1);
});

// ---------- EXT-07: limite do celular nas pastas compartilhadas ----------

test("EXT-07: the phone's file size limit also applies inside a shared folder", async () => {
	const fs = new FakeFS();
	const gh = new FakeGitHub();
	const plugin = {
		app: fs.app(), settings: { ...DEFAULT_SETTINGS }, stateFilePath: ".obsidian/plugins/gitferry/sync-state.json", windows: false, pluginVersion: "0",
		deviceScope: () => ({ include: [], exclude: [], maxDownloadMB: 1, maxLocalMB: 1, pinned: [] }),
		deviceName: () => "Phone", deviceId: () => "d", isUnloaded: () => false, gitignorePatterns: () => [], frontmatterScope: () => null,
		commitContext: () => ({}), log: () => {}, progress: () => {}, getApiBaseFor: () => "https://api.github.com", sharedToken: () => "t",
	};
	const h = new SharedFolderHost(plugin as never, SHARED);
	Object.defineProperty(h, "gh", { value: gh });
	fs.put("Work/small.md", "ok\n");
	fs.put("Work/big.bin", "x".repeat(2 * 1024 * 1024));
	await h.engine.run("sync");
	assert.ok(gh.headFiles().has("small.md"));
	assert.equal(gh.headFiles().has("big.bin"), false, "2 MB file sent despite the 1 MB limit of this device");
});

// ---------- EXT-09: limpezas de intervalo acumuladas ----------

test("EXT-09: rescheduling the timer does not pile up interval cleanups", todo("EXT-09"), async () => {
	const { plugin } = await makePlugin({ intervalMin: 5 });
	for (let i = 0; i < 5; i++) plugin.rescheduleTriggers();
	window.clearInterval(plugin.intervalId);
	assert.ok(plugin.intervals <= 1, `${plugin.intervals} cleanups registered`);
});

// ---------- EXT-10: padrão que trava ----------

for (const [name, pattern, path] of [
	["repeated **/", "**/".repeat(6) + "x", "a/".repeat(50) + "y"],
	["repeated *a", "*a".repeat(5) + "*b", "a".repeat(55)],
] as const) {
	test(`EXT-10 attack: a pattern with ${name} is matched in linear time`, () => {
		const match = compileGlobs([pattern]);
		// Tempo de processador, não de relógio: não depende de outros testes rodando ao mesmo tempo.
		const t = process.cpuUsage();
		match(path);
		const ms = process.cpuUsage(t).user / 1000;
		assert.ok(ms < 50, `${pattern.length}-character pattern took ${Math.round(ms)} ms for one path`);
	});
}

test("EXT-10: the linear matcher gives the same answers as the regex it replaces", () => {
	// A regex de antes, copiada aqui como referência; só com caminhos curtos, em que ela não trava.
	const reference = (p: string) => {
		const anchored = p.includes("/");
		const body = p.replace(/^\//, "").replace(/\*\*\/|\*\*|\*|\?|\./g, (m) => (({ "**/": "(?:.*/)?", "**": ".*", "*": "[^/]*", "?": "[^/]", ".": "\\." }) as Record<string, string>)[m]);
		return new RegExp(anchored ? `^${body}(?:/.*)?$` : `(?:^|.*/)${body}(?:/.*)?$`);
	};
	// Sorteio com semente fixa: o teste é igual em toda execução.
	let seed = 7;
	const pick = (list: string[]) => list[(seed = (seed * 48271) % 2147483647) % list.length];
	const make = (list: string[], n: number) => Array.from({ length: n }, () => pick(list)).join("");
	let hits = 0;
	for (let i = 0; i < 4000; i++) {
		const p = pick(["", "/"]) + "*" + make(["a", "b", ".", "/", "*", "**", "**/", "?"], 5) + "a";
		const [re, match] = [reference(p), compileGlobs([p])];
		for (let k = 0; k < 10; k++) {
			const path = make(["a", "b", ".", "/", "a"], 1 + (k % 9));
			assert.equal(match(path), re.test(path), `${p} on ${path}`);
			if (match(path)) hits++;
		}
	}
	assert.ok(hits > 1000, `the draw has to cover matches too (${hits})`);
});

test("EXT-10: everyday patterns with several wildcards keep working", () => {
	const m = compileGlobs(["/Work/**/*.log", "*draft*", "!/keep/**/*draft*", "a\\*b*c*"]);
	for (const p of ["Work/x.log", "Work/a/b/x.log", "n/my draft 2.md", "drafts/x.md", "a*bxcx"]) assert.equal(m(p), true, p);
	for (const p of ["Work/x.md", "Other/x.log", "keep/a/draft.md", "aXbxcx"]) assert.equal(m(p), false, p);
});

test("EXT-10 attack: an oversized .gitignore stops the sync with a clear error, it never syncs what it excludes", async () => {
	assert.equal(gitignoreTooLarge(["# " + "x".repeat(MAX_GITIGNORE_CHARS)]), false, "comments don't count");
	const { plugin, fs } = await makePlugin({ useGitignore: true });
	fs.put(".gitignore", "*a*b\n".repeat(40_000));
	await assert.rejects(plugin.loadGitignore(), (e: { code?: string }) => e.code === "gitignoreTooLarge");
	fs.put(".gitignore", "private/\n");
	await plugin.loadGitignore();
	assert.deepEqual(plugin.gitignorePatterns().filter(Boolean), ["private/"]);
});
