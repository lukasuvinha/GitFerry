// A tela da pausa: o menu do botão "Pausar" (Material 3, um botão só, sem encher o painel) e a janela do
// "Personalizado…" (data e hora de fim). As regras (horários, validação, limite de 7 dias) ficam em pause.ts.
import { App, Menu, Modal, Setting } from "obsidian";
import { t } from "./i18n.ts";
import type VaultSyncPlugin from "./main.ts";
import { dateFieldValue, latestPauseEnd, morningIsToday, parseCustomEnd, pauseEnd, PAUSE_CHOICES, type PauseChoice } from "./pause.ts";

const ICON: Record<PauseChoice, string> = { "30m": "timer", "1h": "clock", tomorrow: "sunrise", forever: "pause", custom: "pencil" };

/**
 * Abre o menu de pausa junto do botão. Pelo teclado (Enter/Espaço) não há posição do mouse, então o menu
 * abre logo abaixo do botão. `done` redesenha quem chamou (painel ou configurações) depois da escolha.
 */
export function openPauseMenu(plugin: VaultSyncPlugin, evt: MouseEvent, anchor: HTMLElement, done: () => void): void {
	const menu = new Menu();
	// De madrugada o item diz "Até as 8h" (acaba hoje); depois das 8h, "Até amanhã (8h)".
	const title = (choice: PauseChoice) => (choice === "tomorrow" && morningIsToday(new Date()) ? t("pause.morning") : t(`pause.${choice}`));
	for (const choice of PAUSE_CHOICES) {
		menu.addItem((item) =>
			item
				.setTitle(title(choice))
				.setIcon(ICON[choice])
				.onClick(() => {
					if (choice === "custom") {
						new CustomPauseModal(plugin.app, (until) => {
							plugin.pauseUntil(pauseEnd("custom", new Date(), until));
							done();
						}).open();
						return;
					}
					plugin.pauseUntil(pauseEnd(choice, new Date()));
					done();
				}),
		);
	}
	if (evt.detail === 0) {
		const r = anchor.getBoundingClientRect();
		menu.showAtPosition({ x: r.left, y: r.bottom });
	} else menu.showAtMouseEvent(evt);
}

/** Formato de data e hora do aparelho para as mensagens ("qua., 30 de dez., 10:00"). */
function fmtEnd(ms: number): string {
	return new Date(ms).toLocaleString([], { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/**
 * Janela do "Personalizado…": a data e a hora em que a pausa acaba, com os campos NATIVOS do aparelho
 * (input type="date" e type="time"). Eles abrem o calendário e o relógio do próprio sistema e mostram o
 * formato dele (12 ou 24 h, dia/mês), sem seletor feito à mão. A mensagem de erro fica na própria janela.
 */
class CustomPauseModal extends Modal {
	private readonly onPick: (until: number) => void;

	constructor(app: App, onPick: (until: number) => void) {
		super(app);
		this.onPick = onPick;
	}

	onOpen() {
		const { contentEl } = this;
		const now = new Date();
		this.titleEl.setText(t("pause.customTitle"));
		contentEl.addClass("vsg-pause-modal");
		contentEl.createEl("p", { cls: "vsg-muted", text: t("pause.customHint", { max: fmtEnd(latestPauseEnd(now)) }) });
		const fields = contentEl.createDiv({ cls: "vsg-pause-fields" });
		const field = (label: string, type: "date" | "time", attr: Record<string, string>) => {
			const wrap = fields.createEl("label", { cls: "vsg-pause-field" });
			wrap.createSpan({ text: label });
			const input = wrap.createEl("input", { type, attr: { ...attr, "aria-describedby": "vsg-pause-error" } });
			// Tocar em qualquer parte do campo abre o seletor do sistema (não só no ícone, que é pequeno no celular).
			// showPicker pode não existir (versões antigas) ou ser recusado: aí o campo segue funcionando como antes.
			input.addEventListener("click", () => {
				try {
					(input as HTMLInputElement & { showPicker?: () => void }).showPicker?.();
				} catch {
					/* o seletor nativo continua acessível pelo próprio campo */
				}
			});
			return input;
		};
		// min e max limitam o calendário à janela permitida (hoje até 7 dias); a validação de verdade é parseCustomEnd.
		const date = field(t("pause.date"), "date", { min: dateFieldValue(now), max: dateFieldValue(new Date(latestPauseEnd(now))) });
		const time = field(t("pause.time"), "time", { required: "" });
		const error = contentEl.createDiv({ cls: "vsg-pause-error mod-warning", attr: { id: "vsg-pause-error", role: "alert", "aria-live": "assertive" } });
		const submit = () => {
			const at = new Date();
			const r = parseCustomEnd(date.value, time.value, at);
			if (!r.ok) {
				error.setText(t(`pause.err.${r.error}`, { max: fmtEnd(latestPauseEnd(at)) }));
				(r.error === "missingTime" ? time : date).focus();
				date.setAttr("aria-invalid", r.error === "missingTime" ? "false" : "true");
				time.setAttr("aria-invalid", "true");
				return;
			}
			this.close();
			this.onPick(r.until);
		};
		for (const input of [date, time]) {
			input.addEventListener("keydown", (e) => {
				if (e.key === "Enter") {
					e.preventDefault();
					submit();
				}
			});
		}
		new Setting(contentEl)
			.addButton((b) => b.setButtonText(t("u.cancel")).onClick(() => this.close()))
			.addButton((b) => b.setButtonText(t("h.pause")).setCta().onClick(submit));
		window.setTimeout(() => time.focus(), 0);
	}

	onClose() {
		this.contentEl.empty();
	}
}
