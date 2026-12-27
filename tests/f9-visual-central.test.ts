// Visual da Central conforme docs/DESIGN.md: visual do Obsidian, estrutura do Material 3 (relatório 086, D2 a D5).
// O CSS é conferido aqui como texto; a medida na tela (tamanho e canto de verdade) está nos e2e.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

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
