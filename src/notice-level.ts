// Quando um resultado de sync vira aviso na tela. Módulo puro, testado em tests/f2-token-write.
//
// Regra: o sync que a pessoa pediu (botão, comando) sempre responde. Antes, no celular, o nível
// "auto" vira "changes" e um sync manual que não tinha nada a enviar terminava sem aviso nenhum:
// quem tocava nas setas não sabia se o sync tinha rodado, falhado ou nem começado. Os syncs
// automáticos continuam seguindo o nível escolhido, para não incomodar a cada intervalo.

import type { NoticeLevel } from "./types.ts";

export function noticeVisible(level: NoticeLevel, mobile: boolean, o: { manual: boolean; important: boolean; changedFiles: boolean }): boolean {
	if (o.manual) return true;
	const lvl = level === "auto" ? (mobile ? "changes" : "errors") : level;
	return lvl === "all" || (o.important && lvl !== "silent") || (lvl === "changes" && o.changedFiles);
}
