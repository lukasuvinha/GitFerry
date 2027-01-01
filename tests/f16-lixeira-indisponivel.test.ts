// N1 (relatórios 095 e 096): no Obsidian 1.16, quando a lixeira do sistema falha, `fileManager.trashFile` devolve
// false e deixa o arquivo no lugar. O sync anotava "apagado", e a nota apagada em outro aparelho voltava.
import { test } from "node:test";
import assert from "node:assert/strict";
import { device, FakeGitHub } from "./support/fakes.ts";

async function pair(path = "n.md", opts = {}) {
	const g = new FakeGitHub(), a = device("A", g, opts), b = device("B", g, opts);
	a.fs.put(path, "base\nmeio\nfim\n");
	a.fs.put("fica.md", "fica");
	await a.sync();
	await b.sync();
	a.fs.trashRefused = true;
	return { g, a, b };
}

for (const path of ["n.md", "pasta/sub/n.md", "ação & café (1).md"])
	test(`apagada em outro aparelho, ${path}: vai para a .trash do cofre e não volta ao GitHub`, async () => {
		const { g, a, b } = await pair(path);
		b.fs.files.delete(path);
		await b.sync();
		const r = await a.sync();
		assert.deepEqual([r.deletedLocal, r.errors], [[path], []]);
		assert.equal(a.fs.files.has(path), false);
		assert.ok(a.fs.trash.includes(path));
		const again = await a.sync();
		assert.deepEqual(again.uploaded, []);
		assert.equal(g.headFiles().has(path), false);
		assert.deepEqual((await b.sync()).downloaded, []);
		assert.equal(a.fs.text("fica.md"), "fica");
	});

for (const [como, linhaDoA, copias] of [["em outra linha", 11, 0], ["na mesma linha", 0, 1]] as const)
	test(`renomeada e editada em outro aparelho, editada aqui ${como}: o nome antigo não volta`, async () => {
		const g = new FakeGitHub(), a = device("A", g), b = device("B", g);
		const body = Array.from({ length: 12 }, (_, i) => `linha ${i}. da nota, com conteúdo`).join("\n") + "\n";
		a.fs.put("n.md", body);
		await a.sync();
		await b.sync();
		a.fs.trashRefused = true;
		b.fs.files.delete("n.md");
		b.fs.put("novo.md", body.replace("linha 0.", "linha ZERO do B."));
		await b.sync();
		a.fs.put("n.md", body.replace(`linha ${linhaDoA}.`, "linha editada no A."));
		const r = await a.sync();
		assert.deepEqual([r.conflictCopies.length, r.errors], [copias, []], "passou pelo caminho da renomeação com edição dos dois lados");
		assert.deepEqual((await a.sync()).uploaded, []);
		assert.equal(a.fs.files.has("n.md"), false);
		assert.deepEqual(a.fs.trash, ["n.md"]);
		assert.equal(g.headFiles().has("n.md"), false);
		const tudo = [...g.headFiles().values()].join("\n");
		assert.ok(tudo.includes("ZERO do B") && tudo.includes("editada no A"), "as duas edições continuam");
	});

test("a .trash do cofre também falha: nada é anotado como apagado, há erro, e o sync seguinte tenta de novo", async () => {
	const { g, a, b } = await pair();
	b.fs.files.delete("n.md");
	await b.sync();
	const ad = a.host.app.vault.adapter as any, real = ad.trashLocal;
	ad.trashLocal = async () => { throw new Error("EACCES"); };
	const r = await a.sync();
	assert.deepEqual(r.deletedLocal, []);
	assert.equal(r.errors.length, 1);
	assert.match(r.errors[0], /n\.md/);
	assert.ok(a.fs.files.has("n.md"));
	const r2 = await a.sync();
	assert.deepEqual(r2.uploaded, []);
	assert.equal(g.headFiles().has("n.md"), false);
	ad.trashLocal = real;
	assert.deepEqual((await a.sync()).deletedLocal, ["n.md"]);
	assert.equal(a.fs.files.has("n.md"), false);
});

test("disse que falhou, mas o arquivo já saiu: não é erro nem vai duas vezes para a lixeira", async () => {
	const { a, b } = await pair();
	b.fs.files.delete("n.md");
	await b.sync();
	(a.host.app as any).fileManager.trashFile = async (f: { path: string }) => {
		a.fs.files.delete(f.path);
		return false;
	};
	const r = await a.sync();
	assert.deepEqual([r.deletedLocal, r.errors, a.fs.trash], [["n.md"], [], []]);
});

test("Obsidian 1.11 (não devolve nada) e exclusão definitiva: a configuração da pessoa continua valendo", async () => {
	for (const answer of [undefined, true]) {
		const { a, b } = await pair();
		b.fs.files.delete("n.md");
		await b.sync();
		(a.host.app as any).fileManager.trashFile = async (f: { path: string }) => {
			a.fs.files.delete(f.path);
			return answer;
		};
		assert.deepEqual((await a.sync()).deletedLocal, ["n.md"]);
		assert.deepEqual(a.fs.trash, [], "nada a mais na .trash");
	}
});

test("removeIf (Excluir cópia): devolve true só com o arquivo fora do lugar", async () => {
	const { a } = await pair();
	const io = (a.engine as any).io;
	assert.equal(await io.removeIf("n.md", () => true), true);
	assert.equal(a.fs.files.has("n.md"), false);
	assert.deepEqual(a.fs.trash, ["n.md"]);
});

test("pastas: a que ficou vazia e a pasta vazia apagada em outro aparelho também saem", async () => {
	const { a } = await pair("pasta/n.md");
	const io = (a.engine as any).io;
	a.fs.dirs.add("pasta");
	await io.remove("pasta/n.md");
	assert.equal(a.fs.dirs.has("pasta"), false);
	a.fs.dirs.add("vazia");
	await io.removeEmptyFolder("vazia");
	assert.equal(a.fs.dirs.has("vazia"), false);
	a.fs.dirs.add("cheia");
	a.fs.put("cheia/x.md", "x");
	await io.removeEmptyFolder("cheia");
	assert.equal(a.fs.text("cheia/x.md"), "x");
});
