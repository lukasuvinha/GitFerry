// AUD-23 (043): quem grava no repositório podia pôr um .vault-sync/devices.json enorme, e o painel baixava
// o arquivo inteiro a cada abertura, só depois conferindo o limite de 256 KB. Agora o tamanho é lido nos
// metadados (API de conteúdo do GitHub, campo "size") e um arquivo acima do limite é recusado ANTES de
// baixar o conteúdo. A lista volta ao padrão, e a próxima escolha grava um arquivo pequeno por cima.
import { test } from "node:test";
import assert from "node:assert/strict";
import { GitHub } from "../src/github.ts";
import { FileTooLarge } from "../src/remote.ts";
import { FakeGitHub, device } from "./support/fakes.ts";
import { DEVICES_FILE, DEVICES_MAX_BYTES, DEFAULT_DEVICE_LIST, readDeviceList, writeDeviceList, hideDevice } from "../src/devices.ts";

function client(meta: Record<string, unknown>) {
	const gh = new GitHub(() => ({ token: "t", apiBase: "https://api.github.com", owner: "o", repo: "r" }));
	const calls = { blobs: 0 };
	Object.assign(gh, {
		request: async () => ({ status: 200, json: meta, headers: {} }),
		getBlob: async () => {
			calls.blobs++;
			return new TextEncoder().encode("{}").buffer;
		},
	});
	return { gh, calls };
}

test("AUD-23: the list limit is 256 KB", () => {
	assert.equal(DEVICES_MAX_BYTES, 256 * 1024);
});

test("AUD-23 attack: GitHub.getFileAt refuses a file over maxBytes from its size, without downloading it", async () => {
	const { gh, calls } = client({ type: "file", sha: "abc", size: 50 * 1024 * 1024 });
	await assert.rejects(gh.getFileAt(DEVICES_FILE, "head", { maxBytes: DEVICES_MAX_BYTES }), FileTooLarge);
	assert.equal(calls.blobs, 0, "the content is never downloaded");
});

test("AUD-23 attack: a size that is missing or not a number is refused too when a limit is asked", async () => {
	for (const size of [undefined, "huge", -1, Number.NaN]) {
		const { gh, calls } = client({ type: "file", sha: "abc", size });
		await assert.rejects(gh.getFileAt(DEVICES_FILE, "head", { maxBytes: DEVICES_MAX_BYTES }), FileTooLarge, String(size));
		assert.equal(calls.blobs, 0);
	}
});

test("AUD-23: without a limit, getFileAt behaves as before (history and restore still download any size)", async () => {
	const { gh, calls } = client({ type: "file", sha: "abc", size: 50 * 1024 * 1024 });
	await gh.getFileAt("big.pdf", "head").catch(() => null); // the sha check may fail on the fake bytes
	assert.equal(calls.blobs, 1);
});

test("AUD-23: a file within the limit is downloaded normally", async () => {
	const { gh, calls } = client({ type: "file", sha: "abc", size: 120 });
	await gh.getFileAt(DEVICES_FILE, "head", { maxBytes: DEVICES_MAX_BYTES }).catch(() => null);
	assert.equal(calls.blobs, 1);
});

test("AUD-23: readDeviceList always asks for the limit", async () => {
	let asked: unknown = null;
	await readDeviceList({ getFileAt: async (_p: string, _r: string, o?: { maxBytes?: number }) => ((asked = o?.maxBytes), null) }, DEVICES_FILE, "h");
	assert.equal(asked, DEVICES_MAX_BYTES);
});

test("AUD-23 attack e2e: a giant list in the repository is not downloaded, falls back to the defaults, and the next choice replaces it", async () => {
	const repo = new FakeGitHub();
	const phone = device("Phone", repo);
	phone.fs.put("a.md", "a\n");
	await phone.sync();
	const head = (await repo.getRef("main"))!;
	const giant = "x".repeat(DEVICES_MAX_BYTES + 1);
	await repo.commit({ branch: "main", parent: head, parentTree: await repo.getCommitTree(head), message: "tamper", upserts: [{ path: DEVICES_FILE, mode: "100644", load: async () => new TextEncoder().encode(giant).buffer }], deletes: [] });
	const downloadsBefore = repo.fileDownloads;
	assert.deepEqual(await readDeviceList(repo as any, DEVICES_FILE, (await repo.getRef("main"))!), DEFAULT_DEVICE_LIST);
	assert.equal(repo.fileDownloads, downloadsBefore, "the giant file was not downloaded");
	await writeDeviceList(repo as any, { branch: "main", path: DEVICES_FILE, message: "m\n\nDevice: Phone" }, (l) => hideDevice(l, "Old"));
	assert.ok(repo.headFiles().get(DEVICES_FILE)!.length < 1024, "a small file replaced it");
	assert.deepEqual((await readDeviceList(repo as any, DEVICES_FILE, (await repo.getRef("main"))!)).hidden, ["Old"]);
	assert.deepEqual((await phone.sync()).errors, []);
});
