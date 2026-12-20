// Tempo limite nas requisições ao GitHub (021 §2.1, plano do 022 §5, relatório 030) e AUD-3 do 028.
// O requestUrl do Obsidian não tem tempo limite nem cancelamento: uma requisição que "engasga" (troca de
// Wi-Fi para 4G, app em segundo plano) deixava o sync "em andamento" para sempre. Agora cada requisição
// corre contra um relógio; se o relógio vence, o sync termina com o erro noResponse.
// O risco do corte é o commit fantasma (o GitHub aplica o PATCH do branch e o aparelho desiste de esperar):
// o registro pendente do 028 resolve isso no sync seguinte, e o AUD-3 estende a conferência às três
// operações que movem o branch fora do sync (restaurar, atualizar criptografia, remover sem criptografia).
import { test } from "node:test";
import assert from "node:assert/strict";
import { GitHub } from "../src/github.ts";
import { timedTransport } from "../src/http.ts";
import type { HttpResponse } from "../src/http.ts";
import { RemoteError, friendlyError, localizeError } from "../src/errors.ts";
import { TimedOut, withTimeout } from "../src/util.ts";
import { Codec } from "../src/codec.ts";
import { createEncryption, EncryptionLayer, b64, unb64 } from "../src/crypto.ts";
import type { EncryptionMeta } from "../src/crypto.ts";
import { encryptionGuard } from "../src/encryption.ts";
import type { EncryptionRecord } from "../src/encryption.ts";
import { FakeGitHub, device } from "./support/fakes.ts";

const MB = 1024 * 1024;
const SHA = "0123456789abcdef0123456789abcdef01234567";
const never = <T>() => new Promise<T>(() => {});
const ok = (json: unknown = {}) => ({ status: 200, json, headers: {}, arrayBuffer: new ArrayBuffer(0), text: "" }) as any;

/** Cliente real com o transporte trocado e limites curtos (milissegundos em vez de segundos). */
function client(send: (req: { url: string; method?: string }) => Promise<any>) {
	const gh = new GitHub(() => ({ token: "t", apiBase: "https://api.github.com", owner: "o", repo: "r" }));
	const sent: string[] = [];
	gh.send = (req) => (sent.push(`${req.method} ${req.url.replace("https://api.github.com", "")}`), send(req));
	gh.delay = async () => {};
	gh.limits = { read: 20, list: 20, write: 20, blobBase: 20, perMB: 0, unknownDownload: 20, max: 1000 };
	return { gh, sent };
}

const isNoResponse = (e: unknown) => e instanceof RemoteError && e.code === "noResponse" && e.status === 0;

// ---------- o relógio (util) ----------

test("withTimeout: a fast answer wins and the clock is cleared", async () => {
	let cleared = 0;
	const clock = { set: (f: () => void, ms: number) => setTimeout(f, ms), clear: (h: any) => (cleared++, clearTimeout(h)) };
	assert.equal(await withTimeout(Promise.resolve(7), 1000, clock), 7);
	assert.equal(cleared, 1, "no timer left running after the answer");
	await assert.rejects(withTimeout(Promise.reject(new Error("boom")), 1000, clock), /boom/);
	assert.equal(cleared, 2, "cleared on failure too");
});

test("withTimeout: a request that never answers is cut at the limit", async () => {
	const t0 = Date.now();
	await assert.rejects(withTimeout(never(), 30), (e) => e instanceof TimedOut && e.ms === 30);
	assert.ok(Date.now() - t0 < 1000);
});

test("withTimeout: an answer or failure that arrives after the cut is ignored (no unhandled rejection)", async () => {
	const unhandled: unknown[] = [];
	const on = (e: unknown) => unhandled.push(e);
	process.on("unhandledRejection", on);
	try {
		let fail!: (e: Error) => void;
		let pass!: (v: number) => void;
		const late1 = new Promise<number>((_, rej) => (fail = rej));
		const late2 = new Promise<number>((res) => (pass = res));
		await assert.rejects(withTimeout(late1, 10), TimedOut);
		await assert.rejects(withTimeout(late2, 10), TimedOut);
		fail(new Error("late failure"));
		pass(1);
		await new Promise((r) => setTimeout(r, 20));
		assert.deepEqual(unhandled, []);
	} finally {
		process.off("unhandledRejection", on);
	}
});

test("withTimeout: a bad limit (0, negative, NaN, Infinity) never means 'wait forever' nor 'fail at once'", async () => {
	for (const ms of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
		assert.equal(await withTimeout(Promise.resolve("ok"), ms), "ok", `limit ${ms}`);
	}
});

// ---------- os limites por tipo de pedido ----------

test("timeoutFor: reads 30 s, listings 90 s, writes 45 s (+10 s per MB sent), uploads and downloads grow with size", () => {
	const gh = new GitHub(() => ({ token: "t", apiBase: "https://api.github.com", owner: "o", repo: "r" }));
	const r = "/repos/o/r";
	assert.equal(gh.timeoutFor("GET", `${r}/git/ref/heads/main`, 0), 30_000);
	assert.equal(gh.timeoutFor("GET", `${r}/git/trees/${SHA}?recursive=1`, 0), 90_000);
	assert.equal(gh.timeoutFor("POST", `${r}/git/trees`, 0), 45_000);
	assert.equal(gh.timeoutFor("POST", `${r}/git/trees`, 3 * MB), 75_000, "a tree chunk carries up to 3 MB of inline text: 45 s + 10 s per MB");
	assert.equal(gh.timeoutFor("POST", `${r}/git/commits`, 100), 45_000);
	assert.equal(gh.timeoutFor("PATCH", `${r}/git/refs/heads/main`, 100), 45_000);
	assert.equal(gh.timeoutFor("POST", `${r}/git/blobs`, 0), 60_000);
	assert.equal(gh.timeoutFor("POST", `${r}/git/blobs`, 5 * MB), 110_000, "60 s + 10 s per MB sent");
	assert.equal(gh.timeoutFor("GET", `${r}/git/blobs/${SHA}`, 0, 3 * MB), 90_000, "download of a known size");
	assert.equal(gh.timeoutFor("GET", `${r}/git/blobs/${SHA}`, 0), 300_000, "download of an unknown size: generous, never forever");
});

test("timeoutFor: bad sizes (negative, NaN, Infinity, gigantic) stay within sane limits", () => {
	const gh = new GitHub(() => ({ token: "t", apiBase: "https://api.github.com", owner: "o", repo: "r" }));
	const blob = `/repos/o/r/git/blobs/${SHA}`;
	assert.equal(gh.timeoutFor("GET", blob, 0, -10), 300_000);
	assert.equal(gh.timeoutFor("GET", blob, 0, Number.NaN), 300_000);
	assert.equal(gh.timeoutFor("GET", blob, 0, Number.POSITIVE_INFINITY), 300_000);
	assert.equal(gh.timeoutFor("GET", blob, 0, 50 * 1024 * MB), 1_200_000, "capped at 20 min");
	assert.equal(gh.timeoutFor("POST", "/repos/o/r/git/blobs", Number.NaN), 60_000);
});

// ---------- o cliente GitHub ----------

test("client: a normal answer passes through unchanged", async () => {
	const { gh, sent } = client(async () => ok({ object: { sha: "c1" } }));
	assert.equal(await gh.getRef("main"), "c1");
	assert.equal(sent.length, 1);
});

test("client: a read that never answers ends with noResponse, once, without repeating", async () => {
	const { gh, sent } = client(() => never());
	const t0 = Date.now();
	await assert.rejects(gh.getRef("main"), isNoResponse);
	assert.equal(sent.length, 1, "no repetition after a cut: the next sync tries again");
	assert.ok(Date.now() - t0 < 1000);
});

test("client: moving the branch (PATCH) that never answers is NOT repeated after the cut", async () => {
	const { gh, sent } = client((req) => (req.method === "PATCH" ? never() : Promise.resolve(ok())));
	await assert.rejects(gh.updateRef("main", "c2"), isNoResponse);
	assert.deepEqual(sent, ["PATCH /repos/o/r/git/refs/heads/main"]);
});

test("client: a network error on the PATCH is still repeated as before (only the cut stops repetition)", async () => {
	let n = 0;
	const { gh, sent } = client(async () => {
		if (n++ < 2) throw new Error("net::ERR_NETWORK_CHANGED");
		return ok();
	});
	assert.equal(await gh.updateRef("main", "c2"), true);
	assert.equal(sent.length, 3);
});

test("client: an upload that never answers ends with noResponse; the message says how long it waited", async () => {
	const { gh } = client(() => never());
	gh.limits = { ...gh.limits, blobBase: 2000, max: 5000 };
	const err = await gh.createBlob("QUJD").catch((e: unknown) => e);
	assert.ok(isNoResponse(err));
	assert.equal((err as RemoteError).params.sec, 2);
	const g = globalThis as any;
	const saved = g.window;
	try {
		g.window = { localStorage: { getItem: () => "en" } };
		assert.match(localizeError(err), /GitHub did not respond within 2 s/);
		g.window = { localStorage: { getItem: () => "pt" } };
		assert.match(localizeError(err), /O GitHub não respondeu em 2 s/);
	} finally {
		g.window = saved;
	}
});

test("status panel: noResponse shows 'Failed' with the waiting time and a retry button", () => {
	const err = new RemoteError("GitHub did not respond within 30 s", 0, { host: "GitHub", code: "noResponse", params: { host: "GitHub", sec: 30 } });
	const f = friendlyError(err);
	assert.equal(f.action, "retry");
	assert.match(f.hint, /did not respond within 30 s/);
});

test("client: getBlob uses the size from the listing for its limit", async () => {
	const { gh } = client(async () => ok());
	const seen: (number | undefined)[] = [];
	const orig = gh.timeoutFor.bind(gh);
	gh.timeoutFor = (m, p, b, size) => (seen.push(size), orig(m, p, b, size));
	await gh.getBlob(SHA, { path: "big.pdf", ref: "c1", size: 3 * MB });
	await gh.getBlob(SHA);
	assert.deepEqual(seen, [3 * MB, undefined]);
});

test("client: a token is never part of the noResponse message", async () => {
	const gh = new GitHub(() => ({ token: "ghp_SECRETSECRETSECRETSECRETSECRET1234", apiBase: "https://api.github.com", owner: "o", repo: "r" }));
	gh.send = () => never();
	gh.limits = { read: 10, list: 10, write: 10, blobBase: 10, perMB: 0, unknownDownload: 10, max: 1000 };
	const err = await gh.getRef("main").catch((e: unknown) => e);
	assert.ok(!String((err as Error).message).includes("SECRET"));
	assert.ok(!localizeError(err).includes("SECRET"));
});

test("login transport (device flow): a request that never answers is cut too", async () => {
	const res: HttpResponse = { status: 200, json: { a: 1 }, arrayBuffer: new ArrayBuffer(0), headers: {} };
	const fast = timedTransport(async () => res, 50);
	assert.equal((await fast({ url: "u", method: "GET", headers: {} })).status, 200);
	const stuck = timedTransport(() => never(), 20);
	await assert.rejects(stuck({ url: "u", method: "POST", headers: {} }), /did not respond|timed out/i);
});

// ---------- o motor: o corte no meio de um sync ----------

/** O GitHub de mentira aplica o próximo PATCH e o aparelho desiste de esperar (o corte do cliente real). */
function cutAfterApplying(repo: FakeGitHub) {
	const orig = repo.updateRef.bind(repo);
	let armed = true;
	(repo as any).updateRef = async (b: string, sha: string) => {
		const r = await orig(b, sha);
		if (armed) {
			armed = false;
			throw new RemoteError("GitHub did not respond within 45 s", 0, { host: "GitHub", code: "noResponse", params: { host: "GitHub", sec: 45 } });
		}
		return r;
	};
}

/** O corte acontece antes de o PATCH chegar ao servidor (o branch não se move). */
function cutBeforeApplying(repo: FakeGitHub) {
	const orig = repo.updateRef.bind(repo);
	let armed = true;
	(repo as any).updateRef = async (b: string, sha: string) => {
		if (armed) {
			armed = false;
			throw new RemoteError("GitHub did not respond within 45 s", 0, { host: "GitHub", code: "noResponse", params: { host: "GitHub", sec: 45 } });
		}
		return orig(b, sha);
	};
}

const copies = (files: Iterable<string>) => [...files].filter((p) => p.includes("(conflict "));

test("engine: a cut PATCH that GitHub applied: the next sync makes no duplicate commit and no conflict copy", async () => {
	const repo = new FakeGitHub();
	const phone = device("Phone", repo);
	phone.fs.put("a.md", "1\n");
	await phone.sync();
	phone.fs.put("a.md", "1\n2\n");
	phone.fs.put("new.md", "new\n");
	cutAfterApplying(repo);
	await assert.rejects(phone.sync(), isNoResponse);
	const commits = repo.commits.size;
	const head = repo.refs.get("main");
	// Sem edição nova: nada a enviar.
	await phone.sync();
	assert.equal(repo.commits.size, commits, "no duplicate commit");
	assert.equal(repo.refs.get("main"), head);
	// Com edição nova no arquivo daquele envio: sobe normal, sem cópia.
	phone.fs.put("new.md", "new\nmore\n");
	await phone.sync();
	assert.deepEqual(copies(phone.fs.files.keys()), []);
	assert.equal(repo.headFiles().get("new.md"), "new\nmore\n");
	assert.equal(repo.commits.size, commits + 1);
});

test("engine: a cut PATCH that did not reach GitHub: the next sync sends the changes once", async () => {
	const repo = new FakeGitHub();
	const phone = device("Phone", repo);
	phone.fs.put("a.md", "1\n");
	await phone.sync();
	phone.fs.put("a.md", "2\n");
	cutBeforeApplying(repo);
	await assert.rejects(phone.sync(), isNoResponse);
	assert.equal(repo.headFiles().get("a.md"), "1\n");
	const commits = repo.commits.size;
	await phone.sync();
	assert.equal(repo.headFiles().get("a.md"), "2\n");
	assert.equal(repo.commits.size, commits + 1, "exactly one new commit (the orphan one from the cut stays loose)");
	assert.deepEqual(copies(phone.fs.files.keys()), []);
});

test("engine: a cut read ends the sync (no 'in progress forever'); the next sync works", async () => {
	const repo = new FakeGitHub();
	const phone = device("Phone", repo);
	phone.fs.put("a.md", "1\n");
	await phone.sync();
	const orig = repo.getRef.bind(repo);
	let armed = true;
	(repo as any).getRef = async (b: string) => {
		if (armed) {
			armed = false;
			throw new RemoteError("GitHub did not respond within 30 s", 0, { host: "GitHub", code: "noResponse", params: { host: "GitHub", sec: 30 } });
		}
		return orig(b);
	};
	phone.fs.put("a.md", "2\n");
	await assert.rejects(phone.sync(), isNoResponse);
	await phone.sync();
	assert.equal(repo.headFiles().get("a.md"), "2\n");
});

test("engine: the download asks for the file's size from the listing (limit grows with the attachment)", async () => {
	const repo = new FakeGitHub();
	const laptop = device("Laptop", repo);
	laptop.fs.put("big.bin", "\u0000".repeat(5000));
	await laptop.sync();
	const phone = device("Phone", repo);
	const hints: any[] = [];
	const orig = repo.getBlob.bind(repo);
	(repo as any).getBlob = async (sha: string, hint?: unknown) => (hints.push(hint), orig(sha));
	await phone.sync();
	assert.ok(hints.some((h) => h?.path === "big.bin" && h.size === 5000), JSON.stringify(hints));
});

test("engine race: a cut PATCH applied, another device publishes on top, the phone edits: no copy, nothing lost", async () => {
	const repo = new FakeGitHub();
	const phone = device("Phone", repo);
	const laptop = device("Laptop", repo);
	phone.fs.put("a.md", "1\n");
	await phone.sync();
	await laptop.sync();
	phone.fs.put("n.md", "n\n");
	cutAfterApplying(repo);
	await assert.rejects(phone.sync(), isNoResponse);
	await laptop.sync();
	laptop.fs.put("l.md", "laptop\n");
	await laptop.sync();
	phone.fs.put("n.md", "n\nedited\n");
	await phone.sync();
	assert.deepEqual(copies(phone.fs.files.keys()), []);
	assert.equal(repo.headFiles().get("n.md"), "n\nedited\n");
	assert.equal(phone.fs.text("l.md"), "laptop\n");
});

// ---------- AUD-3: operações fora do sync que movem o branch ----------

function logs(d: ReturnType<typeof device>) {
	const lines: string[] = [];
	const orig = d.host.log.bind(d.host);
	d.host.log = (m: string) => (lines.push(m), orig(m));
	return lines;
}

async function restoreSetup() {
	const repo = new FakeGitHub();
	const a = device("A", repo);
	a.fs.put("n.md", "v1\n");
	await a.sync();
	const point = repo.refs.get("main")!;
	a.fs.put("n.md", "v2\n");
	await a.sync();
	return { repo, a, point };
}

test("AUD-3 restore: GitHub applied it but the answer was cut: no error, the restore is reported done", async () => {
	const { repo, a, point } = await restoreSetup();
	const lines = logs(a);
	cutAfterApplying(repo);
	const plan = await a.engine.restoreTo(point, "", async () => true);
	assert.deepEqual(plan.changed, ["n.md"]);
	assert.equal(repo.headFiles().get("n.md"), "v1\n");
	assert.equal(a.fs.text("n.md"), "v1\n", "the follow-up sync ran");
	assert.ok(lines.some((m) => /answer to moving the branch was lost/i.test(m) && /applied it/i.test(m)), lines.join("\n"));
});

test("AUD-3 restore: the cut happened before GitHub applied it: the error is shown, nothing restored", async () => {
	const { repo, a, point } = await restoreSetup();
	cutBeforeApplying(repo);
	await assert.rejects(a.engine.restoreTo(point, "", async () => true), isNoResponse);
	assert.equal(repo.headFiles().get("n.md"), "v2\n");
});

test("AUD-3 restore: the check after the cut fails too (still offline): the original error is shown", async () => {
	const { repo, a, point } = await restoreSetup();
	cutAfterApplying(repo);
	const orig = repo.getRef.bind(repo);
	let calls = 0;
	(repo as any).getRef = async (b: string) => {
		// The engine reads the branch a few times before committing; the check after the cut is the one that fails.
		if ((repo as any).__cut) throw new Error("net::ERR_INTERNET_DISCONNECTED");
		calls++;
		return orig(b);
	};
	const origUpdate = repo.updateRef;
	(repo as any).updateRef = async (b: string, sha: string) => {
		try {
			return await origUpdate(b, sha);
		} finally {
			(repo as any).__cut = true;
		}
	};
	await assert.rejects(a.engine.restoreTo(point, "", async () => true), isNoResponse);
	assert.ok(calls > 0);
});

test("AUD-3 restore: the branch was moved back by someone else after the cut: no false success", async () => {
	const { repo, a, point } = await restoreSetup();
	const before = repo.refs.get("main")!;
	const orig = repo.updateRef.bind(repo);
	(repo as any).updateRef = async (b: string, sha: string) => {
		await orig(b, sha);
		repo.refs.set("main", before); // force-push back, right after
		throw new RemoteError("GitHub did not respond within 45 s", 0, { host: "GitHub", code: "noResponse", params: { host: "GitHub", sec: 45 } });
	};
	await assert.rejects(a.engine.restoreTo(point, "", async () => true), isNoResponse);
});

async function newRecord(): Promise<EncryptionRecord> {
	const { meta, master } = await createEncryption("a long test passphrase");
	return { meta, master: b64(master) };
}

async function encryptedDevice(name: string, gh: FakeGitHub, rec: EncryptionRecord, v: 1 | 2 = 2) {
	const d = device(name, gh);
	let record = rec;
	const layer = await EncryptionLayer.fromMaster(unb64(record.master), v);
	d.host.codec = () => new Codec([layer]);
	d.host.checkEncryption = encryptionGuard(
		() => record,
		(r) => (record = r),
		async (sha) => JSON.parse(new TextDecoder().decode(await gh.getBlob(sha))) as EncryptionMeta,
	);
	return d;
}

async function plainLeftovers() {
	const repo = new FakeGitHub();
	const p = device("P", repo);
	p.fs.put("note.md", "was plain\n");
	await p.sync();
	const a = await encryptedDevice("A", repo, await newRecord());
	a.fs.put("note.md", "was plain\n");
	await a.sync();
	return { repo, a };
}

test("AUD-3 remove unencrypted: GitHub applied it but the answer was cut: reported as removed", async () => {
	const { repo, a } = await plainLeftovers();
	cutAfterApplying(repo);
	const removed = await a.engine.removeUnencryptedFiles(async () => true);
	assert.deepEqual(removed, ["note.md"]);
	assert.ok(!repo.rawFiles().has("note.md"));
});

test("AUD-3 remove unencrypted: the cut happened before GitHub applied it: the error is shown", async () => {
	const { repo, a } = await plainLeftovers();
	cutBeforeApplying(repo);
	await assert.rejects(a.engine.removeUnencryptedFiles(async () => true), isNoResponse);
	assert.ok(repo.rawFiles().has("note.md"));
});

async function olderEncryption() {
	const repo = new FakeGitHub();
	const { master } = await createEncryption("a long test passphrase");
	const v1 = await EncryptionLayer.fromMaster(master, 1);
	const meta1: EncryptionMeta = { v: 1, kdf: "PBKDF2-SHA256", iterations: 600_000, salt: "c2FsdA==", check: await v1.checkValue() };
	const a = await encryptedDevice("A", repo, { meta: meta1, master: b64(master) }, 1);
	a.fs.put("n1.md", "one\n");
	await a.sync();
	const v2 = await EncryptionLayer.fromMaster(master, 2);
	const meta2: EncryptionMeta = { ...meta1, v: 2, check: await v2.checkValue() };
	return { repo, a, v2, meta2 };
}

test("AUD-3 upgrade encryption: GitHub applied it but the answer was cut: reported as upgraded (the device then switches)", async () => {
	const { repo, a, v2, meta2 } = await olderEncryption();
	cutAfterApplying(repo);
	const n = await a.engine.upgradeEncryption(new Codec([v2]), JSON.stringify(meta2));
	assert.equal(n, 1);
	for (const [p, data] of repo.rawFiles()) if (p.startsWith("e/")) assert.equal(new TextDecoder().decode(data.slice(0, 4)), "VSG2");
});

test("AUD-3 upgrade encryption: the cut happened before GitHub applied it: the error is shown (the device keeps the old format)", async () => {
	const { repo, a, v2, meta2 } = await olderEncryption();
	cutBeforeApplying(repo);
	await assert.rejects(a.engine.upgradeEncryption(new Codec([v2]), JSON.stringify(meta2)), isNoResponse);
	for (const [p, data] of repo.rawFiles()) if (p.startsWith("e/")) assert.equal(new TextDecoder().decode(data.slice(0, 4)), "VSG1");
});

test("AUD-3: a refused move (another device pushed first) keeps its own message, not 'applied'", async () => {
	const { repo, a, point } = await restoreSetup();
	const b = device("B", repo);
	await b.sync();
	// B publica entre o plano e o PATCH do restore: o PATCH é recusado (não é fast-forward).
	repo.interject = async () => {
		repo.interject = null;
		b.fs.put("b.md", "b\n");
		await b.sync();
	};
	await assert.rejects(a.engine.restoreTo(point, "", async () => true), (e: unknown) => (e as { code?: string }).code === "restoreRaced");
});
