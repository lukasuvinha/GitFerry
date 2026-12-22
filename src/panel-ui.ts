// Beta.4, revisão dos painéis (parte 1): onde a Central aparece e com que ícones. Módulo puro, sem
// Obsidian, testado em tests/f3-panels.
//
// Por que existe: no teste da 0.1.1-beta.3 no Android a Central só foi achada pela paleta de comandos.
// O ícone da faixa pode ficar escondido no celular, o de sincronizar (setas) parece o do Obsidian Sync,
// o do painel era um batimento cardíaco ("activity") e o comando de abrir o status aparecia com "?".

import { STATE_LOOK, type CentralState } from "./central-model.ts";
import type { Key } from "./i18n.ts";

/**
 * Ícones Lucide, do preferido ao mais antigo. O Obsidian traz uma versão do Lucide que muda com o app,
 * então o nome preferido pode não existir numa versão mais velha: o último da lista existe desde
 * sempre e é o plano B (ver pickIcon).
 */
export const ICONS = {
	/** Painel de status (faixa, aba e comando): um branch do Git, igual em todos os estados. */
	status: ["git-branch", "activity"],
	/** Sincronizar: duas versões sendo comparadas, no lugar das setas circulares. */
	sync: ["git-compare-arrows", "git-compare", "refresh-cw"],
	/** Histórico do arquivo e linha do tempo. */
	history: ["git-commit-horizontal", "history"],
	/**
	 * Atualizar o painel (buscar de novo o estado no GitHub, sem sincronizar). Uma lista com uma seta, e
	 * nunca as setas circulares do sync, para não parecer "sincronizar".
	 */
	refresh: ["list-restart", "rotate-ccw"],
	/** Revisar alterações antes do sync. */
	review: ["git-pull-request", "file-diff"],
} as const satisfies Record<string, readonly string[]>;

export type IconKey = keyof typeof ICONS;

/** Ícone de cada comando (id do addCommand → lista de ICONS). Sem ícone, a barra do celular mostra "?". */
export const COMMAND_ICONS: Record<string, readonly string[]> = {
	"open-status": ICONS.status,
	"sync-now": ICONS.sync,
	review: ICONS.review,
	"open-history": ICONS.history,
};

/**
 * O primeiro ícone que este Obsidian tem. Se nenhum existir (ou a consulta falhar), devolve o último da
 * lista, que é o mais antigo; lista vazia vira "git-branch". Nunca devolve texto vazio.
 */
export function pickIcon(candidates: readonly string[], has: (id: string) => boolean): string {
	for (const id of candidates) {
		try {
			if (has(id)) return id;
		} catch {
			// Consulta que falha conta como "não tem": tenta o próximo.
		}
	}
	return candidates[candidates.length - 1] ?? "git-branch";
}

export interface RibbonLook {
	/** Sempre "status": o ícone não muda com o estado, para ser reconhecido de longe. */
	iconKey: IconKey;
	/** Classe de cor do estado (vsg-state-ok | busy | warn | err). */
	cls: string;
	/** Frase do estado, para o aria-label e a dica. */
	headline: Key;
	/**
	 * AUD-20: marca além da cor, para quem não distingue cores: um ponto em "atenção", um "!" em
	 * "erro". Em dia e sincronizando, sem marca.
	 */
	badge: "vsg-badge-attention" | "vsg-badge-error" | null;
}

/**
 * Como o ícone da faixa mostra o estado. Na beta.3 o próprio ícone trocava (nuvem, setas, alerta...),
 * e ninguém o reconhecia; agora o desenho é fixo e o estado vai na cor e no texto da dica.
 */
export function ribbonLook(state: CentralState): RibbonLook {
	const look = Object.prototype.hasOwnProperty.call(STATE_LOOK, state) ? STATE_LOOK[state] : null;
	if (!look) return { iconKey: "status", cls: "vsg-state-warn", headline: "health.attention", badge: "vsg-badge-attention" };
	const badge = look.cls === "err" ? "vsg-badge-error" : look.cls === "warn" ? "vsg-badge-attention" : null;
	return { iconKey: "status", cls: `vsg-state-${look.cls}`, headline: look.headline, badge };
}

/** Onde o painel fica neste aparelho: aba fixa à esquerda, à direita, ou só quando for aberto. */
export const STATUS_TAB_CHOICES = ["left", "right", "off"] as const;
export type StatusTabChoice = (typeof STATUS_TAB_CHOICES)[number];

export interface StatusTabPlan {
	choice: StatusTabChoice;
	/** Lado em que o painel é criado quando ainda não existe. */
	side: "left" | "right";
	/** Manter uma aba do painel aberta desde o início do app. */
	keep: boolean;
}

/**
 * A escolha deste aparelho (guardada só nele) ou o padrão: no celular, aba fixa na barra lateral
 * esquerda, que abre sem nenhuma nota aberta e fica ao lado do explorador de arquivos; no computador,
 * como antes, o painel só abre quando pedido, à direita (lá existe a barra de status). Valor guardado
 * que não está na lista é ignorado.
 */
export function statusTabPlan(raw: string | null, mobile: boolean): StatusTabPlan {
	const valid = raw !== null && (STATUS_TAB_CHOICES as readonly string[]).includes(raw);
	const choice: StatusTabChoice = valid ? (raw as StatusTabChoice) : mobile ? "left" : "off";
	if (choice === "off") return { choice, side: mobile ? "left" : "right", keep: false };
	return { choice, side: choice, keep: true };
}

export type OpenPlan = { action: "reveal" } | { action: "create"; side: "left" | "right" };

/** Abrir o painel: se já existe em algum lugar, mostra onde está; senão, cria no lado escolhido. */
export function openPlan(exists: boolean, plan: StatusTabPlan): OpenPlan {
	return exists ? { action: "reveal" } : { action: "create", side: plan.side };
}

/**
 * AUD-19: executa as tarefas uma de cada vez, na ordem em que chegaram. Sem isso, duas trocas rápidas
 * do lado da aba (ou abrir o painel enquanto o app termina de carregar) viam "não existe aba" ao mesmo
 * tempo e criavam duas. Uma tarefa que falha não trava as seguintes.
 */
export class SerialQueue {
	private tail: Promise<unknown> = Promise.resolve();
	run<T>(fn: () => Promise<T>): Promise<T> {
		const next = this.tail.then(fn, fn);
		this.tail = next.catch(() => undefined);
		return next;
	}
}

/** AUD-19: se uma corrida antiga deixou mais de uma aba do painel, as extras (todas menos a primeira). */
export function extraTabs<T>(leaves: readonly T[]): T[] {
	return leaves.slice(1);
}
