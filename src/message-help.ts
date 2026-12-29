// Central, etapa 9 (025 §5): mensagens explicadas. Módulo puro, testado em tests/f2-message-help.
//
// A mensagem de erro diz O QUE aconteceu ("GitHub não respondeu em 30 s"). Aqui cada código ganha
// duas frases fixas do catálogo: "o que significa" e "o que fazer". Vários códigos com a mesma causa
// apontam para a mesma explicação (por exemplo, os três limites de uso da API).
//
// Segurança: a explicação sai só de chaves fixas do catálogo, sem placeholders. Nada do texto do erro
// (que pode trazer nome de arquivo ou, num bug, um token) entra nela.

import { RemoteError, looksLikeNetworkError, statusCode, SyncError, type ErrCode } from "./errors.ts";
import type { Key } from "./i18n.ts";

export const HELP_KINDS = [
	"notConnected",
	"badToken",
	"noWrite",
	"repoMissing",
	"branchMissing",
	"rateLimit",
	"busy",
	"offline",
	"noResponse",
	"server",
	"encrypted",
	"encMarker",
	"otherKey",
	"encSetup",
	"pullOnly",
	"tooLarge",
	"lfs",
	"configCode",
	"tooManyRules",
	"newerFormat",
	"sha256Repo",
	"destination",
	"oldFormat",
	"badMarker",
	"generic",
] as const;

export type HelpKind = (typeof HELP_KINDS)[number];

/**
 * Código de erro → explicação. É um Record completo de ErrCode: um código novo no catálogo que ninguém
 * ligou aqui quebra a compilação (e o teste), em vez de cair no genérico sem ninguém perceber.
 */
const KIND_OF: Record<ErrCode, HelpKind> = {
	someHost: "generic",
	cancelled: "generic",
	unloaded: "generic",
	guardCancelled: "generic",
	resetCancelled: "generic",
	restoreCancelled: "generic",
	noToken: "notConnected",
	unsupportedHost: "notConnected",
	badToken: "badToken",
	forbidden: "noWrite",
	noWriteAccess: "noWrite",
	notFound: "repoMissing",
	repoNotFound: "repoMissing",
	branchMissing: "branchMissing",
	branchEmpty: "branchMissing",
	resetEmpty: "branchMissing",
	overwriteEmpty: "branchMissing",
	rateLimit: "rateLimit",
	rateLimitMin: "rateLimit",
	secondaryRateLimit: "rateLimit",
	conflict: "busy",
	branchMoved: "busy",
	restoreRaced: "busy",
	encUpgraded: "busy",
	editedDuringSync: "busy",
	network: "offline",
	noResponse: "noResponse",
	incompleteDownload: "noResponse",
	server: "server",
	initFailed: "server",
	encLocked: "encrypted",
	encMarkerMissing: "encMarker",
	wrongPass: "encrypted",
	encMismatch: "otherKey",
	decryptFailed: "otherKey",
	oldFormat: "oldFormat",
	notEncrypted: "otherKey",
	encryptionOff: "encSetup",
	badMarker: "badMarker",
	restorePullOnly: "pullOnly",
	overwritePullOnly: "pullOnly",
	tooLarge: "tooLarge",
	repoTooLarge: "tooLarge",
	lfsUnsupported: "lfs",
	configCodeBlocked: "configCode",
	gitignoreTooLarge: "tooManyRules",
	newerFormat: "newerFormat",
	sha256Repo: "sha256Repo",
	destNotConfirmed: "destination",
	sharedNotAllowed: "destination",
};

/** A explicação de um código (de erro gravado no histórico ou tirado do erro). Desconhecido = genérico. */
export function helpKind(code: string | null | undefined): HelpKind {
	if (!code || !Object.prototype.hasOwnProperty.call(KIND_OF, code)) return "generic";
	return KIND_OF[code as ErrCode];
}

/** As duas chaves do catálogo: "o que significa" e "o que fazer". */
export function helpFor(kind: HelpKind): { means: Key; todo: Key } {
	return { means: `help.${kind}.means` as Key, todo: `help.${kind}.todo` as Key };
}

/** O código traduzível de um erro: o código dele, ou o do status HTTP. null quando não há. */
export function errorCodeOf(e: unknown): ErrCode | null {
	if (e instanceof SyncError) return e.code;
	const coded = e instanceof RemoteError ? (e.code ?? statusCode(e.status)) : null;
	if (coded) return coded;
	// 062: falha de rede sem código (as exceções Java do Android, "net::ERR_..." do Electron) era
	// explicada como erro genérico ("abra uma issue"); é falta de conexão.
	if ((e instanceof RemoteError && e.status === 0) || (!(e instanceof RemoteError) && e instanceof Error)) {
		if (looksLikeNetworkError(e.message)) return "network";
	}
	return null;
}
