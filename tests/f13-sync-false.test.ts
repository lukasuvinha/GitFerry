// F14 do relatório 091: uma nota com `sync: false` não pode subir, nem quando o campo acabou de ser
// escrito. O plugin perguntava ao índice do Obsidian, que atrasa alguns milissegundos, e guardava a
// resposta por 2 segundos. O que sobe para o repositório fica no histórico, então a decisão passa a sair
// do próprio conteúdo: ao ler a nota e, de novo, nos bytes que vão ser enviados.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MarkdownView, TFile } from "obsidian";
import { device, FakeGitHub } from "./support/fakes.ts";
import { makePlugin } from "./support/plugin-harness.ts";
import { SharedFolderHost } from "../src/shared.ts";

type Dev = ReturnType<typeof device>;
const OFF = "---\nsync: false\n---\nSEGREDO";

/** Aparelho cujo índice do Obsidian ainda não viu mudança nenhuma: o pior caso do atraso. */
function lagging(name: string, g: FakeGitHub, opts: Parameters<typeof device>[2] = {}) {
	const d = device(name, g, opts);
	const index = { out: new Set<string>(), unknown: new Set<string>() };
	d.host.frontmatterScope = () => index;
	return { ...d, index };
}
/** Tudo o que o repositório guarda, inclusive o que nenhum commit usa e as mensagens. */
const everything = (g: FakeGitHub) => [...g.blobs.values()].map((b) => new TextDecoder().decode(b)).join("\n") + [...g.commits.values()].map((c) => c.message).join("\n");
/** Roda `edit` depois que o sync já decidiu o que enviar, e antes de ele ler o conteúdo para o envio. */
function beforeUpload(g: FakeGitHub, edit: () => void, times = 1) {
	const commit = g.commit.bind(g);
	g.commit = async (req: any) => {
		if (times-- > 0) edit();
		return commit(req);
	};
}

test("F14: nota criada já com sync: false não sobe, e as outras sobem", async () => {
	const g = new FakeGitHub(), a = lagging("A", g);
	a.fs.put("diario.md", OFF);
	a.fs.put("outra.md", "x");
	await a.sync();
	assert.equal(g.headFiles().get("outra.md"), "x");
	assert.doesNotMatch(everything(g), /SEGREDO|diario/);
	assert.equal(a.fs.text("diario.md"), OFF);
	await a.sync();
	assert.doesNotMatch(everything(g), /SEGREDO|diario/, "nem no sync seguinte, com o índice ainda atrasado");
});

test("F14: nota já sincronizada que ganha o campo: a edição fica aqui, e a cópia do repositório fica como estava", async () => {
	const g = new FakeGitHub(), a = lagging("A", g), b = device("B", g);
	a.fs.put("diario.md", "v1");
	await a.sync();
	await b.sync();
	a.fs.put("diario.md", OFF);
	for (const step of ["índice atrasado", "índice em dia"]) {
		await a.sync();
		assert.equal(g.headFiles().get("diario.md"), "v1", step);
		assert.doesNotMatch(everything(g), /SEGREDO/, step);
		assert.equal(a.fs.text("diario.md"), OFF, step);
		a.index.out.add("diario.md");
	}
	await b.sync();
	assert.equal(b.fs.text("diario.md"), "v1", "o outro aparelho não perde a nota");
});

test("F14: o campo escrito no meio do sync, depois da decisão, também segura a nota", async () => {
	const g = new FakeGitHub(), a = lagging("A", g);
	a.fs.put("diario.md", "rascunho");
	a.fs.put("outra.md", "x");
	beforeUpload(g, () => a.fs.put("diario.md", OFF));
	await a.sync();
	assert.equal(g.headFiles().get("outra.md"), "x", "o sync tenta de novo e envia o resto");
	assert.doesNotMatch(everything(g), /SEGREDO|diario/);
});

test("F14 (ataque): uma nota marcada a cada tentativa: o sync desiste com erro, e nenhuma sobe", async () => {
	const g = new FakeGitHub(), a = lagging("A", g);
	for (let i = 0; i < 8; i++) a.fs.put(`n${i}.md`, "rascunho");
	let i = 0;
	beforeUpload(g, () => a.fs.put(`n${i++}.md`, OFF), 8);
	await assert.rejects(a.sync());
	assert.ok(i < 8, "não tenta para sempre");
	assert.doesNotMatch(everything(g), /SEGREDO/);
});

test("F14: o outro aparelho mudou a nota que acabou de ganhar o campo: nem mescla, nem cópia, nem troca", async () => {
	for (const mode of ["sync", "push", "pull"] as const) {
		const g = new FakeGitHub(), a = lagging("A", g), b = device("B", g);
		a.fs.put("diario.md", "v1");
		await a.sync();
		await b.sync();
		b.fs.put("diario.md", "v2 de B");
		await b.sync();
		a.fs.put("diario.md", OFF);
		const r = await a.sync(mode);
		assert.deepEqual([...a.fs.files.keys()], ["diario.md"], mode);
		assert.equal(a.fs.text("diario.md"), OFF, mode);
		assert.deepEqual(r.conflictCopies, [], mode);
		assert.equal(g.headFiles().get("diario.md"), "v2 de B", mode);
		assert.doesNotMatch(everything(g), /SEGREDO/, mode);
	}
});

test("F14: tirar o campo volta a enviar a nota", async () => {
	const g = new FakeGitHub(), a = lagging("A", g);
	a.fs.put("diario.md", OFF);
	await a.sync();
	a.fs.put("diario.md", "agora pode");
	await a.sync();
	assert.equal(g.headFiles().get("diario.md"), "agora pode");
});

test("F14: com a opção desligada, o campo não vale nada", async () => {
	const g = new FakeGitHub(), a = device("A", g);
	a.host.frontmatterScope = () => null;
	a.fs.put("diario.md", OFF);
	await a.sync();
	assert.equal(g.headFiles().get("diario.md"), OFF);
});

test("F14: \"Igualar o repositório a este aparelho\" não envia a nota marcada, nem se o campo chega com a pergunta aberta", async () => {
	const g = new FakeGitHub(), a = lagging("A", g);
	a.fs.put("outra.md", "x");
	await a.sync();
	a.fs.put("diario.md", OFF);
	a.fs.put("outra.md", "y");
	const plan = await a.engine.overwriteRemote(async () => true);
	assert.deepEqual(plan.upload, ["outra.md"]);
	a.fs.put("outra.md", "z");
	await assert.rejects(a.engine.overwriteRemote(async () => (a.fs.put("outra.md", OFF), true)));
	assert.equal(g.headFiles().get("outra.md"), "y");
	assert.doesNotMatch(everything(g), /SEGREDO|diario/);
});

const on: Record<string, string> = {
	"maiúsculas": "---\nsync: FALSE\n---\nSEGREDO",
	"no": "---\nsync: no\n---\nSEGREDO",
	"off entre aspas": "---\nsync: \"off\"\n---\nSEGREDO",
	"chave entre aspas": "---\n'sync': false\n---\nSEGREDO",
	"comentário depois": "---\nsync: false # pessoal\n---\nSEGREDO",
	"outros campos em volta": "---\ntags: [a, b]\nsync:   false  \naliases:\n  - x\n---\nSEGREDO",
	"quebras do Windows": "---\r\ntags: a\r\nsync: false\r\n---\r\nSEGREDO",
	"BOM no começo": "\uFEFF---\nsync: false\n---\nSEGREDO",
	"valor na linha de baixo": "---\nsync:\n  false\n---\nSEGREDO",
	"depois de uma linha que termina em ---": "---\ntitle: parte 1 ---\nsync: false\n---\nSEGREDO",
	"JSON": '---\n{"tags": ["a"], "sync": false}\n---\nSEGREDO',
	"YAML quebrado em outra linha": "---\ntitle: a: b: c\nsync: false\n---\nSEGREDO",
	"só o cabeçalho, com o segredo nele": "---\nsync: false\nsenha: SEGREDO\n---",
};
for (const [name, text] of Object.entries(on))
	test(`F14: jeitos de escrever que seguram a nota: ${name}`, async () => {
		const g = new FakeGitHub(), a = lagging("A", g);
		a.fs.put("n.md", text);
		await a.sync();
		assert.doesNotMatch(everything(g), /SEGREDO/);
	});

const off: Record<string, string> = {
	"sync: true": "---\nsync: true\n---\nx",
	"no corpo da nota": "texto\n---\nsync: false\n---\n",
	"num bloco de código": "```yaml\n---\nsync: false\n---\n```\n",
	"outro campo com nome parecido": "---\nresync: false\nsync-mode: false\n---\nx",
	"dentro de outro campo": "---\nplugin:\n  sync: false\n---\nx",
	"valor que só começa igual": "---\nsync: falsete\n---\nx",
	"campo vazio seguido de outro": "---\nsync:\noff: 1\n---\nx",
	"cabeçalho que não fecha": "---\nsync: false\nx",
	"vazia": "",
};
for (const [name, text] of Object.entries(off))
	test(`F14: o que não segura a nota: ${name}`, async () => {
		const g = new FakeGitHub(), a = lagging("A", g);
		a.fs.put("n.md", text);
		await a.sync();
		assert.equal(g.headFiles().get("n.md"), text);
	});

test("F14: só vale para notas (.md), como antes", async () => {
	const g = new FakeGitHub(), a = lagging("A", g);
	a.fs.put("n.txt", OFF);
	await a.sync();
	assert.equal(g.headFiles().get("n.txt"), OFF);
});

test("F14: nota marcada publicada por outro aparelho e renomeada aqui: continua no repositório, com o nome novo", async () => {
	const g = new FakeGitHub(), a = lagging("A", g), b = device("B", g);
	a.fs.put("n.md", "v1");
	await a.sync();
	await b.sync();
	b.fs.put("n.md", OFF); // B não usa a opção
	await b.sync();
	a.fs.files.delete("n.md");
	a.fs.put("novo.md", "v1");
	await a.sync();
	assert.equal(g.headFiles().get("novo.md"), OFF);
	assert.equal(g.headFiles().has("n.md"), false);
	assert.equal(a.fs.text("novo.md"), OFF);
});

test("F14: a decisão guardada por 2 s (cores do explorador) não vale para o sync", async () => {
	const { plugin } = await makePlugin();
	const g = new FakeGitHub(), a: Dev = device("A", g), app = a.host.app as any;
	const marked = new Set<string>(["antiga.md"]);
	app.vault.getMarkdownFiles = () => [...a.fs.files.keys()].map((p) => new TFile(p));
	app.metadataCache = { getFileCache: (f: TFile) => ({ frontmatter: { sync: !marked.has(f.path) } }) };
	plugin.app = app;
	plugin.settings.respectFrontmatter = true;
	a.host.frontmatterScope = (fresh?: boolean) => plugin.frontmatterScope(fresh);
	a.fs.put("antiga.md", "x");
	assert.ok(plugin.frontmatterScope().out.has("antiga.md"), "a resposta fica guardada");
	marked.clear();
	assert.ok(plugin.frontmatterScope().out.has("antiga.md"), "as telas continuam usando a guardada");
	await a.sync();
	assert.equal(g.headFiles().get("antiga.md"), "x", "o sync pergunta de novo");
	plugin.settings.respectFrontmatter = false;
	assert.equal(plugin.frontmatterScope(true), null);
});

test("F14: a pasta compartilhada também pede a decisão nova", () => {
	const asked: unknown[] = [];
	const h = Object.create(SharedFolderHost.prototype) as any;
	h.plugin = { frontmatterScope: (fresh: unknown) => (asked.push(fresh), null) };
	h.frontmatterScope(true);
	assert.deepEqual(asked, [true]);
});

test("F14: só enviar, com a versão marcada vinda de outro aparelho: a cópia dela continua sendo publicada", async () => {
	const g = new FakeGitHub(), a = lagging("A", g), b = device("B", g);
	a.fs.put("n.md", "v1");
	await a.sync();
	await b.sync();
	b.fs.put("n.md", OFF);
	await b.sync();
	a.fs.put("n.md", "v2 de A");
	const r = await a.sync("push");
	assert.equal(g.headFiles().get("n.md"), "v2 de A");
	assert.equal(g.headFiles().get(r.conflictCopies[0]), OFF);
});

test("F14: o campo digitado e ainda não salvo (o Obsidian salva 2 s depois) já segura a nota", async () => {
	const g = new FakeGitHub(), a = lagging("A", g);
	a.fs.put("diario.md", "SEGREDO");
	a.fs.put("outra.md", "x");
	a.fs.views = [new MarkdownView("outra.md", "x"), new MarkdownView("diario.md", OFF)];
	await a.sync();
	assert.equal(g.headFiles().get("outra.md"), "x");
	assert.doesNotMatch(everything(g), /SEGREDO|diario/);
	// Digitado só depois de o sync decidir.
	a.fs.put("segunda.md", "SEGREDO 2");
	beforeUpload(g, () => a.fs.views.push(new MarkdownView("segunda.md", OFF)));
	await a.sync();
	assert.doesNotMatch(everything(g), /SEGREDO|segunda/);
});

test("F14: o campo digitado e não salvo numa nota que o sync já conhecia mas não tinha enviado", async () => {
	const g = new FakeGitHub(), a = lagging("A", g);
	a.fs.put("diario.md", "SEGREDO");
	await a.sync("pull"); // lida e guardada no cache, sem enviar
	a.fs.put("outra.md", "x");
	a.fs.views = [new MarkdownView("diario.md", OFF)];
	await a.sync();
	assert.equal(g.headFiles().get("outra.md"), "x");
	assert.doesNotMatch(everything(g), /SEGREDO|diario/);
});

test("F14: um .md em pasta oculta segue as opções de arquivos ocultos, como antes", async () => {
	const g = new FakeGitHub(), a = lagging("A", g, { syncHidden: true });
	a.fs.put(".modelos/n.md", OFF);
	await a.sync();
	assert.equal(g.headFiles().get(".modelos/n.md"), OFF);
});

test("F14: nota comum que o índice ainda não leu sobe no mesmo sync: o conteúdo já responde", async () => {
	const g = new FakeGitHub(), a = lagging("A", g);
	a.fs.put("comum.md", "x");
	a.fs.put("com campos.md", "---\ntags: [a]\n---\nx");
	a.index.unknown = new Set(["comum.md", "com campos.md"]);
	const r = await a.sync();
	assert.deepEqual(r.uploaded.sort(), ["com campos.md", "comum.md"]);
	assert.deepEqual(r.skipped, []);
});

test("F14: cabeçalho que cita sync de um jeito que o plugin não entende: espera o índice, sem apagar nada", async () => {
	const g = new FakeGitHub(), a = lagging("A", g);
	a.fs.put("n.md", "v1");
	await a.sync();
	a.fs.put("n.md", "---\n? sync\n: false\n---\nSEGREDO");
	a.index.unknown = new Set(["n.md"]);
	const r = await a.sync();
	assert.deepEqual(r.skipNotes?.map((s) => [s.path, s.code]), [["n.md", "frontmatterPending"]]);
	assert.equal(g.headFiles().get("n.md"), "v1");
	a.index.unknown = new Set();
	a.index.out.add("n.md"); // o Obsidian leu: é false
	await a.sync();
	assert.equal(g.headFiles().get("n.md"), "v1");
	assert.doesNotMatch(everything(g), /SEGREDO/);
});
