// Avisos do painel curtos e diretos (pedido do Lukas, 2026-12-24): "Não configurado" mostrava "Adicione um
// token de acesso em Configurações → GitFerry." com cara de link e, embaixo, "Execute o assistente de
// configuração para conectar um servidor Git e um repositório.", repetindo a ideia. Agora: a causa numa
// frase curta e "Clique em <nome do botão>", com o nome exato do botão que está ao lado; um botão só faz
// a ação. issueNotice() monta isso a partir do mesmo rótulo do botão, então os dois nunca divergem.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fixButtonKey, issueNotice } from "../src/central-model.ts";
import { en } from "../src/locales/en.ts";
import { pt } from "../src/locales/pt.ts";
import type { Key } from "../src/i18n.ts";
import type { ConfigIssue } from "../src/skip-notice.ts";

const ALL: ConfigIssue[] = ["needToken", "needRepo", "hostRemoved", "originalPluginOn", "destChanged", "destUnconfirmed"];
const fill = (s: string, v: Record<string, string | number> = {}) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? `{${k}}`));
const trOf = (cat: Record<string, string>) => (k: Key, v?: Record<string, string | number>) => fill(cat[k] ?? (en as Record<string, string>)[k], v);

test("aviso curto: sem token, o texto é 'Nenhum token configurado. Clique em Abrir configurações.'", () => {
	assert.deepEqual(issueNotice("needToken", "eu/cofre", trOf(pt)), { text: "Nenhum token configurado. Clique em Abrir configurações.", button: "Abrir configurações" });
	assert.deepEqual(issueNotice("needToken", "eu/cofre", trOf(en)), { text: "No access token set. Click Open settings.", button: "Open settings" });
});

test("aviso curto: todo problema cita o nome exato do botão que aparece ao lado, nos 2 idiomas", () => {
	for (const cat of [en, pt] as Record<string, string>[]) {
		const tr = trOf(cat);
		for (const code of ALL) {
			const n = issueNotice(code, "eu/cofre", tr);
			assert.equal(n.button, tr(fixButtonKey(code)), code);
			assert.ok(n.text.includes(n.button), `${code}: "${n.text}" não cita "${n.button}"`);
		}
	}
});

test("aviso curto: sem caminho de menu, sem textão e com o repositório quando ele importa", () => {
	for (const cat of [en, pt] as Record<string, string>[]) {
		const tr = trOf(cat);
		for (const code of ALL) {
			const { text } = issueNotice(code, "eu/cofre", tr);
			assert.doesNotMatch(text, /→/, `${code}: ainda manda navegar por menu: ${text}`);
			assert.ok(text.length <= 110, `${code}: ${text.length} caracteres: ${text}`);
			assert.doesNotMatch(text, /\{\w+\}/, `${code}: placeholder sem valor: ${text}`);
		}
		assert.match(issueNotice("destChanged", "eu/cofre", tr).text, /eu\/cofre/);
		assert.match(issueNotice("destUnconfirmed", "eu/cofre", tr).text, /eu\/cofre/);
	}
});

test("aviso curto: entradas ruins (código desconhecido, repositório com caracteres estranhos) não quebram", () => {
	const tr = trOf(pt);
	const odd = issueNotice("inventado" as ConfigIssue, "x", tr);
	assert.equal(typeof odd.text, "string");
	assert.ok(odd.text.length > 0);
	// Um nome de repositório com chaves não vira placeholder nem some.
	assert.match(issueNotice("destChanged", "a/{button}", tr).text, /a\/\{button\}/);
});

test("aviso curto: as dicas do cartão de erro com botão Abrir configurações citam o botão", () => {
	for (const cat of [en, pt] as Record<string, string>[]) {
		const button = cat["health.openSettings"];
		for (const k of ["h.notConnectedHint", "h.badTokenHint", "h.repoMissingHint"]) {
			const s = fill(cat[k], { host: "GitHub", button });
			assert.ok(s.includes(button), `${k}: ${s}`);
			assert.doesNotMatch(s, /nas configurações do plugin|in the plugin settings|paste it in settings|cole-o nas configurações/, `${k}: ${s}`);
		}
	}
});
