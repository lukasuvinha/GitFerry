// Pausa com opções (pedido do Lukas: "a pausa é só pra uma hora... mas não quero que fique inchado de
// botões"). O botão "Pausar" abre um menu: 30 minutos, 1 hora, Até amanhã (8h do dia seguinte, no fuso do
// aparelho), Até eu retomar e Personalizado… (horas e minutos). Lógica pura em src/pause.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MAX_PAUSE_MIN, PAUSE_CHOICES, morningIsToday, pauseEnd, parseCustomPause, pauseUntilText, readPausedUntil } from "../src/pause.ts";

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
test("pause: a custom choice needs its minutes", () => {
	const now = at(2026, 12, 23, 10, 0);
	assert.equal(pauseEnd("custom", now, 90), now.getTime() + 90 * 60_000);
	assert.throws(() => pauseEnd("custom", now));
});

// ---- Personalizado: validação ----
test("custom pause: hours and minutes add up", () => {
	assert.deepEqual(parseCustomPause("2", "30"), { ok: true, minutes: 150 });
	assert.deepEqual(parseCustomPause("", "45"), { ok: true, minutes: 45 }, "empty hours = 0");
	assert.deepEqual(parseCustomPause("3", ""), { ok: true, minutes: 180 }, "empty minutes = 0");
	assert.deepEqual(parseCustomPause(" 1 ", " 5 "), { ok: true, minutes: 65 }, "spaces around are fine");
});
test("custom pause bad input: zero, empty, letters, decimals, negatives and symbols are refused", () => {
	assert.deepEqual(parseCustomPause("0", "0"), { ok: false, error: "tooShort" });
	assert.deepEqual(parseCustomPause("", ""), { ok: false, error: "tooShort" });
	for (const [h, m] of [["abc", "1"], ["1.5", "0"], ["-1", "30"], ["1", "1e3"], ["0x10", "0"], ["1", "5 min"], ["１", "0"]]) {
		assert.deepEqual(parseCustomPause(h, m), { ok: false, error: "invalid" }, `${h}/${m}`);
	}
});
test("custom pause bad input: minutes above 59 are refused (use hours)", () => {
	assert.deepEqual(parseCustomPause("0", "60"), { ok: false, error: "invalid" });
});
test("custom pause abuse: a huge value is refused instead of pausing for years", () => {
	assert.equal(MAX_PAUSE_MIN, 7 * 24 * 60);
	assert.deepEqual(parseCustomPause("168", "0"), { ok: true, minutes: MAX_PAUSE_MIN });
	assert.deepEqual(parseCustomPause("168", "1"), { ok: false, error: "tooLong" });
	assert.deepEqual(parseCustomPause("99999999999999999999", "0"), { ok: false, error: "tooLong" });
	assert.deepEqual(parseCustomPause("1".repeat(5000), "0"), { ok: false, error: "tooLong" }, "giant input");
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
	const keys = ["h.pause", "pause.morning", "pause.30m", "pause.1h", "pause.tomorrow", "pause.forever", "pause.custom", "pause.customTitle", "pause.hours", "pause.minutes", "pause.err.tooShort", "pause.err.tooLong", "pause.err.invalid", "pause.until", "pause.untilDay", "pause.untilResumed", "m.pausedUntil"];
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
