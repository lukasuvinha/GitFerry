// Monta as notas de uma release: a seção da versão no CHANGELOG.md (inglês), uma linha e a mesma seção
// no CHANGELOG.pt-BR.md (português). Usado pelo workflow de release; recusa publicar se faltar uma das
// duas (decisão do Lukas, 2026-12-20: sempre uma versão em português).
// Uso: node scripts/release-notes.ts <versão>   (Node 24 roda TypeScript simples direto)
import { readFileSync } from "node:fs";

// Versão como no manifest e na tag: números, letras, ponto, hífen e +. Nada que vire expressão regular.
const VERSION_RE = /^[0-9A-Za-z][0-9A-Za-z.+-]{0,63}$/;

/** Texto da seção "## <versão> ..." até o próximo "## ", ou null. A versão é comparada exatamente. */
export function section(text: string, version: string): string | null {
	const lines = text.split("\n");
	const start = lines.findIndex((l) => l.startsWith("## ") && l.slice(3).split(/\s/)[0] === version);
	if (start < 0) return null;
	const rest = lines.slice(start + 1);
	const end = rest.findIndex((l) => l.startsWith("## "));
	return (end < 0 ? rest : rest.slice(0, end)).join("\n");
}

export function releaseNotes(version: string, en: string, pt: string): string {
	if (!VERSION_RE.test(version)) throw new Error(`Invalid version: ${JSON.stringify(version)}`);
	const e = section(en, version)?.trim();
	if (!e) throw new Error(`CHANGELOG.md has no section for ${version}`);
	const p = section(pt, version)?.trim();
	if (!p) throw new Error(`CHANGELOG.pt-BR.md has no section for ${version}: every release needs the Portuguese notes too`);
	return `${e}\n\n---\n\n## Português\n\n${p}\n`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
	const version = process.argv[2] ?? "";
	process.stdout.write(releaseNotes(version, readFileSync("CHANGELOG.md", "utf8"), readFileSync("CHANGELOG.pt-BR.md", "utf8")));
}
