// Comportamento da Central conforme docs/DESIGN.md (relatório 086): D6 nada pula ao carregar, D8 nomes inteiros,
// D9 movimento reduzido. As posições reais na tela estão em e2e/specs/central-behavior*.e2e.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cleanName, LIMITS } from "../src/devices.ts";
import { reducedMotion } from "../src/motion.ts";
import { DEFAULT_ROWS, formatReserve, MAX_ROWS, parseReserve, reserveFor } from "../src/list-reserve.ts";

const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
/** O CSS sem comentários: um valor citado num comentário não conta como regra. */
const css = src("styles.css").replace(/\/\*[\s\S]*?\*\//g, "");

// ---- D6: a lista de dispositivos não empurra a tela ----
test("D6: the space of the last list is kept for the next opening at the same width", () => {
	const saved = parseReserve(formatReserve({ rows: 3, height: 248, width: 520 }));
	assert.deepEqual(saved, { rows: 3, height: 248, width: 520 });
	assert.deepEqual(reserveFor(saved, 520), { rows: 3, height: 248 });
});
test("D6: at another width the old height is not used (names wrap differently), only the row count", () => {
	const saved = { rows: 3, height: 248, width: 520 };
	assert.deepEqual(reserveFor(saved, 380), { rows: 3, height: 0 });
	assert.deepEqual(reserveFor(saved, 521), { rows: 3, height: 248 }, "arredondamento de 1px");
	assert.deepEqual(reserveFor(saved, 0), { rows: 3, height: 248 }, "largura ainda desconhecida");
});
test("D6: the first time there is nothing saved: a default number of rows", () => {
	assert.deepEqual(reserveFor(null, 520), { rows: DEFAULT_ROWS, height: 0 });
});
test("D6 bad input: damaged or absurd saved values are ignored, never drawn", () => {
	for (const raw of [null, "", "x", "null", "[]", "{}", "3", '"a"', '{"rows":"3","height":1,"width":1}', '{"rows":-1,"height":10,"width":10}', '{"rows":2,"height":1e9,"width":10}', '{"rows":1.5,"height":10,"width":10}', '{"rows":2,"height":null,"width":10}'])
		assert.equal(parseReserve(raw), null, String(raw));
	assert.equal(parseReserve(JSON.stringify({ rows: 1e6, height: 100, width: 100 }))?.rows, MAX_ROWS, "não desenha um milhão de linhas");
});
test("D6: loading is marked busy, the placeholder is hidden from screen readers and never moves", () => {
	const h = src("src/health.ts");
	const body = h.slice(h.indexOf("private renderDevicesLoading("), h.indexOf("private renderDevices("));
	assert.match(body, /"aria-busy", "true"/);
	assert.match(body, /"aria-hidden": "true"/);
	for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) if (m[1].includes("vsg-h-skel")) assert.doesNotMatch(m[2], /animation|gradient|transition/, m[1].trim());
});
test("D6: a failed list is said to have failed, never shown as an empty one", () => {
	const h = src("src/health.ts");
	assert.match(h, /listCommits\([^)]*\)\.catch\(\(\) => null\)/);
	assert.match(h, /t\("dev\.notLoaded"\)/);
	assert.match(h, /t\("dev\.none"\)/);
});

// ---- D8: nomes inteiros, sem corte mudo ----
test("D8: nothing in the stylesheet cuts a name with an ellipsis or a line limit", () => {
	assert.doesNotMatch(css, /line-clamp|text-overflow/);
	assert.match(css, /\.vsg-h-device-name \{[^}]*overflow-wrap: anywhere/);
});
test("D8: the device name field stops at the length the list keeps, instead of cutting it later without saying", () => {
	for (const f of ["src/settings-tab.ts", "src/wizard.ts"]) {
		const s = src(f);
		const at = s.indexOf(".setValue(p.deviceName())");
		assert.ok(at > 0, f);
		assert.match(s.slice(at - 250, at + 250), /inputEl\.maxLength = LIMITS\.name/, f);
	}
	assert.equal(cleanName("x".repeat(LIMITS.name)).length, LIMITS.name);
});

// ---- D9: movimento reduzido do sistema ----
test("D9: every animation in the stylesheet stops when the system asks for reduced motion", () => {
	const at = css.indexOf("@media (prefers-reduced-motion: reduce)");
	assert.ok(at > 0, "sem regra de movimento reduzido");
	const list = (text: string, value: RegExp) =>
		[...text.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => value.test(m[2])).flatMap((m) => m[1].split(",").map((s) => s.trim()));
	const moving = list(css.slice(0, at), /(?:animation|transition)(?:-name)?: *(?!none)/);
	const stopped = list(css.slice(at), /animation: none/);
	assert.ok(moving.length >= 3);
	assert.deepEqual(moving.filter((s) => !stopped.includes(s)), [], "animação que continua");
});
test("D9: the setting is read each time, from the window the element is in", () => {
	let on = false;
	const win = { matchMedia: (q: string) => ({ matches: on && q === "(prefers-reduced-motion: reduce)" }) };
	const el = { ownerDocument: { defaultView: win } } as unknown as Element;
	assert.equal(reducedMotion(el), false);
	on = true;
	assert.equal(reducedMotion(el), true);
});
test("D9 bad input: without a window or matchMedia nothing breaks and the motion stays normal", () => {
	assert.equal(reducedMotion({ ownerDocument: { defaultView: null } } as unknown as Element), false);
	assert.equal(reducedMotion({ ownerDocument: { defaultView: {} } } as unknown as Element), false);
});
test("D9: the sheet and the pause wheels ask before moving", () => {
	assert.match(src("src/sheet.ts"), /reducedMotion\(modalEl\)/);
	assert.match(src("src/pause-ui.ts"), /smooth && !reducedMotion\(this\.el\)/);
});
