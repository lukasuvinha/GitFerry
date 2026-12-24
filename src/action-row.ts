import type { Setting } from "obsidian";

/**
 * Linha de botões de uma janela. A linha do Obsidian (Setting) não quebra e alinha à direita: no celular,
 * com três botões, o primeiro saía cortado pela esquerda e os outros passavam da borda (S25, exclusão em
 * massa, 2026-12-24). A classe faz os botões quebrarem de linha e, em tela estreita, empilharem na
 * largura toda, como os diálogos do Material 3 (ver .vsg-actions em styles.css). A ordem fica a do código.
 */
export function actionRow(s: Setting): Setting {
	s.settingEl.addClass("vsg-actions");
	return s;
}
