// O espaço da lista de dispositivos enquanto o GitHub não responde (docs/DESIGN.md, D6: "Nothing jumps").
// A Central guarda, só neste aparelho, a altura e o número de linhas da última lista; na próxima abertura o
// esqueleto ocupa exatamente esse espaço, e os botões de baixo não saem do lugar quando a lista chega.
// Só medidas: nome de aparelho não é guardado, e uma lista velha nunca aparece como se fosse a atual.

export interface Reserve {
	/** Aparelhos visíveis na lista. */
	rows: number;
	/** Altura da seção inteira, em px, na largura abaixo. */
	height: number;
	width: number;
}

/** Sem medida anterior: este aparelho e mais um, o caso mais comum de quem sincroniza. */
export const DEFAULT_ROWS = 2;
export const MAX_ROWS = 12;
const MAX_PX = 20_000;

export function formatReserve(r: Reserve): string {
	return JSON.stringify({ rows: r.rows, height: r.height, width: r.width });
}

/** Lê o valor guardado; qualquer coisa estranha vira null (o armazenamento local pode ter sido mexido). */
export function parseReserve(raw: string | null): Reserve | null {
	let v: unknown;
	try {
		v = JSON.parse(raw ?? "null");
	} catch {
		return null;
	}
	if (typeof v !== "object" || v === null) return null;
	const { rows, height, width } = v as Record<string, unknown>;
	const px = (n: unknown): n is number => typeof n === "number" && n > 0 && n <= MAX_PX;
	if (typeof rows !== "number" || !Number.isInteger(rows) || rows < 1 || !px(height) || !px(width)) return null;
	return { rows: Math.min(rows, MAX_ROWS), height, width };
}

/**
 * O que desenhar numa Central com esta largura (0 = ainda desconhecida). Em outra largura os nomes quebram em
 * outro número de linhas, então a altura antiga não vale: ficam só as linhas do esqueleto (height 0).
 */
export function reserveFor(saved: Reserve | null, width: number): { rows: number; height: number } {
	if (!saved) return { rows: DEFAULT_ROWS, height: 0 };
	return { rows: saved.rows, height: !width || Math.abs(saved.width - width) <= 1 ? saved.height : 0 };
}
