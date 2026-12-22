// Issue #3 do original (045): uma nota criada e apagada antes do sync ficava em "Pendentes" (e com
// selo no explorador) até reiniciar o Obsidian. A revisão já dizia corretamente que não havia nada a
// fazer; o erro era a união com todos os caminhos que receberam algum evento (this.dirty).
// Regra: um caminho marcado por evento só conta se o arquivo ainda existe ou se estava na base do
// último sync (aí é uma exclusão pendente, que tem que continuar aparecendo).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pendingPaths } from "../src/pending.ts";
import { FakeGitHub, device } from "./support/fakes.ts";

const on = (xs: string[]) => (p: string) => xs.includes(p);

test("#3: created and deleted before syncing: not pending", () => {
	assert.deepEqual([...pendingPaths([], ["tmp.md"], on([]), on([]))], []);
});
test("#3: synced and then deleted: still pending (a pending deletion)", () => {
	assert.deepEqual([...pendingPaths([], ["old.md"], on([]), on(["old.md"]))], ["old.md"]);
});
test("#3: renamed before syncing: only the new name", () => {
	assert.deepEqual([...pendingPaths([], ["draft.md", "final.md"], on(["final.md"]), on([]))], ["final.md"]);
});
test("#3: created, deleted and created again: pending", () => {
	assert.deepEqual([...pendingPaths([], ["again.md"], on(["again.md"]), on([]))], ["again.md"]);
});
test("#3: what the engine reports is always kept (it already checks disk and base)", () => {
	assert.deepEqual([...pendingPaths(["gone-from-base.md", "edited.md"], [], on(["edited.md"]), on(["gone-from-base.md"]))].sort(), ["edited.md", "gone-from-base.md"]);
});
test("#3: no duplicates when the engine and the events name the same file", () => {
	assert.deepEqual([...pendingPaths(["a.md"], ["a.md"], on(["a.md"]), on([]))], ["a.md"]);
});
test("#3 bad input: odd paths in the event list don't break it", () => {
	const weird = ["", "../x.md", "a\u0000b.md", "x".repeat(5000)];
	assert.deepEqual([...pendingPaths([], weird, on([]), on([]))], []);
});
test("#3 integration: with the real engine, a never-synced deleted note leaves Pending, a synced deleted one stays", async () => {
	const gh = new FakeGitHub();
	const a = device("A", gh);
	a.fs.put("kept.md", "k\n");
	await a.sync();
	a.fs.put("tmp.md", "x\n");
	a.fs.files.delete("tmp.md");
	a.fs.files.delete("kept.md");
	const state = a.host.state;
	const got = pendingPaths(a.engine.quickLocalPending(), ["tmp.md", "kept.md"], (p) => a.fs.files.has(p), (p) => p in state.base);
	assert.deepEqual([...got], ["kept.md"]);
});
test("#3 guard: main.ts builds Pending through pendingPaths", () => {
	const src = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
	assert.match(src, /pendingPaths\(this\.engine\.quickLocalPending\(\), this\.dirty\.keys\(\)/);
	assert.doesNotMatch(src, /for \(const p of this\.dirty\.keys\(\)\) pending\.add\(p\);/);
});
