// Visual da Central conforme docs/DESIGN.md: visual do Obsidian, estrutura do Material 3 (relatório 086, D2 a D5).
// O CSS é conferido aqui como texto; a medida na tela (tamanho e canto de verdade) está nos e2e.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { deviceIcon } from "../src/devices.ts";

const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
/** O CSS sem comentários: um valor citado num comentário não conta como regra. */
const css = src("styles.css").replace(/\/\*[\s\S]*?\*\//g, "");
/** O corpo da primeira regra com exatamente este seletor; falha se ela não existir. */
function rule(selector: string): string {
	const all = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
	const hit = all.find((m) => m[1].split(",").some((s) => s.trim().replace(/\s+/g, " ") === selector));
	assert.ok(hit, `regra não encontrada: ${selector}`);
	return hit[2];
}

// ---- D2: botões com o canto do Obsidian ----
test("D2: Central buttons and history filters take their corner from Obsidian, never a fixed pill", () => {
	assert.match(rule(".vsg-health button:not(.clickable-icon)"), /border-radius: var\(--button-radius\)/);
	assert.match(rule(".vsg-h-filters"), /border-radius: var\(--button-radius\)/);
	// Uma regra ".vsg-health button" solta voltaria a mexer também nos botões só de ícone.
	assert.doesNotMatch(css, /\.vsg-health button \{/);
	for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
		if (!/\.vsg-h(ealth|-)[^{}]*button|\.vsg-h-(filters|more|refresh)/.test(m[1])) continue;
		assert.doesNotMatch(m[2], /border-radius: *(?:[1-9]\d+px|50%)/, `canto fixo em ${m[1].trim()}`);
	}
});
test("D2: icon-only buttons keep Obsidian's own shape", () => {
	assert.doesNotMatch(rule(".vsg-health button.clickable-icon"), /border-radius|padding/);
});

// ---- D3: cartão de versões sem chip colorido nem canto fixo ----
test("D3: the version is plain text (no chip: no border, fill, own font or color)", () => {
	const health = src("src/health.ts");
	assert.match(health, /cls: "vsg-h-version-num"/);
	assert.doesNotMatch(health + css, /vsg-h-version-chip/);
	for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
		if (!m[1].includes("vsg-h-version-num")) continue;
		assert.doesNotMatch(m[2], /border|background|font-family|--text-(accent|warning)|--color-/, m[1].trim());
	}
});
test("D3: the card corner comes from Obsidian's variables", () => {
	assert.match(rule(".vsg-h-versions"), /border-radius: var\(--radius-l\)/);
});
test("D3: older and newer are still told in words, not only by weight", () => {
	const health = src("src/health.ts");
	assert.match(health, /t\("h\.versionOlder"\)/);
	assert.match(health, /t\("h\.versionNewer"\)/);
});

// ---- D4: ícone no começo de cada aparelho ----
test("D4: the icon follows the kind of device named", () => {
	const cases: [string, string][] = [
		["Android", "smartphone"], ["Galaxy S25", "smartphone"], ["iPhone/iPad", "smartphone"], ["Meu celular", "smartphone"], ["Pixel 9", "smartphone"], ["Phone", "smartphone"],
		["iPad", "tablet"], ["Android tablet", "tablet"], ["Galaxy Tab S9", "tablet"], ["Tablet antigo", "tablet"],
		["MacBook Air", "laptop"], ["Notebook-do-trabalho-X-999", "laptop"], ["Dell Laptop", "laptop"],
		["Linux", "monitor"], ["Linux Mint - XCSSETCODEGHOST", "monitor"], ["Windows", "monitor"], ["Mac", "monitor"], ["PC da sala", "monitor"],
	];
	for (const [name, icon] of cases) assert.equal(deviceIcon(name), icon, name);
});
test("D4 bad input: a name that says nothing gets the neutral icon, never a guess", () => {
	for (const name of ["", "   ", "Lukas", "E2E", "Device", "Macarena", "Tabela", "epc", "phonetics", "\u0000<img>", "constructor", "書斎"]) assert.equal(deviceIcon(name), "monitor-smartphone", JSON.stringify(name));
	assert.equal(deviceIcon("x".repeat(100_000)), "monitor-smartphone");
});
test("D4: every device row starts with an icon that screen readers skip", () => {
	const h = src("src/health.ts");
	const body = h.slice(h.indexOf("private deviceRow("), h.indexOf("private renderPendingFiles("));
	assert.match(body, /setIcon\(el\.createSpan\(\{ cls: "vsg-h-device-icon", attr: \{ "aria-hidden": "true" \} \}\), deviceIcon\(row\.name\)\)/);
	assert.ok(body.indexOf("vsg-h-device-icon") < body.indexOf("vsg-h-device-info"), "o ícone vem antes do nome");
	assert.match(rule(".vsg-h-device-icon"), /flex: none/);
	assert.match(rule(".vsg-h-device-icon"), /color: var\(--icon-color\)/);
});

// ---- D5: 48px para o dedo no celular; tamanho do Obsidian no computador ----
test("D5: on mobile every Central control is at least 48px (--size-4-12)", () => {
	assert.match(rule(".is-mobile .vsg-health button"), /min-height: var\(--size-4-12\)/);
	assert.match(rule(".is-mobile .vsg-health button.clickable-icon"), /min-width: var\(--size-4-12\)/);
	assert.match(rule(".is-mobile .vsg-health select"), /min-height: var\(--size-4-12\)/);
	assert.match(rule(".is-mobile .vsg-health summary"), /min-height: var\(--size-4-12\)/);
});
test("D5: on desktop the buttons keep Obsidian's own size", () => {
	assert.match(rule(".vsg-health button:not(.clickable-icon)"), /min-height: var\(--input-height\)/);
	assert.doesNotMatch(rule(".vsg-health button.clickable-icon"), /min-(height|width)/);
});
test("D5: the pause window has 48px days, arrows, wheel items and buttons on mobile", () => {
	assert.match(rule(".is-mobile .vsg-pause-modal"), /--vsg-wheel-item: var\(--size-4-12\)/);
	assert.match(rule(".vsg-wheel-item"), /height: var\(--vsg-wheel-item\)/);
	assert.match(rule(".is-mobile .vsg-pause-modal .vsg-cal-day"), /height: var\(--size-4-12\)/);
	assert.match(rule(".is-mobile .vsg-pause-modal button"), /min-height: var\(--size-4-12\)/);
});
