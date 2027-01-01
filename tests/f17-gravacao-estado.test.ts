// F12 (relatórios 091 e 097): uma gravação do estado por vez. Gravar são quatro passos (escrever o .tmp, olhar,
// remover o antigo, renomear), e o sync e o snapshot usavam o mesmo .tmp: um levava o arquivo do outro, os dois
// falhavam e o arquivo de estado podia sumir.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readState, writeState } from "../src/statefile.ts";
import { emptyState } from "../src/types.ts";
import type { SyncState } from "../src/types.ts";
import { makePlugin } from "./support/plugin-harness.ts";

const PATH = ".obsidian/plugins/gitferry/sync-state.json";
const tick = () => new Promise((r) => setImmediate(r));

/** Disco que demora em cada passo e recusa o mesmo que o Obsidian: remover ou renomear o que não existe. */
function slowDisk() {
	const files = new Map<string, string>();
	const calls: string[] = [];
	const failOnce = new Set<string>();
	const step = async <T>(name: string, p: string, fn: () => T): Promise<T> => {
		await tick();
		calls.push(`${name} ${p}`);
		if (failOnce.delete(name)) throw new Error(`EIO ${name}`);
		const r = fn();
		await tick();
		return r;
	};
	const need = (p: string) => {
		if (!files.has(p)) throw new Error(`ENOENT ${p}`);
		return files.get(p)!;
	};
	const adapter = {
		read: (p: string) => step("read", p, () => need(p)),
		write: (p: string, s: string) => step("write", p, () => void files.set(p, s)),
		exists: (p: string) => step("exists", p, () => files.has(p)),
		remove: (p: string) => step("remove", p, () => (need(p), void files.delete(p))),
		rename: (a: string, b: string) =>
			step("rename", a, () => {
				if (files.has(b)) throw new Error("Destination file already exists!");
				files.set(b, need(a));
				files.delete(a);
			}),
	};
	return { files, calls, failOnce, adapter: adapter as any };
}
const state = (n: number): SyncState => ({ ...emptyState(), lastSync: n });
const saved = (d: ReturnType<typeof slowDisk>, p = PATH) => JSON.parse(d.files.get(p)!) as SyncState;

test("gravações ao mesmo tempo: nenhuma falha, o arquivo fica, e vale a última pedida", async () => {
	for (let gap = 0; gap < 12; gap++) {
		const d = slowDisk();
		await writeState(d.adapter, PATH, state(0), "d1");
		const all: Promise<void>[] = [];
		for (let n = 1; n <= 4; n++) {
			all.push(writeState(d.adapter, PATH, state(n), "d1"));
			for (let i = 0; i < gap; i++) await tick();
		}
		const r = await Promise.allSettled(all);
		assert.deepEqual(r.map((x) => x.status), Array(4).fill("fulfilled"), `intervalo ${gap}`);
		assert.equal(saved(d).lastSync, 4);
		assert.deepEqual([...d.files.keys()], [PATH], "não sobra .tmp");
	}
});

test("uma gravação que falha avisa só quem pediu; a seguinte grava normalmente", async () => {
	for (const where of ["write", "remove", "rename"]) {
		const d = slowDisk();
		await writeState(d.adapter, PATH, state(1), "d1");
		d.failOnce.add(where);
		const r = await Promise.allSettled([writeState(d.adapter, PATH, state(2), "d1"), writeState(d.adapter, PATH, state(3), "d1")]);
		assert.deepEqual(r.map((x) => x.status), ["rejected", "fulfilled"], where);
		assert.equal(saved(d).lastSync, 3);
	}
});

test("ler durante uma gravação espera por ela: nunca parece que não há estado", async () => {
	for (let gap = 0; gap < 12; gap++) {
		const d = slowDisk();
		await writeState(d.adapter, PATH, state(1), "d1");
		const w = writeState(d.adapter, PATH, state(2), "d1");
		for (let i = 0; i < gap; i++) await tick();
		const s = await readState(d.adapter, PATH, "d1", () => {});
		await w;
		assert.equal(s.lastSync, 2, `intervalo ${gap}`);
	}
});

test("ler depois de uma gravação que falhou não falha junto", async () => {
	const d = slowDisk();
	await writeState(d.adapter, PATH, state(1), "d1");
	d.failOnce.add("write");
	const w = writeState(d.adapter, PATH, state(2), "d1");
	const [r, s] = await Promise.all([w.then(() => "ok", () => "falhou"), readState(d.adapter, PATH, "d1", () => {})]);
	assert.deepEqual([r, s.lastSync], ["falhou", 1]);
});

test("arquivos e cofres diferentes não esperam um pelo outro", async () => {
	const a = slowDisk(), b = slowDisk();
	const write = a.adapter.write;
	let free = () => {};
	a.adapter.write = async (p: string, s: string) => {
		if (p.startsWith(PATH)) await new Promise<void>((r) => (free = r));
		return write(p, s);
	};
	const stuck = writeState(a.adapter, PATH, state(1), "d1");
	await writeState(a.adapter, "sync-state-time.json", state(2), "d1");
	await writeState(b.adapter, PATH, state(3), "d1");
	assert.equal(a.files.has(PATH), false);
	free();
	await stuck;
	assert.deepEqual([saved(a).lastSync, saved(a, "sync-state-time.json").lastSync, saved(b).lastSync], [1, 2, 3]);
});

test("plugin de verdade: snapshot enquanto o sync grava: os dois dão certo, e o arquivo guarda os dois", async () => {
	for (let gap = 0; gap < 12; gap++) {
		const h = await makePlugin();
		const d = slowDisk();
		const ad = h.plugin.app.vault.adapter;
		for (const m of ["read", "write", "exists", "remove", "rename"]) {
			const real = ad[m];
			ad[m] = (p: string, ...r: unknown[]) => (p.includes("sync-state") ? d.adapter[m](p, ...r) : real(p, ...r));
		}
		h.plugin.dest.confirm(h.plugin.settings);
		const notices: string[] = [];
		h.onNotice((t) => notices.push(t));
		h.setAnswer((r) => (r.method === "POST" ? { status: 201, json: { ref: "x" } } : { status: 404, json: {} }));
		h.plugin.state.head = "a".repeat(40);
		await h.plugin.saveState();
		h.plugin.state.lastSync = 7;
		const sync = h.plugin.saveState();
		for (let i = 0; i < gap; i++) await tick();
		const [r] = await Promise.allSettled([sync, h.plugin.snapshot(true)]);
		assert.equal(r.status, "fulfilled", `intervalo ${gap}`);
		assert.equal(notices.length, 1);
		assert.match(notices[0], /snapshot-\d{8}-\d{6}/);
		const s = saved(d);
		assert.equal(s.lastSync, 7);
		assert.ok(s.lastSnapshot > 0);
	}
});
