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
