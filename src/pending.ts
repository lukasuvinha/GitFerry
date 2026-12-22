/**
 * Issue #3 do original: "Pendentes" (Central e selos do explorador) junta o que o motor acha mudado com
 * os caminhos que receberam eventos do cofre. Um caminho criado e apagado antes do sync não tem nada a
 * sincronizar, mas ficava na lista até reiniciar o Obsidian. Regra: um caminho que veio só de eventos
 * conta se o arquivo ainda existe ou se estava na base do último sync (aí é uma exclusão pendente).
 * O que o motor informa fica sempre: ele já confere disco e base.
 */
export function pendingPaths(engine: Iterable<string>, dirty: Iterable<string>, exists: (path: string) => boolean, inBase: (path: string) => boolean): Set<string> {
	const out = new Set(engine);
	for (const p of dirty) {
		if (out.has(p)) continue;
		if (exists(p) || inBase(p)) out.add(p);
	}
	return out;
}
