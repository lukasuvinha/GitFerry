// Janelas do GitFerry como folha inferior no celular (Central, histórico): presa embaixo, abaixo da barra
// de status (CSS .vsg-sheet), e fechar arrastando para baixo. Pedido do Lukas na beta.12 (2026-12-25): o
// gesto nativo do Obsidian só vale no cabeçalho e pede metade da altura, e o cabeçalho ficava embaixo da
// barra de status, então o dedo abria a cortina do Android. As regras do gesto ficam em sheet-gesture.ts.
import { Platform, type Modal } from "obsidian";
import { reducedMotion } from "./motion.ts";
import { dragDecision, dragOffset, shouldClose, type Decision } from "./sheet-gesture.ts";

/** Dá à janela o jeito de folha no celular e o arrastar para fechar. No computador só põe a classe. */
export function asSheet(modal: Modal): void {
	const { modalEl, contentEl } = modal;
	modalEl.addClass("vsg-sheet");
	if (!Platform.isPhone) return;
	// O gesto nativo do Obsidian (só no cabeçalho) brigaria com este: data-ignore-swipe o desliga.
	modalEl.dataset.ignoreSwipe = "true";

	let startY = 0;
	let startX = 0;
	let onHeader = false;
	let scrollTop = 0;
	let decision: Decision | null = null;
	let offset = 0;
	let lastY = 0;
	let lastT = 0;
	let velocity = 0;

	const place = (px: number, animate: boolean) => {
		// D9: com o movimento reduzido a folha ainda segue o dedo (é ele que a move), mas solta sem deslizar.
		modalEl.style.transition = animate && !reducedMotion(modalEl) ? "transform 180ms ease-out" : "none";
		modalEl.style.transform = px > 0 ? `translateY(${px}px)` : "";
	};

	modalEl.addEventListener(
		"touchstart",
		(e) => {
			if (e.touches.length !== 1) return void (decision = "scroll");
			const target = e.target as HTMLElement | null;
			// Campos de texto e menus têm seus próprios gestos.
			if (target?.closest("input, textarea, select")) return void (decision = "scroll");
			const t = e.touches[0];
			startY = lastY = t.clientY;
			startX = t.clientX;
			lastT = e.timeStamp;
			velocity = 0;
			offset = 0;
			onHeader = !contentEl.contains(target);
			scrollTop = contentEl.scrollTop;
			decision = "undecided";
		},
		{ passive: true },
	);

	modalEl.addEventListener(
		"touchmove",
		(e) => {
			if (decision === null || decision === "scroll" || e.touches.length !== 1) return;
			const t = e.touches[0];
			const dy = t.clientY - startY;
			if (decision === "undecided") {
				decision = dragDecision({ onHeader, scrollTop }, dy, t.clientX - startX);
				if (decision !== "drag") return;
			}
			// Arrastando: a folha acompanha o dedo e o conteúdo não rola junto.
			e.preventDefault();
			const dt = e.timeStamp - lastT;
			if (dt > 0) velocity = (t.clientY - lastY) / dt;
			lastY = t.clientY;
			lastT = e.timeStamp;
			offset = dragOffset(dy);
			place(offset, false);
		},
		{ passive: false },
	);

	const end = () => {
		if (decision !== "drag") return void (decision = null);
		decision = null;
		const height = modalEl.getBoundingClientRect().height;
		if (shouldClose(offset, height, velocity)) {
			if (reducedMotion(modalEl)) return modal.close();
			place(height, true);
			window.setTimeout(() => modal.close(), 180);
		} else place(0, true);
	};
	modalEl.addEventListener("touchend", end);
	modalEl.addEventListener("touchcancel", end);
}
