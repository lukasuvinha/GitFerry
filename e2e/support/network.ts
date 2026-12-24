// 062: "rede caindo" dentro do Obsidian de verdade.
// - O GitHub de mentira passa a falhar como no Android sem Wi-Fi (UnknownHostException), ou volta.
// - O Chromium do Obsidian é posto offline pelo próprio chromedriver (condições de rede): navigator.onLine
//   vira false e, na volta, o Obsidian recebe o evento "online" de verdade. Se o chromedriver desta versão
//   não aceitar o comando, o teste troca navigator.onLine e dispara os eventos à mão (e diz no log).
import { browser } from "@wdio/globals";

export const ANDROID_DNS = 'java.net.UnknownHostException: Unable to resolve host "api.github.com": No address associated with hostname';

let how: "chromedriver" | "manual" | null = null;

/** O GitHub de mentira falha (true) ou volta a responder (false). */
export async function githubFails(fail: boolean): Promise<void> {
	await browser.executeObsidian((_o, f: boolean, msg: string) => {
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		const gh = (globalThis as any).__gh;
		gh.__origGetRef ??= gh.getRef.bind(gh);
		gh.getRef = f
			? async () => {
					throw new Error(msg);
				}
			: gh.__origGetRef;
	}, fail, ANDROID_DNS);
}

/** O aparelho perde (false) ou recupera (true) a rede. Devolve como foi feito, para o log do teste. */
export async function setOnline(online: boolean): Promise<string> {
	if (how !== "manual") {
		try {
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			await (browser as any).setNetworkConditions({ offline: !online, latency: 0, download_throughput: -1, upload_throughput: -1 });
			const now = await browser.executeObsidian(() => navigator.onLine);
			if (now === online) return (how = "chromedriver");
		} catch {
			// Sem o comando nesta versão do chromedriver: cai no modo manual abaixo.
		}
	}
	how = "manual";
	await browser.executeObsidian((_o, on: boolean) => {
		Object.defineProperty(navigator, "onLine", { configurable: true, get: () => on });
		window.dispatchEvent(new Event(on ? "online" : "offline"));
	}, online);
	return how;
}

export interface RetryView {
	plan: { kind: string; at?: number; attempt?: number };
	inSec: number;
	card: string;
	cardButtons: string[];
	next: string;
	syncing: boolean;
	lastRuns: { trigger: string; result: string }[];
}

/** O que o plugin e o painel dizem sobre a nova tentativa agora. */
export async function retryView(): Promise<RetryView> {
	return browser.executeObsidian(({ app }) => {
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		const p = (app as any).plugins.plugins.gitferry;
		const plan = { ...p.retryPlan };
		const card = document.querySelector(".vsg-health .vsg-h-error .vsg-h-retry")?.textContent ?? "";
		const cardButtons = [...document.querySelectorAll(".vsg-health .vsg-h-error button")].map((b) => b.textContent ?? "");
		const next = [...document.querySelectorAll(".vsg-health .vsg-h-section")].find((s) => s.querySelector(".lucide-clock, [data-icon='clock']"))?.textContent ?? "";
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		const runs = (p.runs.runs as any[]).slice(-3).map((r) => ({ trigger: r.trigger, result: r.result }));
		return { plan, inSec: plan.at ? Math.round((plan.at - Date.now()) / 1000) : -1, card, cardButtons, next, syncing: p.syncing as boolean, lastRuns: runs };
	});
}

/** O texto que "Copiar diagnóstico" põe na área de transferência (capturado sem tocar na do sistema). */
export async function diagnostics(): Promise<string> {
	return browser.executeObsidian(async ({ app }) => {
		let text = "";
		const clip = navigator.clipboard;
		const orig = clip.writeText.bind(clip);
		clip.writeText = async (s: string) => void (text = s);
		try {
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			await (app as any).plugins.plugins.gitferry.copyDiagnostics();
		} finally {
			clip.writeText = orig;
		}
		return text;
	});
}
