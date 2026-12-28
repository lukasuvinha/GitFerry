// A tela da pausa: o menu do botão "Pausar" (Material 3, um botão só, sem encher o painel) e a janela do
// "Personalizado…" (calendário + roletas de hora). As regras ficam em pause.ts e pause-picker.ts, testadas sem Obsidian.
import { App, Menu, Modal, Setting, setIcon } from "obsidian";
import { actionRow } from "./action-row.ts";
import { t } from "./i18n.ts";
import type VaultSyncPlugin from "./main.ts";
import { reducedMotion } from "./motion.ts";
import { latestPauseEnd, morningIsToday, pauseEnd, PAUSE_CHOICES, type PauseChoice } from "./pause.ts";
import { canShowMonth, clampIndex, dayAllowed, defaultPick, from24, hourCycleOf, indexFromScroll, monthGrid, moveDay, pickToEnd, to24, weekStartOf, wheelValues, type Day, type Pick } from "./pause-picker.ts";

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
 * Uma roleta (hora, minuto ou AM/PM). É uma lista que rola de verdade: no celular o dedo arrasta e arremessa
 * sozinho, e o CSS (scroll-snap) faz a rolagem parar sempre com um item no meio. Em cima e embaixo há um
 * espaço vazio de 2 itens, para o primeiro e o último também chegarem ao meio: assim, rolagem 0 = item 0.
 * No PC: a roda do mouse anda 1 item por clique, e arrastar com o mouse rola (o navegador não faz isso
 * sozinho). Teclado: setas, Page Up/Down, Home/End. Para leitores de tela é um "spinbutton" com o valor falado.
 */
class Wheel {
	readonly el: HTMLElement;
	private readonly items: HTMLElement[] = [];
	private index = 0;
	private settleTimer = 0;
	private wheelAcc = 0;

	constructor(
		parent: HTMLElement,
		private readonly label: string,
		private readonly values: string[],
		private readonly onChange: (index: number) => void,
	) {
		this.el = parent.createDiv({
			cls: "vsg-wheel",
			attr: { role: "spinbutton", tabindex: "0", "aria-label": label, "aria-valuemin": "0", "aria-valuemax": String(values.length - 1) },
		});
		this.el.createDiv({ cls: "vsg-wheel-spacer" });
		values.forEach((v, i) => {
			const item = this.el.createDiv({ cls: "vsg-wheel-item", text: v, attr: { "aria-hidden": "true" } });
			item.addEventListener("click", () => this.set(i, true));
			this.items.push(item);
		});
		this.el.createDiv({ cls: "vsg-wheel-spacer" });
		this.listen();
	}

	private get itemH(): number {
		return this.items[0]?.offsetHeight || 40;
	}

	get value(): number {
		return this.index;
	}

	/** Vai para o item i (com animação quando é um toque ou tecla) e avisa quem usa a roleta. */
	set(i: number, smooth = false, notify = true): void {
		const next = clampIndex(i, this.values.length);
		this.el.scrollTo({ top: next * this.itemH, behavior: smooth && !reducedMotion(this.el) ? "smooth" : "auto" });
		this.mark(next);
		if (notify && next !== this.index) {
			this.index = next;
			this.onChange(next);
		}
		this.index = next;
	}

	private mark(i: number): void {
		this.items.forEach((it, k) => it.toggleClass("is-selected", k === i));
		this.el.setAttr("aria-valuenow", String(i));
		this.el.setAttr("aria-valuetext", `${this.label}: ${this.values[i]}`);
	}

	private listen(): void {
		// Rolagem (dedo, arremesso, barra): destaca o item do meio na hora e, quando a rolagem para, escolhe-o.
		this.el.addEventListener("scroll", () => {
			const i = indexFromScroll(this.el.scrollTop, this.itemH, this.values.length);
			this.mark(i);
			window.clearTimeout(this.settleTimer);
			this.settleTimer = window.setTimeout(() => {
				if (i !== this.index) {
					this.index = i;
					this.onChange(i);
				}
			}, 120);
		});
		// Roda do mouse: um item por "clique" da roda (trackpads mandam passos pequenos: somam até 40px).
		this.el.addEventListener(
			"wheel",
			(e: WheelEvent) => {
				e.preventDefault();
				this.wheelAcc += e.deltaMode === 1 ? e.deltaY * 40 : e.deltaY;
				if (Math.abs(this.wheelAcc) < 40) return;
				const steps = Math.trunc(this.wheelAcc / 40);
				this.wheelAcc -= steps * 40;
				this.set(this.index + Math.sign(steps), true);
			},
			{ passive: false },
		);
		// Arrastar com o mouse (no toque o navegador já rola sozinho, então só o mouse passa por aqui).
		this.el.addEventListener("pointerdown", (e: PointerEvent) => {
			if (e.pointerType !== "mouse" || e.button !== 0) return;
			const startY = e.clientY;
			const startTop = this.el.scrollTop;
			let moved = false;
			this.el.setPointerCapture(e.pointerId);
			this.el.addClass("is-dragging");
			const move = (ev: PointerEvent) => {
				if (Math.abs(ev.clientY - startY) > 3) moved = true;
				this.el.scrollTop = startTop - (ev.clientY - startY);
			};
			const up = (ev: PointerEvent) => {
				this.el.removeEventListener("pointermove", move);
				this.el.removeEventListener("pointerup", up);
				this.el.removeEventListener("pointercancel", up);
				this.el.releasePointerCapture(ev.pointerId);
				this.el.removeClass("is-dragging");
				if (moved) this.set(indexFromScroll(this.el.scrollTop, this.itemH, this.values.length), true);
			};
			this.el.addEventListener("pointermove", move);
			this.el.addEventListener("pointerup", up);
			this.el.addEventListener("pointercancel", up);
		});
		this.el.addEventListener("keydown", (e: KeyboardEvent) => {
			const n = this.values.length;
			const to: Record<string, number> = { ArrowUp: this.index - 1, ArrowDown: this.index + 1, PageUp: this.index - 5, PageDown: this.index + 5, Home: 0, End: n - 1 };
			if (!(e.key in to)) return;
			e.preventDefault();
			this.set(to[e.key], true);
		});
	}
}

/**
 * Janela do "Personalizado…": o calendário do mês já aberto (padrão do seletor de data do Material 3) e,
 * embaixo, a hora em roletas. Hoje vem selecionado, com a próxima hora cheia. Dias antes de hoje e depois do
 * limite de 7 dias ficam desativados. O resultado passa pelas mesmas regras de antes (pickToEnd → parseCustomEnd).
 */
class CustomPauseModal extends Modal {
	private readonly onPick: (until: number) => void;
	private pick!: Pick;
	private view!: { y: number; m: number };
	private readonly locale = Intl.DateTimeFormat().resolvedOptions().locale;
	private readonly weekStart = weekStartOf(this.locale);
	private readonly cycle = hourCycleOf(this.locale);
	private calEl!: HTMLElement;
	private summary!: HTMLElement;
	private error!: HTMLElement;

	constructor(app: App, onPick: (until: number) => void) {
		super(app);
		this.onPick = onPick;
	}

	onOpen() {
		const { contentEl } = this;
		const now = new Date();
		this.pick = defaultPick(now);
		this.view = { y: this.pick.day.y, m: this.pick.day.m };
		this.titleEl.setText(t("pause.customTitle"));
		contentEl.addClass("vsg-pause-modal");
		contentEl.createEl("p", { cls: "vsg-muted", text: t("pause.customHint", { max: fmtEnd(latestPauseEnd(now)) }) });
		this.calEl = contentEl.createDiv({ cls: "vsg-cal" });
		this.renderCalendar(false);
		this.renderWheels(contentEl);
		this.summary = contentEl.createDiv({ cls: "vsg-pause-summary", attr: { "aria-live": "polite" } });
		this.error = contentEl.createDiv({ cls: "vsg-pause-error mod-warning", attr: { role: "alert", "aria-live": "assertive" } });
		this.update();
		actionRow(new Setting(contentEl))
			.addButton((b) => b.setButtonText(t("u.cancel")).onClick(() => this.close()))
			.addButton((b) => b.setButtonText(t("h.pause")).setCta().onClick(() => this.submit()));
		window.setTimeout(() => this.calEl.querySelector<HTMLElement>(".vsg-cal-day[tabindex='0']")?.focus(), 0);
	}

	private update(): void {
		this.error.setText("");
		const r = pickToEnd(this.pick, new Date());
		this.summary.setText(r.ok ? t("pause.endsAt", { when: fmtEnd(r.until) }) : "");
	}

	private submit(): void {
		const at = new Date();
		const r = pickToEnd(this.pick, at);
		if (!r.ok) {
			this.error.setText(t(`pause.err.${r.error}`, { max: fmtEnd(latestPauseEnd(at)) }));
			return;
		}
		this.close();
		this.onPick(r.until);
	}

	/** Grade do mês: cabeçalho com mês e setas, dias da semana do aparelho e um botão por dia. */
	private renderCalendar(keepFocus: boolean): void {
		const now = new Date();
		const { y, m } = this.view;
		this.calEl.empty();
		this.contentEl.setAttr("data-view", `${y}-${String(m).padStart(2, "0")}`);
		const head = this.calEl.createDiv({ cls: "vsg-cal-head" });
		const first = new Date(y, m - 1, 1, 12);
		head.createDiv({ cls: "vsg-cal-title", text: first.toLocaleDateString(this.locale, { month: "long", year: "numeric" }), attr: { "aria-live": "polite" } });
		const nav = head.createDiv({ cls: "vsg-cal-nav" });
		const arrow = (label: string, icon: string, dy: number) => {
			const target = new Date(y, m - 1 + dy, 1, 12);
			const ty = target.getFullYear();
			const tm = target.getMonth() + 1;
			const b = nav.createEl("button", { cls: "clickable-icon vsg-cal-arrow", attr: { "aria-label": label } });
			setIcon(b, icon);
			if (!canShowMonth(ty, tm, now)) b.disabled = true;
			b.addEventListener("click", () => {
				this.view = { y: ty, m: tm };
				this.renderCalendar(false);
			});
		};
		arrow(t("pause.prevMonth"), "chevron-left", -1);
		arrow(t("pause.nextMonth"), "chevron-right", 1);

		const grid = this.calEl.createDiv({ cls: "vsg-cal-grid", attr: { role: "grid", "aria-label": t("pause.date") } });
		const weekdays = grid.createDiv({ cls: "vsg-cal-row vsg-cal-weekdays", attr: { role: "row" } });
		for (let i = 0; i < 7; i++) {
			const d = new Date(2026, 10, 29 + ((this.weekStart + i) % 7), 12); // 29/11/2026 é um domingo
			weekdays.createDiv({
				cls: "vsg-cal-wd",
				text: d.toLocaleDateString(this.locale, { weekday: "narrow" }),
				attr: { role: "columnheader", "aria-label": d.toLocaleDateString(this.locale, { weekday: "long" }) },
			});
		}
		const sel = this.pick.day;
		const today = defaultToday(now);
		// O dia com foco do teclado: o escolhido, se está neste mês; senão o primeiro permitido do mês.
		const cells = monthGrid(y, m, this.weekStart);
		const inView = (c: Day) => c.y === y && c.m === m;
		const focusDay = inView(sel) ? sel : (cells.flat().find((c) => c.inMonth && dayAllowed(c, now)) ?? sel);
		for (const week of cells) {
			const row = grid.createDiv({ cls: "vsg-cal-row", attr: { role: "row" } });
			for (const c of week) {
				const cell = row.createDiv({ cls: "vsg-cal-cell", attr: { role: "gridcell" } });
				if (!c.inMonth) continue; // dias de outro mês ficam em branco, como no Material 3
				const allowed = dayAllowed(c, now);
				const isSel = same(c, sel);
				const b = cell.createEl("button", {
					cls: "vsg-cal-day",
					text: String(c.d),
					attr: {
						"aria-label": new Date(c.y, c.m - 1, c.d, 12).toLocaleDateString(this.locale, { weekday: "long", day: "numeric", month: "long" }),
						"aria-selected": String(isSel),
						tabindex: same(c, focusDay) ? "0" : "-1",
					},
				});
				if (isSel) b.addClass("is-selected");
				if (same(c, today)) b.addClass("is-today");
				if (!allowed) {
					b.disabled = true;
					b.setAttr("aria-disabled", "true");
				}
				b.addEventListener("click", () => this.chooseDay(c));
			}
		}
		grid.addEventListener("keydown", (e: KeyboardEvent) => {
			const from = this.pick.day;
			const to = moveDay(from, e.key, new Date(), this.weekStart);
			if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) return;
			e.preventDefault();
			if (!same(to, from)) this.chooseDay(to, true);
		});
		if (keepFocus) this.calEl.querySelector<HTMLElement>(".vsg-cal-day[tabindex='0']")?.focus();
	}

	private chooseDay(d: Day, keepFocus = false): void {
		this.pick = { ...this.pick, day: { y: d.y, m: d.m, d: d.d } };
		this.view = { y: d.y, m: d.m };
		this.renderCalendar(keepFocus || this.calEl.contains(document.activeElement));
		this.update();
	}

	/** Roletas de hora e minuto (e AM/PM quando o aparelho usa 12 horas, na ordem em que o idioma escreve). */
	private renderWheels(parent: HTMLElement): void {
		const box = parent.createDiv({ cls: "vsg-time" });
		box.createDiv({ cls: "vsg-time-label", text: t("pause.time") });
		const wheels = box.createDiv({ cls: "vsg-wheels" });
		const twelve = this.cycle === 12;
		const start = twelve ? from24(this.pick.hour) : { index: this.pick.hour, pm: false };
		let pm = start.pm;
		const periods = dayPeriods(this.locale);
		const setHour = (i: number) => {
			this.pick = { ...this.pick, hour: twelve ? to24(i, pm) : i };
			this.update();
		};
		const made: [Wheel, number][] = [];
		const addPeriod = () => {
			const w = new Wheel(wheels, t("pause.ampm"), periods.names, (i) => {
				pm = i === 1;
				setHour(hour.value);
			});
			w.el.addClass("is-period");
			made.push([w, pm ? 1 : 0]);
		};
		if (twelve && periods.first) addPeriod();
		const hour = new Wheel(wheels, t("pause.hour"), wheelValues("hour", this.cycle), setHour);
		made.push([hour, start.index]);
		wheels.createDiv({ cls: "vsg-wheel-sep", text: ":", attr: { "aria-hidden": "true" } });
		const minute = new Wheel(wheels, t("pause.minute"), wheelValues("minute", this.cycle), (i) => {
			this.pick = { ...this.pick, minute: i };
			this.update();
		});
		made.push([minute, this.pick.minute]);
		if (twelve && !periods.first) addPeriod();
		// A posição inicial só pode ser aplicada depois que a janela tem tamanho (a altura dos itens).
		window.requestAnimationFrame(() => window.requestAnimationFrame(() => made.forEach(([w, i]) => w.set(i, false, false))));
	}

	onClose() {
		this.contentEl.empty();
	}
}

const same = (a: Day, b: Day) => a.y === b.y && a.m === b.m && a.d === b.d;
const defaultToday = (now: Date): Day => ({ y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() });

/** Nomes de AM/PM no idioma do aparelho (오전/오후, 午前/午後...) e se vêm antes da hora, como em coreano. */
function dayPeriods(locale: string): { names: string[]; first: boolean } {
	const parts = (h: number) => new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", hour12: true }).formatToParts(new Date(2026, 0, 1, h, 5));
	const name = (h: number) => parts(h).find((p) => p.type === "dayPeriod")?.value ?? (h < 12 ? "AM" : "PM");
	const p = parts(13);
	const first = p.findIndex((x) => x.type === "dayPeriod") < p.findIndex((x) => x.type === "hour");
	return { names: [name(1), name(13)], first: first && p.some((x) => x.type === "dayPeriod") };
}
