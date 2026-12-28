// Ajudantes do comportamento da Central (docs/DESIGN.md, D6, D8 e D9): resposta do GitHub segurada pelo teste,
// posição de tudo o que se toca, texto cortado e o "movimento reduzido" do sistema.
import { browser } from "@wdio/globals";

/** Datas de agora nos commits (o GitHub de mentira usa janeiro de 2026 e esconderia os aparelhos). */
export async function commitsFromNow(): Promise<void> {
	await browser.executeObsidian(() => {
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		const gh = (globalThis as any).__gh;
		const orig = gh.listCommits.bind(gh);
		gh.listCommits = async (...a: unknown[]) => (await orig(...a)).map((c: { date: string }) => ({ ...c, date: new Date().toISOString() }));
	});
}

/** Segura a resposta do GitHub até releaseGitHub(): é a internet lenta, sem depender de tempo. */
export async function holdGitHub(): Promise<void> {
	await browser.executeObsidian(() => {
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		const gh = (globalThis as any).__gh;
		const orig = gh.getRef;
		let open: (fail: boolean) => void = () => undefined;
		const gate = new Promise<boolean>((r) => (open = r));
		gh.getRef = async (...a: unknown[]) => {
			if (await gate) throw new Error("no network (test)");
			return orig.apply(gh, a);
		};
		gh.__release = (fail: boolean) => {
			gh.getRef = orig;
			open(fail);
		};
	});
}

/** Solta a resposta: certa, ou com erro de rede. */
export async function releaseGitHub(fail = false): Promise<void> {
	await browser.executeObsidian((_o, f: boolean) => {
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		(globalThis as any).__gh.__release(f);
	}, fail);
	await browser.pause(400);
}

/** Seções cujo conteúdo passa por cima da seção seguinte (uma altura fixa ou encolhida demais). */
export async function overlaps(): Promise<string[]> {
	return browser.executeObsidian(() => {
		const secs = [...document.querySelectorAll<HTMLElement>(".vsg-health > *")];
		return secs.flatMap((s, i) => {
			const next = secs[i + 1]?.getBoundingClientRect().top;
			if (next === undefined) return [];
			const bottom = Math.max(...[s, ...s.querySelectorAll<HTMLElement>("*")].filter((e) => e.offsetParent).map((e) => e.getBoundingClientRect().bottom));
			return bottom > next + 1 ? [`${(s.textContent ?? "").slice(0, 30)}: passa ${Math.round(bottom - next)}px`] : [];
		});
	});
}

export type Tops = { loading: boolean; devices: number; items: [string, number][] };

/** Distância do topo da Central até cada título de seção e cada botão fora da lista de dispositivos. */
export async function tops(): Promise<Tops> {
	return browser.executeObsidian(() => {
		const root = document.querySelector<HTMLElement>(".vsg-health")!;
		const zero = root.getBoundingClientRect().top - root.scrollTop;
		const items = [...root.querySelectorAll<HTMLElement>(".vsg-h-title, button")]
			.filter((e) => e.offsetParent && !e.closest(".vsg-h-row, .vsg-h-versions"))
			.map((e): [string, number] => [e.textContent || e.className, Math.round(e.getBoundingClientRect().top - zero)]);
		return { loading: !!root.querySelector('[aria-busy="true"]'), devices: root.querySelectorAll(".vsg-h-device").length, items };
	});
}

/** O que mudou de lugar entre duas medidas (tolerância de 1px, do arredondamento). */
export function moved(a: Tops, b: Tops): string[] {
	const out: string[] = [];
	if (a.items.length !== b.items.length) out.push(`${a.items.length} itens antes, ${b.items.length} depois`);
	a.items.forEach(([name, y], i) => {
		const other = b.items[i];
		if (other && (other[0] !== name || Math.abs(other[1] - y) > 1)) out.push(`${name}: ${y} -> ${other[0]}: ${other[1]}`);
	});
	return out;
}

/** Textos da Central que não aparecem inteiros: cortados na altura, na largura ou com reticências do CSS. */
export async function cutTexts(): Promise<string[]> {
	return browser.executeObsidian(() => {
		const root = document.querySelector<HTMLElement>(".vsg-health")!;
		const right = root.getBoundingClientRect().right;
		const out: string[] = [];
		for (const el of root.querySelectorAll<HTMLElement>("*")) {
			const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim());
			if (!own || !el.offsetParent || el.tagName === "OPTION") continue;
			const c = getComputedStyle(el);
			const hides = c.overflowX !== "visible" || c.overflowY !== "visible" || c.webkitLineClamp !== "none";
			if (hides && (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1)) out.push(`cortado: ${el.className} "${el.textContent}"`);
			const range = document.createRange();
			range.selectNodeContents(el);
			if (range.getBoundingClientRect().right > right + 1) out.push(`fora da tela: ${el.className} "${el.textContent}"`);
		}
		return out;
	});
}

/** Liga ou desliga o "reduzir movimento" do sistema, como o Obsidian o recebe. */
export async function reduceMotion(on: boolean): Promise<void> {
	await browser.sendCommand("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: on ? "reduce" : "" }] });
	await browser.pause(100);
}
