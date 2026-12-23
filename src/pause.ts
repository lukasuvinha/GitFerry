// Regras puras da pausa da sincronização automática (sem Obsidian, para testar fuso, virada de dia e
// reinício). A tela fica em pause-ui.ts. A pausa vale só neste aparelho e a sincronização manual continua.

/** As opções do menu do botão "Pausar", na ordem em que aparecem. */
export const PAUSE_CHOICES = ["30m", "1h", "tomorrow", "forever", "custom"] as const;
export type PauseChoice = (typeof PAUSE_CHOICES)[number];

/** Pausa mais longa aceita no "Personalizado…": 7 dias. Mais que isso é quase sempre engano de digitação. */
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
export function pauseEnd(choice: PauseChoice, now: Date, customMinutes?: number): number {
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
			if (customMinutes === undefined || !Number.isInteger(customMinutes) || customMinutes < 1 || customMinutes > MAX_PAUSE_MIN) throw new Error("custom pause needs 1.." + MAX_PAUSE_MIN + " minutes");
			return now.getTime() + customMinutes * 60_000;
	}
}

export type CustomPause = { ok: true; minutes: number } | { ok: false; error: "tooShort" | "tooLong" | "invalid" };

/**
 * Lê os campos de horas e minutos do "Personalizado…". Só dígitos ASCII (nada de "1.5", "-1", "1e3", "0x10"
 * ou dígitos de outra escrita); vazio conta como 0; minutos de 0 a 59; total de 1 minuto a 7 dias.
 * Um número gigante é recusado pelo tamanho do texto, antes de virar número.
 */
export function parseCustomPause(hoursText: string, minutesText: string): CustomPause {
	const h = hoursText.trim();
	const m = minutesText.trim();
	if ((h && !/^[0-9]+$/.test(h)) || (m && !/^[0-9]+$/.test(m))) return { ok: false, error: "invalid" };
	if (h.length > 6 || m.length > 6) return { ok: false, error: "tooLong" };
	const hours = h ? Number(h) : 0;
	const minutes = m ? Number(m) : 0;
	if (minutes > 59) return { ok: false, error: "invalid" };
	const total = hours * 60 + minutes;
	if (total < 1) return { ok: false, error: "tooShort" };
	if (total > MAX_PAUSE_MIN) return { ok: false, error: "tooLong" };
	return { ok: true, minutes: total };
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
