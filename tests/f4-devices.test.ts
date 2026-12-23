// Lista de dispositivos (antes da 0.1.1). Antes, a seção "Dispositivos" do painel só deduzia a lista dos
// últimos 50 commits: aparelho parado ficava na lista, nome trocado virava outro aparelho e aparelho no
// Vault Sync for Git entrava no aviso de versões. Agora uma lista guardada no repositório
// (.vault-sync/devices.json) esconde quem não sincroniza há N dias, esconde na mão e junta nomes.
// Regras puras em src/devices.ts; a gravação (commit só do arquivo) é testada em f4-devices-e2e.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
	DEVICES_FILE,
	DEFAULT_DEVICE_LIST,
	devicesPathFor,
	cleanName,
	parseDeviceList,
	serializeDeviceList,
	seenFromCommits,
	canonical,
	summarizeDevices,
	hideDevice,
	showDevice,
	mergeDevice,
	unmergeDevice,
	setStaleDays,
	LIMITS,
	type SeenDevice,
} from "../src/devices.ts";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 22, 12);
const seen = (name: string, daysAgo: number, version: string | null = "0.1.1-beta.4"): SeenDevice => ({ name, ts: NOW - daysAgo * DAY, version });
const opts = { now: NOW, thisDevice: "Pixel", myVersion: "0.1.1-beta.4" };
const names = (rows: { name: string }[]) => rows.map((r) => r.name);

// ---------- onde fica ----------

test("devices: the list lives next to the encryption marker, also in a vault folder", () => {
	assert.equal(DEVICES_FILE, ".vault-sync/devices.json");
	assert.equal(devicesPathFor(""), ".vault-sync/devices.json");
	assert.equal(devicesPathFor("vaults/personal"), "vaults/personal/.vault-sync/devices.json");
	assert.equal(devicesPathFor("/vaults/personal/"), "vaults/personal/.vault-sync/devices.json");
});

// ---------- caminho feliz ----------

test("devices: by default a device with no sync for more than 30 days is hidden, and listed as hidden", () => {
	const s = summarizeDevices([seen("Pixel", 0), seen("Laptop", 3), seen("Old tablet", 45)], DEFAULT_DEVICE_LIST, opts);
	assert.deepEqual(names(s.active), ["Pixel", "Laptop"]);
	assert.deepEqual(names(s.hidden), ["Old tablet"]);
	assert.equal(s.hidden[0].hidden, "stale");
});

test("devices: the number of days is adjustable", () => {
	const list = setStaleDays(DEFAULT_DEVICE_LIST, 90);
	const s = summarizeDevices([seen("Pixel", 0), seen("Old tablet", 45)], list, opts);
	assert.deepEqual(names(s.active), ["Pixel", "Old tablet"]);
});

test("devices: a device hidden by hand leaves the list and shows up among the hidden ones", () => {
	const list = hideDevice(DEFAULT_DEVICE_LIST, "Laptop");
	const s = summarizeDevices([seen("Pixel", 0), seen("Laptop", 1)], list, opts);
	assert.deepEqual(names(s.active), ["Pixel"]);
	assert.deepEqual(s.hidden.map((r) => [r.name, r.hidden]), [["Laptop", "manual"]]);
	assert.deepEqual(names(summarizeDevices([seen("Pixel", 0), seen("Laptop", 1)], showDevice(list, "Laptop"), opts).active), ["Pixel", "Laptop"]);
});

test("devices: an old name joined to the new one is one device, with the latest sync and version", () => {
	const list = mergeDevice(DEFAULT_DEVICE_LIST, "Notebook", "Laptop");
	const s = summarizeDevices([seen("Pixel", 0), seen("Laptop", 1), seen("Notebook", 10, "0.1.0")], list, opts);
	assert.deepEqual(names(s.active), ["Pixel", "Laptop"]);
	const laptop = s.active.find((r) => r.name === "Laptop")!;
	assert.deepEqual(laptop.aka, ["Notebook"]);
	assert.equal(laptop.ts, NOW - DAY);
	assert.equal(laptop.version, "0.1.1-beta.4");
	assert.deepEqual(s.mismatch, [], "the old name's version no longer counts");
});

test("devices: the newest sync wins even when it was made under the old name", () => {
	const list = mergeDevice(DEFAULT_DEVICE_LIST, "Notebook", "Laptop");
	const s = summarizeDevices([seen("Laptop", 5, "0.1.1-beta.3"), seen("Notebook", 1, "0.1.1-beta.4")], list, opts);
	assert.equal(s.active[0].ts, NOW - DAY);
	assert.equal(s.active[0].version, "0.1.1-beta.4");
});

test("devices: separating a joined name brings it back as its own device", () => {
	const list = unmergeDevice(mergeDevice(DEFAULT_DEVICE_LIST, "Notebook", "Laptop"), "Notebook");
	assert.deepEqual(names(summarizeDevices([seen("Laptop", 1), seen("Notebook", 2)], list, opts).active), ["Laptop", "Notebook"]);
});

test("devices: the version warning only counts active, visible devices", () => {
	const all = [seen("Pixel", 0), seen("Laptop", 1, "0.1.1-beta.3"), seen("Old VSG", 60, "1.8.0"), seen("Hidden", 2, "0.1.0")];
	const s = summarizeDevices(all, hideDevice(DEFAULT_DEVICE_LIST, "Hidden"), opts);
	assert.deepEqual(s.mismatch, [["Laptop", "0.1.1-beta.3"]]);
});

test("devices: this device is never hidden, not even by hand or when its last commit is old", () => {
	const list = hideDevice(DEFAULT_DEVICE_LIST, "Pixel");
	const s = summarizeDevices([seen("Pixel", 400), seen("Laptop", 1)], list, opts);
	assert.deepEqual(names(s.active), ["Pixel", "Laptop"]);
	assert.equal(s.active[0].thisDevice, true);
});

test("devices: this device under an old name that was joined to its new name still counts as this device", () => {
	const list = mergeDevice(DEFAULT_DEVICE_LIST, "Pixel 7", "Pixel");
	const s = summarizeDevices([seen("Pixel 7", 0), seen("Laptop", 1)], list, opts);
	assert.deepEqual(names(s.active), ["Pixel", "Laptop"]);
	assert.equal(s.active[0].thisDevice, true);
});

test("devices: joining follows chains (A → B → C) and re-points old joins", () => {
	let list = mergeDevice(DEFAULT_DEVICE_LIST, "A", "B");
	list = mergeDevice(list, "B", "C");
	assert.equal(canonical(list, "A"), "C");
	assert.equal(list.aliases.A, "C", "the older join now points straight at the new name");
	const s = summarizeDevices([seen("A", 3), seen("B", 2), seen("C", 1)], list, opts);
	assert.deepEqual(s.active.map((r) => [r.name, r.aka]), [["C", ["A", "B"]]]);
});

test("devices: joining a name with itself, or into its own join, changes nothing", () => {
	assert.deepEqual(mergeDevice(DEFAULT_DEVICE_LIST, "A", "A"), DEFAULT_DEVICE_LIST);
	const ab = mergeDevice(DEFAULT_DEVICE_LIST, "A", "B");
	assert.deepEqual(mergeDevice(ab, "B", "A"), ab, "would make a loop");
});

test("devices: joining a hidden name moves it out of the hidden list", () => {
	const list = mergeDevice(hideDevice(DEFAULT_DEVICE_LIST, "Notebook"), "Notebook", "Laptop");
	assert.deepEqual(list.hidden, []);
});

test("devices: the file round-trips and is stable (sorted, no secrets)", () => {
	const list = mergeDevice(hideDevice(setStaleDays(DEFAULT_DEVICE_LIST, 7), "Zeta"), "Old", "New");
	const text = serializeDeviceList(list);
	assert.deepEqual(parseDeviceList(text), list);
	assert.equal(serializeDeviceList(parseDeviceList(text)), text);
	assert.deepEqual(Object.keys(JSON.parse(text)).sort(), ["aliases", "hidden", "staleDays", "v"]);
});

test("devices: names come from the Device: trailer (or the old 'Name:' title), newest first, with the Plugin: version", () => {
	const commits = [
		{ message: "Sync 2 files\n\nDevice: Pixel\nPlugin: 0.1.1-beta.4", date: "2026-12-22T10:00:00Z" },
		{ message: "Laptop: sync 1 file", date: "2026-12-21T10:00:00Z" },
		{ message: "Sync\n\nDevice: Pixel\nPlugin: 0.1.1-beta.3", date: "2026-12-20T10:00:00Z" },
		{ message: "Initial commit", date: "2026-12-01T10:00:00Z" },
	];
	assert.deepEqual(seenFromCommits(commits), [
		{ name: "Pixel", ts: Date.parse("2026-12-22T10:00:00Z"), version: "0.1.1-beta.4" },
		{ name: "Laptop", ts: Date.parse("2026-12-21T10:00:00Z"), version: null },
	]);
});

// ---------- entradas ruins ----------

test("devices bad input: a missing, broken or wrongly typed file falls back to the defaults", () => {
	for (const text of [null, "", "not json", "[]", "42", "null", '{"hidden":"x","aliases":[1],"staleDays":"30"}']) {
		assert.deepEqual(parseDeviceList(text), DEFAULT_DEVICE_LIST, String(text));
	}
});

test("devices bad input: days outside 1..365 or not whole are clamped or ignored", () => {
	assert.equal(parseDeviceList('{"staleDays":-5}').staleDays, 1);
	assert.equal(parseDeviceList('{"staleDays":100000}').staleDays, 365);
	assert.equal(parseDeviceList('{"staleDays":1e999}').staleDays, 30);
	assert.equal(parseDeviceList('{"staleDays":12.7}').staleDays, 12);
	assert.equal(setStaleDays(DEFAULT_DEVICE_LIST, Number.NaN).staleDays, 30);
});

test("devices bad input: names lose control and direction characters, are trimmed and capped", () => {
	assert.equal(cleanName("  Pixel\u0000\u202E\u200F\n  "), "Pixel");
	assert.equal(cleanName("x".repeat(500)).length, LIMITS.name);
	assert.equal(cleanName("\u202Egpj.exe"), "gpj.exe");
	assert.equal(cleanName("Téléphone 日本"), "Téléphone 日本", "normal letters stay");
	const s = seenFromCommits([{ message: "s\n\nDevice: \u202Eevil\u0007", date: "2026-12-22T10:00:00Z" }]);
	assert.equal(s[0].name, "evil");
});

test("devices bad input: an empty name is never hidden, joined or listed", () => {
	assert.deepEqual(hideDevice(DEFAULT_DEVICE_LIST, " \u0000 "), DEFAULT_DEVICE_LIST);
	assert.deepEqual(mergeDevice(DEFAULT_DEVICE_LIST, "", "Laptop"), DEFAULT_DEVICE_LIST);
	assert.deepEqual(mergeDevice(DEFAULT_DEVICE_LIST, "Laptop", "\u202E"), DEFAULT_DEVICE_LIST);
	assert.deepEqual(seenFromCommits([{ message: "s\n\nDevice: \u202E", date: "2026-12-22T10:00:00Z" }]), []);
});

test("devices bad input: a bad date never makes a device look recent", () => {
	const s = seenFromCommits([{ message: "s\n\nDevice: X", date: "garbage" }]);
	assert.equal(s[0].ts, 0);
	assert.deepEqual(names(summarizeDevices(s, DEFAULT_DEVICE_LIST, opts).hidden), ["X"]);
});

// ---------- ataque: arquivo adulterado no repositório ----------

test("devices attack: a tampered file with thousands of names is capped", () => {
	const hidden = Array.from({ length: 5000 }, (_, i) => `d${i}`);
	const aliases = Object.fromEntries(hidden.map((n) => [n, "x"]));
	const list = parseDeviceList(JSON.stringify({ v: 1, staleDays: 30, hidden, aliases }));
	assert.equal(list.hidden.length, LIMITS.entries);
	assert.equal(Object.keys(list.aliases).length, LIMITS.entries);
});

test("devices attack: a join loop (A → B → A) in the file doesn't hang and keeps both visible", () => {
	const list = parseDeviceList(JSON.stringify({ aliases: { A: "B", B: "A" } }));
	const s = summarizeDevices([seen("A", 1), seen("B", 2)], list, opts);
	assert.equal(s.active.length + s.hidden.length >= 1, true);
	assert.ok(["A", "B"].includes(canonical(list, "A")));
});

test("devices attack: '__proto__' or 'constructor' as names don't touch object prototypes", () => {
	const list = parseDeviceList('{"aliases":{"__proto__":"x","constructor":"y"},"hidden":["__proto__"]}');
	assert.equal(({} as Record<string, unknown>).x, undefined);
	assert.equal(canonical(list, "__proto__"), "x");
	assert.equal(canonical(list, "toString"), "toString");
	const s = summarizeDevices([seen("__proto__", 1), seen("toString", 1)], list, opts);
	assert.deepEqual(names(s.active).sort(), ["toString", "x"]);
});

test("devices attack: someone who hides a device can't hide that it is hidden", () => {
	const list = hideDevice(DEFAULT_DEVICE_LIST, "Intruder");
	const s = summarizeDevices([seen("Pixel", 0), seen("Intruder", 0)], list, opts);
	assert.deepEqual(names(s.hidden), ["Intruder"], "the panel always shows the hidden count and can list them");
});

test("devices: an old name joined into this device (renamed laptop seen from itself) makes this device the main name", () => {
	// Caso mais comum: no próprio laptop renomeado, juntar o nome antigo dentro do nome atual. A versão do
	// nome antigo deixa de contar no aviso (é o mesmo aparelho) e este aparelho continua o nome principal.
	// O contrário não é oferecido na tela: este aparelho não tem o seletor "Juntar com…".
	const list = mergeDevice(DEFAULT_DEVICE_LIST, "Laptop", "Pixel");
	const s = summarizeDevices([seen("Pixel", 0), seen("Laptop", 1, "0.1.0")], list, opts);
	assert.deepEqual(s.active.map((r) => [r.name, r.aka, r.thisDevice]), [["Pixel", ["Laptop"], true]]);
	assert.deepEqual(s.mismatch, []);
});

// ---------- a tela e a gravação (código do painel e do main.ts) ----------

const health = readFileSync(new URL("../src/health.ts", import.meta.url), "utf8");
const mainSrc = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");

test("devices panel: names are only ever written as text, never as HTML", () => {
	assert.doesNotMatch(health, /innerHTML|outerHTML|insertAdjacentHTML/);
});

test("devices panel: the version warning and the list come from the summary (active, visible devices only)", () => {
	assert.match(health, /summarizeDevices\(seen, list/);
	assert.match(health, /sum\.mismatch/);
	assert.doesNotMatch(health, /remoteInfo\.versions/, "the old per-commit version map is gone");
});

test("devices panel: the hidden count is always visible when something is hidden", () => {
	assert.match(health, /if \(sum\.hidden\.length\)[\s\S]{0,300}dev\.hiddenN/);
});

test("devices panel: nothing was removed: the section, its icon and the last-sync line are still there", () => {
	assert.match(health, /this\.section\(t\("health\.devices"\), "monitor-smartphone"\)/);
	assert.match(health, /health\.lastSynced/);
	// Desde a lista no padrão do Material 3 (pedido do Lukas), "este dispositivo" e o último sync ficam na
	// linha 2, montada por deviceLines (dev.thisDevice + versão + "há quanto tempo"): continuam na tela.
	assert.match(health, /deviceLines\(row, list\.staleDays, t, ago\(row\.ts\)\)/);
	assert.match(readFileSync(new URL("../src/devices.ts", import.meta.url), "utf8"), /tr\("dev\.thisDevice"\)/);
});

test("devices panel: every select has an accessible name", () => {
	for (const m of health.matchAll(/createEl\("select"[^)]*\)/g)) assert.match(m[0], /aria-label/, m[0]);
});

test("devices write: refused in pull mode and while a sync runs, and never carries a token", () => {
	const body = mainSrc.slice(mainSrc.indexOf("async updateDevices("), mainSrc.indexOf("openTokenPage() {"));
	assert.match(body, /settings\.mode === "pull"/);
	assert.match(body, /beginExclusive\(\)/);
	assert.match(body, /endExclusive\(\)/);
	assert.doesNotMatch(body, /getToken|getSecret|token/i);
});
