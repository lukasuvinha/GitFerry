// Janela "Resolver divergência": mostra o que difere entre este dispositivo e o repositório e deixa a
// pessoa escolher o lado que vence. Não apaga nada sozinha: cada escolha abre a confirmação antiga, com a
// lista exata ("Igualar este dispositivo ao repositório" ou "Igualar o repositório a este dispositivo").
import { App, Modal, Setting } from "obsidian";
import { actionRow } from "./action-row.ts";
import type { Divergence, Side } from "./divergence.ts";
import { t } from "./i18n.ts";
import { list } from "./ui.ts";

export class DivergenceModal extends Modal {
	private choice: Side | null = null;

	constructor(
		app: App,
		private diff: Divergence,
		private host: string,
		private options: Record<Side, boolean>,
		private done: (side: Side | null) => void,
	) {
		super(app);
	}

	onOpen() {
		const { contentEl, diff, host } = this;
		this.modalEl.addClass("vsg-divergence-modal");
		this.titleEl.setText(t("dv.title"));
		contentEl.createEl("p", { text: t("dv.intro", { host }) });
		const sections: [string, string[]][] = [
			[t("dv.onlyHere"), diff.onlyHere],
			[t("dv.onlyRepo", { host }), diff.onlyRepo],
			[t("dv.different"), diff.different],
		];
		for (const [title, items] of sections) {
			if (!items.length) continue;
			contentEl.createEl("h4", { text: `${title}: ${items.length}` });
			list(contentEl, items, 100);
		}
		contentEl.createDiv({ cls: "vsg-h-accent", text: t("dv.warn", { host }) });
		if (!this.options.device) contentEl.createDiv({ cls: "vsg-muted", text: t("dv.pullOnly", { host }) });
		actionRow(new Setting(contentEl))
			.addButton((b) => b.setButtonText(t("u.cancel")).onClick(() => this.close()))
			.addButton((b) =>
				b
					.setButtonText(t("dv.deviceWins"))
					.setDisabled(!this.options.device)
					.onClick(() => this.pick("device")),
			)
			.addButton((b) =>
				b
					.setButtonText(t("dv.repoWins", { host }))
					.setDisabled(!this.options.repo)
					.onClick(() => this.pick("repo")),
			);
	}

	private pick(side: Side) {
		if (!this.options[side]) return;
		this.choice = side;
		this.close();
	}

	onClose() {
		this.contentEl.empty();
		this.done(this.choice);
	}
}

/** Abre a janela e espera a escolha (null = cancelou ou fechou). */
export function chooseSide(app: App, diff: Divergence, host: string, options: Record<Side, boolean>): Promise<Side | null> {
	return new Promise((resolve) => new DivergenceModal(app, diff, host, options, resolve).open());
}
