// Central do GitFerry (025 §5, 026): o "modelo da tela" do painel de status. Módulo puro, sem Obsidian,
// testado em tests/f2-central-model.
//
// Por que separado do health.ts: a tela do Obsidian não roda nos testes (o stub não tem DOM). Toda
// decisão (qual estado, qual ícone, se o botão está ativo e por quê, o que entra em cada filtro) fica
// aqui, e o health.ts só desenha o resultado. Assim a regra é provada por teste e a tela fica "burra".

import type { Key } from "./i18n.ts";
import { issueAction, type ConfigIssue, type IssueAction } from "./skip-notice.ts";
import { sanitizeLogLine } from "./sync-log.ts";
import type { SkippedEntry, SyncRun } from "./sync-runs.ts";

export type CentralState = "notSetUp" | "syncing" | "attention" | "paused" | "error" | "notSynced" | "ok";

export interface NowInput {
	/** Token, dono e repositório preenchidos (isConfigured do plugin). */
	configured: boolean;
	syncing: boolean;
	paused: boolean;
	/** Problema de configuração que impede o sync (configIssue), ou null. */
	issue: ConfigIssue | null;
	/** O último sync terminou em erro. */
	lastError: boolean;
	/** Cópias de conflito no cofre. */
	conflicts: number;
	/** Horário do último sync (0 = nunca). */
	lastSync: number;
}

/** Como cada estado aparece: ícone, classe de cor e frase principal. */
export const STATE_LOOK: Record<CentralState, { icon: string; cls: "ok" | "busy" | "warn" | "err"; headline: Key }> = {
	notSetUp: { icon: "settings", cls: "warn", headline: "health.notSetUp" },
	syncing: { icon: "refresh-cw", cls: "busy", headline: "health.syncing" },
	attention: { icon: "alert-triangle", cls: "warn", headline: "health.attention" },
	paused: { icon: "pause-circle", cls: "warn", headline: "m.pausedStatus" },
	error: { icon: "alert-octagon", cls: "err", headline: "health.failed" },
	notSynced: { icon: "cloud", cls: "warn", headline: "health.notSynced" },
	ok: { icon: "check-circle", cls: "ok", headline: "health.upToDate" },
};

/**
 * O estado do bloco "Agora". A ordem importa: sincronizando ganha de tudo (já começou); um problema
 * de configuração vem antes de pausa e de erro, porque é ele que precisa de ação para o sync voltar.
 */
export function nowState(i: NowInput): CentralState {
	if (!i.configured) return "notSetUp";
	if (i.syncing) return "syncing";
	if (i.issue) return "attention";
	if (i.paused) return "paused";
	if (i.lastError) return "error";
	// "> 0" e não "truthy": NaN ou negativo (estado estranho) não vira um alerta falso.
	if (i.conflicts > 0) return "attention";
	if (!i.lastSync) return "notSynced";
	return "ok";
}

/** Ícone da faixa lateral para o estado; um estado desconhecido cai no ícone padrão do painel. */
export function stateIcon(state: CentralState): string {
	// hasOwnProperty: "__proto__" ou "toString" não podem achar algo no protótipo do objeto.
	return Object.prototype.hasOwnProperty.call(STATE_LOOK, state) ? STATE_LOOK[state].icon : "activity";
}

export interface SyncButton {
	/** Sempre true: o botão nunca some (024 §5, item 1); quando não pode agir, fica desativado. */
	visible: true;
	enabled: boolean;
	/** Por que está desativado: a causa de configuração ou "syncing". */
	reason: ConfigIssue | "syncing" | null;
	/** O botão de correção que aparece ao lado, quando há um problema de configuração. */
	fix: IssueAction | null;
}

/**
 * O botão "Sincronizar agora". Com o sync rodando ele fica desativado: o plugin já enfileiraria um
 * segundo pedido, mas o botão ativo convidaria a tocar de novo. A pausa não desativa: o sync manual
 * roda mesmo pausado (só os automáticos param).
 */
// ---------- aviso curto do problema de configuração (pedido do Lukas, 2026-12-24) ----------

/** Rótulo do botão que corrige cada problema (o mesmo que o painel mostra ao lado do aviso). */
export function fixButtonKey(code: ConfigIssue): Key {
	const action: IssueAction = issueAction(code);
	return action === "confirmDest" ? "dest.confirm" : action === "plugins" ? "h.openPlugins" : action === "settings" ? "health.openSettings" : "health.wizard";
}

const ISSUE_SHORT: Record<ConfigIssue, Key> = {
	needToken: "c.issue.needToken",
	needRepo: "c.issue.needRepo",
	hostRemoved: "c.issue.hostRemoved",
	originalPluginOn: "c.issue.originalPluginOn",
	destChanged: "c.issue.destChanged",
	destUnconfirmed: "c.issue.destUnconfirmed",
};

/**
 * O aviso do cartão de status: a causa numa frase curta e "Clique em <botão>", com o nome exato do botão
 * ao lado. Antes era um texto longo com caminho de menu ("Configurações → GitFerry"), com cara de link,
 * e uma segunda linha repetindo a ideia. Código desconhecido: "Precisa de atenção", sem botão citado.
 */
export function issueNotice(code: ConfigIssue, repo: string, tr: (k: Key, v?: Record<string, string | number>) => string): { text: string; button: string } {
	if (!Object.prototype.hasOwnProperty.call(ISSUE_SHORT, code)) return { text: tr("health.attention"), button: "" };
	const button = tr(fixButtonKey(code));
	// O repositório entra por último: um nome com "{...}" não pode virar placeholder da frase seguinte.
	const cause = tr(ISSUE_SHORT[code], { repo: "\u0001" }).split("\u0001").join(repo);
	return { text: `${cause} ${tr("c.issue.click", { button })}`, button };
}

export function syncButton(i: NowInput): SyncButton {
	const issue: ConfigIssue | null = i.issue ?? (i.configured ? null : "needRepo");
	if (issue) return { visible: true, enabled: false, reason: issue, fix: issueAction(issue) };
	if (i.syncing) return { visible: true, enabled: false, reason: "syncing", fix: null };
	return { visible: true, enabled: true, reason: null, fix: null };
}

/**
 * Texto de erro pronto para a tela: sem token (formatos conhecidos e os segredos atuais pelo texto
 * exato) e sem quebras de linha. É a mesma limpeza do log persistente (A15), aplicada também na tela.
 */
export function safeDetail(text: string, secrets: string[]): string {
	return sanitizeLogLine(text, secrets);
}

// ---------- histórico (etapa 6) ----------

export type HistoryFilter = "all" | "errors" | "skipped" | "conflicts";

const FILTERS: Record<HistoryFilter, (r: SyncRun) => boolean> = {
	all: () => true,
	// Erro = o sync falhou, ou terminou com arquivos que deram erro.
	errors: (r) => r.result === "error" || r.errors > 0,
	// Pulado = o sync inteiro foi pulado (configuração), ou terminou pulando arquivos.
	skipped: (r) => r.result === "skipped" || r.skipped.length > 0 || r.skippedMore > 0,
	conflicts: (r) => r.conflicts > 0,
};

/** Registros do filtro, do mais novo ao mais antigo. Filtro desconhecido = "Todos". Não mexe na lista original. */
export function filterRuns(runs: readonly SyncRun[], filter: HistoryFilter): SyncRun[] {
	const keep = Object.prototype.hasOwnProperty.call(FILTERS, filter) ? FILTERS[filter] : FILTERS.all;
	return runs.filter(keep).reverse();
}

// ---------- último sync (etapa 7) ----------

interface Counts {
	trigger: string;
	at: number;
	up: number;
	down: number;
	deleted: number;
	conflicts: number;
}

export type LastRunView =
	| { kind: "none" }
	| ({ kind: "skipped"; cause: string } & Pick<Counts, "trigger" | "at">)
	| ({ kind: "error"; errorCode?: string; error?: string } & Counts)
	| ({ kind: "upToDate" | "done" | "fileErrors" | "cancelled" } & Counts);

/**
 * O bloco "Último sync": o registro mais novo. Um sync automático pulado por configuração aparece
 * como "pulado: causa" (item B do 022), não como erro: nada falhou, o sync nem começou.
 */
export function lastRunView(runs: readonly SyncRun[]): LastRunView {
	// Sem .at(-1): é ES2022 e o projeto compila para ES2020 (o TypeScript 5 só aceitava porque os tipos
	// do Node entravam sozinhos; o 6 deixou de incluí-los, e o plugin não roda no Node).
	const r = runs[runs.length - 1];
	if (!r) return { kind: "none" };
	if (r.result === "skipped") return { kind: "skipped", trigger: r.trigger, at: r.end, cause: r.cause ?? "" };
	const counts: Counts = { trigger: r.trigger, at: r.end, up: r.up, down: r.down, deleted: r.deleted, conflicts: r.conflicts };
	if (r.result === "error") {
		const v: LastRunView = { kind: "error", ...counts };
		if (r.errorCode) v.errorCode = r.errorCode;
		if (r.error) v.error = r.error;
		return v;
	}
	if (r.result === "upToDate" || r.result === "cancelled") return { kind: r.result, ...counts };
	return { kind: r.errors > 0 ? "fileErrors" : "done", ...counts };
}

// ---------- arquivos pulados (etapa 10) ----------

/**
 * Motivos em que tentar de novo pode dar certo, porque a causa era passageira: o arquivo mudou
 * durante o sync, o frontmatter ainda não tinha sido lido, ficou de fora na revisão, ou a troca de
 * maiúsculas falhou. Os demais são regras fixas (caminho inseguro, nome que o Windows não aceita,
 * conflito de maiúsculas) ou limites (tamanho): tentar de novo daria o mesmo resultado.
 */
const RETRYABLE = new Set(["editedDuringSync", "frontmatterPending", "deferred", "caseRenameFailed"]);

/**
 * Motivos que falam de um arquivo deste aparelho: se ele sumiu do disco, sai da lista. `deviceTooLarge`
 * fica de fora de propósito (AUD-27): renomeado ou apagado aqui, o arquivo continua suspenso e listado.
 */
const LOCAL_SIDE = new Set(["editedDuringSync", "frontmatterPending", "deferred", "localTooLarge", "windowsName", "pushCopyTooLarge", "caseRenameFailed"]);

export interface SkippedItem {
	path: string;
	code: string;
	retry: boolean;
}

/**
 * A lista de pulados para a tela. `exists` diz se o arquivo ainda está no disco; `allowed` é a regra
 * fixa de escopo (config-guard e companhia): um caminho que ela recusa nunca ganha "tentar de novo",
 * qualquer que seja o motivo gravado. O próprio sync ainda passa pelo escopo inteiro, então esta é a
 * primeira trava, não a única.
 */
export function skippedItems(entries: readonly SkippedEntry[], exists: (path: string) => boolean, allowed: (path: string) => boolean = () => true): SkippedItem[] {
	const out: SkippedItem[] = [];
	const seen = new Set<string>();
	for (const { path, code } of entries) {
		const key = `${code}\u0000${path}`;
		if (seen.has(key)) continue;
		seen.add(key);
		if (LOCAL_SIDE.has(code) && !exists(path)) continue;
		out.push({ path, code, retry: RETRYABLE.has(code) && allowed(path) });
	}
	return out;
}

// ---------- causa de um sync pulado (etapa 7) ----------

const CAUSE_KEY: Record<ConfigIssue, Key> = {
	hostRemoved: "m.hostRemoved",
	originalPluginOn: "m.originalPluginOn",
	needToken: "m.needToken",
	needRepo: "m.needRepo",
	destChanged: "m.destChanged",
	destUnconfirmed: "m.destUnconfirmed",
};

/** A frase de uma causa de configuração gravada no histórico. Causa desconhecida = "Precisa de atenção". */
export function causeKey(code: string): Key {
	return Object.prototype.hasOwnProperty.call(CAUSE_KEY, code) ? CAUSE_KEY[code as ConfigIssue] : "health.attention";
}

// ---------- etapa 10, AUD-15: "tentar de novo" respeita a revisão ----------

export type RetryPlan = { action: "none" } | { action: "review" | "sync"; path: string };

/**
 * O que o botão "Tentar de novo" faz. Fora do escopo (ou caminho vazio): nada. Com "revisar antes do
 * sync manual" ligado: abre a revisão só com esse arquivo, porque a pessoa pediu para ver tudo antes
 * de enviar (AUD-15: antes o botão ia direto ao sync). Desligado: sincroniza só esse caminho.
 */
export function retryPlan(path: string, o: { allowed: boolean; review: boolean }): RetryPlan {
	if (!path || !o.allowed) return { action: "none" };
	return { action: o.review ? "review" : "sync", path };
}

/** As decisões da revisão que mexem no arquivo: ele mesmo, ou um renomeio que sai dele. Não muta a lista. */
export function reviewDecisionsFor<D extends { path: string }>(ds: readonly D[], path: string): D[] {
	return ds.filter((d) => d.path === path || ("from" in d && (d as { from?: unknown }).from === path));
}

/** Depois de confirmar a revisão: sincroniza só o arquivo, ou nada se a pessoa o deixou de fora. */
export function retryAfterReview(path: string, deferred: ReadonlySet<string>): { only: Set<string> } | null {
	return deferred.has(path) ? null : { only: new Set([path]) };
}
