// Fase 2, T7 (P4): community-plugins.json vindo do repositório aplica desligamentos; ligamentos novos
// ficam retidos até confirmação neste aparelho, sem desligar o plugin nos outros aparelhos.
import { test } from "node:test";
import assert from "node:assert/strict";
import { incomingPluginList, pluginListView } from "../src/plugin-list.ts";
import type { HeldPlugins } from "../src/plugin-list.ts";
import { FakeGitHub, device } from "./support/fakes.ts";

const enc = (v: unknown) => new TextEncoder().encode(typeof v === "string" ? v : JSON.stringify(v, null, 2)).buffer;
const dec = (b: ArrayBuffer) => new TextDecoder().decode(b);
const list = (b: ArrayBuffer) => JSON.parse(dec(b)) as string[];
const EMPTY: HeldPlugins = { held: [], declined: [] };
const P = ".obsidian/community-plugins.json";

// ---------- unidade ----------

test("plugin list: removals apply, additions are held, GitFerry stays on", () => {
	const r = incomingPluginList(enc(["gitferry", "dataview", "shell-commands"]), enc(["gitferry", "dataview", "calendar"]), EMPTY, "gitferry");
	assert.deepEqual(list(r.write), ["gitferry", "dataview"], "calendar removed elsewhere: applied; shell-commands new: held");
	assert.deepEqual(r.state.held, ["shell-commands"]);
	assert.deepEqual(r.added, ["shell-commands"]);
	// What the sync sees afterwards is exactly what came from the repository: nothing to upload.
	assert.equal(dec(pluginListView(r.write, r.state, "gitferry")), dec(enc(["gitferry", "dataview", "shell-commands"])));
});

test("plugin list: a held plugin turned off elsewhere is forgotten; one turned on here is no longer held", () => {
	const s1 = incomingPluginList(enc(["gitferry", "x"]), enc(["gitferry"]), EMPTY, "gitferry").state;
	const s2 = incomingPluginList(enc(["gitferry"]), enc(["gitferry"]), s1, "gitferry").state;
	assert.deepEqual(s2.held, []);
	// The user enables x through Obsidian: the disk now has it, the view has it once.
	const view = list(pluginListView(enc(["gitferry", "x"]), s1, "gitferry"));
	assert.deepEqual(view, ["gitferry", "x"]);
});

test("plugin list: bad input is written unchanged and never throws", () => {
	for (const junk of ["not json", "{}", "null", JSON.stringify([1, {}, null])]) {
		const r = incomingPluginList(enc(junk), enc(["gitferry"]), EMPTY, "gitferry");
		assert.equal(r.added.length, 0, junk);
	}
	const r = incomingPluginList(enc(["gitferry", "a".repeat(500), "ok"]), null, EMPTY, "gitferry");
	assert.deepEqual(r.state.held, ["ok"], "absurd ids are dropped; no local list yet means everything new is held");
	assert.deepEqual(list(r.write), ["gitferry"]);
});

// ---------- integração / ataque ----------

test("attack (P4): a plugin turned on through the repository is not turned on here, and stays on for the other device", async () => {
	const gh = new FakeGitHub();
	const opts = { syncConfigDir: true };
	const a = device("A", gh, opts);
	const b = device("B", gh, opts);
	a.fs.put(P, JSON.stringify(["gitferry", "dataview"], null, 2));
	await a.sync();
	b.fs.put(P, JSON.stringify(["gitferry", "dataview"], null, 2));
	await b.sync();
	// A (or someone with write access) turns on shell-commands.
	a.fs.put(P, JSON.stringify(["gitferry", "dataview", "shell-commands"], null, 2));
	await a.sync();
	await b.sync();
	assert.deepEqual(JSON.parse(b.fs.text(P)!), ["gitferry", "dataview"], "not turned on on B");
	assert.deepEqual(b.host.heldPlugins?.().held, ["shell-commands"], "waiting for B's confirmation");
	await b.sync();
	assert.deepEqual(JSON.parse(gh.headFiles().get(P)!), ["gitferry", "dataview", "shell-commands"], "B never uploads the removal");
	await a.sync();
	assert.deepEqual(JSON.parse(a.fs.text(P)!), ["gitferry", "dataview", "shell-commands"], "still on for A");
});

test("rule (P4): turning a plugin off elsewhere applies here; a local change keeps the held plugin in the repository", async () => {
	const gh = new FakeGitHub();
	const opts = { syncConfigDir: true };
	const a = device("A", gh, opts);
	const b = device("B", gh, opts);
	a.fs.put(P, JSON.stringify(["gitferry", "dataview", "calendar"], null, 2));
	await a.sync();
	b.fs.put(P, JSON.stringify(["gitferry", "dataview", "calendar"], null, 2));
	await b.sync();
	a.fs.put(P, JSON.stringify(["gitferry", "dataview", "x"], null, 2));
	await a.sync();
	await b.sync();
	assert.deepEqual(JSON.parse(b.fs.text(P)!), ["gitferry", "dataview"], "calendar off (applied), x held");
	// B turns on templater locally while x is held: the upload keeps x for A.
	b.fs.put(P, JSON.stringify(["gitferry", "dataview", "templater"], null, 2));
	await b.sync();
	const remote = JSON.parse(gh.headFiles().get(P)!) as string[];
	assert.ok(remote.includes("x") && remote.includes("templater") && !remote.includes("calendar"), JSON.stringify(remote));
});

test("plugin list: accepting held plugins turns them on here and the sync then sees no change", async () => {
	const { acceptHeld } = await import("../src/plugin-list.ts");
	const r1 = incomingPluginList(enc(["gitferry", "dataview", "x"]), enc(["gitferry", "dataview"]), EMPTY, "gitferry");
	const r2 = acceptHeld(r1.write, r1.state, ["x"]);
	assert.deepEqual(list(r2.write), ["gitferry", "dataview", "x"]);
	assert.deepEqual(r2.state.held, []);
	assert.deepEqual(list(pluginListView(r2.write, r2.state, "gitferry")), ["gitferry", "dataview", "x"], "same set as the repository");
});
