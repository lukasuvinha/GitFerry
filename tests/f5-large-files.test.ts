// Issues #1 e #2 do original (045): no celular, um arquivo grande derrubava o Obsidian (o iOS encerra o
// app por falta de memória) ao preparar a revisão ou ao sincronizar. A solução menor aprovada:
// 1. limite de 20 MB por arquivo LOCAL no celular (por aparelho, ajustável; 0 = sem limite próprio):
//    acima dele o arquivo é pulado com aviso, nunca lido nem apagado de nenhum lado;
// 2. o padrão de download do celular também passa a 20 MB (era 25), para um limite só;
// 3. arquivos grandes vão para o GitHub um de cada vez (antes, 2 ao mesmo tempo).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { GitHub } from "../src/github.ts";
import { parseDeviceScope, MOBILE_FILE_LIMIT_MB } from "../src/device-scope.ts";
import { skippedItems } from "../src/central-model.ts";
import { FakeGitHub, device } from "./support/fakes.ts";

const MB = 1024 * 1024;
const bytes = (n: number) => new Uint8Array(n).fill(7);

function phone(name: string, gh: FakeGitHub, maxLocalMB = 1, pinned: string[] = []) {
	const d = device(name, gh);
	d.host.deviceScope = () => ({ include: [], exclude: [], maxDownloadMB: 0, maxLocalMB, pinned });
	return d;
}
function reads(d: ReturnType<typeof device>) {
	const io = (d.engine as unknown as { io: { read: (p: string) => Promise<ArrayBuffer> } }).io;
	const seen: string[] = [];
	const orig = io.read.bind(io);
	io.read = async (p: string) => (seen.push(p), orig(p));
	return seen;
}

// ---- padrões por plataforma (função pura usada pelo main.ts) ----
test("#1/#2: phones default to a 20 MB limit per file, both for local files and downloads", () => {
	assert.equal(MOBILE_FILE_LIMIT_MB, 20);
	const s = parseDeviceScope({}, true, []);
	assert.equal(s.maxLocalMB, 20);
	assert.equal(s.maxDownloadMB, 20);
});
test("#1/#2: desktops keep no device limit (the global 50 MB setting still applies)", () => {
	const s = parseDeviceScope({}, false, []);
	assert.equal(s.maxLocalMB, 0);
	assert.equal(s.maxDownloadMB, 0);
});
test("#1/#2: a value the user chose is kept, on phone and desktop", () => {
	assert.equal(parseDeviceScope({ maxLocalMB: 35, maxDownloadMB: 40 }, true, []).maxLocalMB, 35);
	assert.equal(parseDeviceScope({ maxLocalMB: 0 }, true, []).maxLocalMB, 0, "0 = no device limit, on purpose");
	assert.equal(parseDeviceScope({ maxLocalMB: 10 }, false, []).maxLocalMB, 10);
});
test("#1/#2 bad input: negative, text, NaN or Infinity fall back to the platform default", () => {
	for (const v of [-5, "abc", Number.NaN, Number.POSITIVE_INFINITY, null, {}]) {
		assert.equal(parseDeviceScope({ maxLocalMB: v }, true, []).maxLocalMB, 20, String(v));
		assert.equal(parseDeviceScope({ maxLocalMB: v }, false, []).maxLocalMB, 0, String(v));
	}
	assert.deepEqual(parseDeviceScope("not an object", true, []).include, []);
});

// ---- motor ----
test("#1/#2: on a phone, a local file over the device limit is skipped with a clear reason and never read", async () => {
	const gh = new FakeGitHub();
	const p = phone("Phone", gh, 1);
	p.fs.put("note.md", "hi\n");
	p.fs.files.set("big.pdf", { data: bytes(2 * MB), mtime: 1 });
	const seen = reads(p);
	const report = await p.sync();
	assert.ok(!seen.includes("big.pdf"), "the big file is not read (no memory spike)");
	assert.ok(!gh.headFiles().has("big.pdf"), "not uploaded");
	assert.equal(gh.headFiles().get("note.md"), "hi\n", "the rest syncs");
	const note = report.skipNotes?.find((n) => n.path === "big.pdf");
	assert.equal(note?.code, "deviceTooLarge");
	assert.equal(note?.params?.mb, 1);
});
test("#1: preparing the Review on a phone never reads a file over the device limit", async () => {
	const gh = new FakeGitHub();
	const p = phone("Phone", gh, 1);
	p.fs.put("a.md", "a\n");
	await p.sync();
	p.fs.files.set("big.pdf", { data: bytes(2 * MB), mtime: 2 });
	const seen = reads(p);
	await p.engine.preview("sync");
	assert.ok(!seen.includes("big.pdf"));
});
test("#1/#2 business rule: a synced file that grew past the phone limit is never deleted on either side", async () => {
	const gh = new FakeGitHub();
	const pc = device("PC", gh);
	pc.fs.files.set("book.pdf", { data: bytes(512 * 1024), mtime: 1 });
	await pc.sync();
	const p = phone("Phone", gh, 1);
	await p.sync();
	assert.ok(p.fs.files.has("book.pdf"));
	p.fs.files.set("book.pdf", { data: bytes(2 * MB), mtime: 9 }); // edited on the phone, now too big for it
	await p.sync();
	assert.equal(gh.rawFiles().get("book.pdf")?.byteLength, 512 * 1024, "the repository keeps the old version");
	assert.equal(p.fs.files.get("book.pdf")?.data.byteLength, 2 * MB, "the phone keeps its copy");
	await pc.sync();
	assert.ok(pc.fs.files.has("book.pdf"), "the PC keeps its copy too");
});
test("#1/#2: the device limit never makes a delete happen when the phone's copy is skipped and the PC deletes", async () => {
	const gh = new FakeGitHub();
	const p = phone("Phone", gh, 1);
	p.fs.put("x.md", "x\n");
	p.fs.files.set("big.pdf", { data: bytes(2 * MB), mtime: 1 });
	await p.sync();
	await p.sync();
	assert.ok(p.fs.files.has("big.pdf"), "a skipped local file stays on the phone");
});
test("#1/#2: a file the user downloaded on demand (pinned) is exempt from the local limit", async () => {
	const gh = new FakeGitHub();
	const pc = device("PC", gh);
	pc.fs.files.set("map.pdf", { data: bytes(2 * MB), mtime: 1 });
	await pc.sync();
	const p = phone("Phone", gh, 1, ["map.pdf"]);
	await p.sync();
	assert.equal(p.fs.files.get("map.pdf")?.data.byteLength, 2 * MB);
	p.fs.files.set("map.pdf", { data: bytes(2 * MB + 1), mtime: 5 });
	const report = await p.sync();
	assert.ok(!report.skipNotes?.some((n) => n.path === "map.pdf"));
	assert.equal(gh.rawFiles().get("map.pdf")?.byteLength, 2 * MB + 1, "the pinned file keeps syncing both ways");
});
test("#1/#2: with no device limit (desktop), the global limit still decides", async () => {
	const gh = new FakeGitHub();
	const pc = device("PC", gh, { maxFileSizeMB: 1 });
	pc.host.deviceScope = () => ({ include: [], exclude: [], maxDownloadMB: 0, maxLocalMB: 0 });
	pc.fs.files.set("ok.pdf", { data: bytes(MB / 2), mtime: 1 });
	pc.fs.files.set("big.pdf", { data: bytes(2 * MB), mtime: 1 });
	const report = await pc.sync();
	assert.ok(gh.rawFiles().has("ok.pdf"));
	assert.equal(report.skipNotes?.find((n) => n.path === "big.pdf")?.code, "localTooLarge", "the global reason, not the device one");
});
test("#1/#2: a device limit above the global limit doesn't raise it", async () => {
	const gh = new FakeGitHub();
	const p = device("P", gh, { maxFileSizeMB: 1 });
	p.host.deviceScope = () => ({ include: [], exclude: [], maxDownloadMB: 0, maxLocalMB: 30 });
	p.fs.files.set("big.pdf", { data: bytes(2 * MB), mtime: 1 });
	const report = await p.sync();
	assert.ok(!gh.rawFiles().has("big.pdf"));
	assert.equal(report.skipNotes?.find((n) => n.path === "big.pdf")?.code, "localTooLarge");
});
test("#1/#2: changing the device limit rescans (it is part of the scope signature)", () => {
	const src = readFileSync(new URL("../src/sync.ts", import.meta.url), "utf8");
	assert.match(src, /ds\?\.maxLocalMB \?\? 0/);
});

// ---- Central ----
// AUD-27 (decisão do Lukas): o arquivo fica com a sincronização SUSPENSA neste aparelho, inclusive depois
// de renomeado ou apagado aqui. Por isso o aviso continua na Central mesmo sem o arquivo no disco (antes
// este teste esperava que ele saísse da lista; a regra mudou de propósito, não foi afrouxada).
test("#1/#2 Central: a suspended file stays listed, also when it is gone from this device (AUD-27)", () => {
	const entry = { path: "big.pdf", code: "deviceTooLarge" };
	assert.equal(skippedItems([entry], () => true).length, 1);
	assert.equal(skippedItems([entry], () => true)[0].retry, false, "a size limit: trying again gives the same result");
	assert.equal(skippedItems([entry], () => false).length, 1, "renamed or deleted here: still suspended, still listed");
});

// ---- AUD-27: renomear ou apagar no celular um arquivo da base acima do limite ----
async function phoneWithSyncedBigFile() {
	const gh = new FakeGitHub();
	const pc = device("PC", gh);
	pc.fs.files.set("book.pdf", { data: bytes(2 * MB), mtime: 1 });
	await pc.sync();
	const p = device("Phone", gh);
	p.host.deviceScope = () => ({ include: [], exclude: [], maxDownloadMB: 0, maxLocalMB: 0 });
	await p.sync(); // baixado antes do limite (como os 20-25 MB do padrão antigo de 25)
	p.host.deviceScope = () => ({ include: [], exclude: [], maxDownloadMB: 0, maxLocalMB: 1 });
	await p.sync();
	return { gh, pc, p };
}
test("AUD-27 attack: renaming on the phone a synced file over its limit never deletes it from the repository or the PC", async () => {
	const { gh, pc, p } = await phoneWithSyncedBigFile();
	p.fs.files.set("renamed.pdf", p.fs.files.get("book.pdf")!);
	p.fs.files.delete("book.pdf");
	const report = await p.sync();
	assert.ok(gh.rawFiles().has("book.pdf"), "the repository keeps the file");
	assert.ok(!gh.rawFiles().has("renamed.pdf"), "the new name is not sent (over the limit)");
	await pc.sync();
	assert.equal(pc.fs.files.get("book.pdf")?.data.byteLength, 2 * MB, "the PC keeps its copy");
	const codes = new Map((report.skipNotes ?? []).map((n) => [n.path, n.code]));
	assert.equal(codes.get("book.pdf"), "deviceTooLarge", "the old name is reported as suspended");
	assert.equal(codes.get("renamed.pdf"), "deviceTooLarge");
});
test("AUD-27 attack: deleting it on the phone is not propagated either (suspended), and nothing is downloaded back", async () => {
	const { gh, pc, p } = await phoneWithSyncedBigFile();
	p.fs.files.delete("book.pdf");
	const report = await p.sync();
	assert.ok(gh.rawFiles().has("book.pdf"));
	assert.ok(!p.fs.files.has("book.pdf"), "suspended: not written back over the phone's choice");
	await pc.sync();
	assert.ok(pc.fs.files.has("book.pdf"));
	assert.equal(report.skipNotes?.find((n) => n.path === "book.pdf")?.code, "deviceTooLarge");
	const again = await p.sync();
	assert.equal(again.skipNotes?.find((n) => n.path === "book.pdf")?.code, "deviceTooLarge", "still suspended on the next sync");
});
test("AUD-27: raising the device limit releases it, and then the phone's rename syncs normally", async () => {
	const { gh, p } = await phoneWithSyncedBigFile();
	p.fs.files.set("renamed.pdf", p.fs.files.get("book.pdf")!);
	p.fs.files.delete("book.pdf");
	await p.sync();
	p.host.deviceScope = () => ({ include: [], exclude: [], maxDownloadMB: 0, maxLocalMB: 0 });
	await p.sync();
	assert.ok(gh.rawFiles().has("renamed.pdf"));
	assert.ok(!gh.rawFiles().has("book.pdf"));
});
test("AUD-27: a small synced file deleted on the phone is still deleted normally", async () => {
	const { gh, p } = await phoneWithSyncedBigFile();
	p.fs.put("small.md", "s\n");
	await p.sync();
	p.fs.files.delete("small.md");
	await p.sync();
	assert.ok(!gh.rawFiles().has("small.md"));
});
test("AUD-27: the message says the file is suspended and how to release it, in every language", () => {
	for (const lang of ["en", "pt", "es", "de", "fr", "ja", "ko", "zh"]) {
		const src = readFileSync(new URL(`../src/locales/${lang}.ts`, import.meta.url), "utf8");
		const line = src.split("\n").find((l) => l.includes('"skip.deviceTooLarge"')) ?? "";
		const section = (src.split("\n").find((l) => l.includes('"s.hDevice"')) ?? "").split('": "')[1]?.replace(/",?$/, "") ?? "?";
		assert.ok(line.includes("{mb}") && line.includes(section), `${lang}: names the limit and the settings section`);
	}
	const en = readFileSync(new URL("../src/locales/en.ts", import.meta.url), "utf8");
	assert.match(en, /"skip\.deviceTooLarge": "[^"]*suspended[^"]*renam[^"]*delet[^"]*"/);
});

// ---- envio um de cada vez ----
function uploadClient() {
	const gh = new GitHub(() => ({ token: "t", apiBase: "https://api.github.com", owner: "o", repo: "r" }));
	const live = { now: 0, maxBig: 0, max: 0 };
	let big = 0;
	let n = 0;
	Object.assign(gh, {
		createBlob: async () => {
			await new Promise((r) => setTimeout(r, 5));
			return `b${++n}`;
		},
		createTree: async () => "t",
		createCommit: async () => "c".repeat(40),
		getRef: async () => "p",
		updateRef: async () => true,
	});
	const up = (path: string, size: number) => ({
		path,
		mode: "100644",
		size,
		load: async () => {
			live.now++;
			if (size > 4 * MB) big++;
			live.max = Math.max(live.max, live.now);
			live.maxBig = Math.max(live.maxBig, big);
			await new Promise((r) => setTimeout(r, 5));
			return new ArrayBuffer(8);
		},
	});
	const done = (u: { size: number }) => {
		live.now--;
		if (u.size > 4 * MB) big--;
	};
	return { gh, live, up, done };
}
test("#2: large files are uploaded one at a time", async () => {
	const { gh, live, up, done } = uploadClient();
	const ups = [up("a.pdf", 10 * MB), up("b.pdf", 10 * MB), up("c.pdf", 10 * MB)].map((u) => ({ ...u, load: async () => { const d = await u.load(); setTimeout(() => done(u), 4); return d; } }));
	await gh.commit({ branch: "main", parent: "p", parentTree: "pt", message: "m", upserts: ups, deletes: [] });
	assert.equal(live.maxBig, 1, "never two large files in memory at once");
});
test("#2: small files still go two at a time (no slowdown for notes)", async () => {
	const { gh, live, up, done } = uploadClient();
	const ups = Array.from({ length: 6 }, (_, i) => up(`n${i}.bin`, 1000)).map((u) => ({ ...u, load: async () => { const d = await u.load(); setTimeout(() => done(u), 4); return d; } }));
	await gh.commit({ branch: "main", parent: "p", parentTree: "pt", message: "m", upserts: ups, deletes: [] });
	assert.equal(live.max, 2);
});
test("#2: the sync engine tells the uploader each file's size", async () => {
	const gh = new FakeGitHub();
	const a = device("A", gh);
	const sizes = new Map<string, number | undefined>();
	const orig = gh.commit.bind(gh);
	gh.commit = async (req: { upserts: { path: string; size?: number }[] }) => {
		for (const u of req.upserts) sizes.set(u.path, u.size);
		return orig(req);
	};
	a.fs.files.set("photo.jpg", { data: bytes(3000), mtime: 1 });
	a.fs.put("n.md", "hello\n");
	await a.sync();
	assert.equal(sizes.get("photo.jpg"), 3000);
	assert.equal(sizes.get("n.md"), 6);
});
test("AUD-27 attack: renaming a pinned (downloaded on demand) big file on the phone never deletes it elsewhere", async () => {
	const gh = new FakeGitHub();
	const pc = device("PC", gh);
	pc.fs.files.set("map.pdf", { data: bytes(2 * MB), mtime: 1 });
	await pc.sync();
	const p = phone("Phone", gh, 1, ["map.pdf"]);
	await p.sync();
	p.fs.files.set("map2.pdf", p.fs.files.get("map.pdf")!);
	p.fs.files.delete("map.pdf");
	await p.sync();
	assert.ok(gh.rawFiles().has("map.pdf"), "the repository keeps the old name");
	await pc.sync();
	assert.ok(pc.fs.files.has("map.pdf"));
});
test("AUD-27 attack: a synced file that grew past the limit on the phone and is then renamed stays safe", async () => {
	const gh = new FakeGitHub();
	const pc = device("PC", gh);
	pc.fs.files.set("doc.pdf", { data: bytes(MB / 2), mtime: 1 });
	await pc.sync();
	const p = phone("Phone", gh, 1);
	await p.sync();
	p.fs.files.set("doc.pdf", { data: bytes(2 * MB), mtime: 7 });
	await p.sync();
	p.fs.files.set("doc-v2.pdf", p.fs.files.get("doc.pdf")!);
	p.fs.files.delete("doc.pdf");
	await p.sync();
	assert.equal(gh.rawFiles().get("doc.pdf")?.byteLength, MB / 2, "the repository keeps its version");
	await pc.sync();
	assert.ok(pc.fs.files.has("doc.pdf"));
});
