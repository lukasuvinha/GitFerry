// Ajudantes dos testes de onde a Central abre (pedido do Lukas, 2026-12-25): janela por cima das notas
// por padrão; painel lateral como opção, e aí "Abrir" revela e foca a aba.
import { browser } from "@wdio/globals";
import { modalStill } from "./modal-fit.ts";

export type CentralView = {
	modals: number;
	healthModal: boolean;
	leaves: number;
	/** Lado da aba do painel (left/right/main) e se aquela barra lateral está aberta. */
	side: string | null;
	sideOpen: boolean | null;
	active: boolean;
	/** O centro do cartão de estado está visível e não coberto (o que a pessoa vê). */
	visible: boolean;
	width: number;
	/** Pedaços da Central que passam da largura da tela. */
	overflow: string[];
};

export async function centralView(): Promise<CentralView> {
	return browser.executeObsidian(({ app }) => {
		const ws = app.workspace;
		const leaves = ws.getLeavesOfType("gitferry-health");
		const leaf = leaves[0];
		const root = leaf?.getRoot();
		const side = !leaf ? null : root === ws.leftSplit ? "left" : root === ws.rightSplit ? "right" : "main";
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		const split: any = side === "left" ? ws.leftSplit : side === "right" ? ws.rightSplit : null;
		const modal = document.querySelector<HTMLElement>(".modal.vsg-health-modal");
		const scope: HTMLElement | null = modal ?? (leaf ? (leaf.view.containerEl as HTMLElement) : null);
		const card = scope?.querySelector<HTMLElement>(".vsg-h-status") ?? null;
		let visible = false;
		if (card) {
			const r = card.getBoundingClientRect();
			const x = r.left + Math.min(r.width / 2, 40);
			const y = r.top + r.height / 2;
			const hit = x >= 0 && y >= 0 && x < innerWidth && y < innerHeight ? document.elementFromPoint(x, y) : null;
			visible = !!hit && card.contains(hit);
		}
		const overflow: string[] = [];
		if (scope)
			for (const el of scope.querySelectorAll<HTMLElement>(".vsg-health *")) {
				if (!el.offsetParent) continue;
				const r = el.getBoundingClientRect();
				if (r.width && (r.right > innerWidth + 1 || r.left < -1)) overflow.push(`${el.className || el.tagName}: ${Math.round(r.left)}..${Math.round(r.right)}`);
			}
		return {
			modals: document.querySelectorAll(".modal-container").length,
			healthModal: !!modal,
			leaves: leaves.length,
			side,
			sideOpen: split ? !split.collapsed : null,
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			active: !!leaf && (ws as any).activeLeaf === leaf,
			visible,
			width: innerWidth,
			overflow: overflow.slice(0, 8),
		};
	});
}

/** O que o botão "Abrir" da Central faz (faixa, comando, barra de status e configurações chamam isto). */
export async function openCentral(): Promise<void> {
	await browser.executeObsidian(async ({ app }) => {
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		await (app as any).plugins.plugins.gitferry.openHealth();
	});
	// A janela entra com animação (no celular, subindo de baixo): mede e toca só depois de parar.
	await modalStill();
	await browser.pause(300);
}

export async function setPlace(choice: string): Promise<void> {
	await browser.executeObsidian(async ({ app }, c) => {
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		await (app as any).plugins.plugins.gitferry.setStatusTab(c);
	}, choice);
	await browser.pause(300);
}

/** Fecha as barras laterais (no celular, a gaveta), como quando a pessoa está lendo uma nota. */
export async function collapseSides(): Promise<void> {
	await browser.executeObsidian(({ app }) => {
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		const ws = app.workspace as any;
		ws.leftSplit?.collapse?.();
		ws.rightSplit?.collapse?.();
		const md = ws.getLeavesOfType("markdown")[0] ?? ws.getLeaf(false);
		ws.setActiveLeaf(md, { focus: true });
	});
	await browser.pause(500);
}
