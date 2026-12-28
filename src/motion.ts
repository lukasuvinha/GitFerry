// "Reduzir movimento" do sistema (docs/DESIGN.md, D9). As animações do CSS param pela regra
// prefers-reduced-motion no fim do styles.css; as feitas pelo código perguntam aqui antes de mover.

/** A pessoa pediu menos movimento? Lido a cada vez, porque a opção pode mudar com o Obsidian aberto. */
export function reducedMotion(el: Element): boolean {
	// A janela do elemento: no computador, uma aba pode estar numa janela separada do Obsidian.
	const win = el.ownerDocument.defaultView;
	return win?.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}
