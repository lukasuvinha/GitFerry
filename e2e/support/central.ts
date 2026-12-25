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

export type MainRow = {
	/** Largura útil da linha de botões principal (Sincronizar agora, Pausar, Revisar...). */
	rowLeft: number;
	rowRight: number;
	buttons: { text: string; left: number; right: number; top: number; width: number }[];
};

/** Posição dos botões da linha principal da Central, na janela (se aberta) ou na aba. */
export async function mainRow(where: "modal" | "leaf" = "modal"): Promise<MainRow | null> {
	return browser.executeObsidian(({ app }, w) => {
		const leaf = app.workspace.getLeavesOfType("gitferry-health")[0];
		const scope: HTMLElement | null = w === "modal" ? document.querySelector<HTMLElement>(".modal.vsg-health-modal") : leaf ? (leaf.view.containerEl as HTMLElement) : null;
		const row = scope?.querySelector<HTMLElement>(".vsg-h-main");
		if (!row) return null;
		const rr = row.getBoundingClientRect();
		const buttons = [...row.querySelectorAll<HTMLElement>(":scope > button")].map((b) => {
			const r = b.getBoundingClientRect();
			return { text: b.textContent ?? "", left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), width: Math.round(r.width) };
		});
		return { rowLeft: Math.round(rr.left), rowRight: Math.round(rr.right), buttons };
	}, where);
}

/** Fecha a janela da Central com Esc e espera ela sumir. */
export async function closeCentral(): Promise<void> {
	await browser.keys("Escape");
	await browser.waitUntil(async () => !(await centralView()).healthModal, { timeout: 5000, timeoutMsg: "Esc não fechou a janela da Central" });
}

/** Linha principal "lado a lado": uma linha só, mesma largura, do começo ao fim da linha. */
export function sideBySide(m: MainRow): string | null {
	const b = m.buttons;
	if (b.length < 2) return `poucos botões: ${b.length}`;
	if (b.some((x) => Math.abs(x.top - b[0].top) > 1)) return "botões em mais de uma linha";
	if (Math.abs(b[0].left - m.rowLeft) > 1 || Math.abs(b[b.length - 1].right - m.rowRight) > 1) return "sobra espaço no começo ou no fim da linha";
	if (b.some((x) => Math.abs(x.width - b[0].width) > 2)) return "larguras diferentes";
	return null;
}

/** Linha principal "empilhada" (estreita): Sincronizar agora sozinho na largura toda, os outros embaixo. */
export function stacked(m: MainRow): string | null {
	const b = m.buttons;
	if (b.length < 2) return `poucos botões: ${b.length}`;
	const full = m.rowRight - m.rowLeft;
	if (Math.abs(b[0].width - full) > 2) return `Sincronizar agora não ocupa a linha toda (${b[0].width} de ${full})`;
	if (b.slice(1).some((x) => x.top <= b[0].top)) return "um botão ficou na linha de Sincronizar agora";
	const second = b.slice(1).filter((x) => Math.abs(x.top - b[1].top) <= 1);
	if (Math.abs(second[0].left - m.rowLeft) > 1 || Math.abs(second[second.length - 1].right - m.rowRight) > 1) return "a segunda linha não ocupa a largura toda";
	return null;
}

export type Sheet = { inner: number; modalTop: number; modalBottom: number; titleTop: number; closeTop: number; headerBottom: number; cardTop: number };

/** Medidas da janela da Central no celular: topo, fundo, título, X e o primeiro cartão. */
export async function sheet(): Promise<Sheet | null> {
	return browser.executeObsidian(() => {
		const m = document.querySelector<HTMLElement>(".modal.vsg-health-modal");
		if (!m) return null;
		const r = (el: Element | null | undefined) => el?.getBoundingClientRect();
		const close = [...document.querySelectorAll<HTMLElement>(".modal-container .modal-close-button, .modal-container .modal-header-button")].find((c) => c.getBoundingClientRect().width > 0);
		return {
			inner: innerHeight,
			modalTop: Math.round(r(m)!.top),
			modalBottom: Math.round(r(m)!.bottom),
			titleTop: Math.round(r(m.querySelector(".modal-title"))?.top ?? -1),
			closeTop: Math.round(r(close)?.top ?? -1),
			headerBottom: Math.round(r(m.querySelector(".modal-header"))?.bottom ?? r(m.querySelector(".modal-title"))?.bottom ?? -1),
			cardTop: Math.round(r(m.querySelector(".vsg-h-status"))?.top ?? -1),
		};
	});
}

/** Simula a barra de status do Android (a área segura do topo), que a emulação do Chrome não tem. */
export async function fakeStatusBar(px: number | null): Promise<void> {
	await browser.executeObsidian((_o, v) => {
		for (const el of [document.documentElement, document.body]) {
			if (v === null) el.style.removeProperty("--safe-area-inset-top");
			else el.style.setProperty("--safe-area-inset-top", `${v}px`);
		}
	}, px);
}
