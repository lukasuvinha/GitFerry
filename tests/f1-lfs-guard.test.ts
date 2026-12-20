// Fase 1: o GitFerry não tem LFS. Um ponteiro LFS no repositório (vault que usava o LFS do plugin
// original, ou `git lfs` no computador) nunca pode virar o conteúdo de um arquivo no vault.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Codec } from "../src/codec.ts";
import { LfsGuardLayer, parsePointer, pointerFor } from "../src/lfs-guard.ts";
import { FakeGitHub, device } from "./support/fakes.ts";

const OID = "a".repeat(64);
const enc = new TextEncoder();
const buf = (s: string) => enc.encode(s).buffer as ArrayBuffer;

function guarded(name: string, gh: FakeGitHub) {
	const d = device(name, gh);
	d.host.codec = () => new Codec([new LfsGuardLayer()]);
	return d;
}

async function pushPointer(gh: FakeGitHub, path: string, content: string) {
	const head = gh.refs.get("main")!;
	const t = await gh.createTree(await gh.getCommitTree(head), [{ path, mode: "100644", type: "blob", content }]);
	gh.refs.set("main", await gh.createCommit("add lfs file", t, [head]));
}

// ---------- caminho feliz ----------

test("lfs guard: normal files pass through untouched, and the guard does not change stored hashes", async () => {
	const layer = new LfsGuardLayer();
	const data = buf("# note\n");
	assert.equal(await layer.decode("a.md", data), data);
	assert.equal(layer.id, "", "no codec id: the sync baseline of existing vaults is kept");
	assert.equal(layer.fingerprint, "");
	const plain = new Codec();
	const withGuard = new Codec([layer]);
	assert.equal(await withGuard.storedSha("a.md", data), await plain.storedSha("a.md", data));
});

test("lfs guard: a vault without LFS files syncs normally between two devices", async () => {
	const gh = new FakeGitHub();
	const a = guarded("A", gh);
	const b = guarded("B", gh);
	a.fs.put("notes/a.md", "hello\n");
	await a.sync();
	const r = await b.sync();
	assert.deepEqual(r.errors, []);
	assert.equal(b.fs.text("notes/a.md"), "hello\n");
});

// ---------- entradas ruins ----------

test("lfs guard: pointer detection covers CRLF and the legacy spec, and rejects look-alikes", () => {
	assert.deepEqual(parsePointer(buf(pointerFor(OID, 42))), { oid: OID, size: 42 });
	assert.ok(parsePointer(buf(pointerFor(OID, 42).replace(/\n/g, "\r\n"))), "CRLF pointer");
	assert.ok(parsePointer(buf(`version https://hawser.github.com/spec/v1\noid sha256:${OID}\nsize 7\n`)), "legacy hawser pointer");
	assert.equal(parsePointer(buf("version https://git-lfs.github.com/spec/v1\n")), null, "no oid/size: not a pointer");
	assert.equal(parsePointer(buf(`version https://git-lfs.github.com/spec/v1\noid sha256:${"z".repeat(64)}\nsize 7\n`)), null, "oid not hex");
	assert.equal(parsePointer(buf(pointerFor(OID, 42) + "x".repeat(2000))), null, "over 1024 bytes is never a pointer");
	assert.equal(parsePointer(new ArrayBuffer(0)), null, "empty file");
	assert.equal(parsePointer(buf("Some note that mentions version https://git-lfs.github.com/spec/v1\n")), null, "a note quoting the spec");
});

// ---------- ataque / segurança dos dados ----------

test("lfs guard (data safety): a pointer in the repository is never written into the vault", async () => {
	const gh = new FakeGitHub();
	const a = guarded("A", gh);
	const b = guarded("B", gh);
	a.fs.put("note.md", "n\n");
	await a.sync();
	await b.sync();
	await pushPointer(gh, "big.pdf", pointerFor(OID, 300 * 1024));
	const r = await b.sync().catch((e: unknown) => ({ thrown: e }));
	assert.ok(!b.fs.files.has("big.pdf"), "the pointer text was not saved as the PDF");
	const text = "thrown" in r ? String((r.thrown as Error).message) : (r.errors ?? []).join("\n");
	assert.match(text, /big\.pdf is stored with Git LFS/);
	assert.equal(b.fs.text("note.md"), "n\n", "other files are untouched");
});

test("lfs guard (data safety): a local file is never overwritten by a pointer with the same name", async () => {
	const gh = new FakeGitHub();
	const a = guarded("A", gh);
	const b = guarded("B", gh);
	a.fs.put("img.png", "real image v1");
	await a.sync();
	await b.sync();
	await pushPointer(gh, "img.png", pointerFor(OID, 5000));
	await b.sync().catch(() => null);
	assert.equal(b.fs.text("img.png"), "real image v1", "the real file stays");
});
