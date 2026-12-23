// Central, etapas 5 e 8 (025 §5, 026): registro das últimas execuções do sync. Testado em
// tests/f2-sync-runs.
//
// Cada sync vira um registro (início, fim, gatilho, quanto subiu e desceu, apagados, conflitos,
// pulados, resultado e erro). Os últimos 20 vão para sync-runs.json, na pasta do plugin, que nunca
// sincroniza (config-guard) e que o sync não consegue gravar (writeBlocked). É o mesmo molde do log
// persistente (sync-log.ts): arquivo separado do sync-state.json, que é o arquivo crítico do estado.
//
// Segurança:
// - Texto livre (erro, nome de arquivo) passa pela limpeza do log NA ENTRADA e também ao ler o arquivo
//   de volta (ele pode ter sido editado à mão): sem token, sem quebra de linha.
// - O arquivo lido é validado campo a campo; registro com campo errado é descartado, e arquivo
//   corrompido, grande demais ou de outra versão vira histórico vazio, sem travar o plugin.
// - Gravações e a limpeza passam por uma fila única: uma gravação que começou antes de "Apagar log e
//   histórico" termina antes da remoção, e nada gravado depois traz registros antigos de volta.

import { sanitizeLogLine, type LogStore } from "./sync-log.ts";

export const RUNS_MAX = 20;
/** Arquivos pulados guardados por execução; o resto vira só uma contagem (skippedMore). */
export const SKIPPED_PER_RUN = 30;
/** Arquivo maior que isso não é lido: foi editado à mão ou corrompido. */
const FILE_MAX = 1_000_000;

// 062: "retry" é a nova tentativa automática depois de uma falha passageira (src/auto-retry.ts).
export const TRIGGERS = ["manual", "startup", "change", "interval", "resume", "background", "open", "close", "retry"] as const;
const MODES = ["sync", "push", "pull"] as const;
export const RESULTS = ["ok", "upToDate", "error", "skipped", "cancelled"] as const;
/** Códigos (erro, motivo do pulo, causa de configuração) são só letras: nada de texto livre. */
const CODE_RE = /^[A-Za-z]{1,40}$/;

export type RunResult = (typeof RESULTS)[number];

export interface SkippedEntry {
	path: string;
	code: string;
}

export interface SyncRun {
	id: number;
	start: number;
	end: number;
	trigger: string;
	mode: string;
	result: RunResult;
	up: number;
	down: number;
	deleted: number;
	conflicts: number;
	/** Arquivos com erro num sync que terminou. */
	errors: number;
	skipped: SkippedEntry[];
	skippedMore: number;
	/** Mensagem do erro (em inglês, como no log), já sem token. */
	error?: string;
	/** Código traduzível do erro (err.<code>), para a explicação "o que significa". */
	errorCode?: string;
	/** Sync automático pulado por configuração: a causa (ConfigIssue). */
	cause?: string;
}

export type RunInput = Omit<SyncRun, "id" | "skippedMore">;

const isCount = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0;
const isTime = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0;
const isCode = (s: unknown): s is string => typeof s === "string" && CODE_RE.test(s);
const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === "string" && (list as readonly string[]).includes(v);

/** Limpa e limita um registro vindo do sync ou do disco. Devolve null quando um campo está errado. */
function normalize(raw: unknown, secrets: string[], id: number | null): SyncRun | null {
	if (!raw || typeof raw !== "object") return null;
	const r = raw as Record<string, unknown>;
	if (!isTime(r.start) || !isTime(r.end) || !oneOf(TRIGGERS, r.trigger) || !oneOf(MODES, r.mode) || !oneOf(RESULTS, r.result)) return null;
	for (const k of ["up", "down", "deleted", "conflicts", "errors"]) if (!isCount(r[k])) return null;
	if (!Array.isArray(r.skipped)) return null;
	const skipped: SkippedEntry[] = [];
	for (const s of r.skipped as unknown[]) {
		if (!s || typeof s !== "object") return null;
		const { path, code } = s as Record<string, unknown>;
		if (typeof path !== "string" || !isCode(code)) return null;
		skipped.push({ path: sanitizeLogLine(path, secrets), code });
	}
	const more = r.skippedMore === undefined ? 0 : r.skippedMore;
	if (!isCount(more)) return null;
	if (r.error !== undefined && typeof r.error !== "string") return null;
	if (r.errorCode !== undefined && !isCode(r.errorCode)) return null;
	if (r.cause !== undefined && !isCode(r.cause)) return null;
	const recId = id ?? r.id;
	if (!isCount(recId) || recId === 0) return null;
	const out: SyncRun = {
		id: recId,
		start: r.start,
		end: r.end,
		trigger: r.trigger,
		mode: r.mode,
		result: r.result,
		up: r.up as number,
		down: r.down as number,
		deleted: r.deleted as number,
		conflicts: r.conflicts as number,
		errors: r.errors as number,
		skipped: skipped.slice(0, SKIPPED_PER_RUN),
		skippedMore: more + Math.max(0, skipped.length - SKIPPED_PER_RUN),
	};
	if (typeof r.error === "string") out.error = sanitizeLogLine(r.error, secrets);
	if (typeof r.errorCode === "string") out.errorCode = r.errorCode;
	if (typeof r.cause === "string") out.cause = r.cause;
	return out;
}

export class SyncRuns {
	runs: SyncRun[] = [];
	private dirty = false;
	private lastId = 0;
	/** Fila única de gravações e limpezas no disco (ver o cabeçalho). */
	private queue: Promise<void> = Promise.resolve();

	private store: LogStore;
	private path: string;
	private secrets: () => string[];

	constructor(store: LogStore, path: string, secrets: () => string[]) {
		this.store = store;
		this.path = path;
		this.secrets = secrets;
	}

	/** Registra uma execução. Um registro inválido (bug no chamador) é ignorado, sem lançar erro. */
	add(input: RunInput): SyncRun | null {
		const rec = normalize({ ...input, skippedMore: 0 }, this.secrets(), this.lastId + 1);
		if (!rec) return null;
		this.lastId = rec.id;
		this.runs.push(rec);
		this.trim();
		this.dirty = true;
		return rec;
	}

	/** Lê o arquivo. Execuções registradas antes da leitura ficam depois das do arquivo, com ids novos. */
	async load(): Promise<void> {
		let fromFile: SyncRun[] = [];
		try {
			if (await this.store.exists(this.path)) {
				const text = await this.store.read(this.path);
				if (text.length <= FILE_MAX) {
					const data = JSON.parse(text) as unknown;
					const { version, runs } = (data && typeof data === "object" ? data : {}) as { version?: unknown; runs?: unknown };
					if (version === 1 && Array.isArray(runs)) {
						const secrets = this.secrets();
						const seen = new Set<number>();
						for (const raw of runs as unknown[]) {
							const rec = normalize(raw, secrets, null);
							// Id repetido no arquivo (editado à mão): fica só o primeiro.
							if (rec && !seen.has(rec.id)) {
								seen.add(rec.id);
								fromFile.push(rec);
							}
						}
					}
				}
			}
		} catch {
			fromFile = [];
		}
		let maxId = fromFile.reduce((m, r) => Math.max(m, r.id), 0);
		// O que foi registrado antes da leitura ganha ids depois dos do arquivo: nenhum id se repete.
		const added = this.runs.map((r) => ({ ...r, id: ++maxId }));
		this.runs = [...fromFile, ...added];
		this.lastId = maxId;
		this.trim();
		if (added.length) this.dirty = true;
	}

	/** Grava só se algo mudou. O conteúdo é o do momento da gravação (pega registros que chegaram na fila). */
	flush(): Promise<void> {
		this.queue = this.queue.then(async () => {
			if (!this.dirty) return;
			this.dirty = false;
			try {
				await this.store.write(this.path, JSON.stringify({ version: 1, runs: this.runs }));
			} catch {
				this.dirty = true;
			}
		});
		return this.queue;
	}

	/** Esvazia a memória e remove o arquivo, depois de qualquer gravação que já estava na fila. */
	clear(): Promise<void> {
		this.runs = [];
		this.dirty = false;
		this.queue = this.queue.then(async () => {
			try {
				if (await this.store.exists(this.path)) await this.store.remove(this.path);
			} catch {
				/* nada a fazer: a próxima gravação substitui o arquivo */
			}
		});
		return this.queue;
	}

	private trim() {
		if (this.runs.length > RUNS_MAX) this.runs.splice(0, this.runs.length - RUNS_MAX);
	}
}

/**
 * Botão único "Apagar log e histórico" (026, decisão 2). Limpa cada parte de forma independente: um
 * arquivo que falta, está corrompido ou dá erro ao apagar não impede a limpeza do outro.
 */
export async function clearLogAndHistory(...parts: { clear(): Promise<void> }[]): Promise<void> {
	await Promise.allSettled(parts.map((p) => p.clear()));
}

/**
 * AUD-17: apagar log e histórico só depois de um "sim". Usado pela Central e pelas configurações, para
 * as duas telas terem a mesma regra. Diálogo que falha conta como "não": na dúvida, não apaga.
 */
export async function clearWithConfirm(ask: () => Promise<boolean>, clear: () => Promise<void>): Promise<boolean> {
	let ok = false;
	try {
		ok = (await ask()) === true;
	} catch {
		ok = false;
	}
	if (!ok) return false;
	await clear();
	return true;
}
