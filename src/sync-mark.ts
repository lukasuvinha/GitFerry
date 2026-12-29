// F14 (091): o `sync: false` lido no próprio conteúdo da nota. O índice do Obsidian atrasa alguns
// milissegundos depois de cada gravação, tempo bastante para um sync enviar o que devia ficar aqui.

/** Valores que deixam a nota de fora (o índice do Obsidian entrega texto quando não é um booleano). */
export const SYNC_OFF = /^(false|no|off)$/i;

// Só o cabeçalho do começo do arquivo, como no Obsidian. O BOM é aceito por segurança.
const HEADER = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?\r?\n)?---[ \t]*(?:\r?\n|$)/;
// Procurar a linha, em vez de interpretar o YAML, também segura a nota quando outra linha do cabeçalho
// está quebrada: aí o Obsidian não lê campo nenhum, mas a intenção de quem escreveu está clara.
const LINE = /^(["']?)sync\1[ \t]*:(?:[ \t]*|[ \t]*\r?\n[ \t]+)(["']?)(?:false|no|off)\2[ \t]*(?:#.*)?\r?$/im;
// O Obsidian aceita o cabeçalho em JSON.
const JSON_ENTRY = /(["'])sync\1\s*:\s*(["']?)(?:false|no|off)\2\s*[,}]/i;

/** O cabeçalho cita `sync`, mas de um jeito que `markedOff` pode não entender: só o Obsidian responde. */
export function mentionsSync(text: string): boolean {
	return /\bsync\b/i.test(HEADER.exec(text)?.[1] ?? "");
}

export function markedOff(text: string): boolean {
	const header = HEADER.exec(text)?.[1];
	if (!header) return false;
	return LINE.test(header) || (header.trimStart().startsWith("{") && JSON_ENTRY.test(header));
}
