// C, V1 e V2 do relatório 089: ler, esperar e gravar sem conferir se o arquivo mudou no meio.
// C: "Usar a versão do repositório" e restaurar do histórico. V1: restaurar do histórico sem a trava.
// V2: "Resolver" uma cópia de conflito, cuja janela pode ficar aberta por minutos.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MarkdownView, TextFileView } from "obsidian";
import { replaceWithRepositoryVersion } from "../src/history.ts";
import { VaultIO } from "../src/io.ts";
import { en } from "../src/locales/en.ts";
import { pt } from "../src/locales/pt.ts";
import { FakeFS } from "./support/fakes.ts";
import { makePlugin } from "./support/plugin-harness.ts";

const bytes = (...b: number[]) => new Uint8Array(b).buffer as ArrayBuffer;
const ab = (s: string) => new TextEncoder().encode(s).buffer as ArrayBuffer;
const N = "n.md";
const COPY = "n (conflict PC 2026-10-13 1200).md";

/** Guarda o conteúdo que foi para a lixeira. `during` roda logo depois dela: dentro da janela do C. */
function spyTrash(fs: FakeFS, app: any, during?: () => void) {
	const saved: { path: string; text: string }[] = [];
	const orig = app.vault.adapter.trashLocal;
	app.vault.adapter.trashLocal = async (p: string) => {
		saved.push({ path: p, text: fs.text(p) ?? "" });
		await orig(p);
		during?.();
	};
	return saved;
}
const put = (fs: FakeFS, p: string, data: ArrayBuffer) => void fs.files.set(p, { data: new Uint8Array(data), mtime: Date.now() });

// ---------- C ----------

test("C: texto salvo entre a leitura e a gravação fica na nota, e nada é gravado por cima", async () => {
	const fs = new FakeFS();
	const app = fs.app();
	fs.put(N, "antigo");
	const trash = spyTrash(fs, app, () => fs.put(N, "antigo + EDIÇÃO"));
	const r = await replaceWithRepositoryVersion(new VaultIO(app), N, ab("repositório"));
	assert.equal(r.kind, "changed");
	assert.equal(fs.text(N), "antigo + EDIÇÃO");
	assert.deepEqual(trash.map((t) => t.text), ["antigo"]);
	assert.deepEqual([...fs.files.keys()], [N], "nenhuma cópia sobra no cofre");
});

test("C: sem mudança no meio, o texto é trocado pelo vault.process e a versão anterior vai para a lixeira", async () => {
	const fs = new FakeFS();
	const app = fs.app();
	fs.put(N, "antigo");
	const trash = spyTrash(fs, app);
	assert.equal((await replaceWithRepositoryVersion(new VaultIO(app), N, ab("repositório"))).kind, "replaced");
	assert.equal(fs.text(N), "repositório");
	assert.deepEqual(trash.map((t) => t.text), ["antigo"]);
	assert.deepEqual(fs.processed, [N]);
});

for (const [name, path] of [["imagem", "foto.png"], ["arquivo oculto", ".obsidian/app.json"]] as const) {
	test(`C: ${name} mudado no meio não é sobrescrito, e não passa pelo vault.process`, async () => {
		const fs = new FakeFS();
		const app = fs.app();
		put(fs, path, bytes(0x89, 0xff, 1));
		spyTrash(fs, app, () => put(fs, path, bytes(0x89, 0xff, 2)));
		assert.equal((await replaceWithRepositoryVersion(new VaultIO(app), path, bytes(0x89, 0xff, 9))).kind, "changed");
		assert.deepEqual([...fs.files.get(path)!.data], [0x89, 0xff, 2]);
		assert.deepEqual(fs.processed, []);
	});
	test(`C: ${name} sem mudança é trocado byte a byte`, async () => {
		const fs = new FakeFS();
		const app = fs.app();
		put(fs, path, bytes(0x89, 0xff, 1));
		assert.equal((await replaceWithRepositoryVersion(new VaultIO(app), path, bytes(0x89, 0xff, 0, 9))).kind, "replaced");
		assert.deepEqual([...fs.files.get(path)!.data], [0x89, 0xff, 0, 9]);
		assert.deepEqual(fs.processed, []);
	});
}

test("C: texto que não é UTF-8 ou começa com BOM vai pelo caminho de bytes e não se estraga", async () => {
	for (const before of [bytes(0xe9, 0x61), bytes(0xef, 0xbb, 0xbf, 0x61)]) {
		const fs = new FakeFS();
		put(fs, N, before);
		assert.equal((await replaceWithRepositoryVersion(new VaultIO(fs.app()), N, bytes(0xe9, 0x62))).kind, "replaced");
		assert.deepEqual([...fs.files.get(N)!.data], [0xe9, 0x62]);
		assert.deepEqual(fs.processed, []);
	}
});

test("C: nota apagada no meio não é recriada", async () => {
	for (const p of [N, "foto.png"]) {
		const fs = new FakeFS();
		const app = fs.app();
		fs.put(p, "antigo");
		spyTrash(fs, app, () => fs.files.delete(p));
		assert.equal((await replaceWithRepositoryVersion(new VaultIO(app), p, ab("repositório"))).kind, "changed");
		assert.equal(fs.files.has(p), false);
	}
});

// O editor só salva 2 s depois da última tecla: até lá o disco parece igual. No Obsidian real a troca
// apagava esse texto (visto no e2e, nas versões 1.11.4 e 1.16.2).
test("C: texto digitado e ainda não salvo no editor também conta como mudança", async () => {
	const fs = new FakeFS();
	fs.put(N, "antigo");
	fs.views.push(new (MarkdownView as any)(N, "antigo + DIGITADO"));
	assert.equal((await replaceWithRepositoryVersion(new VaultIO(fs.app()), N, ab("repositório"))).kind, "changed");
	assert.equal(fs.text(N), "antigo");
});

test("C: outra visão de texto (canvas) com alteração não salva também segura a troca", async () => {
	const fs = new FakeFS();
	fs.put("q.canvas", "{}");
	const view = new (TextFileView as any)("q.canvas", "{ }");
	fs.views.push(view);
	view.dirty = true;
	const io = new VaultIO(fs.app());
	assert.equal((await replaceWithRepositoryVersion(io, "q.canvas", ab("[]"))).kind, "changed");
	// Sem alteração pendente, o canvas pode estar escrito de outro jeito no disco: isso não é uma edição.
	view.dirty = false;
	assert.equal((await replaceWithRepositoryVersion(io, "q.canvas", ab("[]"))).kind, "replaced");
});

test("C: editor sem edição (inclusive com quebra de linha do Windows) ou de outra nota não impede a troca", async () => {
	const fs = new FakeFS();
	fs.put(N, "a\r\nb\r\n");
	fs.views.push(new (MarkdownView as any)(N, "a\nb\n"), new (MarkdownView as any)("outra.md", "x"));
	assert.equal((await replaceWithRepositoryVersion(new VaultIO(fs.app()), N, ab("repositório"))).kind, "replaced");
	assert.equal(fs.text(N), "repositório");
});

// ---------- pelo plugin de verdade ----------

async function plugin(during?: (fs: FakeFS) => void) {
	const h = await makePlugin();
	const { plugin, fs } = h;
	fs.put(N, "antigo");
	const trash = spyTrash(fs, plugin.app, () => during?.(fs));
	const notices: string[] = [];
	h.onNotice((m) => notices.push(m));
	plugin.configProblem = () => null;
	plugin.sharedHosts = async () => [];
	plugin.needsUnlock = async () => false;
	plugin.refreshHealth = () => {};
	Object.defineProperty(plugin, "gh", { value: { label: "GitHub", getRef: async () => "a".repeat(40) } });
	plugin.engine.readRemoteFile = async () => ab("repositório");
	h.confirmEverything();
	return { ...h, trash, notices };
}
const commit = { sha: "b".repeat(40), message: "m", date: "2026-01-01T00:00:00Z" };

test("C: 'Usar a versão do repositório' avisa, solta a trava e não deixa a cópia como pendente", async () => {
	const h = await plugin((fs) => fs.put(N, "antigo + EDIÇÃO"));
	let copy = "";
	const forget = h.plugin.forgetTempCopy.bind(h.plugin);
	h.plugin.forgetTempCopy = (p: string) => ((copy = p), forget(p));
	await h.plugin.useRepositoryVersion(N);
	assert.equal(h.fs.text(N), "antigo + EDIÇÃO");
	assert.deepEqual(h.notices, [en["repo.changed"]]);
	assert.equal(h.plugin.syncing, false);
	assert.equal(copy, h.trash[0].path);
});

test("V1: restaurar do histórico com um sync em andamento é recusado e não muda nada", async () => {
	const h = await plugin();
	h.plugin.syncing = true;
	await h.plugin.openVersion(N, commit);
	await h.settle();
	assert.equal(h.fs.text(N), "antigo");
	assert.deepEqual(h.trash, []);
	assert.deepEqual(h.notices, [en["notice.busy"]]);
	assert.equal(h.plugin.syncing, true, "a trava do sync em andamento não é solta");
});

test("V1: a trava fica ligada durante a restauração e é solta no fim", async () => {
	let locked = false;
	const h = await plugin(() => (locked = h.plugin.syncing));
	await h.plugin.openVersion(N, commit);
	await h.settle();
	assert.equal(h.fs.text(N), "repositório");
	assert.equal(locked, true);
	assert.equal(h.plugin.syncing, false);
});

test("V1: a trava é solta também quando a gravação falha", async () => {
	const h = await plugin();
	h.plugin.app.vault.adapter.trashLocal = async () => {
		throw new Error("sem lixeira");
	};
	await h.plugin.openVersion(N, commit);
	await h.settle();
	assert.equal(h.fs.text(N), "antigo");
	assert.equal(h.plugin.syncing, false);
	assert.match(h.notices.join(), /sem lixeira/);
});

test("C: restaurar do histórico com a nota mudando no meio avisa e não diz que restaurou", async () => {
	const h = await plugin((fs) => fs.put(N, "antigo + EDIÇÃO"));
	await h.plugin.openVersion(N, commit);
	await h.settle();
	assert.equal(h.fs.text(N), "antigo + EDIÇÃO");
	assert.deepEqual(h.notices, [en["repo.changed"]]);
});

// ---------- V2 ----------

/** Abre "Resolver" e, com a janela aberta, roda `meanwhile`; depois o botão principal é clicado. */
async function resolve(meanwhile: (h: Awaited<ReturnType<typeof plugin>>) => void, during?: (fs: FakeFS) => void) {
	const h = await plugin(during);
	h.fs.put(N, "linha\nlocal\n");
	h.fs.put(COPY, "linha\ncópia\n");
	const file = (p: string) => h.plugin.app.vault.getAbstractFileByPath(p);
	const p = h.plugin.resolveConflictCopy(file(N), file(COPY)) as Promise<boolean>;
	for (let i = 0; i < 20; i++) await Promise.resolve();
	meanwhile(h);
	return { ...h, done: await p };
}

test("V2: nota mudada com a janela aberta fica como está, e a cópia de conflito também", async () => {
	const h = await resolve(({ fs }) => fs.put(N, "linha\nlocal\nEDIÇÃO\n"));
	assert.equal(h.done, false);
	assert.equal(h.fs.text(N), "linha\nlocal\nEDIÇÃO\n");
	assert.equal(h.fs.text(COPY), "linha\ncópia\n");
	assert.deepEqual(h.trash, []);
	assert.deepEqual(h.notices, [en["repo.changed"]]);
	assert.equal(h.plugin.syncing, false);
});

test("V2: cópia de conflito mudada com a janela aberta não vai para a lixeira", async () => {
	const h = await resolve(({ fs }) => fs.put(COPY, "linha\ncópia\nEDIÇÃO\n"));
	assert.equal(h.done, false);
	assert.equal(h.fs.text(N), "linha\nlocal\n");
	assert.equal(h.fs.text(COPY), "linha\ncópia\nEDIÇÃO\n");
	assert.deepEqual(h.notices, [en["repo.changed"]]);
});

test("V2: nota mudada no último instante (depois de ir para a lixeira) também não é sobrescrita", async () => {
	const h = await resolve(() => {}, (fs) => fs.put(N, "linha\nlocal\nEDIÇÃO\n"));
	assert.equal(h.done, false);
	assert.equal(h.fs.text(N), "linha\nlocal\nEDIÇÃO\n");
	assert.equal(h.fs.text(COPY), "linha\ncópia\n");
});

test("V2: ao resolver, a versão que estava na nota vai para a lixeira, mesmo com 'apagar de vez' ligado", async () => {
	const h = await resolve(({ fs }) => void (fs.permanentDelete = true));
	assert.equal(h.done, true);
	assert.deepEqual(h.trash.map((t) => t.text), ["linha\nlocal\n"]);
	assert.equal(h.fs.files.has(COPY), false);
	assert.notEqual(h.fs.text(N), "linha\nlocal\n");
	assert.deepEqual([...h.fs.files.keys()], [N]);
	assert.equal(h.plugin.syncing, false);
});

test("V2: com um sync em andamento na hora de aplicar, avisa e não muda nada", async () => {
	const h = await resolve(({ plugin }) => void (plugin.syncing = true));
	assert.equal(h.done, false);
	assert.equal(h.fs.text(N), "linha\nlocal\n");
	assert.equal(h.fs.text(COPY), "linha\ncópia\n");
	assert.deepEqual(h.notices, [en["notice.busy"]]);
});

test("o aviso é o texto combinado", () => {
	assert.equal(pt["repo.changed"], "A nota mudou, tente de novo.");
});
