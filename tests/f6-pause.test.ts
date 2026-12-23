// Pausa com opções (pedido do Lukas: "a pausa é só pra uma hora... mas não quero que fique inchado de
// botões"). O botão "Pausar" abre um menu: 30 minutos, 1 hora, Até amanhã (8h do dia seguinte, no fuso do
// aparelho), Até eu retomar e Personalizado… (horas e minutos). Lógica pura em src/pause.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MAX_PAUSE_MIN, PAUSE_CHOICES, dateFieldValue, latestPauseEnd, morningIsToday, pauseEnd, parseCustomEnd, pauseUntilText, readPausedUntil } from "../src/pause.ts";

const src = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const at = (y: number, mo: number, d: number, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi, 0, 0);

// ---- escolhas do menu ----
test("pause menu: the five choices, in order", () => {
	assert.deepEqual(PAUSE_CHOICES, ["30m", "1h", "tomorrow", "forever", "custom"]);
});
test("pause: 30 minutes and 1 hour count from now", () => {
	const now = at(2026, 12, 23, 15, 0);
	assert.equal(pauseEnd("30m", now), now.getTime() + 30 * 60_000);
	assert.equal(pauseEnd("1h", now), now.getTime() + 60 * 60_000);
});
test("pause: until I resume has no end", () => {
	assert.equal(pauseEnd("forever", at(2026, 12, 23)), Infinity);
});
test("pause until tomorrow: 8:00 of the next day, in the device's time zone", () => {
	const end = new Date(pauseEnd("tomorrow", at(2026, 12, 23, 15, 30)));
	assert.deepEqual([end.getFullYear(), end.getMonth() + 1, end.getDate(), end.getHours(), end.getMinutes()], [2026, 12, 24, 8, 0]);
});
test("pause until tomorrow: just before midnight still means the next calendar day", () => {
	const end = new Date(pauseEnd("tomorrow", at(2026, 12, 23, 23, 59)));
	assert.deepEqual([end.getDate(), end.getHours()], [24, 8]);
});
// Decisão do Lukas (2026-12-23): antes das 8h (madrugada), "até amanhã" vai até as 8h do MESMO dia; a partir
// das 8h, até as 8h do dia seguinte. O rótulo do menu acompanha ("Até as 8h" de madrugada).
test("pause until 8:00: at 00:30 it ends at 8:00 the same day, not 31 hours later", () => {
	const end = new Date(pauseEnd("tomorrow", at(2026, 12, 24, 0, 30)));
	assert.deepEqual([end.getDate(), end.getHours(), end.getMinutes()], [24, 8, 0]);
	assert.equal(morningIsToday(at(2026, 12, 24, 0, 30)), true);
});
test("pause until 8:00: at 07:59 it ends one minute later, the same day", () => {
	const now = at(2026, 12, 24, 7, 59);
	assert.equal(pauseEnd("tomorrow", now), now.getTime() + 60_000);
	assert.equal(morningIsToday(now), true);
});
test("pause until tomorrow: at exactly 08:00 it goes to 8:00 of the next day (never a zero-length pause)", () => {
	const end = new Date(pauseEnd("tomorrow", at(2026, 12, 24, 8, 0)));
	assert.deepEqual([end.getDate(), end.getHours()], [25, 8]);
	assert.equal(morningIsToday(at(2026, 12, 24, 8, 0)), false);
});
/** Roda `fn` num fuso com horário de verão (Nova York) e devolve o fuso original depois. */
function inZone(tz: string, fn: () => void) {
	const old = process.env.TZ;
	process.env.TZ = tz;
	try {
		fn();
	} finally {
		if (old === undefined) delete process.env.TZ;
		else process.env.TZ = old;
	}
}
test("daylight saving: the night the clock jumps forward, 01:30 → 8:00 is 5½ real hours, still 8:00 on the clock", () => {
	inZone("America/New_York", () => {
		const now = new Date(2026, 2, 8, 1, 30); // 8 de março de 2026: às 2h o relógio pula para 3h
		const end = new Date(pauseEnd("tomorrow", now));
		assert.deepEqual([end.getDate(), end.getHours(), end.getMinutes()], [8, 8, 0]);
		assert.equal((end.getTime() - now.getTime()) / 3_600_000, 5.5);
	});
});
test("daylight saving: the night the clock goes back, 01:30 → 8:00 is 7½ real hours, still 8:00 on the clock", () => {
	inZone("America/New_York", () => {
		const now = new Date(2026, 10, 1, 1, 30); // 1º de novembro de 2026: às 2h o relógio volta para 1h
		const end = new Date(pauseEnd("tomorrow", now));
		assert.deepEqual([end.getDate(), end.getHours()], [1, 8]);
		assert.ok([6.5, 7.5].includes((end.getTime() - now.getTime()) / 3_600_000), "01:30 happens twice that night");
	});
});
test("daylight saving: the evening before the jump, 20:00 → next day 8:00 is 11 real hours, 8:00 on the clock", () => {
	inZone("America/New_York", () => {
		const now = new Date(2026, 2, 7, 20, 0);
		const end = new Date(pauseEnd("tomorrow", now));
		assert.deepEqual([end.getDate(), end.getHours()], [8, 8]);
		assert.equal((end.getTime() - now.getTime()) / 3_600_000, 11);
	});
});
test("pause until tomorrow: month and year turn over", () => {
	const end = new Date(pauseEnd("tomorrow", at(2026, 12, 31, 20, 0)));
	assert.deepEqual([end.getFullYear(), end.getMonth() + 1, end.getDate(), end.getHours()], [2027, 1, 1, 8]);
	const feb = new Date(pauseEnd("tomorrow", at(2028, 2, 28, 9, 0)));
	assert.deepEqual([feb.getMonth() + 1, feb.getDate()], [2, 29], "leap year");
});
test("pause: a custom choice needs its end time, in the future and within 7 days", () => {
	const now = at(2026, 12, 23, 10, 0);
	const end = at(2026, 12, 23, 18, 30).getTime();
	assert.equal(pauseEnd("custom", now, end), end);
	assert.throws(() => pauseEnd("custom", now));
	assert.throws(() => pauseEnd("custom", now, now.getTime()), "now is not the future");
	assert.throws(() => pauseEnd("custom", now, now.getTime() + MAX_PAUSE_MIN * 60_000 + 60_000), "beyond 7 days");
});

// ---- Personalizado: data e hora de fim (campos nativos) ----
// Os campos nativos entregam sempre "AAAA-MM-DD" e "HH:MM" (24 h), seja qual for o formato mostrado na tela
// (12 ou 24 horas, dia/mês ou mês/dia): a validação não depende do idioma do aparelho.
test("custom end: a date and a time give that moment on the device's clock", () => {
	const now = at(2026, 12, 23, 10, 0);
	assert.deepEqual(parseCustomEnd("2026-12-24", "15:30", now), { ok: true, until: at(2026, 12, 24, 15, 30).getTime() });
});
test("custom end: an empty date means today", () => {
	const now = at(2026, 12, 23, 10, 0);
	assert.deepEqual(parseCustomEnd("", "18:45", now), { ok: true, until: at(2026, 12, 23, 18, 45).getTime() });
	assert.deepEqual(parseCustomEnd("   ", "18:45", now), { ok: true, until: at(2026, 12, 23, 18, 45).getTime() });
});
test("custom end: today at a time already gone is refused, it does not jump to tomorrow by itself", () => {
	assert.deepEqual(parseCustomEnd("", "09:00", at(2026, 12, 23, 10, 0)), { ok: false, error: "past" });
});
test("custom end: the current minute counts as now and is refused (it would end at once)", () => {
	const now = new Date(2026, 11, 23, 15, 30, 20);
	assert.deepEqual(parseCustomEnd("2026-12-23", "15:30", now), { ok: false, error: "past" });
	assert.deepEqual(parseCustomEnd("2026-12-23", "15:31", now), { ok: true, until: at(2026, 12, 23, 15, 31).getTime() });
});
test("custom end: a date in the past is refused", () => {
	assert.deepEqual(parseCustomEnd("2026-12-22", "23:59", at(2026, 12, 23, 0, 5)), { ok: false, error: "past" });
});
test("custom end: turning the day, month and year (late at night, pick a time tomorrow)", () => {
	assert.deepEqual(parseCustomEnd("2027-01-01", "00:30", at(2026, 12, 31, 23, 50)), { ok: true, until: at(2027, 1, 1, 0, 30).getTime() });
	assert.deepEqual(parseCustomEnd("2028-02-29", "08:00", at(2028, 2, 28, 20, 0)), { ok: true, until: at(2028, 2, 29, 8, 0).getTime() }, "leap day");
});
test("custom end abuse: more than 7 days ahead is refused, exactly 7 days is accepted", () => {
	const now = at(2026, 12, 23, 10, 0);
	assert.equal(MAX_PAUSE_MIN, 7 * 24 * 60);
	assert.deepEqual(parseCustomEnd("2026-12-30", "10:00", now), { ok: true, until: at(2026, 12, 30, 10, 0).getTime() });
	assert.deepEqual(parseCustomEnd("2026-12-30", "10:01", now), { ok: false, error: "tooLong" });
	assert.deepEqual(parseCustomEnd("9999-12-31", "23:59", now), { ok: false, error: "tooLong" });
});
test("custom end bad input: no time is refused with its own message", () => {
	assert.deepEqual(parseCustomEnd("2026-12-24", "", at(2026, 12, 23, 10, 0)), { ok: false, error: "missingTime" });
});
test("custom end bad input: anything that is not what a native field sends is refused", () => {
	const now = at(2026, 12, 23, 10, 0);
	for (const [d, t] of [
		["24/12/2026", "15:30"],
		["2026-13-01", "15:30"],
		["2026-02-30", "15:30"],
		["2026-12-24", "25:00"],
		["2026-12-24", "15:60"],
		["2026-12-24", "3:30 PM"],
		["2026-12-24", "15:30:00x"],
		["２０２６-12-24", "15:30"],
		["2026-12-24<script>", "15:30"],
		["2026-12-24".repeat(500), "15:30"],
	]) {
		assert.deepEqual(parseCustomEnd(d, t, now), { ok: false, error: "invalid" }, `${d.slice(0, 30)} ${t}`);
	}
});
test("custom end: a time field that also sends seconds (some browsers) is accepted", () => {
	assert.deepEqual(parseCustomEnd("2026-12-24", "15:30:00", at(2026, 12, 23, 10, 0)), { ok: true, until: at(2026, 12, 24, 15, 30).getTime() });
});
test("daylight saving: a time that does not exist that night (clock jumps 2:00 → 3:00) is refused, not moved", () => {
	inZone("America/New_York", () => {
		const now = new Date(2026, 2, 7, 20, 0);
		assert.deepEqual(parseCustomEnd("2026-03-08", "02:30", now), { ok: false, error: "dstGap" });
		assert.deepEqual(parseCustomEnd("2026-03-08", "03:30", now), { ok: true, until: new Date(2026, 2, 8, 3, 30).getTime() });
	});
});
test("daylight saving: a time that happens twice (clock goes back) is accepted and ends at 1:30 on the clock", () => {
	inZone("America/New_York", () => {
		const now = new Date(2026, 9, 31, 20, 0);
		const r = parseCustomEnd("2026-11-01", "01:30", now);
		assert.equal(r.ok, true);
		if (r.ok) assert.deepEqual([new Date(r.until).getDate(), new Date(r.until).getHours(), new Date(r.until).getMinutes()], [1, 1, 30]);
	});
});
test("custom end: the latest allowed end is shown to the person in the 7-day message (max for the fields)", () => {
	const now = new Date(2026, 11, 23, 10, 0, 42);
	assert.equal(latestPauseEnd(now), now.getTime() + MAX_PAUSE_MIN * 60_000);
	assert.equal(dateFieldValue(new Date(2026, 0, 5)), "2026-01-05");
});

// ---- texto "Pausado até" ----
test("paused text: today shows only the time; another day adds the date; no end says until you resume", () => {
	const now = at(2026, 12, 23, 15, 0);
	const time = (d: Date) => `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
	const day = (d: Date) => `${d.getDate()}/${d.getMonth() + 1}`;
	assert.deepEqual(pauseUntilText(at(2026, 12, 23, 15, 30).getTime(), now, time, day), { kind: "today", time: "15:30" });
	assert.deepEqual(pauseUntilText(at(2026, 12, 24, 8, 0).getTime(), now, time, day), { kind: "later", time: "8:00", day: "24/12" });
	assert.deepEqual(pauseUntilText(Infinity, now, time, day), { kind: "forever" });
});

// ---- reinício: o que fica guardado no aparelho ----
test("restart: a stored pause in the future is still on; one in the past is over", () => {
	const now = at(2026, 12, 23, 15, 0).getTime();
	assert.equal(readPausedUntil(String(now + 60_000), now), now + 60_000);
	assert.equal(readPausedUntil(String(now - 1), now), 0, "ended while Obsidian was closed");
	assert.equal(readPausedUntil("forever", now), Infinity);
	assert.equal(readPausedUntil(null, now), 0);
});
test("restart bad input: a broken stored value never pauses forever by accident", () => {
	const now = at(2026, 12, 23, 15, 0).getTime();
	for (const v of ["", "abc", "NaN", "Infinity", "-5", "1e400", " "]) assert.equal(readPausedUntil(v, now), 0, JSON.stringify(v));
});
test("restart abuse: a stored end further away than the longest pause is capped (edited storage)", () => {
	const now = at(2026, 12, 23, 15, 0).getTime();
	assert.equal(readPausedUntil(String(now + 365 * 86_400_000), now), 0);
});

// ---- ligação com o painel, as configurações e os textos ----
test("panel and settings: one Pause button that opens the menu; the old fixed 1-hour button is gone", () => {
	const h = src("src/health.ts");
	assert.doesNotMatch(h, /pauseSync\(60\)/);
	assert.match(h, /openPauseMenu\(/);
	const s = src("src/settings-tab.ts");
	assert.doesNotMatch(s, /pauseSync\(60\)/);
	assert.match(s, /openPauseMenu\(/);
	const ui = src("src/pause-ui.ts");
	assert.match(ui, /new Menu\(\)/);
	assert.match(ui, /extends Modal/);
});
test("panel: while paused, the status card says until when and the button is Resume", () => {
	const h = src("src/health.ts");
	assert.match(h, /pauseUntilText\(/);
	assert.match(h, /t\("h\.resume"\)/);
});
test("labels exist in every language", () => {
	const keys = ["h.pause", "pause.morning", "pause.30m", "pause.1h", "pause.tomorrow", "pause.forever", "pause.custom", "pause.customTitle", "pause.customHint", "pause.date", "pause.time", "pause.err.past", "pause.err.missingTime", "pause.err.dstGap", "pause.err.tooLong", "pause.err.invalid", "pause.until", "pause.untilDay", "pause.untilResumed", "m.pausedUntil"];
	for (const lang of ["en", "pt", "es", "de", "fr", "ja", "ko", "zh"]) {
		const l = src(`src/locales/${lang}.ts`);
		for (const k of keys) assert.match(l, new RegExp(`"${k.replace(/\./g, "\\.")}": "[^"]+"`), `${lang}: ${k}`);
	}
	assert.match(src("src/locales/pt.ts"), /"h\.pause": "Pausar"/);
});

test("menu label: before 8:00 the item says Until 8:00; from 8:00 on it says Until tomorrow (8:00)", () => {
	const ui = src("src/pause-ui.ts");
	assert.match(ui, /morningIsToday\(/);
	assert.match(ui, /"pause\.morning"/);
	assert.match(src("src/locales/pt.ts"), /"pause\.morning": "Até as 8h"/);
	assert.match(src("src/locales/en.ts"), /"pause\.morning": "Until 8:00"/);
});

test("custom dialog: native date and time fields, with min/max for the 7-day window; no hours/minutes boxes", () => {
	const ui = src("src/pause-ui.ts");
	assert.match(ui, /createEl\("input", \{ type,/, "the input type comes from the field helper");
	assert.match(ui, /field\(t\("pause\.date"\), "date"/);
	assert.match(ui, /field\(t\("pause\.time"\), "time"/);
	assert.match(ui, /parseCustomEnd\(/);
	assert.match(ui, /min: dateFieldValue\(/);
	assert.doesNotMatch(ui, /inputmode/);
	assert.doesNotMatch(ui, /parseCustomPause/);
});
