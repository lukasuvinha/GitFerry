// Sync automático pulado por configuração (018, proposta 4; 021 §2.4). Módulo puro, testado em
// tests/f2-skip-notice.
//
// Antes, o sync automático com configuração incompleta só voltava: as notas ficavam paradas sem
// explicação. Aqui fica a causa atual (para a barra de status e o painel) e a regra do aviso: uma vez
// por causa, até ela ser resolvida. A contagem é pela causa, não pelo texto, para que um data.json que
// muda o repositório sem parar não consiga encher a tela de avisos.

import { noticeVisible } from "./notice-level.ts";
import type { NoticeLevel } from "./types.ts";

export type ConfigIssue = "hostRemoved" | "originalPluginOn" | "needToken" | "needRepo" | "destChanged" | "destUnconfirmed";

/** O que o botão ao lado do problema faz. */
export type IssueAction = "wizard" | "settings" | "confirmDest" | "plugins";

export function issueAction(code: ConfigIssue): IssueAction {
	switch (code) {
		case "destChanged":
		case "destUnconfirmed":
			return "confirmDest";
		case "originalPluginOn":
			return "plugins";
		case "needToken":
			return "settings";
		case "needRepo":
		case "hostRemoved":
			return "wizard";
	}
}

export class SkipReporter {
	/** Causa do último sync automático pulado; null quando a configuração está ok. */
	current: ConfigIssue | null = null;
	private notified = new Set<ConfigIssue>();

	/** True quando `code` ainda não é a causa registrada (para registrar no log uma vez só). */
	isNew(code: ConfigIssue): boolean {
		return this.current !== code;
	}

	/** Um sync automático foi pulado por `code`. Devolve true quando o aviso deve aparecer. */
	skipped(code: ConfigIssue, level: NoticeLevel, mobile: boolean): boolean {
		this.current = code;
		if (this.notified.has(code)) return false;
		if (!noticeVisible(level, mobile, { manual: false, important: true, changedFiles: false })) return false;
		this.notified.add(code);
		return true;
	}

	/** A configuração voltou a ficar ok: uma nova ocorrência depois disso volta a avisar. */
	resolved(): void {
		this.current = null;
		this.notified.clear();
	}
}
