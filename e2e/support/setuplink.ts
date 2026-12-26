// Ajudantes da janela "Adicionar outro dispositivo" (link de configuração e QR code).
import { browser } from "@wdio/globals";

export interface QrState {
	modal: boolean;
	button: string | null;
	buttonIcon: boolean;
	expanded: string | null;
	qr: boolean;
	qrWidth: number;
	qrRight: number;
	viewport: number;
	codeShown: boolean;
	copyNext: boolean;
}

export async function openAddDevice(): Promise<void> {
	await browser.executeObsidian(({ app }) => {
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		(app as any).plugins.plugins.gitferry.openSetupLink();
	});
	await browser.waitUntil(() => browser.executeObsidian(() => !!document.querySelector(".vsg-qr-button")), { timeout: 5000, timeoutMsg: "a janela de adicionar dispositivo não mostrou o botão do QR" });
	await browser.pause(400);
}

export async function qrState(): Promise<QrState> {
	return browser.executeObsidian(() => {
		const b = document.querySelector<HTMLButtonElement>(".vsg-qr-button");
		const qr = document.querySelector<SVGElement>("svg.vsg-qr");
		const r = qr?.getBoundingClientRect();
		const next = b?.nextElementSibling as HTMLElement | null;
		return {
			modal: !!b?.closest(".modal"),
			button: b?.textContent?.trim() ?? null,
			buttonIcon: !!b?.querySelector("svg"),
			expanded: b?.getAttribute("aria-expanded") ?? null,
			qr: !!qr,
			qrWidth: r?.width ?? 0,
			qrRight: r?.right ?? 0,
			viewport: window.innerWidth,
			codeShown: !!document.querySelector(".vsg-device-code"),
			copyNext: !!next?.classList.contains("mod-cta"),
		};
	});
}

export async function clickQrButton(): Promise<void> {
	await browser.executeObsidian(() => document.querySelector<HTMLButtonElement>(".vsg-qr-button")!.click());
	await browser.pause(300);
}

/** Liga "Incluir o token de acesso" (o link passa a levar o token cifrado e a tela mostra o código). */
export async function includeToken(): Promise<void> {
	await browser.executeObsidian(() => {
		const t = [...document.querySelectorAll<HTMLElement>(".modal .checkbox-container")][0];
		t?.click();
	});
	await browser.waitUntil(() => browser.executeObsidian(() => !!document.querySelector(".vsg-device-code") && !!document.querySelector(".vsg-qr-button")), { timeout: 8000, timeoutMsg: "o código de uso único não apareceu" });
	await browser.pause(300);
}

export async function closeModal(): Promise<void> {
	await browser.keys("Escape");
	await browser.waitUntil(() => browser.executeObsidian(() => !document.querySelector(".modal")), { timeout: 5000 });
}
