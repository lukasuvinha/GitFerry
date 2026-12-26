// Regras do arrastar para fechar a folha do celular, sem Obsidian (testáveis). Pedido do Lukas na beta.12:
// a folha fecha puxando pelo cabeçalho, ou de qualquer ponto quando o conteúdo está no topo; soltar antes
// do limite volta a folha inteira. O gesto nativo do Obsidian só vale no cabeçalho e pede metade da altura.

/** Quanto o dedo anda antes de decidir entre arrastar a folha e rolar o conteúdo (um toque continua toque). */
export const DRAG_SLOP = 8;

export interface DragStart {
	/** O toque começou no cabeçalho (título, X), fora da área que rola. */
	onHeader: boolean;
	/** Quanto o conteúdo estava rolado quando o toque começou. */
	scrollTop: number;
}

export type Decision = "undecided" | "drag" | "scroll";

/**
 * Decide, pelo primeiro movimento, se o gesto arrasta a folha ou rola o conteúdo. Arrasta só para baixo,
 * na vertical, e só pelo cabeçalho ou com o conteúdo no topo; o resto é rolagem normal.
 */
export function dragDecision(start: DragStart, dy: number, dx: number): Decision {
	const y = Number.isFinite(dy) ? dy : 0;
	const x = Number.isFinite(dx) ? dx : 0;
	if (Math.abs(y) < DRAG_SLOP && Math.abs(x) < DRAG_SLOP) return "undecided";
	if (Math.abs(x) > Math.abs(y) || y <= 0) return "scroll";
	const atTop = Number.isFinite(start.scrollTop) && start.scrollTop <= 0;
	return start.onHeader || atTop ? "drag" : "scroll";
}

/** Quanto a folha desce: acompanha o dedo, nunca sobe além do lugar dela. */
export function dragOffset(dy: number): number {
	return Number.isFinite(dy) && dy > 0 ? dy : 0;
}

/**
 * Fecha ao soltar quando desceu um quarto da altura (no máximo 200 px, numa folha alta) ou num puxão
 * rápido para baixo (com alguma distância, para um tremor não fechar). `velocity` em px/ms, positivo
 * para baixo.
 */
export function shouldClose(offset: number, height: number, velocity: number): boolean {
	if (!Number.isFinite(offset) || offset <= 0) return false;
	const h = Number.isFinite(height) && height > 0 ? height : 800;
	if (offset >= Math.min(h * 0.25, 200)) return true;
	const v = Number.isFinite(velocity) ? velocity : 0;
	return v >= 0.5 && offset >= 24;
}
