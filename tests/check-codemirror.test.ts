// O pacote "obsidian" (só tipos) exige versões exatas do @codemirror/view e do @codemirror/state, e o
// Dependabot ignora os dois (decisão de 2026-12-24, PR #25). Quando o "obsidian" sobe e pede outras
// versões, o "npm ci" do CI falha com ERESOLVE, uma mensagem difícil de ler. Este script roda só nesse
// caso e diz em português o que fazer. Testes: versões batendo, versões diferentes, entradas ruins e
// texto malicioso no package.json tentando virar comando do GitHub Actions.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { codemirrorReport } from "../scripts/check-codemirror.ts";

function pkg(view: string, state: string): string {
	return JSON.stringify({ devDependencies: { "@codemirror/view": view, "@codemirror/state": state, obsidian: "1.16.0" } });
}
function lock(view: string, state: string, obsidian = "1.16.0"): string {
	return JSON.stringify({
		packages: {
			"node_modules/obsidian": { version: obsidian, peerDependencies: { "@codemirror/view": view, "@codemirror/state": state } },
		},
	});
}

test("check-codemirror: versões iguais ao que o obsidian pede passam", () => {
	const r = codemirrorReport(pkg("6.43.13", "6.7.6"), lock("6.43.13", "6.7.6"));
	assert.equal(r.ok, true);
	assert.deepEqual(r.problems, []);
});

test("check-codemirror: obsidian novo pedindo outra versão dá a mensagem clara", () => {
	const r = codemirrorReport(pkg("6.43.13", "6.7.6"), lock("6.44.0", "6.7.6", "1.17.0"));
	assert.equal(r.ok, false);
	assert.equal(r.problems.length, 1);
	assert.match(r.problems[0], /obsidian 1\.17\.0 pede o @codemirror\/view 6\.44\.0, o projeto tem 6\.43\.13/);
	assert.match(r.problems[0], /suba os dois CodeMirror na mão neste PR/);
});

test("check-codemirror: Dependabot subindo só o CodeMirror (caso do PR #26) também é pego", () => {
	const r = codemirrorReport(pkg("6.44.3", "6.7.6"), lock("6.43.13", "6.7.6"));
	assert.equal(r.ok, false);
	assert.match(r.problems[0], /pede o @codemirror\/view 6\.43\.13, o projeto tem 6\.44\.3/);
});

test("check-codemirror: os dois diferentes geram duas linhas", () => {
	const r = codemirrorReport(pkg("6.43.13", "6.7.6"), lock("6.44.0", "6.8.0"));
	assert.equal(r.problems.length, 2);
	assert.ok(r.problems.some((p) => p.includes("@codemirror/state 6.8.0")));
});

test("check-codemirror: entradas ruins não quebram, viram problema legível", () => {
	const casos: [string, string][] = [
		["não é json", lock("6.43.13", "6.7.6")],
		[pkg("6.43.13", "6.7.6"), "{"],
		[pkg("6.43.13", "6.7.6"), JSON.stringify({ packages: {} })],
		[pkg("6.43.13", "6.7.6"), JSON.stringify({ packages: { "node_modules/obsidian": { version: "1.16.0" } } })],
		[JSON.stringify({ devDependencies: {} }), lock("6.43.13", "6.7.6")],
		["null", "null"],
		["[]", "[]"],
		[JSON.stringify({ devDependencies: { "@codemirror/view": 42, "@codemirror/state": {} } }), lock("6.43.13", "6.7.6")],
	];
	for (const [p, l] of casos) {
		const r = codemirrorReport(p, l);
		assert.equal(r.ok, false, `${p} / ${l}`);
		assert.ok(r.problems.length > 0);
		for (const msg of r.problems) assert.equal(typeof msg, "string");
	}
});

test("check-codemirror: ataque, texto no package.json não vira comando do GitHub Actions", () => {
	// Um PR malicioso poderia pôr quebra de linha e "::comando::" na versão para injetar comandos de workflow.
	const evil = "6.43.13\n::add-mask::x\n%0A::error::forjado";
	const r = codemirrorReport(pkg(evil, "6.7.6"), lock(`6.44.0\r\n::warning::y`, "6.7.6"));
	assert.equal(r.ok, false);
	for (const msg of r.problems) {
		assert.doesNotMatch(msg, /[\r\n%]/);
		assert.doesNotMatch(msg, /::/);
	}
	// Versão gigante é cortada.
	const big = codemirrorReport(pkg("6.".repeat(5000), "6.7.6"), lock("6.43.13", "6.7.6"));
	assert.ok(big.problems.every((m) => m.length < 400));
});

test("check-codemirror: na linha de comando sai com 1 e anotação ::error:: quando não bate, 0 quando bate", () => {
	const dir = mkdtempSync(join(tmpdir(), "cm-"));
	const run = (p: string, l: string) => {
		writeFileSync(join(dir, "package.json"), p);
		writeFileSync(join(dir, "package-lock.json"), l);
		try {
			return { code: 0, out: execFileSync(process.execPath, [join(process.cwd(), "scripts/check-codemirror.ts")], { cwd: dir, encoding: "utf8" }) };
		} catch (e) {
			const err = e as { status: number; stdout: string };
			return { code: err.status, out: err.stdout };
		}
	};
	const ruim = run(pkg("6.43.13", "6.7.6"), lock("6.44.0", "6.7.6", "1.17.0"));
	assert.equal(ruim.code, 1);
	assert.match(ruim.out, /^::error title=CodeMirror fora do que o obsidian pede::obsidian 1\.17\.0 pede/m);
	const bom = run(pkg("6.43.13", "6.7.6"), lock("6.43.13", "6.7.6"));
	assert.equal(bom.code, 0);
	assert.match(bom.out, /batem com o que o obsidian pede; a falha do npm ci é outra/);
});

test("check-codemirror: o CI chama o script só quando o npm ci falha", async () => {
	const { readFileSync } = await import("node:fs");
	const ci = readFileSync(".github/workflows/ci.yml", "utf8");
	assert.match(ci, /- id: install\n\s+run: npm ci\n/);
	assert.match(ci, /if: failure\(\) && steps\.install\.outcome == 'failure'\n\s+run: node scripts\/check-codemirror\.ts\n/);
	// O passo vem logo depois da instalação, antes do build.
	assert.ok(ci.indexOf("check-codemirror") < ci.indexOf("npm run build"));
});
