// Mede os botões da janela aberta (pedido do Lukas, 2026-12-24: no S25 a "Exclusão em massa detectada"
// cortava o primeiro botão pela esquerda e os outros passavam da borda). Para cada botão: dentro da tela
// e da janela, texto sem corte, e o clique cai nele (nada por cima).
import { browser } from "@wdio/globals";

export type FitReport = { width: number; buttons: string[]; problems: string[] };

/** Espera a última janela aberta parar de animar (no celular ela sobe de baixo da tela). */
export async function modalStill(): Promise<void> {
	await browser.executeObsidian(async () => {
		const frame = () => new Promise((r) => requestAnimationFrame(() => r(null)));
		const c = [...document.querySelectorAll<HTMLElement>(".modal-container")].pop();
		if (!c) return;
		await Promise.all(c.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => undefined)));
		const modal = c.querySelector<HTMLElement>(".modal");
		let last = "";
		for (let i = 0; i < 120; i++) {
			await frame();
			const r = modal?.getBoundingClientRect();
			const now = r ? `${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)},${Math.round(r.height)}` : "";
			if (now === last) break;
			last = now;
		}
	});
}

export async function modalFit(): Promise<FitReport> {
	// O Obsidian abre a janela com animação (no celular ela sobe de baixo da tela): mede só depois de parar.
	// A janela medida é a última aberta (a anterior pode estar fechando, com animação própria), e só depois
	// que a posição dela fica igual em dois quadros seguidos.
	await modalStill();
	return browser.executeObsidian(() => {
		const modal = [...document.querySelectorAll<HTMLElement>(".modal-container")].pop()?.querySelector<HTMLElement>(".modal");
		if (!modal) return { width: window.innerWidth, buttons: [], problems: ["nenhuma janela aberta"] };
		const vw = document.documentElement.clientWidth;
		const out: string[] = [];
		const mb = modal.getBoundingClientRect();
		if (mb.left < -1 || mb.right > vw + 1) out.push(`janela fora da tela (${Math.round(mb.left)}..${Math.round(mb.right)} de ${vw})`);
		// Só botões que a pessoa vê: a visualização inativa da janela de conflito fica no lugar com
		// visibility: hidden (e aria-hidden), e não é alvo de clique.
		const buttons = [...modal.querySelectorAll<HTMLElement>("button")].filter((b) => b.offsetParent !== null && getComputedStyle(b).visibility !== "hidden" && !b.closest("[aria-hidden='true']"));
		for (const b of buttons) {
			const name = (b.textContent ?? "").trim() || b.getAttribute("aria-label") || "?";
			b.scrollIntoView({ block: "center", inline: "nearest" });
			const r = b.getBoundingClientRect();
			const m = modal.getBoundingClientRect();
			if (r.left < -1 || r.right > vw + 1) out.push(`${name}: sai da tela (${Math.round(r.left)}..${Math.round(r.right)} de ${vw})`);
			if (r.left < m.left - 1 || r.right > m.right + 1) out.push(`${name}: sai da janela`);
			if (b.scrollWidth > b.clientWidth + 1) out.push(`${name}: texto cortado (${b.scrollWidth} > ${b.clientWidth})`);
			const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
			if (!(hit === b || b.contains(hit))) out.push(`${name}: o clique cai em ${hit?.className || hit?.tagName || "nada"} (centro ${Math.round(r.left + r.width / 2)},${Math.round(r.top + r.height / 2)}; tela ${vw}x${document.documentElement.clientHeight}; janela y ${Math.round(m.top)}..${Math.round(m.bottom)})`);
		}
		return { width: vw, buttons: buttons.map((b) => (b.textContent ?? "").trim()), problems: out };
	});
}

/** Abre a janela de exclusão em massa com 38 arquivos (20 aqui, 18 no repositório), como no S25. */
export async function openDeleteGuard(): Promise<void> {
	await browser.executeObsidian(({ app }) => {
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		const p = (app as any).plugins.plugins.gitferry;
		const g = globalThis as Record<string, unknown>;
		g.__guard = null;
		const local = Array.from({ length: 20 }, (_, i) => `Pasta com nome comprido/Nota número ${i + 1}.md`);
		const remote = Array.from({ length: 18 }, (_, i) => `Anexos/Imagem ${i + 1}.png`);
		void p.confirmDeletes(local, remote).then((c: string) => (g.__guard = c));
	});
	await browser.waitUntil(() => browser.executeObsidian(() => !!document.querySelector(".modal-container .modal button")), { timeout: 5000, timeoutMsg: "a janela de exclusão em massa não abriu" });
}

/** Abre a janela de conflito (quatro botões na linha "Arquivo inteiro"). */
export async function openConflict(): Promise<void> {
	await browser.executeObsidian(({ app }) => {
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		const p = (app as any).plugins.plugins.gitferry;
		void p.askConflict({ path: "Notas/Uma nota com nome bem comprido.md", localText: "linha daqui\n", remoteText: "linha do GitHub\n" });
	});
	await browser.waitUntil(() => browser.executeObsidian(() => !!document.querySelector(".modal-container .modal button")), { timeout: 5000, timeoutMsg: "a janela de conflito não abriu" });
}

export async function closeModals(): Promise<void> {
	for (let i = 0; i < 5; i++) {
		const left = await browser.executeObsidian(() => document.querySelectorAll(".modal-container").length);
		if (!left) return;
		await browser.keys("Escape");
		await browser.pause(400);
	}
	const left = await browser.executeObsidian(() => [...document.querySelectorAll(".modal-container .modal-title")].map((t) => t.textContent));
	if (left.length) throw new Error(`janelas que não fecharam: ${JSON.stringify(left)}`);
}
