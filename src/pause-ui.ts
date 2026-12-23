// A tela da pausa: o menu do botão "Pausar" (Material 3, um botão só, sem encher o painel) e a janela do
// "Personalizado…". As regras (horários, validação, limite de 7 dias) ficam em pause.ts, testadas sem Obsidian.
import { App, Menu, Modal, Setting } from "obsidian";
import { t } from "./i18n.ts";
import type VaultSyncPlugin from "./main.ts";
import { MAX_PAUSE_MIN, morningIsToday, parseCustomPause, pauseEnd, PAUSE_CHOICES, type PauseChoice } from "./pause.ts";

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
						new CustomPauseModal(plugin.app, (minutes) => {
							plugin.pauseUntil(pauseEnd("custom", new Date(), minutes));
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

/** Janela do "Personalizado…": horas e minutos, com a mensagem de erro na própria janela (não some). */
class CustomPauseModal extends Modal {
	private readonly onPick: (minutes: number) => void;

	constructor(app: App, onPick: (minutes: number) => void) {
		super(app);
		this.onPick = onPick;
	}

	onOpen() {
		const { contentEl } = this;
		this.titleEl.setText(t("pause.customTitle"));
		contentEl.addClass("vsg-pause-modal");
		contentEl.createEl("p", { cls: "vsg-muted", text: t("pause.customHint", { max: MAX_PAUSE_MIN / 60 }) });
		const fields = contentEl.createDiv({ cls: "vsg-pause-fields" });
		// type="text" + inputmode="numeric": o celular mostra o teclado de números, e a validação é toda nossa
		// (um campo type="number" aceitaria "1e3" ou "1.5" e esconderia o texto que a pessoa digitou).
		const field = (label: string, max: number) => {
			const wrap = fields.createEl("label", { cls: "vsg-pause-field" });
			wrap.createSpan({ text: label });
			return wrap.createEl("input", { type: "text", attr: { inputmode: "numeric", autocomplete: "off", maxlength: String(max), "aria-describedby": "vsg-pause-error" } });
		};
		const hours = field(t("pause.hours"), 3);
		const minutes = field(t("pause.minutes"), 2);
		const error = contentEl.createDiv({ cls: "vsg-pause-error mod-warning", attr: { id: "vsg-pause-error", role: "alert", "aria-live": "assertive" } });
		const submit = () => {
			const r = parseCustomPause(hours.value, minutes.value);
			if (!r.ok) {
				error.setText(t(`pause.err.${r.error}`, { max: MAX_PAUSE_MIN / 60 }));
				hours.setAttr("aria-invalid", "true");
				minutes.setAttr("aria-invalid", "true");
				return;
			}
			this.close();
			this.onPick(r.minutes);
		};
		for (const input of [hours, minutes]) {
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
		window.setTimeout(() => hours.focus(), 0);
	}

	onClose() {
		this.contentEl.empty();
	}
}
