// AUD-1 (relatório 028 §6, corrigido no 029): o arquivo de estado é um arquivo comum dentro de
// .obsidian, que outro programa de sync ou alguém com acesso ao aparelho pode editar. O head salvo e
// os shas da base vão para URLs da API do GitHub (compare/<head>...<novo>, git/blobs/<sha>) junto com
// o token. Um valor como "../../../../user/repos?x=" faria o cliente pedir OUTRO endereço da API.
// Defesa em três camadas, cada uma testada aqui:
//   1. readState: estado com head ou base fora do formato de sha vira base nova (nada é apagado);
//   2. motor: mesmo que um estado assim chegue à memória, o gather recomeça do zero antes do compare;
//   3. cliente GitHub: compare e getBlob recusam sha fora do formato sem fazer requisição.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readState } from "../src/statefile.ts";
import { GitHub } from "../src/github.ts";
import { FakeGitHub, device } from "./support/fakes.ts";

const EVIL = [
	"../../../../user/repos?x=",
	"..",
	"abc/../../user",
	"abc?per_page=100",
	"abc#frag",
	"abc%2F..",
	"a".repeat(65),
	"",
	" abc",
	"abc\n",
];

function adapter(json: unknown) {
	return { read: async (p: string) => (p.endsWith(".tmp") ? Promise.reject(new Error("missing")) : JSON.stringify(json)) } as any;
}

// ---------- camada 1: leitura do arquivo de estado ----------

test("AUD-1 readState: a valid saved state is kept as is", async () => {
	const saved = { version: 1, deviceId: "d1", head: "c5", base: { "a.md": "b1", "x/y.md": "0123456789abcdef0123456789abcdef01234567" } };
	const logs: string[] = [];
	const s = await readState(adapter(saved), "state.json", "d1", (m) => logs.push(m));
	assert.equal(s.head, "c5");
	assert.deepEqual(s.base, saved.base);
	assert.deepEqual(logs, []);
});

test("AUD-1 readState: a null head (never synced) is still valid", async () => {
	const s = await readState(adapter({ version: 1, deviceId: "d1", head: null, base: {} }), "state.json", "d1", () => {});
	assert.equal(s.head, null);
});

for (const bad of [...EVIL, 42, {}, ["c1"], true]) {
	test(`AUD-1 readState: a tampered head (${JSON.stringify(bad).slice(0, 30)}) becomes a fresh baseline`, async () => {
		const logs: string[] = [];
		const s = await readState(adapter({ version: 1, deviceId: "d1", head: bad, base: { "a.md": "b1" } }), "state.json", "d1", (m) => logs.push(m));
		assert.equal(s.head, null);
		assert.deepEqual(s.base, {}, "a base from a tampered file is not trusted either");
		assert.equal(s.deviceId, "d1");
		assert.ok(logs.some((m) => /fresh baseline/i.test(m)), "the user can see why in the log");
	});
}

for (const bad of ["../../user/repos", "abc?x=1", 7, null]) {
	test(`AUD-1 readState: a tampered base sha (${JSON.stringify(bad)}) becomes a fresh baseline`, async () => {
		const s = await readState(adapter({ version: 1, deviceId: "d1", head: "c5", base: { "a.md": "b1", "b.md": bad } }), "state.json", "d1", () => {});
		assert.equal(s.head, null);
		assert.deepEqual(s.base, {});
	});
}

test("AUD-1 readState: a base that is not an object becomes a fresh baseline", async () => {
	for (const base of ["x", 1, ["a"], null]) {
		const s = await readState(adapter({ version: 1, deviceId: "d1", head: "c5", base }), "state.json", "d1", () => {});
		assert.equal(s.head, null);
		assert.deepEqual(s.base, {});
	}
});

// ---------- camada 2: o motor ----------

test("AUD-1 engine: a tampered head already in memory never reaches compare, and nothing is deleted", async () => {
	for (const bad of EVIL.filter((e) => e !== "")) {
		const repo = new FakeGitHub();
		const laptop = device("Laptop", repo);
		laptop.fs.put("a.md", "a\n");
		laptop.fs.put("b.md", "b\n");
		await laptop.sync();
		const phone = device("Phone", repo);
		await phone.sync();
		laptop.fs.put("c.md", "c\n");
		await laptop.sync();

		const seen: string[] = [];
		const orig = repo.compare.bind(repo);
		(repo as any).compare = async (b: string, h: string) => (seen.push(b, h), orig(b, h));
		phone.host.state.head = bad;
		await phone.sync();
		assert.ok(!seen.includes(bad), `compare got ${JSON.stringify(bad)}`);
		assert.equal(phone.fs.text("a.md"), "a\n");
		assert.equal(phone.fs.text("b.md"), "b\n");
		assert.equal(phone.fs.text("c.md"), "c\n", "the new remote file still arrives");
		assert.ok(/^[A-Za-z0-9]+$/.test(phone.host.state.head ?? ""), "a valid head is saved after the sync");
	}
});

test("AUD-1 engine: a valid head keeps the normal fast-forward path (no fresh baseline)", async () => {
	const repo = new FakeGitHub();
	const laptop = device("Laptop", repo);
	laptop.fs.put("a.md", "a\n");
	await laptop.sync();
	const phone = device("Phone", repo);
	await phone.sync();
	laptop.fs.put("a.md", "a2\n");
	await laptop.sync();
	const logs: string[] = [];
	const log = phone.host.log.bind(phone.host);
	phone.host.log = (m: string) => (logs.push(m), log(m));
	await phone.sync();
	assert.equal(phone.fs.text("a.md"), "a2\n");
	assert.ok(!logs.some((m) => /fresh baseline/i.test(m)));
});

// ---------- camada 3: o cliente GitHub ----------

function spyClient() {
	const gh = new GitHub(() => ({ token: "t", apiBase: "https://api.github.com", owner: "o", repo: "r" }));
	const urls: string[] = [];
	Object.assign(gh, {
		request: async (_m: string, url: string) => (urls.push(url), { status: 200, json: { status: "ahead" }, arrayBuffer: new ArrayBuffer(0) }),
	});
	return { gh, urls };
}

test("AUD-1 client: compare and getBlob with real shas make the request", async () => {
	const { gh, urls } = spyClient();
	const sha = "0123456789abcdef0123456789abcdef01234567";
	assert.equal(await gh.compare(sha, "fedcba9876543210fedcba9876543210fedcba98"), "ahead");
	await gh.getBlob(sha);
	assert.equal(urls.length, 2);
	assert.ok(urls[0].endsWith(`/compare/${sha}...fedcba9876543210fedcba9876543210fedcba98?per_page=1`));
	assert.ok(urls[1].endsWith(`/git/blobs/${sha}`));
});

test("AUD-1 client: compare refuses a sha that would change the URL, without any request", async () => {
	const { gh, urls } = spyClient();
	for (const bad of EVIL) {
		await assert.rejects(gh.compare(bad, "c0"), /invalid commit/i, `base ${JSON.stringify(bad)}`);
		await assert.rejects(gh.compare("c0", bad), /invalid commit/i, `head ${JSON.stringify(bad)}`);
	}
	assert.deepEqual(urls, []);
});

test("AUD-1 client: getBlob refuses a sha that would change the URL, without any request", async () => {
	const { gh, urls } = spyClient();
	for (const bad of EVIL) await assert.rejects(gh.getBlob(bad), /invalid/i, JSON.stringify(bad));
	assert.deepEqual(urls, []);
});
