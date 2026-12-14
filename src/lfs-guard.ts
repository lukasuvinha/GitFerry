// O GitFerry não tem suporte a Git LFS (removido na Fase 1). Mas um repositório pode conter ponteiros
// LFS: um vault que usava o LFS do Vault Sync for Git, ou alguém que usa `git lfs` no computador.
// Um ponteiro é um texto de ~130 bytes no lugar do arquivo real. Sem esta guarda, o sync gravaria esse
// texto no vault como se fosse o PDF ou a imagem, e depois poderia mandar de volta por cima.
// Por isso a guarda falha FECHADO: ao baixar um ponteiro, o sync para com um erro claro, em vez de
// escrever qualquer coisa. Mesma posição na pilha do codec que a antiga camada de LFS e sem id, para
// não reiniciar a base de quem atualiza.

import type { Layer } from "./codec.ts";
import { SyncError } from "./errors.ts";

const SPEC = "version https://git-lfs.github.com/spec/v1";
const LEGACY_SPEC = "version https://hawser.github.com/spec/v1";
const td = new TextDecoder();

/** Ponteiro LFS (oid e tamanho real do arquivo), ou null se o blob não for um ponteiro. */
export function parsePointer(blob: ArrayBuffer): { oid: string; size: number } | null {
	// A especificação limita ponteiros a 1024 bytes; aceita CRLF e a versão antiga "hawser".
	if (blob.byteLength > 1024) return null;
	const t = td.decode(blob).replace(/\r\n/g, "\n");
	if (!t.startsWith(SPEC) && !t.startsWith(LEGACY_SPEC)) return null;
	const oid = /\noid sha256:([0-9a-f]{64})\n/.exec(t)?.[1];
	const size = /\nsize (\d+)\n?/.exec(t)?.[1];
	return oid && size ? { oid, size: Number(size) } : null;
}

/** Texto de um ponteiro LFS (usado pelos testes para simular um repositório com LFS). */
export function pointerFor(oid: string, size: number): string {
	return `${SPEC}\noid sha256:${oid}\nsize ${size}\n`;
}

export class LfsGuardLayer implements Layer {
	readonly id = "";
	readonly fingerprint = "";
	readonly transformsContent = true;
	async decode(path: string, blob: ArrayBuffer): Promise<ArrayBuffer> {
		if (parsePointer(blob)) throw new SyncError("lfsUnsupported", { path });
		return blob;
	}
}
