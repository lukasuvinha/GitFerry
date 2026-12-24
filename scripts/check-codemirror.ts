// Explica a falha mais comum do "npm ci" no CI. O pacote "obsidian" (só tipos) exige versões exatas do
// @codemirror/view e do @codemirror/state nas peerDependencies, e o Dependabot ignora os dois (decisão de
// 2026-12-24, PR #25). Quando o "obsidian" sobe e pede outras versões, ou alguém sobe só o CodeMirror,
// o "npm ci" para com ERESOLVE, que é difícil de ler. O CI roda este script só quando o "npm ci" falha.
// Lê o package.json e o package-lock.json da pasta atual: o node_modules não existe nessa hora, mas o
// lock guarda as peerDependencies do "obsidian" que o PR pede.
// Uso: node scripts/check-codemirror.ts   (Node 24 roda TypeScript simples direto)
import { readFileSync } from "node:fs";

const PACKAGES = ["@codemirror/view", "@codemirror/state"] as const;

/** Só caracteres de versão, no máximo 64. Os textos vêm de um PR e vão para o log do GitHub Actions:
 *  quebra de linha, "%" ou "::" poderiam virar comandos de workflow (anotação forjada, add-mask). */
function clean(v: unknown): string {
	if (typeof v !== "string") return "(ausente)";
	const s = v.replace(/[^0-9A-Za-z.^~<>=| -]/g, "").slice(0, 64);
	return s === "" ? "(vazio)" : s;
}

function parse(text: string): Record<string, unknown> | null {
	try {
		const v: unknown = JSON.parse(text);
		return v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
	} catch {
		return null;
	}
}

function obj(v: unknown): Record<string, unknown> {
	return v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

export function codemirrorReport(pkgText: string, lockText: string): { ok: boolean; problems: string[] } {
	const pkg = parse(pkgText);
	const lock = parse(lockText);
	if (!pkg) return { ok: false, problems: ["não consegui ler o package.json como JSON"] };
	if (!lock) return { ok: false, problems: ["não consegui ler o package-lock.json como JSON"] };
	const obsidian = obj(obj(lock.packages)["node_modules/obsidian"]);
	const peers = obj(obsidian.peerDependencies);
	if (Object.keys(obsidian).length === 0) return { ok: false, problems: ["o package-lock.json não tem o pacote obsidian"] };
	const deps = { ...obj(pkg.dependencies), ...obj(pkg.devDependencies) };
	const problems: string[] = [];
	for (const name of PACKAGES) {
		const want = peers[name];
		const have = deps[name];
		if (typeof want !== "string") {
			problems.push(`o obsidian ${clean(obsidian.version)} não diz qual ${name} pede (peerDependencies)`);
		} else if (typeof have !== "string" || have !== want) {
			problems.push(
				`obsidian ${clean(obsidian.version)} pede o ${name} ${clean(want)}, o projeto tem ${clean(have)}: ` +
					"suba os dois CodeMirror na mão neste PR (package.json e npm install), para as versões que o obsidian pede",
			);
		}
	}
	return { ok: problems.length === 0, problems };
}

if (import.meta.url === `file://${process.argv[1]}`) {
	const read = (f: string) => {
		try {
			return readFileSync(f, "utf8");
		} catch {
			return "";
		}
	};
	const r = codemirrorReport(read("package.json"), read("package-lock.json"));
	if (r.ok) {
		console.log("As versões do @codemirror/view e do @codemirror/state batem com o que o obsidian pede; a falha do npm ci é outra (veja o passo anterior).");
	} else {
		for (const p of r.problems) console.log(`::error title=CodeMirror fora do que o obsidian pede::${p}`);
		process.exitCode = 1;
	}
}
