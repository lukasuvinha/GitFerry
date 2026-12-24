// 062: nova tentativa automática depois de uma falha passageira. Módulo puro, testado em
// tests/f6-auto-retry.
//
// Antes o cartão de erro do painel tinha um botão "Tentar de novo" que chamava o mesmo sync("manual")
// do "Sincronizar agora". No Android, depois de uma queda de Wi-Fi, o toque logo em seguida falhava de
// novo (a rede, ou a conexão que o sistema reaproveita, ainda não tinha voltado) e um minuto depois o
// sync normal funcionava. O problema era o momento, não o botão. Agora o plugin tenta de novo sozinho,
// esperando cada vez mais, e o cartão diz quando; para tentar já, continua o "Sincronizar agora".
//
// Regras:
// - Só erros passageiros (sem resposta, sem rede, DNS, erro do servidor, download incompleto, outro
//   aparelho enviou ao mesmo tempo). Token ruim, falta de acesso ou criptografia esperam a pessoa:
//   repetir não resolve e só gastaria bateria e o limite de requisições.
// - Espera crescente: 1, 2, 5, 15 e 30 minutos, depois a cada 30. Um dia inteiro sem rede dá ~50
//   tentativas, não uma por segundo.
// - Pausa e economia de bateria não agendam nada (o cartão diz o porquê).
// - Depois de um tempo limite, a espera é de pelo menos esse tempo (AUD-42: o pedido velho ainda pode
//   estar na rede).

import { RemoteError, SyncError, looksLikeNetworkError } from "./errors.ts";

/** Minutos de espera antes de cada nova tentativa; depois do último, repete o último. */
export const RETRY_STEPS_MIN = [1, 2, 5, 15, 30] as const;

/** Códigos de erro que passam sozinhos: vale tentar de novo sem a pessoa fazer nada. */
const TRANSIENT_CODES = new Set(["noResponse", "network", "server", "incompleteDownload", "branchMoved", "conflict", "restoreRaced", "editedDuringSync"]);

/** A falha passa sozinha (rede, tempo limite, servidor)? Nunca lança, qualquer que seja a entrada. */
export function isTransient(err: unknown): boolean {
	try {
		if (err instanceof SyncError) return TRANSIENT_CODES.has(err.code);
		if (err instanceof RemoteError) {
			if (err.code) return TRANSIENT_CODES.has(err.code);
			if (err.status >= 500) return true;
			if (err.status !== 0) return false;
		}
		const msg = typeof err === "string" ? err : err instanceof Error ? err.message : "";
		if (typeof msg !== "string" || !msg) return false;
		return looksLikeNetworkError(msg);
	} catch {
		return false;
	}
}

/** Espera antes da tentativa número `attempt` (0 = a primeira depois da falha). */
export function retryDelayMs(attempt: number): number {
	const steps = RETRY_STEPS_MIN;
	// Contagem quebrada (NaN, negativa, fração) vira a primeira espera; enorme vira a última.
	const i = Number.isFinite(attempt) && attempt > 0 ? Math.min(Math.floor(attempt), steps.length - 1) : attempt === Infinity ? steps.length - 1 : 0;
	return steps[i] * 60_000;
}

/** Teto do tempo limite aceito no erro: o maior que o cliente usa (20 min, GitHub.limits.max). */
const MAX_TIMEOUT_MS = 20 * 60_000;

/**
 * AUD-42 (065): o tempo limite do pedido que estourou, em ms (0 se o erro não é de tempo limite). O
 * requestUrl do Obsidian não cancela: depois do tempo limite o envio continua na rede. Tentar de novo antes
 * disso leria, cifraria e converteria o mesmo arquivo outra vez com a cópia antiga ainda presa no pedido
 * velho, e no celular um arquivo grande ficaria duas vezes na memória (o pico que a issue #2 evita). Por
 * isso a espera é de pelo menos esse tempo. Valor quebrado ou fora do comum (o "sec" vem do próprio erro)
 * é ignorado ou limitado ao teto: nunca encurta a espera nem agenda para sempre.
 */
function timeoutOf(err: unknown): number {
	const coded = err instanceof SyncError || err instanceof RemoteError ? err : null;
	if (!coded || coded.code !== "noResponse") return 0;
	const sec = (coded.params as Record<string, unknown> | undefined)?.sec;
	if (typeof sec !== "number" || !Number.isFinite(sec) || sec <= 0) return 0;
	return Math.min(sec * 1000, MAX_TIMEOUT_MS);
}

export type RetryPlan =
	/** notBefore (AUD-42): fim do tempo limite do pedido que falhou; nem o evento "online" antecipa antes dele. */
	| { kind: "scheduled"; at: number; attempt: number; notBefore?: number }
	| { kind: "paused" }
	| { kind: "batterySaver" }
	/** O erro precisa da pessoa (ou não é passageiro): sem nova tentativa automática. */
	| { kind: "none" };

/** O que fazer depois de uma falha: quando tentar de novo, ou por que não. */
export function planRetry(i: { err: unknown; attempt: number; now: number; paused: boolean; batterySaver: boolean }): RetryPlan {
	if (!isTransient(i.err)) return { kind: "none" };
	if (i.paused) return { kind: "paused" };
	if (i.batterySaver) return { kind: "batterySaver" };
	const attempt = Number.isFinite(i.attempt) && i.attempt > 0 ? Math.floor(i.attempt) : 0;
	const wait = timeoutOf(i.err);
	const plan: RetryPlan = { kind: "scheduled", at: i.now + Math.max(retryDelayMs(attempt), wait), attempt: attempt + 1 };
	if (wait > 0) plan.notBefore = i.now + wait;
	return plan;
}

interface RunLike {
	end: number;
	trigger: string;
	result: string;
	error?: string;
}

const iso = (ms: number) => (Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : "");

/**
 * A linha "Last error" do diagnóstico copiado. Antes ela mostrava só o erro atual, que um sync bem
 * sucedido apaga: copiada logo depois de uma falha resolvida, dizia "none" e escondia a causa.
 * Agora, sem erro atual, mostra a última falha do histórico, com hora e gatilho, marcada como passada.
 */
export function lastErrorLine(current: string | null, currentAt: number, runs: readonly RunLike[]): string {
	if (current) {
		const at = iso(currentAt);
		return at ? `Last error: ${current} (${at})` : `Last error: ${current}`;
	}
	let last: RunLike | null = null;
	for (const r of runs) if (r.result === "error" && r.error && (!last || r.end > last.end)) last = r;
	if (!last) return "Last error: none";
	return `Last error: none now · last failure ${iso(last.end)} (${last.trigger}): ${last.error}`;
}

/**
 * AUD-47 (065): a contagem de tentativas depois de uma falha. Antes ela só zerava num sync bem-sucedido:
 * "rede caiu 4 vezes, depois token expirou" deixava a contagem alta, e a próxima queda de rede já começava
 * esperando 15 ou 30 minutos. Erro que não é passageiro ("none") encerra a sequência e zera. Pausa e
 * economia de bateria mantêm: a falha era passageira, só a nova tentativa ficou segurada.
 */
/** Depois do aviso de que a rede voltou, a nova tentativa espera estes ms (o Wi-Fi termina de conectar). */
export const ONLINE_DELAY_MS = 5000;

/**
 * Quando a nova tentativa roda depois do evento "online" (a rede voltou): daqui a 5 s, mas nunca antes do
 * "não antes de" do plano (AUD-42: o pedido que estourou o tempo pode ainda estar na rede) e nunca depois
 * do horário já marcado. null = não há tentativa agendada.
 */
export function onlineAt(plan: RetryPlan, now: number): number | null {
	if (plan.kind !== "scheduled") return null;
	return Math.min(plan.at, Math.max(now + ONLINE_DELAY_MS, plan.notBefore ?? 0));
}

export function attemptAfter(plan: RetryPlan, current: number): number {
	if (plan.kind === "scheduled") return plan.attempt;
	if (plan.kind === "none") return 0;
	return Number.isFinite(current) && current > 0 ? Math.floor(current) : 0;
}
