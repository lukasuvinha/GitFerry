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
 * macOS e iOS ignoram maiúsculas. NFC porque o macOS pode entregar nomes em NFD. Maiúscula e depois
 * minúscula: o "ſ" (s longo) já é minúsculo, mas um disco que dobra caixa o trata como "s".
 */
function fold(seg: string): string {
	return seg.normalize("NFC").replace(/[. ]+$/, "").toUpperCase().toLowerCase();
}

/** A lista de plugins ligados, no único nome que o Obsidian lê. */
export const pluginListPath = (configDir: string) => `${configDir}/community-plugins.json`;

/**
 * EXT-01: a lista de plugins escrita com outra grafia (COMMUNITY-PLUGINS.JSON). Num disco que ignora
 * maiúsculas é o MESMO arquivo, e as proteções da lista (P4) olhavam só o nome certo.
 */
export function pluginListVariant(path: string, configDir: string): boolean {
	if (path === pluginListPath(configDir)) return false;
	const segs = path.split("/");
	return segs.length === 2 && fold(segs[0]) === fold(configDir) && fold(segs[1]) === "community-plugins.json";
}

/**
 * True quando o segmento tem a forma de um nome curto 8.3 do Windows (F2-1): até 8 caracteres antes
 * da extensão, terminando em "~" e número (PLUGIN~1, OBSIDI~1, OB1A2B~1), e extensão de até 3
 * caracteres. No NTFS esse nome pode ser outro jeito de chegar a uma pasta existente: "OBSIDI~1" é a
 * ".obsidian" e "GIT~1" é a ".git". Como o nome longo de verdade não dá para adivinhar (depois de 4
 * colisões o Windows usa um hash), a regra recusa a forma inteira, em qualquer pasta do vault.
 * Custo: uma nota chamada "Plano~1.md" não sincroniza (fica ignorada, nunca é apagada).
 */
function shortNameLike(seg: string): boolean {
	// O ponto inicial opcional cobre ".OBSIDI~1": o Windows não gera essa forma, mas não custa recusar.
	const m = /^\.?([^. ]{0,6}~[0-9]{1,7})(\.[^. ]{1,3})?$/.exec(fold(seg));
	return m !== null && m[1].length <= 8;
}

/** Algum segmento do caminho tem a forma de nome curto 8.3. */
export function hasShortName(path: string): boolean {
	return path.split("/").some(shortNameLike);
}

/**
 * False para caminhos que nunca podem sincronizar: nomes curtos 8.3 em qualquer lugar e, na pasta de
 * configurações, código de plugin. Fora disso a resposta é true: aí decidem as outras regras de escopo.
 */
export function configPathAllowed(path: string, configDir: string, opts: GuardOptions): boolean {
	if (hasShortName(path) || pluginListVariant(path, configDir)) return false;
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
 * Segunda trava, no ponto de gravação (VaultIO): true quando o caminho tem nome curto 8.3, é código
 * de plugin ou fica na pasta do GitFerry. Mais larga que o escopo de propósito: deixa gravar qualquer .json no primeiro
 * nível de uma pasta de plugin (cópias de conflito do data.json), porque o Obsidian não executa .json.
 */
export function writeBlocked(path: string, configDir: string): boolean {
	if (hasShortName(path) || pluginListVariant(path, configDir)) return true;
	const segs = path.split("/");
	if (segs.length < 3 || fold(segs[0]) !== fold(configDir) || fold(segs[1]) !== "plugins") return false;
	const id = fold(segs[2]);
	if (!id || id === SELF_FOLDER) return true;
	return !(segs.length === 4 && fold(segs[3]).endsWith(".json"));
}
