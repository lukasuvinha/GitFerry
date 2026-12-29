// F2 do relatório 091: o sync aplica no disco o que veio do outro aparelho e só depois envia o que é
// daqui. Se o envio não termina (outro aparelho publicou no meio, ou a rede caiu), a tentativa seguinte
// precisa lembrar de qual versão do repositório o arquivo daqui partiu. Sem isso, o que veio do outro
// aparelho parece uma edição feita aqui, e é publicado de volta por cima do que ele fez depois.
import { test } from "node:test";
import assert from "node:assert/strict";
import { device, FakeGitHub } from "./support/fakes.ts";
import { readState } from "../src/statefile.ts";
import type { SyncState } from "../src/types.ts";

type Opts = Parameters<typeof device>[2];
type Dev = ReturnType<typeof device>;

/** Dois aparelhos em dia, com a nota n.md = "base". */
async function pair(opts: Opts = {}, files: Record<string, string> = { "n.md": "base" }) {
	const g = new FakeGitHub(), a = device("A", g, opts), b = device("B", g, opts);
	for (const [p, text] of Object.entries(files)) a.fs.put(p, text);
	await a.sync();
	await b.sync();
	return { g, a, b };
}
const rename = (d: Dev, from: string, to: string) => {
	const text = d.fs.text(from)!;
	d.fs.files.delete(from);
	d.fs.put(to, text);
};
/** Longo o bastante para "renomeou e editou" ser reconhecido pela semelhança do texto. */
const LINES = (first: string, last: string) => [first, ...Array.from({ length: 14 }, (_, i) => `linha do meio ${i + 1}`), last].join("\n");
const notes = (g: FakeGitHub) => Object.fromEntries([...g.headFiles()].filter(([p]) => p !== ".gitattributes" && !p.startsWith(".vault-sync/")));
const local = (d: Dev) => Object.fromEntries([...d.fs.files.keys()].map((p) => [p, d.fs.text(p)]));

/** As duas formas de o envio de A não terminar depois de A já ter baixado o que veio de B. */
const ways: Record<string, (g: FakeGitHub, a: Dev, undo: () => Promise<void>) => Promise<void>> = {
	"B publica no meio do envio de A": async (g, a, undo) => {
		g.interject = undo;
		await a.sync();
	},
	"o envio de A falha e B publica antes do sync seguinte": async (g, a, undo) => {
		await failPush(g, a);
		await undo();
		await a.sync();
	},
};
async function failPush(g: FakeGitHub, a: Dev, mode: "sync" | "push" = "sync") {
	const commit = g.commit;
	g.commit = async () => {
		throw new Error("sem rede (simulado)");
	};
	await assert.rejects(a.sync(mode), /sem rede/);
	g.commit = commit;
}

for (const [way, run] of Object.entries(ways)) {
	test(`F2: B desfaz a própria mudança; ${way}: a versão desfeita não volta`, async () => {
		const { g, a, b } = await pair();
		b.fs.put("n.md", "B1");
		await b.sync();
		a.fs.put("outro.md", "x");
		await run(g, a, async () => {
			b.fs.put("n.md", "base");
			await b.sync();
		});
		assert.deepEqual(notes(g), { "n.md": "base", "outro.md": "x" });
		assert.equal(a.fs.text("n.md"), "base");
		await b.sync();
		assert.deepEqual(local(b), local(a));
	});

	test(`F2: B apaga uma nota nova; ${way}: a nota não ressuscita`, async () => {
		const { g, a, b } = await pair();
		b.fs.put("nova.md", "rascunho");
		await b.sync();
		a.fs.put("outro.md", "x");
		await run(g, a, async () => {
			b.fs.files.delete("nova.md");
			await b.sync();
		});
		assert.deepEqual(notes(g), { "n.md": "base", "outro.md": "x" });
		assert.deepEqual(a.fs.trash, ["nova.md"], "sai daqui pela lixeira, como qualquer exclusão recebida");
	});

	test(`F2: B traz de volta uma nota apagada; ${way}: ela não é apagada de novo`, async () => {
		const { g, a, b } = await pair();
		b.fs.files.delete("n.md");
		await b.sync();
		a.fs.put("outro.md", "x");
		await run(g, a, async () => {
			b.fs.put("n.md", "base");
			await b.sync();
		});
		assert.deepEqual(notes(g), { "n.md": "base", "outro.md": "x" });
		await b.sync();
		assert.equal(b.fs.text("n.md"), "base");
		assert.equal(a.fs.text("n.md"), "base");
	});

	test(`F2: B edita outra vez; ${way}: nenhuma cópia de conflito`, async () => {
		const { g, a, b } = await pair({ conflictStrategy: "keep-both" });
		b.fs.put("n.md", "B1");
		await b.sync();
		a.fs.put("outro.md", "x");
		await run(g, a, async () => {
			b.fs.put("n.md", "B2");
			await b.sync();
		});
		assert.deepEqual(notes(g), { "n.md": "B2", "outro.md": "x" });
		assert.deepEqual(local(a), { "n.md": "B2", "outro.md": "x" });
	});

	test(`F2: B desfaz uma renomeação; ${way}: o nome desfeito não volta`, async () => {
		const { g, a, b } = await pair();
		rename(b, "n.md", "novo nome.md");
		await b.sync();
		a.fs.put("outro.md", "x");
		await run(g, a, async () => {
			rename(b, "novo nome.md", "n.md");
			await b.sync();
		});
		assert.deepEqual(notes(g), { "n.md": "base", "outro.md": "x" });
		assert.deepEqual(local(a), { "n.md": "base", "outro.md": "x" });
	});

	test(`F2: B desfaz uma renomeação só na caixa das letras; ${way}: o nome desfeito não volta`, async () => {
		const { g, a, b } = await pair({}, { "n.md": "base", "Pasta/p.md": "p" });
		rename(b, "n.md", "N.md");
		rename(b, "Pasta/p.md", "pasta/p.md");
		await b.sync();
		a.fs.put("outro.md", "x");
		await run(g, a, async () => {
			rename(b, "N.md", "n.md");
			rename(b, "pasta/p.md", "Pasta/p.md");
			await b.sync();
		});
		assert.deepEqual(notes(g), { "n.md": "base", "Pasta/p.md": "p", "outro.md": "x" });
		assert.deepEqual(local(a), { "n.md": "base", "Pasta/p.md": "p", "outro.md": "x" });
	});

	test(`F2: A renomeou, B editou e desfez; ${way}: fica o nome de A com o texto de B`, async () => {
		const { g, a, b } = await pair();
		rename(a, "n.md", "nome de A.md");
		b.fs.put("n.md", "B1");
		await b.sync();
		await run(g, a, async () => {
			b.fs.put("n.md", "base");
			await b.sync();
		});
		assert.deepEqual(notes(g), { "nome de A.md": "base" });
		assert.deepEqual(local(a), { "nome de A.md": "base" });
	});

	test(`F2: conflito com "manter os dois" e B desfaz; ${way}: a edição de A fica na cópia, uma só`, async () => {
		const { g, a, b } = await pair({ conflictStrategy: "keep-both" });
		a.fs.put("n.md", "edição de A");
		b.fs.put("n.md", "B1");
		await b.sync();
		await run(g, a, async () => {
			b.fs.put("n.md", "base");
			await b.sync();
		});
		const all = notes(g);
		assert.equal(all["n.md"], "base");
		assert.deepEqual(Object.entries(all).filter(([p]) => p !== "n.md").map(([, text]) => text), ["edição de A"]);
		assert.deepEqual(local(a), all);
	});

	test(`F2: mescla das duas edições e B desfaz a dele; ${way}: fica só a edição de A`, async () => {
		const { g, a, b } = await pair({}, { "n.md": LINES("1", "7") });
		a.fs.put("n.md", LINES("edição de A", "7"));
		b.fs.put("n.md", LINES("1", "edição de B"));
		await b.sync();
		await run(g, a, async () => {
			b.fs.put("n.md", LINES("1", "7"));
			await b.sync();
		});
		assert.deepEqual(notes(g), { "n.md": LINES("edição de A", "7") });
	});

	test(`F2: B desfaz uma pasta vazia; ${way}: a pasta não volta`, async () => {
		const { g, a, b } = await pair({ keepEmptyFolders: true });
		b.fs.dirs.add("Vazia");
		await b.sync();
		a.fs.put("outro.md", "x");
		await run(g, a, async () => {
			b.fs.dirs.delete("Vazia");
			await b.sync();
		});
		assert.doesNotMatch(g.headFiles().get(".vault-sync/folders.json") ?? "", /Vazia/);
		assert.equal(a.fs.dirs.has("Vazia"), false);
	});

	test(`F2: B traz de volta uma pasta vazia; ${way}: ela não some de novo`, async () => {
		const { g, a, b } = await pair({ keepEmptyFolders: true });
		b.fs.dirs.add("Vazia");
		await b.sync();
		await a.sync();
		b.fs.dirs.delete("Vazia");
		await b.sync();
		a.fs.put("outro.md", "x");
		await run(g, a, async () => {
			b.fs.dirs.add("Vazia");
			await b.sync();
		});
		assert.match(g.headFiles().get(".vault-sync/folders.json") ?? "", /Vazia/);
		assert.equal(a.fs.dirs.has("Vazia"), true);
	});

	test(`F2: A editou, B renomeou e editou, e B desfaz só a edição; ${way}: fica o nome de B com a edição de A`, async () => {
		const { g, a, b } = await pair({}, { "n.md": LINES("1", "7") });
		a.fs.put("n.md", LINES("edição de A", "7"));
		b.fs.files.delete("n.md");
		b.fs.put("nome de B.md", LINES("1", "edição de B"));
		await b.sync();
		await run(g, a, async () => {
			b.fs.put("nome de B.md", LINES("1", "7"));
			await b.sync();
		});
		assert.deepEqual(notes(g), { "nome de B.md": LINES("edição de A", "7") });
	});

	test(`F2: A editou, B renomeou e editou, e B desfaz tudo; ${way}: volta o nome antigo, só com a edição de A`, async () => {
		const { g, a, b } = await pair({}, { "n.md": LINES("1", "7") });
		a.fs.put("n.md", LINES("edição de A", "7"));
		b.fs.files.delete("n.md");
		b.fs.put("nome de B.md", LINES("1", "edição de B"));
		await b.sync();
		await run(g, a, async () => {
			b.fs.files.delete("nome de B.md");
			b.fs.put("n.md", LINES("1", "7"));
			await b.sync();
		});
		assert.deepEqual(notes(g), { "n.md": LINES("edição de A", "7") });
	});

	test(`F2: A renomeou e editou, B editou e desfaz; ${way}: fica o nome e a edição de A`, async () => {
		const { g, a, b } = await pair({}, { "n.md": LINES("1", "7") });
		a.fs.files.delete("n.md");
		a.fs.put("nome de A.md", LINES("edição de A", "7"));
		b.fs.put("n.md", LINES("1", "edição de B"));
		await b.sync();
		await run(g, a, async () => {
			b.fs.put("n.md", LINES("1", "7"));
			await b.sync();
		});
		assert.deepEqual(notes(g), { "nome de A.md": LINES("edição de A", "7") });
	});
}

test("F2: a edição feita em A depois da falha continua valendo como edição de A", async () => {
	const { g, a, b } = await pair();
	b.fs.put("n.md", "B1");
	await b.sync();
	a.fs.put("outro.md", "x");
	await failPush(g, a);
	a.fs.put("n.md", "B1 + edição de A");
	await a.sync();
	assert.equal(g.headFiles().get("n.md"), "B1 + edição de A");
	await b.sync();
	assert.equal(b.fs.text("n.md"), "B1 + edição de A");
});

test("F2: fechar o app depois da falha não perde a lembrança (o estado vai para o disco)", async () => {
	const { g, a, b } = await pair();
	let disk = JSON.stringify(a.host.state);
	a.host.saveState = async () => void (disk = JSON.stringify(a.host.state));
	b.fs.put("n.md", "B1");
	await b.sync();
	a.fs.put("outro.md", "x");
	await failPush(g, a);
	a.host.state = JSON.parse(disk) as SyncState; // o app abriu de novo
	b.fs.put("n.md", "base");
	await b.sync();
	await a.sync();
	assert.deepEqual(notes(g), { "n.md": "base", "outro.md": "x" });
});

test("F2: se gravar o estado também falha, o erro mostrado é o do envio", async () => {
	const { g, a, b } = await pair();
	b.fs.put("n.md", "B1");
	await b.sync();
	a.fs.put("outro.md", "x");
	a.host.saveState = async () => {
		throw new Error("disco cheio (simulado)");
	};
	await failPush(g, a);
});

test("F2: só enviar, com a cópia já feita: a falha não gera uma segunda cópia", async () => {
	const { g, a, b } = await pair();
	a.fs.put("n.md", "edição de A");
	b.fs.put("n.md", "B1");
	await b.sync();
	await failPush(g, a, "push");
	await a.sync("push");
	const all = notes(g);
	assert.equal(all["n.md"], "edição de A");
	assert.deepEqual(Object.entries(all).filter(([p]) => p !== "n.md").map(([, text]) => text), ["B1"]);
});

test("F2: voltar em A ao texto antigo depois da falha é uma edição, também com quebras de linha do Windows", async () => {
	const { g, a, b } = await pair({ ignoreLineEndingChanges: true }, { "n.md": "um\r\ndois" });
	b.fs.put("n.md", "outro\r\ntexto");
	await b.sync();
	a.fs.put("outro.md", "x");
	await failPush(g, a);
	a.fs.put("n.md", "um\r\ndois");
	await a.sync();
	assert.equal(g.headFiles().get("n.md"), "um\r\ndois");
	assert.equal(a.fs.text("n.md"), "um\r\ndois");
});

test("F2: voltar ao texto antigo depois de uma mescla que não foi enviada também é uma edição", async () => {
	const crlf = (first: string, last: string) => LINES(first, last).replace(/\n/g, "\r\n");
	const { g, a, b } = await pair({ ignoreLineEndingChanges: true }, { "n.md": crlf("1", "7") });
	a.fs.put("n.md", crlf("edição de A", "7"));
	b.fs.put("n.md", crlf("1", "edição de B"));
	await b.sync();
	await failPush(g, a);
	assert.match(a.fs.text("n.md")!, /edição de A[^]*edição de B/, "mesclou antes de falhar");
	a.fs.put("n.md", crlf("1", "7"));
	await a.sync();
	assert.equal(g.headFiles().get("n.md"), crlf("1", "7"));
});

test("F2: o branch voltou atrás e nada mais mudou aqui: o sync não se declara em dia", { timeout: 60_000 }, async () => {
	const { g, a, b } = await pair();
	const before = g.refs.get("main")!;
	b.fs.put("nova.md", "rascunho");
	await b.sync();
	a.fs.put("outro.md", "x");
	await failPush(g, a);
	a.fs.files.delete("outro.md");
	g.refs.set("main", before);
	await a.sync();
	assert.equal(a.fs.text("nova.md"), "rascunho");
	assert.deepEqual(notes(g), { "n.md": "base", "nova.md": "rascunho" });
});

test("F2: depois da falha, o branch voltando atrás (force-push) não apaga nada daqui", { timeout: 60_000 }, async () => {
	const { g, a, b } = await pair();
	const before = g.refs.get("main")!;
	b.fs.put("nova.md", "rascunho");
	await b.sync();
	a.fs.put("outro.md", "x");
	await failPush(g, a);
	g.refs.set("main", before);
	await a.sync();
	assert.equal(a.fs.text("nova.md"), "rascunho");
	assert.deepEqual(a.fs.trash, []);
});

// ---------- ataque: o commit já visto também vai para uma URL do GitHub, com o token ----------
const EVIL_HEADS: unknown[] = ["", "../../user", "main...x", "a?b=c", 42, {}];

test("F2 (ataque): um seenHead adulterado no arquivo de estado descarta a base inteira", async () => {
	for (const bad of EVIL_HEADS) {
		const saved = JSON.stringify({ version: 1, deviceId: "d1", head: "c5", seenHead: bad, base: { "a.md": "b1" } });
		const s = await readState({ read: async () => saved } as any, "state.json", "d1", () => {});
		assert.equal(s.head, null, JSON.stringify(bad));
		assert.equal(s.seenHead, undefined);
		assert.deepEqual(s.base, {});
	}
});

test("F2 (ataque): um seenHead adulterado na memória nunca chega ao compare, e nada é apagado", async () => {
	for (const bad of EVIL_HEADS) {
		const { g, a, b } = await pair();
		b.fs.put("nova.md", "B");
		await b.sync();
		const asked: unknown[] = [];
		const compare = g.compare.bind(g);
		(g as any).compare = async (x: string, y: string) => (asked.push(x, y), compare(x, y));
		(a.host.state as any).seenHead = bad;
		await a.sync();
		assert.ok(!asked.includes(bad), JSON.stringify(bad));
		assert.deepEqual(local(a), { "n.md": "base", "nova.md": "B" });
		assert.equal(a.host.state.seenHead, undefined, "um sync que terminou não deixa o campo para trás");
	}
});
