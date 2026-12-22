import type { DeviceScope } from "./sync.ts";

/**
 * Issues #1 e #2 do original: no celular, um arquivo grande ocupa várias vezes o próprio tamanho na
 * memória (leitura, criptografia, impressão digital, base64) e o sistema encerra o Obsidian sem aviso.
 * Por isso o celular tem um limite próprio por arquivo, nos dois sentidos. Acima dele o arquivo é pulado
 * com aviso (enviar) ou fica sob demanda (baixar). Nada é apagado.
 */
export const MOBILE_FILE_LIMIT_MB = 20;

/** Número de MB válido (finito e >= 0), ou o padrão da plataforma. */
function mb(v: unknown, fallback: number): number {
	if (v === undefined || v === null || typeof v === "object" || typeof v === "boolean") return fallback;
	const n = Number(v);
	return Number.isFinite(n) && n >= 0 ? n : fallback;
}

/**
 * Lê o escopo deste aparelho guardado no armazenamento local (nunca sincronizado). Função pura: o
 * main.ts passa se é celular e a lista de arquivos baixados sob demanda.
 */
export function parseDeviceScope(raw: unknown, isMobile: boolean, pinned: string[]): DeviceScope {
	const r = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
	const def = isMobile ? MOBILE_FILE_LIMIT_MB : 0;
	return {
		include: Array.isArray(r.include) ? r.include.map(String) : [],
		exclude: Array.isArray(r.exclude) ? r.exclude.map(String) : [],
		maxDownloadMB: mb(r.maxDownloadMB, def),
		maxLocalMB: mb(r.maxLocalMB, def),
		pinned,
	};
}
