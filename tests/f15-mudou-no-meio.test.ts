// F1, F5 (= L1), L2 e L4 dos relatórios 090 e 091: conferir de novo logo antes de remover ou trocar. Entre
// olhar um arquivo e mexer nele passa tempo (uma pergunta na tela, um download), e a nota pode ter mudado.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MarkdownView, TFile } from "obsidian";
import { device, FakeGitHub } from "./support/fakes.ts";
import { makePlugin } from "./support/plugin-harness.ts";

type Dev = ReturnType<typeof device>;
const yes = async () => true;

async function pair(opts = {}) {
	const g = new FakeGitHub(), a = device("A", g, opts), b = device("B", g, opts);
	a.fs.put("n.md", "base");
	a.fs.put("outra.md", "outra");
	await a.sync();
	await b.sync();
	return { g, a, b };
}

/** Disco de Windows, macOS, iPhone e Android: qualquer grafia acha o arquivo; o índice do Obsidian é exato. */
function insensitive(a: Dev) {
	const v = a.host.app.vault as any, ad = v.adapter as any;
	const real = (p: string) => [...a.fs.files.keys()].find((k) => k.toLowerCase() === p.toLowerCase()) ?? p;
	const trashed: string[] = [];
	for (const m of ["exists", "stat", "readBinary", "read", "writeBinary", "write", "remove", "trashLocal"]) {
		const f = ad[m];
		ad[m] = (p: string, ...r: unknown[]) => {
			if (m === "trashLocal") trashed.push(a.fs.text(real(p)) ?? "");
			return f(real(p), ...r);
		};
	}
	const create = v.createBinary;
	v.createBinary = async (p: string, d: ArrayBuffer) => {
		if (await ad.exists(p)) throw new Error("File already exists.");
		return create(p, d);
	};
	return trashed;
}

// ---------- F1: "Igualar este dispositivo ao repositório" ----------

for (const [from, to] of [["n.md", "N.md"], ["pasta/n.md", "pasta/N.md"], ["ação.md", "AÇÃO.md"]])
	test(`F1: ${from} renomeada para ${to} e editada, em disco que ignora maiúsculas: fica a do repositório, e a edição na lixeira`, async () => {
		const { g, a, b } = await pair();
		a.fs.put(from, "base 2");
		await a.sync();
		await b.sync();
		const trashed = insensitive(a);
		a.fs.files.delete(from);
		a.fs.put(to, "MINHA EDIÇÃO");
		b.fs.put(from, "do B");
		await b.sync();
		await a.engine.resetToRemote(yes);
		assert.deepEqual(trashed, ["MINHA EDIÇÃO"]);
		assert.equal(a.fs.text(from), "do B");
		assert.equal(a.fs.files.has(to), false);
		const r = await a.sync();
		assert.deepEqual([r.deletedRemote, r.uploaded, r.renamed], [[], [], []]);
		assert.equal(g.headFiles().get(from), "do B");
	});

test("F1: pasta renomeada só na caixa: nada se perde, aqui nem no GitHub", async () => {
	const { g, a } = await pair();
	a.fs.put("notas/x.md", "do repositório");
	await a.sync();
	const trashed = insensitive(a);
	a.fs.files.delete("notas/x.md");
	a.fs.put("Notas/x.md", "MINHA EDIÇÃO");
	await a.engine.resetToRemote(yes);
	assert.deepEqual(trashed, ["MINHA EDIÇÃO"]);
	assert.deepEqual([...a.fs.files.keys()].filter((p) => /x.md$/.test(p)).map((p) => a.fs.text(p)), ["do repositório"]);
	await a.sync();
	assert.deepEqual([...g.headFiles()].filter(([p]) => /x.md$/.test(p)).map(([, t]) => t), ["do repositório"]);
});

test("F1: só renomeada, sem edição: a nota não some, nem aqui nem no GitHub", async () => {
	const { g, a } = await pair();
	insensitive(a);
	a.fs.files.delete("n.md");
	a.fs.put("N.md", "base");
	await a.engine.resetToRemote(yes);
	assert.equal(a.fs.text("n.md"), "base");
	await a.sync();
	assert.equal(g.headFiles().get("n.md"), "base");
});

test("F1: a pergunta mostra uma nota substituída, e não uma baixada e outra removida", async () => {
	const { a } = await pair();
	insensitive(a);
	a.fs.files.delete("n.md");
	a.fs.put("N.md", "x");
	let seen: unknown;
	await a.engine.resetToRemote(async (p) => ((seen = structuredClone(p)), true));
	assert.deepEqual(seen, { overwrite: ["n.md"], download: [], remove: [] });
});

test("F1: se a versão do repositório não baixa, a nota local fica onde está", async () => {
	const { g, a } = await pair();
	const trashed = insensitive(a);
	a.fs.files.delete("n.md");
	a.fs.put("N.md", "MINHA EDIÇÃO");
	g.getBlob = async () => { throw new Error("sem rede"); };
	await assert.rejects(a.engine.resetToRemote(yes));
	assert.equal(a.fs.text("N.md"), "MINHA EDIÇÃO");
	assert.deepEqual(trashed, []);
});

test("F1: em disco que diferencia maiúsculas (Linux), o resultado é o mesmo", async () => {
	const { a } = await pair();
	a.fs.files.delete("n.md");
	a.fs.put("N.md", "MINHA EDIÇÃO");
	await a.engine.resetToRemote(yes);
	assert.equal(a.fs.text("n.md"), "base");
	assert.deepEqual(a.fs.trash, ["N.md"]);
});

test("F1: no Linux, n.md e N.md são duas notas: igualar tira só a que não está no repositório", async () => {
	const { a } = await pair();
	a.fs.put("N.md", "outra nota");
	await a.engine.resetToRemote(yes);
	assert.equal(a.fs.text("n.md"), "base");
	assert.deepEqual(a.fs.trash, ["N.md"]);
});

test("F1: nota criada com a pergunta aberta, no lugar de uma que seria baixada: vai para a lixeira, não some", async () => {
	const { a } = await pair();
	a.fs.files.delete("n.md");
	await a.engine.resetToRemote(async () => (a.fs.put("n.md", "ESCRITA AGORA"), true));
	assert.equal(a.fs.text("n.md"), "base");
	assert.deepEqual(a.fs.trash, ["n.md"]);
});

// ---------- F5 = L1: "Liberar espaço" ----------

/** Um aparelho que só quer a pasta outra/: n.md e outra.md podem ser liberadas. */
async function freeing() {
	const p = await pair();
	(p.a.host as any).deviceScope = () => ({ include: ["fica/"], exclude: [], maxDownloadMB: 0 });
	return p;
}

for (const forever of [false, true])
	test(`F5: nota editada com a pergunta aberta fica; a outra é liberada (${forever ? "apagar de vez" : "lixeira"})`, async () => {
		const { g, a } = await freeing();
		a.fs.permanentDelete = forever;
		const plan = await a.engine.freeUpSpace(async () => (a.fs.put("n.md", "EDIÇÃO"), true));
		assert.equal(a.fs.text("n.md"), "EDIÇÃO");
		assert.equal(a.fs.files.has("outra.md"), false);
		assert.deepEqual(a.fs.trash, ["outra.md"], "a tela promete a lixeira, mesmo com \"apagar de vez\" ligado");
		assert.deepEqual([plan.files, plan.kept, plan.bytes], [["outra.md"], ["n.md"], 5]);
		assert.ok(a.host.state.base["n.md"]);
		assert.equal(a.host.state.base["outra.md"], undefined);
		await a.sync();
		assert.equal(g.headFiles().get("outra.md"), "outra", "liberar nunca apaga no GitHub");
	});

test("F5: edição do mesmo tamanho e com a data antiga também conta", async () => {
	const { a } = await freeing();
	await a.engine.freeUpSpace(async () => {
		const mtime = a.fs.files.get("n.md")!.mtime;
		a.fs.put("n.md", "BASE");
		a.fs.files.get("n.md")!.mtime = mtime;
		return true;
	});
	assert.equal(a.fs.text("n.md"), "BASE");
});

test("F5: edição feita enquanto o arquivo é conferido também conta", async () => {
	const { a } = await freeing();
	const v = a.host.app.vault as any, read = v.readBinary;
	await a.engine.freeUpSpace(async () => {
		v.readBinary = async (f: TFile) => {
			const d = await read(f);
			if (f.path === "n.md") a.fs.put("n.md", "EDIÇÃO");
			return d;
		};
		return true;
	});
	assert.equal(a.fs.text("n.md"), "EDIÇÃO");
});

test("F5: texto digitado na aba e ainda não salvo segura a nota", async () => {
	const { a } = await freeing();
	await a.engine.freeUpSpace(async () => {
		const v = new (MarkdownView as any)();
		v.file = new TFile("n.md");
		v.getViewData = () => "base e mais";
		a.fs.views.push(v);
		return true;
	});
	assert.equal(a.fs.text("n.md"), "base");
	assert.equal(a.fs.files.has("outra.md"), false);
});

test("F5: nota apagada pela pessoa com a pergunta aberta: não dá erro e não conta como liberada", async () => {
	const { a } = await freeing();
	const plan = await a.engine.freeUpSpace(async () => (a.fs.files.delete("n.md"), true));
	assert.deepEqual([plan.files, plan.kept], [["outra.md"], []]);
});

// ---------- L2: conflito "manter os dois" ----------

for (const mode of ["sync", "pull"] as const)
	test(`L2: nota salva enquanto a cópia de conflito é gravada: a edição fica (${mode})`, async () => {
		const { g, a, b } = await pair({ conflictStrategy: "keep-both" });
		a.fs.put("n.md", "do A");
		b.fs.put("n.md", "do B");
		await b.sync();
		const v = a.host.app.vault as any, create = v.createBinary;
		v.createBinary = async (p: string, d: ArrayBuffer) => {
			await create(p, d);
			if (p.startsWith("n (")) a.fs.put("n.md", "do A, e mais uma linha");
		};
		const first = await a.sync(mode);
		v.createBinary = create;
		assert.deepEqual([first.errors, first.conflictCopies, first.skipped.length], [[], [], 1], "adiada, não é um erro");
		assert.equal(a.fs.text("n.md"), "do A, e mais uma linha");
		assert.deepEqual([...a.fs.files.keys()].filter((p) => p.startsWith("n (")), [], "sem cópia sobrando");
		assert.equal(g.headFiles().get("n.md"), "do B");
		// O sync seguinte resolve o conflito com o texto novo.
		const r = await a.sync(mode);
		assert.equal(a.fs.text("n.md"), "do B");
		assert.deepEqual(r.conflictCopies.map((p) => a.fs.text(p)), ["do A, e mais uma linha"]);
	});

test("L2: sem edição no meio, o conflito continua guardando as duas versões", async () => {
	const { g, a, b } = await pair({ conflictStrategy: "keep-both" });
	a.fs.put("n.md", "do A");
	b.fs.put("n.md", "do B");
	await b.sync();
	const r = await a.sync();
	assert.equal(a.fs.text("n.md"), "do B");
	assert.equal(g.headFiles().get(r.conflictCopies[0]), "do A");
});

// ---------- L4: apagar cópia de conflito ----------

for (const edited of [true, false])
	test(`L4: cópia de conflito ${edited ? "editada com a pergunta aberta fica, com aviso" : "igual é apagada"}`, async () => {
		const h = await makePlugin();
		const notices: string[] = [];
		h.onNotice((t) => notices.push(t));
		h.confirmEverything();
		const path = "n (conflict).md";
		h.fs.put(path, "cópia");
		const v = h.plugin.app.vault, read = v.readBinary;
		let first = true;
		v.readBinary = async (f: { path: string }) => {
			const d = await read(f);
			if (first && edited) h.fs.put(path, "cópia, e o que escrevi agora");
			first = false;
			return d;
		};
		assert.equal(await h.plugin.deleteConflictCopy(v.getAbstractFileByPath(path)), !edited);
		assert.equal(h.fs.text(path), edited ? "cópia, e o que escrevi agora" : undefined);
		assert.deepEqual(notices, edited ? ["The note changed, try again."] : []);
	});
