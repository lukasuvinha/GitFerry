// Regras do seletor do "Personalizado…" (calendário do mês dentro da janela + roletas de hora e minuto).
// Nada aqui depende do Obsidian nem do DOM: a janela (pause-ui.ts) só desenha e repassa toques e teclas,
// e o resultado passa pelas mesmas regras de antes (parseCustomEnd: futuro, no máximo 7 dias).
import { latestPauseEnd, parseCustomEnd, type CustomEnd } from "./pause.ts";

/** Um dia do calendário (mês de 1 a 12), sem hora: o que a grade mostra e o que a pessoa escolhe. */
export interface Day {
	y: number;
	m: number;
	d: number;
}

export interface Cell extends Day {
	/** false = dia do mês anterior ou seguinte, mostrado só para completar a semana. */
	inMonth: boolean;
}

export interface Pick {
	day: Day;
	hour: number;
	minute: number;
}

const pad = (n: number) => String(n).padStart(2, "0");
// Meio-dia: a conta de dias nunca cai num horário que o horário de verão pula.
const noon = (x: Day) => new Date(x.y, x.m - 1, x.d, 12, 0, 0, 0);
const toDay = (dt: Date): Day => ({ y: dt.getFullYear(), m: dt.getMonth() + 1, d: dt.getDate() });
const addDays = (x: Day, n: number): Day => {
	const dt = noon(x);
	dt.setDate(dt.getDate() + n);
	return toDay(dt);
};
const key = (x: Day) => x.y * 10_000 + x.m * 100 + x.d;

/** O dia existe? (30 de fevereiro, mês 13 e NaN não.) */
function exists(x: Day): boolean {
	if (![x.y, x.m, x.d].every(Number.isInteger)) return false;
	const dt = noon(x);
	return dt.getFullYear() === x.y && dt.getMonth() === x.m - 1 && dt.getDate() === x.d;
}

/**
 * As semanas de um mês, cada uma com 7 dias, começando no dia da semana do aparelho (0 = domingo,
 * 1 = segunda). Os dias de fora do mês completam a primeira e a última semana, como em qualquer calendário.
 */
export function monthGrid(year: number, month: number, weekStart: number): Cell[][] {
	const first: Day = { y: year, m: month, d: 1 };
	const lead = (noon(first).getDay() - weekStart + 7) % 7;
	let cur = addDays(first, -lead);
	const weeks: Cell[][] = [];
	do {
		const week: Cell[] = [];
		for (let i = 0; i < 7; i++) {
			week.push({ ...cur, inMonth: cur.m === month && cur.y === year });
			cur = addDays(cur, 1);
		}
		weeks.push(week);
	} while (cur.m === month && cur.y === year);
	return weeks;
}

/** Dá para escolher esse dia? De hoje até o dia em que caem os 7 dias do limite (o resto fica desativado). */
export function dayAllowed(x: Day, now: Date): boolean {
	if (!exists(x)) return false;
	const k = key(x);
	return k >= key(toDay(now)) && k <= key(toDay(new Date(latestPauseEnd(now))));
}

/** O mês tem algum dia permitido? (As setas de mês só vão até onde há o que escolher.) */
export function canShowMonth(year: number, month: number, now: Date): boolean {
	const first = year * 100 + month;
	const a = toDay(now);
	const b = toDay(new Date(latestPauseEnd(now)));
	return first >= a.y * 100 + a.m && first <= b.y * 100 + b.m;
}

/**
 * Teclado no calendário (o padrão de "grade" de acessibilidade): setas andam um dia ou uma semana, Home e
 * End vão ao começo e ao fim da semana. Nunca sai dos dias permitidos: uma seta que sairia não faz nada;
 * Home e End param no primeiro ou no último dia permitido da semana.
 */
export function moveDay(from: Day, keyName: string, now: Date, weekStart: number): Day {
	const step: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
	if (keyName in step) {
		const to = addDays(from, step[keyName]);
		return dayAllowed(to, now) ? to : from;
	}
	if (keyName === "Home" || keyName === "End") {
		const back = (noon(from).getDay() - weekStart + 7) % 7;
		let to = keyName === "Home" ? addDays(from, -back) : addDays(from, 6 - back);
		const dir = keyName === "Home" ? 1 : -1;
		while (!dayAllowed(to, now) && key(to) !== key(from)) to = addDays(to, dir);
		return to;
	}
	return from;
}

// ---- roletas ----

/** Os valores de cada roleta: hora em 24 h (00–23) ou 12 h (12, 1–11, como no relógio), minutos 00–59. */
export function wheelValues(kind: "hour" | "minute", cycle: 12 | 24): string[] {
	if (kind === "minute") return Array.from({ length: 60 }, (_, i) => pad(i));
	if (cycle === 24) return Array.from({ length: 24 }, (_, i) => pad(i));
	return ["12", ...Array.from({ length: 11 }, (_, i) => String(i + 1))];
}

/** Posição na roleta de 12 h (0 = "12") + AM/PM → hora de 0 a 23. 12 AM é meia-noite (0); 12 PM é meio-dia (12). */
export function to24(index12: number, pm: boolean): number {
	return (index12 % 12) + (pm ? 12 : 0);
}

/** Hora de 0 a 23 → posição na roleta de 12 h e AM/PM. */
export function from24(hour: number): { index: number; pm: boolean } {
	return { index: hour % 12, pm: hour >= 12 };
}

/** Limita uma posição à lista (arredonda; fora da lista vai para a ponta). */
export function clampIndex(i: number, count: number): number {
	if (!Number.isFinite(i) || count < 1) return 0;
	return Math.min(count - 1, Math.max(0, Math.round(i)));
}

/**
 * Qual item está no meio da roleta, pela rolagem. Cada item tem a mesma altura e a lista tem um espaço em
 * cima e embaixo do tamanho certo para o primeiro e o último caberem no meio: rolagem 0 = primeiro item.
 */
export function indexFromScroll(scrollTop: number, itemHeight: number, count: number): number {
	if (!(itemHeight > 0)) return 0;
	return clampIndex(scrollTop / itemHeight, count);
}

// ---- formato do aparelho ----

/** 12 ou 24 horas, pelo idioma do aparelho (o mesmo que os relógios do sistema usam). */
export function hourCycleOf(locale: string): 12 | 24 {
	const cycle = (l?: string) => (new Intl.DateTimeFormat(l, { hour: "numeric" }).resolvedOptions() as { hourCycle?: string }).hourCycle;
	let c: string | undefined;
	try {
		c = cycle(locale);
	} catch {
		c = cycle();
	}
	return c === "h11" || c === "h12" ? 12 : 24;
}

// Países que começam a semana no domingo, para WebViews sem Intl.Locale.weekInfo (lista curta do CLDR).
const SUNDAY_FIRST = new Set(["US", "CA", "BR", "MX", "JP", "KR", "TW", "HK", "IL", "PH", "IN", "ZA", "SA", "AR", "CO", "PE", "VE"]);

/** Primeiro dia da semana pelo idioma do aparelho: 0 = domingo, 1 = segunda, 6 = sábado. */
export function weekStartOf(locale: string): number {
	try {
		const loc = new Intl.Locale(locale) as Intl.Locale & { getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number } };
		const info = loc.getWeekInfo?.() ?? loc.weekInfo;
		if (info && Number.isInteger(info.firstDay)) return info.firstDay % 7;
		const region = loc.maximize().region ?? "";
		return SUNDAY_FIRST.has(region) ? 0 : 1;
	} catch {
		return 1;
	}
}

// ---- seleção inicial e resultado ----

/** Ao abrir: hoje selecionado e a próxima hora cheia (15:41 → 16:00). Perto da meia-noite isso é amanhã às 0:00. */
export function defaultPick(now: Date): Pick {
	const next = new Date(now.getTime());
	next.setMinutes(0, 0, 0);
	next.setHours(next.getHours() + 1);
	return { day: toDay(next), hour: next.getHours(), minute: next.getMinutes() };
}

/**
 * O que a pessoa escolheu vira o fim da pausa pelas mesmas regras do campo de antes (parseCustomEnd): no
 * futuro, no máximo 7 dias, hora que o horário de verão pula recusada. Valores fora das roletas são recusados.
 */
export function pickToEnd(p: Pick, now: Date): CustomEnd {
	const okInt = (n: number, max: number) => Number.isInteger(n) && n >= 0 && n <= max;
	if (!okInt(p.hour, 23) || !okInt(p.minute, 59) || !exists(p.day) || p.day.y < 1000 || p.day.y > 9999) return { ok: false, error: "invalid" };
	return parseCustomEnd(`${p.day.y}-${pad(p.day.m)}-${pad(p.day.d)}`, `${pad(p.hour)}:${pad(p.minute)}`, now);
}
