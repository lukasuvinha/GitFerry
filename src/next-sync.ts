// Central, etapa 4 (025 §5): quando será o próximo sync e por quê. Módulo puro, testado em
// tests/f2-next-sync.
//
// Antes o painel só dizia o horário do próximo sync periódico, ou "nenhum agendado", mesmo quando o
// sync ao editar estava ligado ou quando a pausa e a economia de bateria seguravam tudo. Aqui a
// resposta traz o motivo, para a tela dizer "às 14:10 (periódico)", "30 s depois de parar de editar",
// "pausado até 15:00" ou "só manual".

export interface NextInput {
	now: number;
	/** Um problema de configuração impede qualquer sync automático. */
	blocked: boolean;
	/** Pausa: até quando (0 = sem pausa; Infinity = até retomar). */
	pausedUntil: number;
	batterySaver: boolean;
	intervalMin: number;
	/** Quando o timer periódico dispara de novo (0 = sem timer). */
	nextIntervalAt: number;
	syncOnChange: boolean;
	changeDebounceSec: number;
	/** Quando o sync de uma edição pendente vai rodar (0 = nenhuma edição esperando). */
	changeDueAt: number;
	syncOnStartup: boolean;
	syncOnResume: boolean;
	/** 062: quando a nova tentativa automática depois de uma falha vai rodar (0 = nenhuma). */
	retryAt?: number;
}

export type NextSync =
	| { kind: "blocked" }
	| { kind: "paused"; until: number }
	| { kind: "batterySaver" }
	| { kind: "afterEdit"; at: number }
	| { kind: "interval"; at: number }
	| { kind: "retry"; at: number }
	| { kind: "onEdit"; seconds: number }
	| { kind: "onStartOrResume" }
	| { kind: "manualOnly" };

export function nextSync(i: NextInput): NextSync {
	if (i.blocked) return { kind: "blocked" };
	if (i.pausedUntil > i.now) return { kind: "paused", until: i.pausedUntil };
	// Economia de bateria: sem timer e sem sync ao editar (o plugin ignora esses gatilhos).
	if (i.batterySaver) return { kind: "batterySaver" };

	let interval: number | null = null;
	// Number.isFinite: NaN, Infinity e negativos (data.json editado à mão) não viram um timer.
	if (Number.isFinite(i.intervalMin) && i.intervalMin > 0 && i.nextIntervalAt > 0) {
		const ms = i.intervalMin * 60_000;
		// Relógio do aparelho voltou para trás: o horário guardado ficaria horas no futuro. O timer real
		// dispara em no máximo um intervalo, então a tela não mostra mais que isso. Já passou = "agora".
		interval = Math.min(Math.max(i.nextIntervalAt, i.now), i.now + ms);
	}
	const edit = i.syncOnChange && i.changeDueAt > i.now ? i.changeDueAt : null;
	// 062: a nova tentativa depois de uma falha só aparece se vier antes das outras (e ainda no futuro).
	const retry = typeof i.retryAt === "number" && Number.isFinite(i.retryAt) && i.retryAt > i.now ? i.retryAt : null;
	if (retry !== null && (edit === null || retry < edit) && (interval === null || retry < interval)) return { kind: "retry", at: retry };
	if (edit !== null && (interval === null || edit <= interval)) return { kind: "afterEdit", at: edit };
	if (interval !== null) return { kind: "interval", at: interval };
	if (i.syncOnChange) return { kind: "onEdit", seconds: i.changeDebounceSec };
	if (i.syncOnStartup || i.syncOnResume) return { kind: "onStartOrResume" };
	return { kind: "manualOnly" };
}
