// "Commit fantasma" (issue #2; relatórios 021 §2.1, 022 §5, 023, 024, 028).
// Cenário: o GitHub aplica o último passo do envio (mover o branch para o commit novo), mas a resposta
// não chega ao aparelho (rede caiu, app fechado, ou, no futuro, o tempo limite cortou a espera). O
// aparelho acha que o envio falhou e o estado local continua no commit anterior. O próximo sync precisa
// reconhecer que o remoto já tem exatamente o que ele enviou: sem cópia de conflito, sem perder edição,
// sem reenviar o mesmo conteúdo.
// O conserto: antes de mover o branch, o motor grava no estado o commit que vai publicar ("pending",
// com a base que valeria se tudo desse certo). No sync seguinte, se o branch está nesse commit (ou num
// commit que o contém), essa base é adotada; se não está, o registro é descartado.
import { test } from "node:test";
import assert from "node:assert/strict";
import { FakeGitHub, device } from "./support/fakes.ts";
import { SyncEngine } from "../src/sync.ts";

/** Faz o próximo updateRef ser aplicado no servidor e depois "perder a resposta". */
function loseNextRefAnswer(repo: FakeGitHub, why = "The request timed out (simulated: the branch moved, the answer was lost)") {
	const orig = repo.updateRef.bind(repo);
	let armed = true;
	(repo as any).updateRef = async (b: string, sha: string) => {
		const ok = await orig(b, sha);
		if (armed) {
			armed = false;
			throw new Error(why);
		}
		return ok;
	};
}

/** Faz o próximo updateRef falhar ANTES de chegar ao servidor (o branch não se move). */
function failNextRefBeforeServer(repo: FakeGitHub) {
	const orig = repo.updateRef.bind(repo);
	let armed = true;
	(repo as any).updateRef = async (b: string, sha: string) => {
		if (armed) {
			armed = false;
			throw new Error("network down (simulated: the request never reached GitHub)");
		}
		return orig(b, sha);
	};
}

/** Guarda o que o aparelho gravou em disco a cada saveState (para simular o app reaberto). */
function persist(phone: ReturnType<typeof device>) {
	const saved = { json: JSON.stringify(phone.host.state) };
	phone.host.saveState = async () => {
		saved.json = JSON.stringify(phone.host.state);
	};
	return saved;
}

/** O app foi encerrado e reaberto: estado relido do disco, motor novo, mesmo cofre. */
function reopen(phone: ReturnType<typeof device>, json: string) {
	phone.host.state = JSON.parse(json);
	const engine = new SyncEngine(phone.host);
	return { ...phone, engine, sync: (mode: "sync" | "push" | "pull" = "sync") => engine.run(mode) };
}

const copies = (files: Iterable<string>) => [...files].filter((p) => p.includes("(conflict "));

async function phantom() {
	const repo = new FakeGitHub();
	const phone = device("Phone", repo);
	phone.fs.put("nota.md", "linha 1\n");
	await phone.sync();
	phone.fs.put("nota.md", "linha 1\nlinha 2\n");
	phone.fs.put("nova.md", "nova\n");
	loseNextRefAnswer(repo);
	await assert.rejects(phone.sync(), /timed out/);
	// O servidor tem o commit; o aparelho não sabe.
	assert.equal(repo.headFiles().get("nova.md"), "nova\n");
	return { repo, phone };
}

// ---------- caminho feliz ----------

test("phantom commit: the next sync finds the remote already equal and makes no copy and no new commit", async () => {
	const { repo, phone } = await phantom();
	const commits = repo.commits.size;
	const r = await phone.sync();
	assert.deepEqual(copies(phone.fs.files.keys()), []);
	assert.equal(phone.fs.text("nota.md"), "linha 1\nlinha 2\n");
	assert.equal(phone.fs.text("nova.md"), "nova\n");
	assert.equal(repo.commits.size, commits, "the same content is not committed again");
	assert.deepEqual(r.uploaded, []);
	assert.equal((await phone.sync()).upToDate, true);
});

test("phantom commit: an edit made after the lost answer is uploaded without a conflict copy", async () => {
	// O caso que era bug (antes marcado como todo): para o aparelho, "nova.md" ainda não existia na base;
	// no remoto ela existe com a versão que o próprio aparelho enviou. A edição feita depois não pode
	// virar conflito "adicionado nos dois lados".
	const { repo, phone } = await phantom();
	phone.fs.put("nova.md", "nova\nmais uma linha\n");
	const r = await phone.sync();
	assert.deepEqual(copies(phone.fs.files.keys()), []);
	assert.deepEqual(r.conflictCopies, []);
	assert.deepEqual(r.uploaded, ["nova.md"]);
	assert.equal(repo.headFiles().get("nova.md"), "nova\nmais uma linha\n");
	assert.equal(phone.fs.text("nova.md"), "nova\nmais uma linha\n");
});

test("phantom commit: an edit to a note that already existed is uploaded as a plain edit", async () => {
	const { repo, phone } = await phantom();
	phone.fs.put("nota.md", "linha 1\nlinha 2\nlinha 3\n");
	const r = await phone.sync();
	assert.deepEqual(copies(phone.fs.files.keys()), []);
	assert.deepEqual(r.merged, [], "no three-way merge needed: the base is the pushed version");
	assert.equal(repo.headFiles().get("nota.md"), "linha 1\nlinha 2\nlinha 3\n");
});

test("phantom commit: a deletion in the lost push stays deleted and is not brought back", async () => {
	const repo = new FakeGitHub();
	const phone = device("Phone", repo);
	phone.fs.put("velha.md", "velha\n");
	phone.fs.put("nota.md", "a\n");
	await phone.sync();
	phone.fs.files.delete("velha.md");
	phone.fs.put("nota.md", "a\nb\n");
	loseNextRefAnswer(repo);
	await assert.rejects(phone.sync(), /timed out/);
	phone.fs.put("nota.md", "a\nb\nc\n");
	await phone.sync();
	assert.equal(phone.fs.files.has("velha.md"), false);
	assert.equal(repo.headFiles().has("velha.md"), false);
	assert.equal(repo.headFiles().get("nota.md"), "a\nb\nc\n");
	assert.deepEqual(copies(phone.fs.files.keys()), []);
});

test("phantom commit: app killed between moving the branch and saving the state, then reopened", async () => {
	const repo = new FakeGitHub();
	const phone = device("Phone", repo);
	const saved = persist(phone);
	phone.fs.put("nota.md", "linha 1\n");
	await phone.sync();
	phone.fs.put("nova.md", "nova\n");
	// O branch se move e o "app morre" antes do saveState final: a exceção corta o sync ali mesmo.
	loseNextRefAnswer(repo, "app killed (simulated)");
	await assert.rejects(phone.sync(), /app killed/);
	assert.equal(repo.headFiles().get("nova.md"), "nova\n");
	// O que ficou em disco já tem o commit pendente, gravado ANTES de mover o branch.
	const onDisk = JSON.parse(saved.json);
	assert.equal(onDisk.pending?.commit, repo.refs.get("main"));
	const reopened = reopen(phone, saved.json);
	reopened.fs.put("nova.md", "nova\neditada depois de reabrir\n");
	await reopened.sync();
	assert.deepEqual(copies(reopened.fs.files.keys()), []);
	assert.equal(repo.headFiles().get("nova.md"), "nova\neditada depois de reabrir\n");
	assert.equal(reopened.host.state.pending, undefined);
});

test("phantom commit: the pending commit is saved before the branch moves and cleared after a good sync", async () => {
	const repo = new FakeGitHub();
	const phone = device("Phone", repo);
	const saved = persist(phone);
	phone.fs.put("nota.md", "x\n");
	const orig = repo.updateRef.bind(repo);
	const seen: string[] = [];
	(repo as any).updateRef = async (b: string, sha: string) => {
		seen.push(JSON.parse(saved.json).pending?.commit === sha ? "saved" : "missing");
		return orig(b, sha);
	};
	await phone.sync();
	phone.fs.put("nota.md", "x\ny\n");
	await phone.sync();
	assert.deepEqual(seen, ["saved", "saved"]);
	assert.equal(phone.host.state.pending, undefined);
	assert.equal(JSON.parse(saved.json).pending, undefined, "the final save no longer carries it");
});

// ---------- entradas ruins ----------

test("phantom commit: a corrupted pending record is ignored and never reaches a request", async () => {
	for (const bad of [
		"texto",
		42,
		null,
		[],
		{ commit: "../../../user", parent: "x", base: {} },
		{ commit: "c1?x=1", parent: "c0", base: {} },
		{ commit: "c999", parent: "c0", base: "not an object" },
		{ commit: "c999", parent: "c0", base: { "nota.md": 7 } },
		{ commit: "c999", parent: "c0", base: { "../fora.md": "c1" } },
		{ commit: "c".repeat(500), parent: "c0", base: {} },
		{ from: "../x", commit: "c999", parent: "c0", base: {} },
		{ from: 5, commit: "c999", parent: "c0", base: {} },
	]) {
		const repo = new FakeGitHub();
		const phone = device("Phone", repo);
		phone.fs.put("nota.md", "a\n");
		await phone.sync();
		const asked: string[] = [];
		const cmp = repo.compare.bind(repo);
		(repo as any).compare = async (b: string, h: string) => (asked.push(b, h), cmp(b, h));
		(phone.host.state as any).pending = bad;
		phone.fs.put("nota.md", "a\nb\n");
		await phone.sync();
		const label = JSON.stringify(bad).slice(0, 60);
		assert.equal(repo.headFiles().get("nota.md"), "a\nb\n", `sync still works with pending = ${label}`);
		assert.equal(phone.host.state.pending, undefined, label);
		assert.ok(!asked.some((s) => /[^A-Za-z0-9]/.test(s) || s.length > 64), `no unsafe sha is sent to GitHub (${label})`);
		assert.deepEqual(copies(phone.fs.files.keys()), []);
	}
});

test("phantom commit: a pending record written for another baseline (not the saved head) is discarded", async () => {
	const { repo, phone } = await phantom();
	// Estado adulterado: o registro diz que foi escrito com outra base salva.
	(phone.host.state as any).pending.from = "c0";
	phone.fs.put("nova.md", "nova\nmais\n");
	await phone.sync();
	// Sem adotar, cai no comportamento antigo (cópia de conflito), mas nada se perde e nada quebra.
	assert.equal(phone.host.state.pending, undefined);
	assert.ok(repo.headFiles().has("nova.md"));
});

test("phantom commit: a well-formed record naming a commit GitHub doesn't have is dropped", async () => {
	const repo = new FakeGitHub();
	const phone = device("Phone", repo);
	phone.fs.put("nota.md", "a\n");
	await phone.sync();
	const laptop = device("Laptop", repo);
	await laptop.sync();
	laptop.fs.put("outra.md", "x\n");
	await laptop.sync();
	// Forma válida, base certa, mas o commit não existe (lixo apagado pelo GitHub, ou registro inventado).
	(phone.host.state as any).pending = { from: phone.host.state.head, parent: phone.host.state.head, commit: "c999", base: { "nota.md": "c1" } };
	phone.fs.put("nota.md", "a\nb\n");
	await phone.sync();
	assert.equal(phone.host.state.pending, undefined);
	assert.equal(repo.headFiles().get("nota.md"), "a\nb\n");
	assert.equal(phone.fs.text("outra.md"), "x\n");
	assert.deepEqual(copies(phone.fs.files.keys()), []);
});

test("phantom commit: when the branch really did not move, the record is dropped and the content is pushed again", async () => {
	const repo = new FakeGitHub();
	const phone = device("Phone", repo);
	phone.fs.put("nota.md", "a\n");
	await phone.sync();
	const before = repo.refs.get("main");
	phone.fs.put("nova.md", "nova\n");
	failNextRefBeforeServer(repo);
	await assert.rejects(phone.sync(), /network down/);
	assert.equal(repo.refs.get("main"), before, "the branch did not move");
	assert.ok(phone.host.state.pending, "the record stays until the next sync can check it");
	phone.fs.put("nova.md", "nova\neditada\n");
	await phone.sync();
	assert.equal(phone.host.state.pending, undefined);
	assert.equal(repo.headFiles().get("nova.md"), "nova\neditada\n");
	assert.deepEqual(copies(phone.fs.files.keys()), []);
});

test("phantom commit: if GitHub can't be asked about the record, it is kept for the next sync", async () => {
	const { repo, phone } = await phantom();
	// Outro aparelho avança o branch: o sync terá de perguntar ao GitHub (compare) se contém o pendente.
	const laptop = device("Laptop", repo);
	await laptop.sync();
	laptop.fs.put("outra.md", "do laptop\n");
	await laptop.sync();
	const cmp = repo.compare.bind(repo);
	let fail = true;
	(repo as any).compare = async (b: string, h: string) => {
		if (fail) {
			fail = false;
			throw new Error("network down during compare");
		}
		return cmp(b, h);
	};
	await assert.rejects(phone.sync(), /network down/);
	assert.ok(phone.host.state.pending, "a failure to check is not a reason to forget it");
	phone.fs.put("nova.md", "nova\nmais\n");
	await phone.sync();
	assert.deepEqual(copies(phone.fs.files.keys()), []);
	assert.equal(repo.headFiles().get("nova.md"), "nova\nmais\n");
	assert.equal(phone.fs.text("outra.md"), "do laptop\n");
});

test("phantom commit: if the record can't be saved, the branch is not moved", async () => {
	const repo = new FakeGitHub();
	const phone = device("Phone", repo);
	phone.fs.put("nota.md", "a\n");
	await phone.sync();
	const before = repo.refs.get("main");
	phone.host.saveState = async () => {
		throw new Error("disk full (simulated)");
	};
	phone.fs.put("nota.md", "a\nb\n");
	await assert.rejects(phone.sync(), /disk full/);
	assert.equal(repo.refs.get("main"), before, "no phantom is possible: nothing was published");
});

// ---------- regra de negócio / ataque ----------

test("phantom commit: another device that synced in between gets the content, and the phone merges cleanly", async () => {
	const { repo, phone } = await phantom();
	const laptop = device("Laptop", repo);
	await laptop.sync();
	assert.equal(laptop.fs.text("nova.md"), "nova\n");
	laptop.fs.put("outra.md", "do laptop\n");
	await laptop.sync();
	await phone.sync();
	assert.deepEqual(copies(phone.fs.files.keys()), []);
	assert.equal(phone.fs.text("outra.md"), "do laptop\n");
	assert.equal(phone.fs.text("nova.md"), "nova\n");
});

test("phantom commit: another device built on top of the lost commit, and the phone edited meanwhile", async () => {
	const { repo, phone } = await phantom();
	const laptop = device("Laptop", repo);
	await laptop.sync();
	laptop.fs.put("outra.md", "do laptop\n");
	await laptop.sync();
	phone.fs.put("nova.md", "nova\ndo celular\n");
	await phone.sync();
	assert.deepEqual(copies(phone.fs.files.keys()), []);
	assert.equal(repo.headFiles().get("nova.md"), "nova\ndo celular\n");
	assert.equal(repo.headFiles().get("outra.md"), "do laptop\n");
});

test("phantom commit: another device pushed first, so the phone's move is refused and retried cleanly", async () => {
	const repo = new FakeGitHub();
	const phone = device("Phone", repo);
	const laptop = device("Laptop", repo);
	phone.fs.put("nota.md", "a\n");
	await phone.sync();
	await laptop.sync();
	laptop.fs.put("outra.md", "do laptop\n");
	phone.fs.put("nova.md", "nova\n");
	// No meio do updateRef do celular, o laptop publica antes: o movimento do celular é recusado.
	repo.interject = async () => {
		await laptop.sync();
	};
	await phone.sync();
	assert.equal(phone.host.state.pending, undefined);
	assert.equal(repo.headFiles().get("nova.md"), "nova\n");
	assert.equal(repo.headFiles().get("outra.md"), "do laptop\n");
	assert.deepEqual(copies(phone.fs.files.keys()), []);
});

test("phantom commit: the branch was moved back (force-push) past the lost commit: nothing is adopted or deleted", async () => {
	const { repo, phone } = await phantom();
	const lost = repo.refs.get("main")!;
	const parent = repo.commits.get(lost)!.parents[0];
	repo.refs.set("main", parent); // desfaz o commit perdido no servidor
	phone.fs.put("nova.md", "nova\nmais\n");
	await phone.sync();
	assert.equal(phone.host.state.pending, undefined);
	// O conteúdo local volta para o repositório num commit novo; nada local foi apagado.
	assert.equal(phone.fs.text("nova.md"), "nova\nmais\n");
	assert.equal(repo.headFiles().get("nova.md"), "nova\nmais\n");
	assert.equal(phone.fs.text("nota.md"), "linha 1\nlinha 2\n");
});

test("phantom commit: two lost answers in a row, then an edit, still make no conflict copy", async () => {
	const { repo, phone } = await phantom();
	phone.fs.put("nova.md", "nova\nsegunda\n");
	loseNextRefAnswer(repo);
	await assert.rejects(phone.sync(), /timed out/);
	assert.equal(repo.headFiles().get("nova.md"), "nova\nsegunda\n");
	phone.fs.put("nova.md", "nova\nsegunda\nterceira\n");
	await phone.sync();
	assert.deepEqual(copies(phone.fs.files.keys()), []);
	assert.equal(repo.headFiles().get("nova.md"), "nova\nsegunda\nterceira\n");
});

test("phantom commit: a record left from another repository is never adopted", async () => {
	const { phone } = await phantom();
	assert.ok((phone.host.state as any).pending);
	// Outro repositório configurado: o estado inteiro (com o pendente) é zerado pela troca de repoKey.
	phone.host.settings.repo = "outro-cofre";
	const repo2 = new FakeGitHub();
	phone.host.gh = repo2 as any;
	await phone.sync();
	assert.equal(phone.host.state.pending, undefined);
	assert.deepEqual(copies(phone.fs.files.keys()), []);
	assert.equal(repo2.headFiles().get("nova.md"), "nova\n");
});

test("phantom commit: 'overwrite GitHub with this device' is protected the same way", async () => {
	const repo = new FakeGitHub();
	const phone = device("Phone", repo);
	phone.fs.put("nota.md", "a\n");
	await phone.sync();
	phone.fs.put("nova.md", "nova\n");
	loseNextRefAnswer(repo);
	await assert.rejects(phone.engine.overwriteRemote(async () => true), /timed out/);
	assert.equal(repo.headFiles().get("nova.md"), "nova\n");
	phone.fs.put("nova.md", "nova\nmais\n");
	await phone.sync();
	assert.deepEqual(copies(phone.fs.files.keys()), []);
	assert.equal(repo.headFiles().get("nova.md"), "nova\nmais\n");
});

// Achados na auditoria do próprio conserto (028): o envio perdido parte do head que o sync leu do
// GitHub, que pode ser mais novo que o último head salvo (outro aparelho publicou antes), ou ser o
// primeiro envio de um aparelho novo (nenhum head salvo ainda).
test("phantom commit: lost answer in a sync that first pulled another device's commit", async () => {
	const repo = new FakeGitHub();
	const phone = device("Phone", repo);
	const laptop = device("Laptop", repo);
	phone.fs.put("nota.md", "a\n");
	await phone.sync();
	await laptop.sync();
	laptop.fs.put("outra.md", "do laptop\n");
	await laptop.sync();
	// O celular está atrás: este sync baixa "outra.md" e envia "nova.md" em cima do commit do laptop.
	phone.fs.put("nova.md", "nova\n");
	loseNextRefAnswer(repo);
	await assert.rejects(phone.sync(), /timed out/);
	assert.equal(repo.headFiles().get("nova.md"), "nova\n");
	phone.fs.put("nova.md", "nova\nmais\n");
	await phone.sync();
	assert.deepEqual(copies(phone.fs.files.keys()), []);
	assert.equal(repo.headFiles().get("nova.md"), "nova\nmais\n");
	assert.equal(phone.fs.text("outra.md"), "do laptop\n");
});

test("phantom commit: lost answer on the very first sync of a new device", async () => {
	const repo = new FakeGitHub();
	const phone = device("Phone", repo);
	phone.fs.put("nova.md", "nova\n");
	loseNextRefAnswer(repo);
	await assert.rejects(phone.sync(), /timed out/);
	assert.equal(repo.headFiles().get("nova.md"), "nova\n");
	phone.fs.put("nova.md", "nova\nmais\n");
	await phone.sync();
	assert.deepEqual(copies(phone.fs.files.keys()), []);
	assert.equal(repo.headFiles().get("nova.md"), "nova\nmais\n");
});
