// Regra fixa sobre a pasta de configurações do Obsidian (A1, F2-0). Roda DEPOIS dos padrões do
// usuário e das opções de .obsidian, então nenhuma configuração, padrão "!" ou data.json vindo do
// repositório consegue desfazê-la. Módulo puro, sem Obsidian, testado em tests/f2-config-guard.
//
// Por que allowlist: um plugin pode carregar qualquer arquivo da própria pasta (workers, .wasm), e
// num sistema que ignora maiúsculas "MAIN.JS" é o mesmo arquivo que "main.js". Listar o que é
// proibido sempre deixa um caso de fora; listar o que é permitido não.

/** Id deste plugin: a pasta dele nunca sincroniza (o data.json dele diz para onde o vault vai). */
export const SELF_FOLDER = "gitferry";

export interface GuardOptions {
	/** Sincronizar o data.json de plugins. Só com criptografia (P6): algumas configurações executam código. */
	pluginSettings: boolean;
}

/**
 * Forma de comparação de um segmento: o Windows ignora pontos e espaços no fim do nome, e Windows,
 * macOS e iOS ignoram maiúsculas. NFC porque o macOS pode entregar nomes em NFD.
 */
function fold(seg: string): string {
	return seg.normalize("NFC").replace(/[. ]+$/, "").toLowerCase();
}

/**
 * False para caminhos que nunca podem sincronizar. Para caminhos fora da pasta de configurações a
 * resposta é sempre true: aí quem decide são as outras regras de escopo.
 */
export function configPathAllowed(path: string, configDir: string, opts: GuardOptions): boolean {
	const segs = path.split("/");
	if (segs.length === 0 || fold(segs[0]) !== fold(configDir)) return true;
	if (segs.length < 2 || fold(segs[1]) !== "plugins") return true;
	// O mesmo filtro decide em quais pastas a listagem do disco entra: <config>/plugins e
	// <config>/plugins/<id> precisam passar (um arquivo solto nesses níveis não é carregado pelo Obsidian).
	if (segs.length === 2) return true;
	const id = fold(segs[2]);
	if (!id || id === SELF_FOLDER) return false;
	if (segs.length === 3) return true;
	// Dentro de <config>/plugins/<id>/: só o data.json, de outro plugin, com criptografia.
	return segs.length === 4 && opts.pluginSettings && fold(segs[3]) === "data.json";
}

/**
 * Segunda trava, no ponto de gravação (VaultIO): true quando o caminho é código de plugin ou fica na
 * pasta do GitFerry. Mais larga que o escopo de propósito: deixa gravar qualquer .json no primeiro
 * nível de uma pasta de plugin (cópias de conflito do data.json), porque o Obsidian não executa .json.
 */
export function writeBlocked(path: string, configDir: string): boolean {
	const segs = path.split("/");
	if (segs.length < 3 || fold(segs[0]) !== fold(configDir) || fold(segs[1]) !== "plugins") return false;
	const id = fold(segs[2]);
	if (!id || id === SELF_FOLDER) return true;
	return !(segs.length === 4 && fold(segs[3]).endsWith(".json"));
}
