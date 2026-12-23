// Regras puras da pausa da sincronização automática (sem Obsidian, para testar fuso, virada de dia e
// reinício). A tela fica em pause-ui.ts. A pausa vale só neste aparelho e a sincronização manual continua.

/** As opções do menu do botão "Pausar", na ordem em que aparecem. */
export const PAUSE_CHOICES = ["30m", "1h", "tomorrow", "forever", "custom"] as const;
export type PauseChoice = (typeof PAUSE_CHOICES)[number];

/** Pausa mais longa aceita (limite de segurança do "Personalizado…" e do valor guardado): 7 dias. */
export const MAX_PAUSE_MIN = 7 * 24 * 60;
/** "Até amanhã" volta sozinho a esta hora (do dia seguinte, ou de hoje se for madrugada), no fuso do aparelho. */
export const TOMORROW_HOUR = 8;

/**
 * De madrugada (antes das 8h), "até amanhã" quer dizer "até as 8h de hoje": ninguém que pausa à 00:30 espera
 * ficar 31 horas sem sincronizar (decisão do Lukas, 2026-12-23). O menu mostra "Até as 8h" nesse caso.
 */
export function morningIsToday(now: Date): boolean {
	return now.getHours() < TOMORROW_HOUR;
}

/**
 * Quando a pausa termina (epoch ms), ou Infinity para "até eu retomar". "Até amanhã" usa o calendário do
 * próprio aparelho (8h no relógio da parede, não "agora + N horas"): setDate(+1) cuida de fim de mês, de ano
 * bissexto, e setHours(8) acerta o dia em que o horário de verão começa ou acaba.
 */
export function pauseEnd(choice: PauseChoice, now: Date, customUntil?: number): number {
	switch (choice) {
		case "30m":
			return now.getTime() + 30 * 60_000;
		case "1h":
			return now.getTime() + 60 * 60_000;
		case "forever":
			return Infinity;
		case "tomorrow": {
			const d = new Date(now.getTime());
			if (!morningIsToday(now)) d.setDate(d.getDate() + 1);
			d.setHours(TOMORROW_HOUR, 0, 0, 0);
			return d.getTime();
		}
		case "custom":
			// O fim já vem de parseCustomEnd; aqui só a guarda final (futuro e dentro de 7 dias).
			if (customUntil === undefined || !Number.isFinite(customUntil) || customUntil <= now.getTime() || customUntil > latestPauseEnd(now)) throw new Error("custom pause needs an end in the next 7 days");
			return customUntil;
	}
}

export type CustomEnd = { ok: true; until: number } | { ok: false; error: "past" | "tooLong" | "missingTime" | "invalid" | "dstGap" };

/** A pausa mais distante aceita a partir de agora (7 dias): o limite de segurança, mostrado na mensagem. */
export function latestPauseEnd(now: Date): number {
	return now.getTime() + MAX_PAUSE_MIN * 60_000;
}

/** Uma data no formato do campo nativo de data ("AAAA-MM-DD"), no calendário do aparelho (para min e max). */
export function dateFieldValue(d: Date): string {
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * Lê o "Personalizado…": a data e a hora em que a pausa acaba, como os campos nativos entregam. O campo de
 * data manda sempre "AAAA-MM-DD" e o de hora "HH:MM" em 24 h (às vezes com segundos), qualquer que seja o
 * formato mostrado na tela (12/24 h, dia/mês): por isso a validação não depende do idioma do aparelho.
 * - Data vazia = hoje. Hora vazia = erro próprio ("escolha a hora").
 * - Qualquer outra forma (texto digitado à mão, dia 30 de fevereiro, 25:00, dígitos de outra escrita) = inválido.
 * - O momento é montado no relógio do aparelho. Se ele não existe naquela noite (o horário de verão pula de
 *   2:00 para 3:00), é recusado em vez de mudar sozinho para outra hora.
 * - Igual a agora ou no passado = recusado; mais de 7 dias à frente = recusado (o mesmo limite de antes).
 */
export function parseCustomEnd(dateText: string, timeText: string, now: Date): CustomEnd {
	const dt = dateText.trim();
	const tt = timeText.trim();
	if (dt.length > 10 || tt.length > 12) return { ok: false, error: "invalid" };
	if (!tt) return { ok: false, error: "missingTime" };
	const dm = dt ? /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(dt) : null;
	if (dt && !dm) return { ok: false, error: "invalid" };
	const tm = /^([0-9]{2}):([0-9]{2})(?::[0-9]{2}(?:\.[0-9]{1,3})?)?$/.exec(tt);
	if (!tm) return { ok: false, error: "invalid" };
	const y = dm ? Number(dm[1]) : now.getFullYear();
	const mo = dm ? Number(dm[2]) : now.getMonth() + 1;
	const d = dm ? Number(dm[3]) : now.getDate();
	const h = Number(tm[1]);
	const mi = Number(tm[2]);
	if (h > 23 || mi > 59) return { ok: false, error: "invalid" };
	// O dia existe? (meio-dia não é afetado pelo horário de verão.) 30/02 vira 02/03 no Date e é pego aqui.
	const day = new Date(y, mo - 1, d, 12, 0, 0, 0);
	if (day.getFullYear() !== y || day.getMonth() !== mo - 1 || day.getDate() !== d) return { ok: false, error: "invalid" };
	const end = new Date(y, mo - 1, d, h, mi, 0, 0);
	if (end.getHours() !== h || end.getMinutes() !== mi || end.getDate() !== d) return { ok: false, error: "dstGap" };
	const until = end.getTime();
	if (until <= now.getTime()) return { ok: false, error: "past" };
	if (until > latestPauseEnd(now)) return { ok: false, error: "tooLong" };
	return { ok: true, until };
}

/**
 * O fim da pausa guardado no aparelho (sobrevive a reiniciar o Obsidian). Uma pausa que acabou com o app
 * fechado volta como 0 (não pausado). Valor quebrado ou mais longe que a pausa mais longa possível (alguém
 * editou o armazenamento) também vira 0: nunca pausa para sempre por acidente.
 */
export function readPausedUntil(stored: string | null, now: number): number {
	if (stored === "forever") return Infinity;
	if (!stored || !/^[0-9]{1,16}$/.test(stored)) return 0;
	const n = Number(stored);
	if (n <= now) return 0;
	if (n > now + (MAX_PAUSE_MIN + 1) * 60_000) return 0;
	return n;
}

export type PauseUntilText = { kind: "forever" } | { kind: "today"; time: string } | { kind: "later"; time: string; day: string };

/** Como dizer "pausado até": só a hora se for hoje; dia e hora se for outro dia; sem prazo se Infinity. */
export function pauseUntilText(until: number, now: Date, time: (d: Date) => string, day: (d: Date) => string): PauseUntilText {
	if (until === Infinity) return { kind: "forever" };
	const d = new Date(until);
	if (d.toDateString() === now.toDateString()) return { kind: "today", time: time(d) };
	return { kind: "later", time: time(d), day: day(d) };
}
