// Seletor próprio do "Personalizado…": calendário do mês dentro da janela + roletas de hora e minuto.
// As regras ficam em src/pause-picker.ts (sem Obsidian); a janela só desenha e repassa toques/teclas.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
	canShowMonth,
	clampIndex,
	dayAllowed,
	defaultPick,
	from24,
	hourCycleOf,
	indexFromScroll,
	monthGrid,
	moveDay,
	pickToEnd,
	to24,
	weekStartOf,
	wheelValues,
	type Day,
} from "../src/pause-picker.ts";
import { MAX_PAUSE_MIN } from "../src/pause.ts";

const at = (y: number, mo: number, d: number, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi, 0, 0);
const day = (y: number, m: number, d: number): Day => ({ y, m, d });
const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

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

// ---- grade do mês ----
test("month grid: December 2026 starting on Sunday has 5 weeks, the first one from Nov 29", () => {
	const g = monthGrid(2026, 12, 0);
	assert.equal(g.length, 5);
	assert.deepEqual(g[0].map((c) => [c.m, c.d, c.inMonth]), [
		[11, 29, false],
		[11, 30, false],
		[12, 1, true],
		[12, 2, true],
		[12, 3, true],
		[12, 4, true],
		[12, 5, true],
	]);
	assert.deepEqual(g[4].map((c) => c.d), [27, 28, 29, 30, 31, 1, 2]);
	assert.ok(g.every((w) => w.length === 7));
});
test("month grid: starting on Monday shifts the columns; February 2026 fits exactly in 4 weeks", () => {
	assert.deepEqual(monthGrid(2026, 12, 1)[0].map((c) => c.d), [30, 1, 2, 3, 4, 5, 6]);
	const feb = monthGrid(2026, 2, 0);
	assert.equal(feb.length, 4, "Feb 1 2026 is a Sunday and Feb has 28 days");
	assert.equal(monthGrid(2028, 2, 0).flat().filter((c) => c.inMonth).length, 29, "leap year");
});
test("month grid: a 6-week month (August 2026 starting on Sunday) and January after December", () => {
	assert.equal(monthGrid(2026, 8, 0).length, 6);
	assert.deepEqual(monthGrid(2027, 1, 0)[0].slice(0, 5).map((c) => [c.y, c.m, c.d]), [
		[2026, 12, 27],
		[2026, 12, 28],
		[2026, 12, 29],
		[2026, 12, 30],
		[2026, 12, 31],
	]);
});

// ---- dias permitidos: de hoje até o dia do limite de 7 dias ----
test("allowed days: past days are off, today is on, the 7th day ahead is on, the 8th is off", () => {
	const now = at(2026, 12, 23, 15, 41);
	assert.equal(dayAllowed(day(2026, 12, 22), now), false);
	assert.equal(dayAllowed(day(2026, 12, 23), now), true);
	assert.equal(dayAllowed(day(2026, 12, 30), now), true);
	assert.equal(dayAllowed(day(2026, 12, 31), now), false);
	assert.equal(dayAllowed(day(2027, 1, 1), now), false);
});
test("allowed days: across the end of the month and the year", () => {
	const now = at(2026, 12, 28, 10, 0);
	assert.equal(dayAllowed(day(2027, 1, 4), now), true);
	assert.equal(dayAllowed(day(2027, 1, 5), now), false);
	assert.equal(canShowMonth(2026, 12, now), true);
	assert.equal(canShowMonth(2027, 1, now), true);
	assert.equal(canShowMonth(2027, 2, now), false);
	assert.equal(canShowMonth(2026, 11, now), false);
});
test("allowed days bad input: a day that does not exist is never allowed", () => {
	const now = at(2026, 2, 25, 10, 0);
	assert.equal(dayAllowed(day(2026, 2, 30), now), false);
	assert.equal(dayAllowed(day(2026, 13, 1), now), false);
	assert.equal(dayAllowed(day(Number.NaN, 1, 1), now), false);
});

// ---- teclado no calendário ----
test("calendar keys: arrows move by a day or a week; Home/End go to the start/end of the week", () => {
	const now = at(2026, 12, 23, 10, 0);
	assert.deepEqual(moveDay(day(2026, 12, 24), "ArrowRight", now, 0), day(2026, 12, 25));
	assert.deepEqual(moveDay(day(2026, 12, 24), "ArrowLeft", now, 0), day(2026, 12, 23));
	assert.deepEqual(moveDay(day(2026, 12, 23), "ArrowDown", now, 0), day(2026, 12, 30));
	assert.deepEqual(moveDay(day(2026, 12, 30), "ArrowUp", now, 0), day(2026, 12, 23));
	assert.deepEqual(moveDay(day(2026, 12, 24), "Home", now, 0), day(2026, 12, 23), "Sunday is the 20th, before today: stops at today");
	assert.deepEqual(moveDay(day(2026, 12, 24), "End", now, 0), day(2026, 12, 26));
});
test("calendar keys abuse: the arrows never leave the allowed days", () => {
	const now = at(2026, 12, 23, 10, 0);
	assert.deepEqual(moveDay(day(2026, 12, 23), "ArrowLeft", now, 0), day(2026, 12, 23));
	assert.deepEqual(moveDay(day(2026, 12, 23), "ArrowUp", now, 0), day(2026, 12, 23));
	assert.deepEqual(moveDay(day(2026, 12, 30), "ArrowRight", now, 0), day(2026, 12, 30));
	assert.deepEqual(moveDay(day(2026, 12, 25), "ArrowDown", now, 0), day(2026, 12, 25));
	assert.deepEqual(moveDay(day(2026, 12, 25), "x", now, 0), day(2026, 12, 25));
});

// ---- roletas ----
test("wheels: 24-hour shows 00–23, 12-hour shows 12, 1–11, minutes 00–59", () => {
	assert.deepEqual(wheelValues("hour", 24).slice(0, 3), ["00", "01", "02"]);
	assert.equal(wheelValues("hour", 24).length, 24);
	assert.deepEqual(wheelValues("hour", 12), ["12", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11"]);
	assert.equal(wheelValues("minute", 24).length, 60);
	assert.equal(wheelValues("minute", 24)[5], "05");
});
test("wheels: 12-hour index and AM/PM become a 24-hour hour and back (12 AM = 0, 12 PM = 12)", () => {
	assert.equal(to24(0, false), 0);
	assert.equal(to24(0, true), 12);
	assert.equal(to24(1, true), 13);
	assert.equal(to24(11, false), 11);
	assert.deepEqual(from24(0), { index: 0, pm: false });
	assert.deepEqual(from24(12), { index: 0, pm: true });
	assert.deepEqual(from24(15), { index: 3, pm: true });
	assert.deepEqual(from24(23), { index: 11, pm: true });
});
test("wheels: the item in the middle comes from the scroll position, rounded to the nearest item", () => {
	assert.equal(indexFromScroll(0, 40, 24), 0);
	assert.equal(indexFromScroll(19, 40, 24), 0);
	assert.equal(indexFromScroll(21, 40, 24), 1);
	assert.equal(indexFromScroll(40 * 23, 40, 24), 23);
});
test("wheels abuse: overscroll, negative, NaN or a zero item height never pick a value outside the list", () => {
	assert.equal(indexFromScroll(-500, 40, 24), 0);
	assert.equal(indexFromScroll(1e9, 40, 24), 23);
	assert.equal(indexFromScroll(Number.NaN, 40, 24), 0);
	assert.equal(indexFromScroll(100, 0, 24), 0);
	assert.equal(clampIndex(99, 60), 59);
	assert.equal(clampIndex(-3, 60), 0);
	assert.equal(clampIndex(2.7, 60), 3);
});

// ---- formato do aparelho ----
test("device format: 12 or 24 hours and the first day of the week come from the language", () => {
	assert.equal(hourCycleOf("en-US"), 12);
	assert.equal(hourCycleOf("pt-BR"), 24);
	assert.equal(hourCycleOf("de-DE"), 24);
	assert.equal(hourCycleOf("ko-KR"), 12);
	assert.equal(weekStartOf("en-US"), 0);
	assert.equal(weekStartOf("pt-BR"), 0);
	assert.equal(weekStartOf("de-DE"), 1);
	assert.equal(weekStartOf("fr-FR"), 1);
});
test("device format bad input: a broken language tag falls back instead of throwing", () => {
	assert.doesNotThrow(() => hourCycleOf("not a locale!!"));
	assert.ok([12, 24].includes(hourCycleOf("not a locale!!")));
	assert.ok([0, 1, 6].includes(weekStartOf("")));
});

// ---- seleção inicial e resultado ----
test("start: today is selected, the time is the next full hour", () => {
	assert.deepEqual(defaultPick(at(2026, 12, 23, 15, 41)), { day: day(2026, 12, 23), hour: 16, minute: 0 });
	assert.deepEqual(defaultPick(at(2026, 12, 23, 7, 0)), { day: day(2026, 12, 23), hour: 8, minute: 0 });
});
test("start: late at night the next full hour is tomorrow at 0:00, so tomorrow is selected", () => {
	assert.deepEqual(defaultPick(at(2026, 12, 31, 23, 20)), { day: day(2027, 1, 1), hour: 0, minute: 0 });
});
test("result: the pick goes through the same rules as before (future, at most 7 days)", () => {
	const now = at(2026, 12, 23, 15, 41);
	assert.deepEqual(pickToEnd({ day: day(2026, 12, 23), hour: 16, minute: 0 }, now), { ok: true, until: at(2026, 12, 23, 16, 0).getTime() });
	assert.deepEqual(pickToEnd({ day: day(2026, 12, 23), hour: 15, minute: 0 }, now), { ok: false, error: "past" });
	assert.deepEqual(pickToEnd({ day: day(2026, 12, 23), hour: 15, minute: 41 }, now), { ok: false, error: "past" }, "the current minute is now");
	assert.deepEqual(pickToEnd({ day: day(2026, 12, 30), hour: 15, minute: 41 }, now), { ok: true, until: now.getTime() + MAX_PAUSE_MIN * 60_000 });
	assert.deepEqual(pickToEnd({ day: day(2026, 12, 30), hour: 15, minute: 42 }, now), { ok: false, error: "tooLong" });
});
test("result abuse: values outside the wheels are refused, not wrapped around", () => {
	const now = at(2026, 12, 23, 10, 0);
	assert.deepEqual(pickToEnd({ day: day(2026, 12, 24), hour: 24, minute: 0 }, now), { ok: false, error: "invalid" });
	assert.deepEqual(pickToEnd({ day: day(2026, 12, 24), hour: 10, minute: 60 }, now), { ok: false, error: "invalid" });
	assert.deepEqual(pickToEnd({ day: day(2026, 12, 24), hour: -1, minute: 0 }, now), { ok: false, error: "invalid" });
	assert.deepEqual(pickToEnd({ day: day(2026, 12, 24), hour: 1.5, minute: 0 }, now), { ok: false, error: "invalid" });
});
test("result: daylight saving gap (2:30 does not exist on March 8 in New York) is refused with its own error", () => {
	inZone("America/New_York", () => {
		const now = new Date(2026, 2, 7, 20, 0);
		assert.deepEqual(pickToEnd({ day: day(2026, 3, 8), hour: 2, minute: 30 }, now), { ok: false, error: "dstGap" });
		assert.equal(pickToEnd({ day: day(2026, 3, 8), hour: 3, minute: 30 }, now).ok, true);
	});
});

// ---- a janela ----
test("dialog: inline calendar grid and hour/minute wheels, no native date/time inputs", () => {
	const ui = src("src/pause-ui.ts");
	assert.doesNotMatch(ui, /"date"|"time"|showPicker/, "the native fields are gone");
	assert.match(ui, /role: "grid"/);
	assert.match(ui, /role: "spinbutton"/);
	assert.match(ui, /aria-valuetext/);
	assert.match(ui, /pickToEnd\(/);
	assert.match(ui, /"wheel"|scrollend|addEventListener\("scroll"/);
	assert.match(ui, /pointerdown/);
	assert.doesNotMatch(ui, /innerHTML|outerHTML|insertAdjacentHTML/);
});
test("dialog CSS: scroll snapping wheels and a 7-column grid, colors from the theme", () => {
	const css = src("styles.css");
	assert.match(css, /scroll-snap-type: y mandatory/);
	assert.match(css, /scroll-snap-align: center/);
	assert.match(css, /grid-template-columns: repeat\(7/);
	assert.match(css, /\.vsg-pause-modal \.vsg-cal-day\.is-selected \{[^}]*var\(--interactive-accent\)/);
	// Mais específico que o botão padrão do Obsidian (button:not(.clickable-icon)): sem borda nem sombra em cada dia.
	assert.match(css, /\.vsg-pause-modal \.vsg-cal-day \{[^}]*box-shadow: none/);
});
test("dialog labels exist in every language", () => {
	for (const lang of ["en", "pt", "es", "de", "fr", "ja", "ko", "zh"]) {
		const l = src(`src/locales/${lang}.ts`);
		for (const k of ["pause.prevMonth", "pause.nextMonth", "pause.hour", "pause.minute", "pause.ampm", "pause.endsAt", "pause.err.past", "pause.err.dstGap", "pause.err.tooLong"]) {
			assert.match(l, new RegExp(`"${k.replace(/\./g, "\\.")}"`), `${lang}: ${k}`);
		}
	}
});
