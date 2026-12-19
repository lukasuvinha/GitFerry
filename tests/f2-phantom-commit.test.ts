// "Commit fantasma" (021 §2.1): pré-requisito do tempo limite nas requisições (018, proposta 1).
// Cenário: o GitHub aplica o último passo do envio (mover o branch para o commit novo), mas a resposta
// não chega ao aparelho (rede caiu, ou, no futuro, o tempo limite cortou a espera). O aparelho acha que
// o envio falhou e o estado local continua no commit anterior. Isso já pode acontecer hoje, sem timeout;
// o timeout só o torna mais frequente. O próximo sync precisa reconhecer que o remoto já tem exatamente
// o que ele enviou: sem cópia de conflito, sem perder edição, sem reenviar o mesmo conteúdo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { FakeGitHub, device } from "./support/fakes.ts";

/** Faz o próximo updateRef ser aplicado no servidor e depois "perder a resposta". */
function loseNextRefAnswer(repo: FakeGitHub) {
	const orig = repo.updateRef.bind(repo);
	let armed = true;
	(repo as any).updateRef = async (b: string, sha: string) => {
		const ok = await orig(b, sha);
		if (armed) {
			armed = false;
			throw new Error("The request timed out (simulated: the branch moved, the answer was lost)");
		}
		return ok;
	};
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

// ---------- regra: outro aparelho e edição depois do fantasma ----------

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

// TODO (bug que já existe hoje, achado por este teste; relatório 022 §5): a edição feita depois vira
// cópia de conflito e a nota principal volta à versão enviada antes. Nada se perde (a cópia guarda a
// edição), mas confunde. O conserto proposto (gravar o commit pendente no estado ANTES de mover o branch
// e reconhecê-lo no sync seguinte) mexe no motor e espera aprovação do Lukas junto com o timeout.
// Marcado como "todo": roda em toda suíte e aparece no resultado, sem derrubá-la.
test("phantom commit: an edit made after the lost answer is uploaded without a conflict copy", { todo: "known bug, fix awaiting approval (022 §5)" }, async () => {
	// O caso delicado: para o aparelho, "nova.md" ainda não existe na base; no remoto ela existe com a
	// versão que o próprio aparelho enviou. A edição feita depois não pode virar conflito "adicionado
	// nos dois lados".
	const { repo, phone } = await phantom();
	phone.fs.put("nova.md", "nova\nmais uma linha\n");
	await phone.sync();
	assert.deepEqual(copies(phone.fs.files.keys()), []);
	assert.equal(repo.headFiles().get("nova.md"), "nova\nmais uma linha\n");
	assert.equal(phone.fs.text("nova.md"), "nova\nmais uma linha\n");
});
