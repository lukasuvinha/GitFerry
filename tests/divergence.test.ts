// "Resolver divergência": um botão no lugar de "Igualar este dispositivo ao repositório" e "Igualar o
// repositório a este dispositivo" (pedido do Lukas na beta.12, 2026-12-25). Primeiro mostra o que difere,
// sem mudar nada; depois a pessoa escolhe o lado que vence, e a ação antiga (com a confirmação dela) roda.
import { test } from "node:test";
import assert from "node:assert/strict";
import { FakeGitHub, device } from "./support/fakes.ts";
import { actionFor, compareSides, sideOptions } from "../src/divergence.ts";

async function diverged() {
	const gh = new FakeGitHub();
	const a = device("A", gh);
	const b = device("B", gh);
	a.fs.put("same.md", "same\n");
	a.fs.put("edit.md", "old\n");
	a.fs.put("repo-only.md", "from A\n");
	await a.sync();
	await b.sync();
	// B diverge sem sincronizar: muda um, apaga outro, cria um novo.
	b.fs.put("edit.md", "B's version\n");
	b.fs.files.delete("repo-only.md");
	b.fs.put("here-only.md", "only on B\n");
	return { gh, a, b };
}

// ---------- caminho feliz ----------

test("divergence: lists what is only here, only in the repository and different on both", async () => {
	const { b } = await diverged();
	const d = await compareSides(b.engine);
	assert.ok(d);
	assert.deepEqual(d.onlyHere, ["here-only.md"]);
	assert.deepEqual(d.onlyRepo, ["repo-only.md"]);
	assert.deepEqual(d.different, ["edit.md"]);
});

test("divergence: when both sides already match, there is nothing to resolve", async () => {
	const gh = new FakeGitHub();
	const a = device("A", gh);
	a.fs.put("x.md", "x\n");
	await a.sync();
	assert.equal(await compareSides(a.engine), null);
});

test("divergence: each side maps to the old action (repository wins = reset, this device wins = overwrite)", () => {
	assert.equal(actionFor("repo"), "reset");
	assert.equal(actionFor("device"), "overwrite");
});

test("divergence: in sync and push modes both sides can win", () => {
	assert.deepEqual(sideOptions("sync"), { repo: true, device: true });
	assert.deepEqual(sideOptions("push"), { repo: true, device: true });
});

// ---------- entradas ruins ----------

test("divergence bad input: an unknown choice runs nothing", () => {
	for (const c of ["", "both", "REPO", "__proto__", "constructor", "x".repeat(100_000)]) assert.equal(actionFor(c), null, c);
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	assert.equal(actionFor(undefined as any), null);
});

test("divergence bad input: an unknown mode never offers to overwrite the repository", () => {
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	assert.deepEqual(sideOptions("weird" as any), { repo: true, device: false });
});

// ---------- ataque / regra de negócio ----------

test("divergence rule: comparing changes nothing, on this device or in the repository", async () => {
	const { gh, b } = await diverged();
	const files = new Map(b.fs.files);
	const head = gh.refs.get("main");
	const state = JSON.stringify(b.host.state);
	await compareSides(b.engine);
	assert.deepEqual([...b.fs.files.keys()].sort(), [...files.keys()].sort());
	for (const [p, v] of files) assert.deepEqual(b.fs.files.get(p), v, p);
	assert.equal(gh.refs.get("main"), head, "comparing must not commit");
	assert.equal(JSON.stringify(b.host.state), state, "comparing must not touch the sync state");
});

test("divergence rule: comparing twice gives the same answer (no hidden step taken the first time)", async () => {
	const { b } = await diverged();
	assert.deepEqual(await compareSides(b.engine), await compareSides(b.engine));
});

test("divergence rule: cancelling the repository-wins confirmation deletes nothing", async () => {
	const { b } = await diverged();
	await compareSides(b.engine);
	await assert.rejects(b.engine.resetToRemote(async () => false));
	assert.equal(b.fs.text("here-only.md"), "only on B\n");
	assert.equal(b.fs.text("edit.md"), "B's version\n");
	assert.ok(!b.fs.files.has("repo-only.md"));
});

test("divergence rule: cancelling the this-device-wins confirmation commits nothing", async () => {
	const { gh, b } = await diverged();
	const head = gh.refs.get("main");
	await compareSides(b.engine);
	await assert.rejects(b.engine.overwriteRemote(async () => false));
	assert.equal(gh.refs.get("main"), head);
	assert.ok(gh.headFiles().has("repo-only.md"));
});

test("divergence rule: pull-only devices can never make the repository match them", () => {
	assert.deepEqual(sideOptions("pull"), { repo: true, device: false });
});
