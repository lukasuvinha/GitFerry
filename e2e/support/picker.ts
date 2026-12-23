// Ajudantes dos testes do "Personalizado…" (calendário + roletas), usados no PC e no celular emulado.
import { browser } from "@wdio/globals";

export interface PickerState {
	wheels: { label: string; now: number; text: string }[];
	selected: string;
	selectedDay: string;
	todayIso: string;
	/** Dias habilitados no mês mostrado, em AAAA-MM-DD. */
	enabled: string[];
	/** Os dias que deveriam estar habilitados nesse mês (hoje até hoje + 7 dias, pelo relógio do aparelho). */
	expected: string[];
	summary: string;
	errorText: string;
	prevDisabled: boolean;
	nextDisabled: boolean;
	month: string;
}

/** Lê o estado da janela pelo que está na tela (rótulos de acessibilidade incluídos). */
export function pickerState(): Promise<PickerState> {
	return browser.executeObsidian(() => {
		const m = document.querySelector(".vsg-pause-modal") as HTMLElement;
		const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
		const title = m.querySelector(".vsg-cal-title")?.textContent ?? "";
		// O mês mostrado: o primeiro dia habilitado ou o escolhido diz qual é (lido do aria-label não daria o ano).
		const days = [...m.querySelectorAll<HTMLButtonElement>(".vsg-cal-day")];
		const now = new Date();
		const last = new Date(now.getTime() + 7 * 24 * 60 * 60_000);
		const view = (m as HTMLElement & { __view?: string }).dataset.view ?? "";
		const [vy, vm] = view.split("-").map(Number);
		const enabled = days.filter((b) => !b.disabled).map((b) => `${vy}-${String(vm).padStart(2, "0")}-${String(Number(b.textContent)).padStart(2, "0")}`);
		const expected: string[] = [];
		for (let d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12); iso(d) <= iso(last); d.setDate(d.getDate() + 1)) {
			if (d.getFullYear() === vy && d.getMonth() + 1 === vm) expected.push(iso(d));
		}
		const sel = m.querySelector<HTMLButtonElement>(".vsg-cal-day.is-selected");
		const arrows = [...m.querySelectorAll<HTMLButtonElement>(".vsg-cal-arrow")];
		return {
			wheels: [...m.querySelectorAll<HTMLElement>(".vsg-wheel")].map((w) => ({ label: w.getAttribute("aria-label") ?? "", now: Number(w.getAttribute("aria-valuenow")), text: w.getAttribute("aria-valuetext") ?? "" })),
			selected: sel?.getAttribute("aria-label") ?? "",
			selectedDay: sel ? `${vy}-${String(vm).padStart(2, "0")}-${String(Number(sel.textContent)).padStart(2, "0")}` : "",
			todayIso: iso(now),
			enabled,
			expected,
			summary: m.querySelector(".vsg-pause-summary")?.textContent ?? "",
			errorText: m.querySelector(".vsg-pause-error")?.textContent ?? "",
			prevDisabled: arrows[0]?.disabled ?? true,
			nextDisabled: arrows[1]?.disabled ?? true,
			month: title,
		};
	});
}

/** Roleta pelo rótulo ("Hour", "Minute", "AM or PM"). */
export async function wheel(label: string) {
	return browser.$(`.vsg-pause-modal .vsg-wheel[aria-label="${label}"]`);
}

/** A hora de 0 a 23 que as roletas mostram agora (12 h: posição + AM/PM). */
export function wheelHour24(s: PickerState): number {
	const h = s.wheels.find((w) => w.label === "Hour")!.now;
	const p = s.wheels.find((w) => w.label === "AM or PM");
	return p ? (h % 12) + (p.now === 1 ? 12 : 0) : h;
}

export const minuteOf = (s: PickerState) => s.wheels.find((w) => w.label === "Minute")!.now;

/** Espera a roleta assentar (a rolagem termina e o valor é escolhido uns 120 ms depois). */
export const settle = () => browser.pause(450);
