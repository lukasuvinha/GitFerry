// Bug relatado em 2026-12-26 (relatório 083): no PC com Linux Mint, a lista de dispositivos dizia "Galaxy
// S25 — Este dispositivo". A identidade do PC estava certa (os commits dele saem como "Linux"); o que o
// trocou foi um "Juntar com…" feito no celular, gravado em .vault-sync/devices.json e válido em todos.
//
// Regra testada aqui: um aparelho renomeado para de usar o nome antigo; dois aparelhos em uso se ALTERNAM
// nos commits. Junção entre nomes que se alternam não vale na tela, a não ser que a pessoa confirme.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FakeGitHub, device } from "./support/fakes.ts";
import {
	DEFAULT_DEVICE_LIST,
	DEVICES_FILE,
	hideDevice,
	joinLooksWrong,
	mergeDevice,
	nameOrder,
	parseDeviceList,
	readDeviceList,
	seenFromCommits,
	serializeDeviceList,
	showDevice,
	summarizeDevices,
	unmergeDevice,
	writeDeviceList,
	type DeviceList,
} from "../src/devices.ts";

const opts = { branch: "main", path: DEVICES_FILE, message: "Device list updated\n\nDevice: Galaxy S25\nPlugin: x" };
const NOW = Date.UTC(2026, 11, 26, 12);

/** Resumo a partir da ordem dos commits, do mais novo para o mais velho (um por hora). */
function sum(order: string[], list: DeviceList, thisDevice: string) {
	const commits = order.map((n, i) => ({ message: `s\n\nDevice: ${n}\nPlugin: x`, date: new Date(NOW - i * 3_600_000).toISOString() }));
	return summarizeDevices(seenFromCommits(commits), list, { now: NOW, thisDevice, myVersion: "x", order: nameOrder(commits) });
}
const rows = (s: ReturnType<typeof sum>) => s.active.map((r) => [r.name, r.aka, r.thisDevice]);
const joined = (from: string, to: string) => mergeDevice(DEFAULT_DEVICE_LIST, from, to);

/** Celular e PC sincronizando alternados no mesmo repositório. */
async function phoneAndPc() {
	const repo = new FakeGitHub();
	const phone = device("Galaxy S25", repo);
	const pc = device("Linux", repo);
	for (const i of [1, 2]) {
		phone.fs.put(`phone${i}.md`, "p\n");
		await phone.sync();
		pc.fs.put(`pc${i}.md`, "c\n");
		await pc.sync();
	}
	return repo;
}
const view = async (repo: FakeGitHub, thisDevice: string) => {
	const commits = await repo.listCommits("main", undefined, 50);
	const seen = seenFromCommits(commits);
	const list = await readDeviceList(repo as any, DEVICES_FILE, (await repo.getRef("main"))!);
	return summarizeDevices(seen, list, { now: Math.max(...seen.map((d) => d.ts)), thisDevice, myVersion: "x", order: nameOrder(commits) });
};

// ---------- o bug, com dois aparelhos no mesmo repositório ----------

test("device join: a join made on the phone does not make the PC call itself the phone, nor hides it elsewhere", async () => {
	const repo = await phoneAndPc();
	await writeDeviceList(repo as any, opts, (l) => mergeDevice(l, "Linux", "Galaxy S25"));
	for (const me of ["Linux", "Galaxy S25"]) {
		const s = await view(repo, me);
		assert.deepEqual(s.active.map((r) => [r.name, r.thisDevice]).sort(), [["Galaxy S25", me === "Galaxy S25"], ["Linux", me === "Linux"]], me);
		assert.deepEqual(s.ignored, [{ name: "Linux", target: "Galaxy S25" }], me);
	}
	const file = await readDeviceList(repo as any, DEVICES_FILE, (await repo.getRef("main"))!);
	assert.equal(file.aliases.Linux, "Galaxy S25", "looking at the list never erases a choice");
});

test("device join: separating clears the wrong join, with nothing lost", async () => {
	const repo = await phoneAndPc();
	await writeDeviceList(repo as any, opts, (l) => mergeDevice(l, "Linux", "Galaxy S25"));
	await writeDeviceList(repo as any, opts, (l) => unmergeDevice(l, "Linux"));
	const s = await view(repo, "Linux");
	assert.deepEqual(s.active.map((r) => r.name).sort(), ["Galaxy S25", "Linux"]);
	assert.deepEqual(s.ignored, []);
});

// ---------- 1. este aparelho aparece com o próprio nome ----------

test("device join: this device keeps its own name even when the join is not recognized as wrong", () => {
	const s = sum(["Linux", "Galaxy S25"], joined("Linux", "Galaxy S25"), "Linux");
	assert.deepEqual(rows(s), [["Linux", ["Galaxy S25"], true]]);
});

test("device join: in that case, separating the other name from this device's row works", () => {
	const list = unmergeDevice(joined("Linux", "Galaxy S25"), "Galaxy S25", "Linux");
	assert.deepEqual(list, DEFAULT_DEVICE_LIST);
	assert.equal(unmergeDevice(DEFAULT_DEVICE_LIST, "Galaxy S25", "Linux"), DEFAULT_DEVICE_LIST, "nothing to separate: nothing changes");
});

// ---------- 2. quando avisar ----------

test("device join: a renamed device is not suspicious; two devices taking turns are", () => {
	assert.equal(joinLooksWrong(["New", "New", "Old", "Old"], ["Old"], ["New"]), false);
	// Nome trocado e destrocado (aconteceu de verdade: Linux → Linux Mint → Linux) ainda é um aparelho só.
	assert.equal(joinLooksWrong(["Linux", "Linux Mint", "Linux"], ["Linux Mint"], ["Linux"]), false);
	assert.equal(joinLooksWrong(["A", "B", "A", "B"], ["A"], ["B"]), true);
	assert.equal(joinLooksWrong(["A", "X", "B", "X", "A", "B"], ["A"], ["B"]), true, "other devices in between don't count");
	assert.equal(joinLooksWrong(["A", "B", "A", "B"], ["C", "A"], ["D", "B"]), true, "names already joined count too");
	assert.equal(joinLooksWrong([], ["A"], ["B"]), false);
});

test("device join: a normal rename stays joined, as before", () => {
	const s = sum(["Laptop 2", "Phone", "Laptop", "Phone", "Laptop"], joined("Laptop", "Laptop 2"), "Phone");
	assert.deepEqual(rows(s), [["Laptop 2", ["Laptop"], false], ["Phone", [], true]]);
	assert.deepEqual(s.ignored, []);
});

test("device join: joining anyway, after the warning, is respected, survives the file and ends with Separate", () => {
	const order = ["A", "B", "A", "B"];
	const list = parseDeviceList(serializeDeviceList(mergeDevice(DEFAULT_DEVICE_LIST, "A", "B", { confirmed: true })));
	assert.deepEqual(rows(sum(order, list, "Phone")), [["B", ["A"], false]]);
	assert.deepEqual(sum(order, list, "Phone").ignored, []);
	const again = mergeDevice(unmergeDevice(list, "A"), "A", "B");
	assert.deepEqual(sum(order, again, "Phone").ignored, [{ name: "A", target: "B" }], "the confirmation was for the old join only");
});

// ---------- 3. ações com uma junção ignorada na lista ----------

const order = ["S25", "Linux", "S25", "Linux", "Mint"];
const wrong = joined("Linux", "S25");
const ignored = ["Linux"];

test("device join: joining into a device whose own join is ignored joins with it, not with the wrong one", () => {
	const list = mergeDevice(wrong, "Mint", "Linux", { ignored });
	assert.deepEqual(rows(sum(order, list, "Linux")), [["S25", [], false], ["Linux", ["Mint"], true]]);
});

test("device join: the opposite of an ignored join doesn't make a loop", () => {
	const list = mergeDevice(wrong, "S25", "Linux", { ignored, confirmed: true });
	assert.deepEqual({ ...list.aliases }, { S25: "Linux" });
});

test("device join: hiding a device whose join is ignored hides it, not the other one", () => {
	const list = hideDevice(wrong, "Linux", ignored);
	assert.deepEqual(list.hidden, ["Linux"]);
	assert.deepEqual(sum(order, list, "S25").hidden.map((r) => r.name), ["Linux"]);
	assert.deepEqual(showDevice(list, "Linux", ignored).hidden, []);
});

// ---------- entradas ruins e arquivo adulterado ----------

test("device join attack: a tampered confirmation is limited, cleaned and only counts for existing joins", () => {
	const many = Array.from({ length: 5000 }, (_, i) => `d${i}`);
	const list = parseDeviceList(JSON.stringify({ aliases: { A: "B" }, confirmed: [...many, "A", 7, null, "__proto__", "\u202EA"] }));
	assert.deepEqual(list.confirmed ?? [], ["A"]);
	assert.deepEqual(parseDeviceList('{"aliases":{"A":"B"},"confirmed":"A"}').confirmed ?? [], []);
});

test("device join attack: loops with ignored joins don't hang", () => {
	const list = parseDeviceList(JSON.stringify({ aliases: { A: "B", B: "A" } }));
	const s = sum(["A", "B", "A", "B"], list, "A");
	assert.deepEqual(s.active.map((r) => r.name).sort(), ["A", "B"]);
	assert.equal(s.active.filter((r) => r.thisDevice).length, 1);
});

test("device join attack: names in the order are cleaned like the ones in the list", () => {
	assert.deepEqual(nameOrder([{ message: "s\n\nDevice: \u202Eevil\u0007" }, { message: "no device here" }, { message: "PC: 1 file" }]), ["evil", "PC"]);
});

// ---------- a tela ----------

const health = readFileSync(new URL("../src/health.ts", import.meta.url), "utf8");

test("device join panel: joining always asks first, and the wrong join has a Separate button", () => {
	assert.match(health, /if \(!\(await confirmPlan\([^;]*dev\.joinTitle[\s\S]{0,400}?mergeDevice\(/);
	assert.equal(health.match(/\bmergeDevice\(/g)!.length, 1, "no other way to join without asking");
	assert.match(health, /dev\.wrongJoinTitle/);
	assert.match(health, /unmergeDevice\(l, j\.name\)/);
});
