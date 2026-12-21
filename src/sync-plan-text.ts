// Central, etapa 11 (025 §5, ajustada no 026): o texto de "Copiar o plano do próximo sync". Módulo
// puro, testado em tests/f2-sync-plan-text.
//
// Regras (026, decisões 3 e 4):
// - Vai para a área de transferência, nunca para um arquivo: um arquivo dentro do cofre seria
//   sincronizado. Este módulo nem tem acesso a arquivos; quem copia é o main.ts.
// - Sem conteúdo de arquivo e sem sha (o sha identifica o conteúdo).
// - Com criptografia, só as contagens. Nenhum nome, nem decifrado nem cifrado, e NÃO existe opção
//   para mudar isso: "medico/exame.md" já conta uma história, e uma opção que vaza é uma opção que
//   alguém liga sem querer.
// - No celular a área de transferência pode ser lida por outros apps: por isso, mesmo sem
//   criptografia, só nomes e contagens.

import { t } from "./i18n.ts";
import type { Decision } from "./plan.ts";
import { sanitizeLogLine } from "./sync-log.ts";

/** Nomes listados por grupo; o resto vira "e mais N". */
export const PLAN_LIST_MAX = 200;

type Group = "up" | "down" | "delHere" | "delRemote" | "conflicts";

const GROUP_OF: Record<Decision["kind"], Group> = {
	upload: "up",
	download: "down",
	"move-local": "down",
	"adopt-remote-edit": "down",
	"delete-local": "delHere",
	"delete-remote": "delRemote",
	conflict: "conflicts",
	"rename-merge": "conflicts",
};

const HEADING: Record<Group, "plan.up" | "plan.down" | "plan.delHere" | "plan.delRemote" | "plan.conflicts"> = {
	up: "plan.up",
	down: "plan.down",
	delHere: "plan.delHere",
	delRemote: "plan.delRemote",
	conflicts: "plan.conflicts",
};

export function planCounts(decisions: readonly Decision[]): Record<Group, number> {
	const n: Record<Group, number> = { up: 0, down: 0, delHere: 0, delRemote: 0, conflicts: 0 };
	for (const d of decisions) n[GROUP_OF[d.kind]]++;
	return n;
}

export interface PlanTextOptions {
	encrypted: boolean;
	/** "dono/repositório", para o leitor saber de qual cofre é o plano. */
	repo: string;
	/** Segredos atuais (tokens), removidos pelo texto exato, além dos formatos conhecidos. */
	secrets: string[];
}

export function planText(decisions: readonly Decision[], opts: PlanTextOptions): string {
	const clean = (s: string) => sanitizeLogLine(s, opts.secrets);
	const lines = [t("plan.title", { repo: clean(opts.repo) })];
	if (!decisions.length) return [...lines, t("plan.empty")].join("\n");
	const counts = planCounts(decisions);
	if (opts.encrypted) {
		lines.push(t("plan.encrypted"));
		for (const g of Object.keys(HEADING) as Group[]) if (counts[g]) lines.push(t(HEADING[g], { n: counts[g] }));
		return lines.join("\n");
	}
	for (const g of Object.keys(HEADING) as Group[]) {
		if (!counts[g]) continue;
		lines.push("", t(HEADING[g], { n: counts[g] }));
		const paths = decisions.filter((d) => GROUP_OF[d.kind] === g).map((d) => d.path);
		// Cada nome passa pela limpeza do log: sem token e sem quebra de linha (não forja uma linha nova).
		for (const p of paths.slice(0, PLAN_LIST_MAX)) lines.push(`  ${clean(p)}`);
		if (paths.length > PLAN_LIST_MAX) lines.push(`  ${t("u.andMore", { n: paths.length - PLAN_LIST_MAX })}`);
	}
	return lines.join("\n");
}
