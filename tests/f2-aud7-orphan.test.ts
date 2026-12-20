// AUD-7 (relatório 030 §7, corrigido no 031): o PATCH órfão que chega atrasado.
// Depois de um corte por tempo, o PATCH que move o branch continua na rede (o requestUrl não cancela).
// Se o sync seguinte confere o branch antes de o órfão chegar, ele vê o branch ainda no commit antigo e,
// antes desta correção, descartava o registro pendente. Quando o órfão chegava logo depois, o commit
// "perdido" aparecia como se fosse de outro aparelho, e uma edição feita nesse meio virava cópia de
// conflito: o mesmo sintoma da issue #2.
// A correção: um registro que não chegou, com o branch ainda no ponto de partida, vira "órfão possível"
// (state.orphans, no máximo 3). Se mais tarde o branch estiver nele (ou num commit que o contém), a base
// dele é adotada como no 028. Os órfãos valem só enquanto o aparelho continua na mesma base (from).
import { test } from "node:test";
import assert from "node:assert/strict";
import { FakeGitHub, device } from "./support/fakes.ts";
import { RemoteError } from "../src/errors.ts";

const cutErr = () => new RemoteError("GitHub did not respond within 45 s", 0, { host: "GitHub", code: "noResponse", params: { host: "GitHub", sec: 45 } });
const copies = (files: Iterable<string>) => [...files].filter((p) => p.includes("(conflict "));

/** O próximo PATCH é cortado e fica "na rede": devolve uma função que o faz chegar ao GitHub. */
function cutAndHold(repo: FakeGitHub) {
	const orig = repo.updateRef.bind(repo);
	let held: (() => Promise<boolean>) | null = null;
	let armed = true;
	(repo as any).updateRef = async (b: string, sha: string) => {
		if (armed) {
			armed = false;
			held = () => orig(b, sha);
			throw cutErr();
		}
		return orig(b, sha);
	};
	return () => held!();
}

async function setup() {
	const repo = new FakeGitHub();
	const phone = device("Phone", repo);
	phone.fs.put("n.md", "v0\n");
	await phone.sync();
	phone.fs.put("n.md", "v1\n");
	const arrive = cutAndHold(repo);
	await assert.rejects(phone.sync(), /did not respond/);
	return { repo, phone, arrive };
}

// ---------- ataque: o órfão chega atrasado ----------

test("AUD-7: the orphan PATCH lands during the next sync (after the check, before the new PATCH): no conflict copy", async () => {
	const { repo, phone, arrive } = await setup();
	phone.fs.put("n.md", "v2\n");
	repo.interject = async () => void (await arrive());
	await phone.sync();
	assert.deepEqual(copies(phone.fs.files.keys()), []);
	assert.equal(phone.fs.text("n.md"), "v2\n");
	assert.equal(repo.headFiles().get("n.md"), "v2\n");
});

test("AUD-7 regression: the orphan arrives too late (after the resend): GitHub refuses it and a later edit syncs", async () => {
	const { repo, phone, arrive } = await setup();
	await phone.sync(); // o branch ainda está no commit antigo: o envio de v1 é refeito
	// O órfão chega depois do reenvio e é recusado pelo GitHub (não é fast-forward).
	assert.equal(await arrive(), false, "GitHub refuses the late orphan: the branch moved on");
	phone.fs.put("n.md", "v2\n");
	await phone.sync();
	assert.deepEqual(copies(phone.fs.files.keys()), []);
	assert.equal(repo.headFiles().get("n.md"), "v2\n");
});

test("AUD-7 regression: the orphan lands during the next sync with no new edit: equal content, no copy, a later edit syncs", async () => {
	const repo = new FakeGitHub();
	const phone = device("Phone", repo);
	phone.fs.put("n.md", "v0\n");
	await phone.sync();
	phone.fs.put("n.md", "v1\n");
	const arrive = cutAndHold(repo);
	await assert.rejects(phone.sync(), /did not respond/);
	// O sync seguinte começa, confere (branch no commit antigo) e o órfão chega antes do PATCH novo.
	repo.interject = async () => void (await arrive());
	await phone.sync();
	// Depois disso, uma edição sobe normal.
	phone.fs.put("n.md", "v2\n");
	await phone.sync();
	assert.deepEqual(copies(phone.fs.files.keys()), []);
	assert.equal(repo.headFiles().get("n.md"), "v2\n");
});

test("AUD-7: another device publishes on top of the late orphan: adopted through compare, no copy", async () => {
	const { repo, phone, arrive } = await setup();
	const laptop = device("Laptop", repo);
	await arrive(); // o órfão chega antes de o celular voltar
	await laptop.sync();
	laptop.fs.put("l.md", "laptop\n");
	await laptop.sync();
	phone.fs.put("n.md", "v2\n");
	await phone.sync();
	assert.deepEqual(copies(phone.fs.files.keys()), []);
	assert.equal(repo.headFiles().get("n.md"), "v2\n");
	assert.equal(phone.fs.text("l.md"), "laptop\n");
});

// ---------- caminho feliz e limpeza ----------

test("AUD-7: the orphan never lands: the next sync sends once, and the orphan list is gone after the branch moves", async () => {
	const { repo, phone } = await setup();
	const commits = repo.commits.size;
	await phone.sync();
	assert.equal(repo.headFiles().get("n.md"), "v1\n");
	assert.equal(repo.commits.size, commits + 1);
	assert.equal(phone.host.state.orphans, undefined, "a record from an older base is useless and removed");
	assert.equal(phone.host.state.pending, undefined);
});

test("AUD-7: a normal sync without cuts never keeps orphans", async () => {
	const repo = new FakeGitHub();
	const phone = device("Phone", repo);
	phone.fs.put("a.md", "1\n");
	await phone.sync();
	phone.fs.put("a.md", "2\n");
	await phone.sync();
	assert.equal(phone.host.state.orphans, undefined);
});

// ---------- entradas ruins ----------

test("AUD-7: tampered orphan lists are dropped and no unsafe sha reaches a request", async () => {
	const bad: unknown[] = [
		"x",
		42,
		{},
		[null],
		[{ from: "c1", parent: "c1", commit: "../../user/repos", base: {} }],
		[{ from: "c1", parent: "c1?x", commit: "c9", base: {} }],
		[{ from: "c1", parent: "c1", commit: "c9", base: { "../x": "b1" } }],
		Array.from({ length: 50 }, () => ({ from: "c1", parent: "c1", commit: "c9", base: {} })),
	];
	for (const orphans of bad) {
		const repo = new FakeGitHub();
		const phone = device("Phone", repo);
		phone.fs.put("a.md", "1\n");
		await phone.sync();
		const seen: string[] = [];
		const orig = repo.compare.bind(repo);
		(repo as any).compare = async (b: string, h: string) => (seen.push(b, h), orig(b, h));
		(phone.host.state as any).orphans = orphans;
		phone.fs.put("a.md", "2\n");
		await phone.sync();
		assert.equal(repo.headFiles().get("a.md"), "2\n", JSON.stringify(orphans).slice(0, 60));
		assert.ok(!seen.some((s) => /[^A-Za-z0-9]/.test(s)), `unsafe sha in compare: ${seen.join(",")}`);
		assert.ok(!Array.isArray(phone.host.state.orphans) || phone.host.state.orphans.length <= 3);
	}
});

test("AUD-7: an orphan from another base (from) is never adopted", async () => {
	const { repo, phone, arrive } = await setup();
	await arrive();
	// Adultera o órfão guardado: ele passa a dizer que veio de outra base.
	const st = phone.host.state as any;
	if (st.pending) st.pending.from = "c999";
	phone.fs.put("n.md", "v2\n");
	await phone.sync().catch(() => {});
	// Sem adoção: o caminho antigo (cópia de conflito) é aceitável aqui; o que não pode é adotar uma base forjada.
	assert.ok(!phone.host.state.orphans?.some((o: any) => o.from === "c999"));
});

// ---------- regra: limite ----------

test("AUD-7: several cuts in a row keep at most 3 orphans, and a later edit still syncs", async () => {
	const repo = new FakeGitHub();
	const phone = device("Phone", repo);
	phone.fs.put("n.md", "v0\n");
	await phone.sync();
	for (let i = 1; i <= 5; i++) {
		phone.fs.put("n.md", `v${i}\n`);
		// Cada PATCH é cortado antes de chegar (o órfão nunca chega); o branch fica no commit antigo.
		const orig = repo.updateRef.bind(repo);
		(repo as any).updateRef = async () => {
			(repo as any).updateRef = orig;
			throw cutErr();
		};
		await assert.rejects(phone.sync(), /did not respond/);
		assert.ok((phone.host.state.orphans?.length ?? 0) <= 3);
	}
	await phone.sync();
	assert.equal(repo.headFiles().get("n.md"), "v5\n");
	assert.deepEqual(copies(phone.fs.files.keys()), []);
});
