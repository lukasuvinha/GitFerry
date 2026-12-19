// Pastas compartilhadas sem criptografia (021 §1). Módulo puro, testado em tests/f2-shared-open.
//
// Hoje o modo protegido (chave por pasta + convite, proposta 005) ainda não existe: toda pasta
// compartilhada vai em texto puro para o repositório dela, mesmo com o cofre cifrado. Estas regras
// alimentam o selo "sem criptografia" e a confirmação ao adicionar ou confirmar uma pasta.

export type RepoVisibility = "private" | "public" | "unknown";

const trimSlashes = (s: string) => s.replace(/^\/+|\/+$/g, "");

/** Quantos arquivos do cofre estão dentro da pasta (com subpastas). Pasta vazia conta zero, nunca o cofre todo. */
export function countFilesInFolder(folder: string, paths: string[]): number {
	const f = trimSlashes(folder);
	if (!f) return 0;
	const prefix = `${f}/`;
	return paths.filter((p) => p.startsWith(prefix)).length;
}

/** Com o cofre cifrado o aviso é mais forte: quem ligou a criptografia não espera texto puro em lugar nenhum. */
export function openFolderWarningKey(vaultEncrypted: boolean): "sh.openWarnEnc" | "sh.openWarn" {
	return vaultEncrypted ? "sh.openWarnEnc" : "sh.openWarn";
}

/** Repositório público, ou de visibilidade que não deu para ler, exige digitar o nome da pasta. */
export function mustTypeFolderName(visibility: RepoVisibility): boolean {
	return visibility !== "private";
}

/**
 * O nome digitado confirma só se for a mesma pasta: espaços em volta são perdoados e a forma Unicode
 * é normalizada (NFC), mas maiúsculas, barras, caracteres invisíveis e letras parecidas não passam.
 */
export function typedFolderNameMatches(folder: string, typed: string): boolean {
	const expected = folder.normalize("NFC");
	if (!expected) return false;
	return typed.trim().normalize("NFC") === expected;
}
