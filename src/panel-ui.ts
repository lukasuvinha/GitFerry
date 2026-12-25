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

/**
 * Onde a Central abre neste aparelho (pedido do Lukas, 2026-12-25): "modal" é uma janela por cima das
 * notas (o padrão, no celular e no PC); "right" e "left" são o painel lateral de antes, como aba fixa.
 */
export const STATUS_TAB_CHOICES = ["modal", "right", "left"] as const;
export type StatusTabChoice = (typeof STATUS_TAB_CHOICES)[number];

export interface StatusTabPlan {
	choice: StatusTabChoice;
	/** Lado em que o painel lateral é criado quando ainda não existe. */
	side: "left" | "right";
	/** Manter uma aba do painel aberta desde o início do app (só no painel lateral). */
	keep: boolean;
}

/**
 * A escolha deste aparelho (guardada só nele) ou o padrão: a janela. Antes, o celular tinha a aba fixa
 * à esquerda por padrão, e o "Abrir" mexia nela escondida na gaveta lateral, sem nada mudar na tela.
 * O antigo "off" (só quando for aberto) vira a janela, que também só aparece quando aberta. Valor
 * guardado que não está na lista é ignorado.
 */
export function statusTabPlan(raw: string | null, mobile: boolean): StatusTabPlan {
	const valid = raw !== null && (STATUS_TAB_CHOICES as readonly string[]).includes(raw);
	const choice: StatusTabChoice = valid ? (raw as StatusTabChoice) : "modal";
	if (choice === "modal") return { choice, side: mobile ? "left" : "right", keep: false };
	return { choice, side: choice, keep: true };
}

/**
 * A opção nas configurações (pedido do Lukas, 2026-12-25): primeiro "janela ou painel lateral"; o lado
 * só aparece com o painel. O valor guardado continua modal/left/right, então quem já tinha um lado
 * segue com ele sem migração.
 */
export type PanelPlace = "modal" | "panel";

export function placeOf(choice: StatusTabChoice): PanelPlace {
	return choice === "modal" ? "modal" : "panel";
}

/**
 * O que guardar quando a pessoa escolhe janela ou painel. No painel, mantém o lado que já tinha; sem
 * um, usa o lado de costume do aparelho (celular: gaveta da esquerda; computador: barra da direita).
 * Valor fora da lista: null (não muda nada).
 */
export function choiceFor(place: string, current: StatusTabPlan, mobile: boolean): StatusTabChoice | null {
	if (place === "modal") return "modal";
	if (place !== "panel") return null;
	return current.keep ? current.choice : mobile ? "left" : "right";
}

/** O lado escolhido no segundo menu; só "left" ou "right" passam. */
export function sideChoice(side: string): "left" | "right" | null {
	return side === "left" || side === "right" ? side : null;
}

export type OpenPlan ={ action: "modal" } | { action: "reveal" } | { action: "create"; side: "left" | "right" };

/** Abrir a Central: a janela; ou, no painel lateral, mostra a aba onde está ou cria no lado escolhido. */
export function openPlan(exists: boolean, plan: StatusTabPlan): OpenPlan {
	if (!plan.keep) return { action: "modal" };
	return exists ? { action: "reveal" } : { action: "create", side: plan.side };
}

/**
 * Abas do painel a fechar: na janela, todas (o Obsidian restaura abas do layout salvo, e a Central não
 * deve aparecer sozinha quando o app abre); no painel lateral, as extras (AUD-19).
 */
export function tabsToClose<T>(leaves: readonly T[], plan: StatusTabPlan): T[] {
	return plan.keep ? extraTabs(leaves) : leaves.slice();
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
