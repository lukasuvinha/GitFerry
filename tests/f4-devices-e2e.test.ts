// Lista de dispositivos, integração: três aparelhos simulados no mesmo repositório (FakeGitHub).
// A lista mora em .vault-sync/devices.json e é gravada por um commit pequeno, só com esse arquivo.
// Aqui se prova que: a escolha feita num aparelho vale nos outros; duas gravações ao mesmo tempo não se
// apagam; o commit da lista não atrapalha o sync (nada baixado, apagado ou em conflito no cofre); e
// "sobrescrever o GitHub" não apaga a lista.
import { test } from "node:test";
import assert from "node:assert/strict";
import { FakeGitHub, device } from "./support/fakes.ts";
import {
	DEVICES_FILE,
	devicesPathFor,
	readDeviceList,
	writeDeviceList,
	seenFromCommits,
	summarizeDevices,
	hideDevice,
	mergeDevice,
	setStaleDays,
	DEFAULT_DEVICE_LIST,
} from "../src/devices.ts";

const msg = "Device list updated\n\nDevice: Laptop\nPlugin: 0.1.1-beta.4";
const copies = (files: Iterable<string>) => [...files].filter((p) => p.includes("(conflict "));

async function threeDevices() {
	const repo = new FakeGitHub();
	const phone = device("Phone", repo);
	const laptop = device("Laptop", repo);
	const tablet = device("Old tablet", repo);
	phone.fs.put("a.md", "a\n");
	await phone.sync();
	await laptop.sync();
	tablet.fs.put("t.md", "t\n");
	await tablet.sync();
	laptop.fs.put("b.md", "b\n");
	await laptop.sync();
	// O laptop troca de nome: os próximos commits dele saem como "Laptop 2".
	const renamed = device("Laptop 2", repo);
	await renamed.sync();
	renamed.fs.put("c.md", "c\n");
	await renamed.sync();
	await phone.sync();
	return { repo, phone, laptop, tablet, renamed };
}

const view = async (repo: FakeGitHub, thisDevice: string, now?: number) => {
	const commits = await repo.listCommits("main", undefined, 50);
	const head = (await repo.getRef("main"))!;
	const list = await readDeviceList(repo as any, DEVICES_FILE, head);
	const seenList = seenFromCommits(commits);
	const latest = Math.max(...seenList.map((d) => d.ts));
	return summarizeDevices(seenList, list, { now: now ?? latest, thisDevice, myVersion: "x" });
};

test("devices e2e: before any choice, the renamed laptop shows up twice (the reported problem)", async () => {
	const { repo } = await threeDevices();
	const s = await view(repo, "Phone");
	assert.deepEqual(s.active.map((r) => r.name).sort(), ["Laptop", "Laptop 2", "Old tablet", "Phone"]);
	assert.equal((await readDeviceList(repo as any, DEVICES_FILE, (await repo.getRef("main"))!)).staleDays, 30);
});

test("devices e2e: a join and a hide made on one device are seen by every other device", async () => {
	const { repo } = await threeDevices();
	const opts = { branch: "main", path: DEVICES_FILE, message: msg };
	assert.equal(await writeDeviceList(repo as any, opts, (l) => mergeDevice(l, "Laptop", "Laptop 2")), "saved");
	assert.equal(await writeDeviceList(repo as any, opts, (l) => hideDevice(l, "Old tablet")), "saved");
	for (const me of ["Phone", "Laptop 2"]) {
		const s = await view(repo, me);
		assert.deepEqual(s.active.map((r) => r.name).sort(), ["Laptop 2", "Phone"], me);
		assert.deepEqual(s.active.find((r) => r.name === "Laptop 2")!.aka, ["Laptop"]);
		assert.deepEqual(s.hidden.map((r) => [r.name, r.hidden]), [["Old tablet", "manual"]]);
	}
});

test("devices e2e: writing the same choice again makes no new commit", async () => {
	const { repo } = await threeDevices();
	const opts = { branch: "main", path: DEVICES_FILE, message: msg };
	await writeDeviceList(repo as any, opts, (l) => hideDevice(l, "Old tablet"));
	const n = repo.commits.size;
	assert.equal(await writeDeviceList(repo as any, opts, (l) => hideDevice(l, "Old tablet")), "unchanged");
	assert.equal(repo.commits.size, n);
});

test("devices e2e: after the list commit, every device syncs normally: nothing downloaded, deleted or in conflict", async () => {
	const { repo, phone, tablet, renamed } = await threeDevices();
	await writeDeviceList(repo as any, { branch: "main", path: DEVICES_FILE, message: msg }, (l) => hideDevice(l, "Old tablet"));
	for (const d of [phone, tablet, renamed]) {
		const r = await d.sync();
		assert.deepEqual(r.errors, []);
		assert.deepEqual(r.downloaded.filter((p) => p.includes("devices")), []);
		assert.deepEqual(r.deletedLocal, []);
		assert.deepEqual(copies(d.fs.files.keys()), []);
		assert.equal([...d.fs.files.keys()].some((p) => p.includes(".vault-sync")), false, "the list never lands in the vault");
	}
	// E os aparelhos continuam enviando normalmente depois disso.
	tablet.fs.put("d.md", "d\n");
	await tablet.sync();
	assert.equal(repo.headFiles().get("d.md"), "d\n");
	assert.ok(repo.headFiles().has(DEVICES_FILE), "a later sync keeps the list");
});

test("devices e2e: overwriting GitHub with this device keeps the list", async () => {
	const { repo, phone } = await threeDevices();
	await writeDeviceList(repo as any, { branch: "main", path: DEVICES_FILE, message: msg }, (l) => hideDevice(l, "Old tablet"));
	await phone.sync();
	phone.fs.put("a.md", "changed\n");
	await phone.engine.overwriteRemote(async () => true);
	const list = await readDeviceList(repo as any, DEVICES_FILE, (await repo.getRef("main"))!);
	assert.deepEqual(list.hidden, ["Old tablet"]);
});

test("devices e2e attack: two devices change the list at the same moment and both changes are kept", async () => {
	const { repo } = await threeDevices();
	const opts = { branch: "main", path: DEVICES_FILE, message: msg };
	// Bem no meio da gravação do primeiro (antes de mover o branch), o segundo grava a dele.
	repo.interject = async () => {
		await writeDeviceList(repo as any, opts, (l) => hideDevice(l, "Old tablet"));
	};
	assert.equal(await writeDeviceList(repo as any, opts, (l) => mergeDevice(l, "Laptop", "Laptop 2")), "saved");
	const list = await readDeviceList(repo as any, DEVICES_FILE, (await repo.getRef("main"))!);
	assert.deepEqual(list.hidden, ["Old tablet"]);
	assert.deepEqual({ ...list.aliases }, { Laptop: "Laptop 2" });
});

test("devices e2e attack: a sync racing with the list write still lands (the sync retries, nothing lost)", async () => {
	const { repo, phone } = await threeDevices();
	phone.fs.put("e.md", "e\n");
	repo.interject = async () => {
		await writeDeviceList(repo as any, { branch: "main", path: DEVICES_FILE, message: msg }, (l) => hideDevice(l, "Old tablet"));
	};
	await phone.sync().catch(() => phone.sync());
	if (!repo.headFiles().has("e.md")) await phone.sync();
	assert.equal(repo.headFiles().get("e.md"), "e\n");
	assert.deepEqual((await readDeviceList(repo as any, DEVICES_FILE, (await repo.getRef("main"))!)).hidden, ["Old tablet"]);
});

test("devices e2e attack: a tampered list in the repository only changes what is shown, and falls back safely", async () => {
	const { repo, phone } = await threeDevices();
	// Alguém com escrita no repositório grava lixo no arquivo.
	await repo.commit({
		branch: "main",
		parent: (await repo.getRef("main"))!,
		parentTree: await repo.getCommitTree((await repo.getRef("main"))!),
		message: "tamper",
		upserts: [{ path: DEVICES_FILE, mode: "100644", load: async () => new TextEncoder().encode("{not json").buffer }],
		deletes: [],
	});
	const list = await readDeviceList(repo as any, DEVICES_FILE, (await repo.getRef("main"))!);
	assert.deepEqual(list, DEFAULT_DEVICE_LIST);
	const r = await phone.sync();
	assert.deepEqual(r.errors, []);
	// E a próxima escolha conserta o arquivo.
	await writeDeviceList(repo as any, { branch: "main", path: DEVICES_FILE, message: msg }, (l) => setStaleDays(l, 90));
	assert.equal((await readDeviceList(repo as any, DEVICES_FILE, (await repo.getRef("main"))!)).staleDays, 90);
});

test("devices e2e: a vault kept in a repository folder has its own list", async () => {
	const repo = new FakeGitHub();
	const a = device("A", repo, { repoSubdir: "vaults/a" });
	a.fs.put("x.md", "x\n");
	await a.sync();
	const path = devicesPathFor("vaults/a");
	await writeDeviceList(repo as any, { branch: "main", path, message: msg }, (l) => hideDevice(l, "B"));
	assert.ok(repo.headFiles().has("vaults/a/.vault-sync/devices.json"));
	assert.equal(repo.headFiles().has(DEVICES_FILE), false);
	const r = await a.sync();
	assert.deepEqual(r.errors, []);
	assert.equal([...a.fs.files.keys()].some((p) => p.includes(".vault-sync")), false);
});
