// Sync health panel: what's going on, what's pending, what needs attention, and how to fix it.

import { ItemView, Menu, Modal, Notice, setIcon, setTooltip, TFile, WorkspaceLeaf, type App } from "obsidian";
import { asSheet } from "./sheet.ts";
import { confirmPlan } from "./ui.ts";
import type VaultSyncPlugin from "./main.ts";
import { pauseUntilText } from "./pause.ts";
import { openPauseMenu } from "./pause-ui.ts";
import { t } from "./i18n.ts";
import { friendlyError, localizeError, type SkipNote } from "./errors.ts";
import { causeKey, filterRuns, fixButtonKey, issueNotice, lastRunView, nowState, safeDetail, skippedItems, STATE_LOOK, syncButton, type HistoryFilter } from "./central-model.ts";
import { errorCodeOf, helpFor, helpKind } from "./message-help.ts";
import type { Key } from "./i18n.ts";
import { formatReserve, parseReserve, reserveFor } from "./list-reserve.ts";
import type { SyncRun } from "./sync-runs.ts";
import { DEFAULT_DEVICE_LIST, deviceIcon, deviceLines, deviceMenu, versionRows, type VersionRow, hideDevice, joinLooksWrong, mergeDevice, nameOrder, readDeviceList, seenFromCommits, setStaleDays, showDevice, STALE_CHOICES, summarizeDevices, unmergeDevice, type DeviceList, type DeviceRow, type DeviceSummary, type SeenDevice } from "./devices.ts";

export const HEALTH_VIEW = "gitferry-health";

export { friendlyError } from "./errors.ts";
export type { FriendlyError } from "./errors.ts";

function ago(ts: number): string {
	if (!ts) return t("time.never");
	const s = Math.round((Date.now() - ts) / 1000);
	if (s < 60) return t("time.now");
	if (s < 3600) return t("time.min", { n: Math.round(s / 60) });
	if (s < 86400) return t("time.hour", { n: Math.round(s / 3600) });
	return t("time.day", { n: Math.round(s / 86400) });
}

/** Hora (hoje) ou data e hora (outro dia) de um registro. */
function when(ts: number): string {
	const d = new Date(ts);
	return d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString() : d.toLocaleString();
}

/** A cota da API do GitHub: "4999/5000 requisições restantes, renova 15:30:00". */
function budgetText(left: number, limit: number, reset: number): string {
	return t("h.budgetValue", { left, limit, time: new Date(reset).toLocaleTimeString() });
}

const TRIGGER_KEY: Record<string, Key> = {
	manual: "c.trig.manual",
	startup: "c.trig.startup",
	change: "c.trig.change",
	interval: "c.trig.interval",
	resume: "c.trig.resume",
	background: "c.trig.background",
	open: "c.trig.open",
	close: "c.trig.close",
	retry: "c.trig.retry",
};
function triggerLabel(trigger: string): string {
	return Object.prototype.hasOwnProperty.call(TRIGGER_KEY, trigger) ? t(TRIGGER_KEY[trigger]) : trigger;
}

/**
 * O conteúdo da Central (estado, botões, histórico, dispositivos), desenhado dentro de um elemento
 * qualquer. Antes vivia dentro do HealthView (a aba lateral); separado, a mesma Central aparece na
 * janela (HealthModal, o padrão desde 2026-12-25) ou no painel lateral, sem duplicar código.
 */
export class HealthBody {
	private plugin: VaultSyncPlugin;
	readonly app: App;
	readonly contentEl: HTMLElement;
	private remoteInfo: { ahead: boolean | null; budget: string; /** null = a lista não pôde ser lida. */ devices: SeenDevice[] | null; deviceOrder: string[]; deviceList: DeviceList; error?: string } | null = null;
	/** "Mostrar escondidos" da lista de dispositivos; vale enquanto o painel estiver aberto. */
	private hiddenDevicesOpen = false;
	private loadingRemote = false;
	/** Altura (px) que o esqueleto da lista de dispositivos ocupou; a mensagem de erro fica nesse mesmo espaço. */
	private devicesHeight = 0;
	private remoteAgain = false;
	private pendingOpen = false;
	/** Filtro do histórico (Central, etapa 6); vale enquanto o painel estiver aberto. */
	private historyFilter: HistoryFilter = "all";

	constructor(app: App, plugin: VaultSyncPlugin, contentEl: HTMLElement) {
		this.app = app;
		this.plugin = plugin;
		this.contentEl = contentEl;
	}
	open() {
		// A busca começa antes do desenho: o primeiro quadro já mostra "verificando" e o espaço da lista (D6).
		void this.loadRemote();
		this.render();
		void this.plugin.checkOtherSync().then(() => this.render());
	}

	/** Re-render local info immediately; optionally re-query GitHub. */
	refresh(withRemote = false) {
		if (withRemote) void this.loadRemote();
		this.render();
	}

	private async loadRemote() {
		const p = this.plugin;
		if (!p.isConfigured()) return;
		// A refresh asked for mid-load (e.g. right after a sync) runs once more when this one ends,
		// so the panel never keeps a result fetched before that sync.
		if (this.loadingRemote) return void (this.remoteAgain = true);
		this.loadingRemote = true;
		this.remoteAgain = false;
		try {
			const [head, rl, commits] = await Promise.all([
				p.gh.getRef(p.settings.branch),
				p.gh.rateLimit().catch(() => null),
				p.gh.listCommits(p.settings.branch, undefined, 50).catch(() => null),
			]);
			// Lista de dispositivos: o que os commits mostram + as escolhas guardadas no repositório.
			const deviceList = head ? await readDeviceList(p.gh, p.devicesPath(), head) : DEFAULT_DEVICE_LIST;
			this.remoteInfo = {
				ahead: head ? head !== p.state.head : null,
				budget: rl ? budgetText(rl.remaining, rl.limit, rl.reset * 1000) : t("h.unknown"),
				devices: commits && seenFromCommits(commits),
				deviceOrder: nameOrder(commits ?? []),
				deviceList,
			};
		} catch (e) {
			this.remoteInfo = { ahead: null, budget: t("h.unknown"), devices: null, deviceOrder: [], deviceList: DEFAULT_DEVICE_LIST, error: localizeError(e, p.hostLabel()) };
		} finally {
			this.loadingRemote = false;
			this.render();
			if (this.remoteAgain) {
				this.remoteAgain = false;
				void this.loadRemote();
			}
		}
	}

	/** Conflict copies with resolve / compare / open / delete. */
	private renderConflicts() {
		const p = this.plugin;
		const copies = p.conflictCopies();
		if (copies.length) {
			const s = this.section(t("health.conflicts", { n: copies.length }), "git-merge");
			s.createDiv({ cls: "vsg-muted", text: t("health.conflictsHint") });
			for (const { copy, original } of copies) {
				const row = s.createDiv({ cls: "vsg-h-row" });
				row.createDiv({ text: copy.path, cls: "vsg-h-path" });
				const b = row.createDiv({ cls: "vsg-h-row-actions" });
				if (original) {
					this.button(b, t("h.resolve"), async () => {
						if (p.isSyncing()) return void new Notice(t("notice.busy"));
						if (await p.resolveConflictCopy(original, copy)) this.refresh();
					}, true);
					this.button(b, t("health.compare"), () => p.compareFiles(original, copy));
				}
				this.button(b, t("health.open"), () => void this.app.workspace.getLeaf(true).openFile(copy));
				this.button(b, t("health.deleteCopy"), async () => {
					if (!(await confirmPlan(this.app, t("health.deleteCopy"), t("h.deleteCopyBody"), [{ title: t("h.conflictCopy"), items: [copy.path] }], t("health.deleteCopy"), true))) return;
					await p.trashFile(copy);
					this.refresh();
				});
			}
		}

	}

	/**
	 * A seção de dispositivos em qualquer momento (D6): esqueleto enquanto o GitHub não responde, a lista quando
	 * chega, ou uma frase no mesmo espaço quando não deu para ler. Assim o que vem embaixo não muda de lugar.
	 */
	private renderDevicesArea() {
		const info = this.remoteInfo;
		if (!info) {
			if (this.loadingRemote) this.renderDevicesLoading();
			return;
		}
		if (info.devices?.length) return this.renderDevices(info.devices, info.deviceList, info.deviceOrder);
		const s = this.section(t("health.devices"), "monitor-smartphone");
		s.addClass("vsg-h-devices");
		this.reserve(s, this.devicesHeight || reserveFor(this.plugin.devicesReserve(), this.contentEl.offsetWidth).height);
		s.createDiv({ cls: "vsg-muted", text: info.devices ? t("dev.none") : t("dev.notLoaded") });
	}

	private reserve(el: HTMLElement, height: number) {
		if (height) el.setCssProps({ "--vsg-h-reserve": `${height}px` });
	}

	/** Esqueleto parado, com a forma das linhas de verdade e a altura da última lista neste aparelho. */
	private renderDevicesLoading() {
		const s = this.section(t("health.devices"), "monitor-smartphone");
		s.addClass("vsg-h-devices");
		s.setAttr("aria-busy", "true");
		const { rows, height } = reserveFor(this.plugin.devicesReserve(), this.contentEl.offsetWidth);
		this.reserve(s, height);
		const box = s.createDiv({ attr: { "aria-hidden": "true" } });
		for (let i = 0; i < rows; i++) {
			const row = box.createDiv({ cls: "vsg-h-row vsg-h-skel" });
			row.createSpan({ cls: "vsg-h-skel-icon" });
			const info = row.createDiv({ cls: "vsg-h-device-info" });
			// Espaço que não quebra: a barra tem a altura de uma linha de texto de verdade, em qualquer fonte.
			info.createDiv().createSpan({ cls: "vsg-h-skel-bar", text: "\u00a0" });
			info.createDiv({ cls: "vsg-muted vsg-h-device-meta" }).createSpan({ cls: "vsg-h-skel-bar is-short", text: "\u00a0" });
		}
		box.createDiv({ cls: "vsg-h-row vsg-h-skel-foot" }).createSpan({ cls: "vsg-h-skel-bar", text: "\u00a0" });
	}

	/**
	 * Mede a seção com a Central inteira já desenhada. No meio do desenho a barra de rolagem ainda não existe, a
	 * largura é outra e os textos quebram em outro ponto. Pelo mesmo motivo a largura guardada é a do painel, que
	 * não muda com a barra. Com os escondidos abertos a lista está maior que o normal e não serve de medida.
	 */
	private measureDevices() {
		const s = this.contentEl.querySelector<HTMLElement>(".vsg-h-devices");
		if (!s?.offsetHeight) return;
		if (!this.remoteInfo) this.devicesHeight = s.offsetHeight;
		const rows = s.querySelectorAll(":scope > .vsg-h-device").length;
		if (!rows || this.hiddenDevicesOpen) return;
		const value = parseReserve(formatReserve({ rows, height: s.offsetHeight, width: this.contentEl.offsetWidth }));
		if (value) this.plugin.setDevicesReserve(value);
	}

	/**
	 * Dispositivos: ativos primeiro; os escondidos (na mão ou sem sync há mais de N dias) ficam numa caixa
	 * fechada, com a contagem sempre visível, para ninguém esconder um aparelho sem que isso apareça.
	 * As escolhas vão para .vault-sync/devices.json e valem em todos os aparelhos (src/devices.ts).
	 */
	private renderDevices(seen: SeenDevice[], list: DeviceList, order: string[]) {
		const p = this.plugin;
		const mine = p.pluginVersion;
		const sum = summarizeDevices(seen, list, { now: Date.now(), thisDevice: p.deviceName(), myVersion: mine, order });
		const s = this.section(t("health.devices"), "monitor-smartphone");
		s.addClass("vsg-h-devices");
		this.renderVersions(s, versionRows(sum.mismatch, sum.active.find((r) => r.thisDevice)?.name ?? p.deviceName(), mine));
		this.renderWrongJoins(s, sum);
		for (const row of sum.active) this.deviceRow(s, row, list, sum, order);

		if (sum.hidden.length) {
			const box = s.createEl("details", { cls: "vsg-h-pending" });
			if (this.hiddenDevicesOpen) box.open = true;
			box.addEventListener("toggle", () => (this.hiddenDevicesOpen = box.open));
			box.createEl("summary", { text: t("dev.hiddenN", { n: sum.hidden.length }) });
			for (const row of sum.hidden) this.deviceRow(box, row, list, sum, order);
		}

		// Quantos dias sem sync escondem um aparelho (mesma escolha em todos os aparelhos).
		const days = s.createDiv({ cls: "vsg-h-row" });
		days.createDiv({ cls: "vsg-muted", text: t("dev.staleLabel") });
		const select = days.createEl("select", { cls: "dropdown", attr: { "aria-label": t("dev.staleLabel") } });
		const choices: number[] = [...STALE_CHOICES];
		if (!choices.includes(list.staleDays)) choices.push(list.staleDays);
		for (const d of choices.sort((a, b) => a - b)) select.createEl("option", { text: t("dev.days", { n: d }), value: String(d) });
		select.value = String(list.staleDays);
		select.addEventListener("change", () => void p.updateDevices((l) => setStaleDays(l, Number(select.value))));
	}

	/**
	 * Aviso de versões diferentes, num cartão com as cores do Obsidian: título com ícone, uma frase do que fazer e
	 * um aparelho por linha (nome à esquerda; versão em texto à direita; "mais antiga"/"mais nova" em palavras,
	 * embaixo do nome). Este aparelho vem primeiro como referência; depois do mais antigo para o mais novo.
	 */
	private renderVersions(parent: HTMLElement, rows: VersionRow[]) {
		if (!rows.length) return;
		const card = parent.createDiv({ cls: "vsg-h-versions", attr: { role: "status" } });
		const head = card.createDiv({ cls: "vsg-h-versions-head" });
		setIcon(head.createSpan({ cls: "vsg-h-versions-icon", attr: { "aria-hidden": "true" } }), "alert-triangle");
		head.createDiv({ cls: "vsg-h-versions-title", text: t("h.versionsTitle") });
		card.createDiv({ cls: "vsg-muted vsg-h-versions-hint", text: t("h.versionsHint") });
		const ul = card.createEl("ul", { cls: "vsg-h-versions-list" });
		for (const r of rows) {
			const li = ul.createEl("li", { cls: `vsg-h-version-row is-${r.state}` });
			const info = li.createDiv({ cls: "vsg-h-device-info" });
			info.createDiv({ cls: "vsg-h-device-name", text: r.name });
			const state = r.state === "this" ? t("dev.thisDevice") : r.state === "older" ? t("h.versionOlder") : r.state === "newer" ? t("h.versionNewer") : "";
			if (state) info.createDiv({ cls: "vsg-muted vsg-h-device-meta", text: state });
			li.createSpan({ cls: "vsg-h-version-num", text: r.version });
		}
	}

	/**
	 * Junção gravada entre dois aparelhos em uso (083): a lista já os mostra separados, e o cartão diz por quê e
	 * oferece Separar. Nada é apagado do arquivo sem esse toque.
	 */
	private renderWrongJoins(parent: HTMLElement, sum: DeviceSummary) {
		if (!sum.ignored.length) return;
		const p = this.plugin;
		const card = parent.createDiv({ cls: "vsg-h-versions vsg-h-wrongjoin", attr: { role: "status" } });
		const head = card.createDiv({ cls: "vsg-h-versions-head" });
		setIcon(head.createSpan({ cls: "vsg-h-versions-icon", attr: { "aria-hidden": "true" } }), "alert-triangle");
		head.createDiv({ cls: "vsg-h-versions-title", text: t("dev.wrongJoinTitle") });
		card.createDiv({ cls: "vsg-muted vsg-h-versions-hint", text: t("dev.wrongJoinHint") });
		const ul = card.createEl("ul", { cls: "vsg-h-versions-list" });
		for (const j of sum.ignored) {
			const li = ul.createEl("li", { cls: "vsg-h-version-row" });
			li.createDiv({ cls: "vsg-h-device-info", text: `${j.name} → ${j.target}` });
			this.button(li, t("dev.unmerge", { name: j.name }), () => p.updateDevices((l) => unmergeDevice(l, j.name)));
		}
	}

	/** Juntar vale em todos os aparelhos e já foi tocado sem querer (083): pergunta antes, e avisa se parecem dois. */
	private async joinDevice(row: DeviceRow, target: string, sum: DeviceSummary, order: string[]) {
		const other = [...sum.active, ...sum.hidden].find((r) => r.name === target);
		const wrong = joinLooksWrong(order, [row.name, ...row.aka], [target, ...(other?.aka ?? [])]);
		const names = { from: row.name, to: target };
		const body = wrong ? `${t("dev.joinBoth", names)} ${t("dev.joinBody", names)}` : t("dev.joinBody", names);
		if (!(await confirmPlan(this.app, t("dev.joinTitle", names), body, [], wrong ? t("dev.joinAnyway") : t("dev.join"), wrong))) return;
		const ignored = sum.ignored.map((j) => j.name);
		await this.plugin.updateDevices((l) => mergeDevice(l, row.name, target, { ignored, confirmed: wrong }));
	}

	private deviceRow(parent: HTMLElement, row: DeviceRow, list: DeviceList, sum: DeviceSummary, order: string[]) {
		const p = this.plugin;
		const names = [...sum.active, ...sum.hidden].map((r) => r.name);
		const ignored = sum.ignored.map((j) => j.name);
		const el = parent.createDiv({ cls: "vsg-h-row vsg-h-device" });
		// Lista do Material 3: linha 1 só o nome (até 2 linhas), linha 2 versão + último sync; o ⋮ fica fixo
		// à direita, centralizado, qualquer que seja o tamanho do nome (ver .vsg-h-row.vsg-h-device no CSS).
		const lines = deviceLines(row, list.staleDays, t, ago(row.ts));
		// Só enfeite para quem vê a tela: o nome ao lado já diz o que é, então o leitor de tela pula o ícone.
		setIcon(el.createSpan({ cls: "vsg-h-device-icon", attr: { "aria-hidden": "true" } }), deviceIcon(row.name));
		const info = el.createDiv({ cls: "vsg-h-device-info" });
		info.createDiv({ cls: "vsg-h-device-name", text: lines.name });
		info.createDiv({ cls: "vsg-muted vsg-h-device-meta", text: lines.meta });
		// Revisão visual: Esconder, Juntar com… e Separar ficam num menu "⋯" discreto (as mesmas ações de
		// antes, ver deviceMenu). Sem ação possível, não há botão.
		const items = deviceMenu(row, names);
		if (!items.length) return;
		const label = t("dev.options", { name: row.name });
		const more = el.createEl("button", { cls: "clickable-icon vsg-h-more", attr: { "aria-label": label, "aria-haspopup": "menu" } });
		setIcon(more, "more-vertical");
		setTooltip(more, label);
		more.addEventListener("click", (evt) => {
			const menu = new Menu();
			for (const it of items) {
				menu.addItem((mi) => {
					if (it.kind === "hide") mi.setTitle(t("dev.hide")).setIcon("eye-off").onClick(() => void p.updateDevices((l) => hideDevice(l, row.name, ignored)));
					else if (it.kind === "show") mi.setTitle(t("dev.show")).setIcon("eye").onClick(() => void p.updateDevices((l) => showDevice(l, row.name, ignored)));
					else if (it.kind === "merge") mi.setTitle(t("dev.mergeWith", { name: it.target })).setIcon("merge").onClick(() => void this.joinDevice(row, it.target, sum, order));
					else mi.setTitle(t("dev.unmerge", { name: it.target })).setIcon("split").onClick(() => void p.updateDevices((l) => unmergeDevice(l, it.target, p.deviceName())));
				});
			}
			// Pelo teclado (Enter/Espaço) não há posição do mouse: abre logo abaixo do botão.
			if (evt.detail === 0) {
				const r = more.getBoundingClientRect();
				menu.showAtPosition({ x: r.left, y: r.bottom });
			} else menu.showAtMouseEvent(evt);
		});
	}

	/** Edited files, collapsed by default: compare each with the repository or take the repository's version. */
	private renderPendingFiles(parent: HTMLElement) {
		const p = this.plugin;
		const paths = [...p.pendingLocalPaths()].sort((a, b) => a.localeCompare(b));
		const box = parent.createEl("details", { cls: "vsg-h-pending" });
		if (this.pendingOpen) box.open = true;
		box.addEventListener("toggle", () => (this.pendingOpen = box.open));
		box.createEl("summary", { text: t("h.pendingFiles") });
		const max = 50;
		for (const path of paths.slice(0, max)) {
			const row = box.createDiv({ cls: "vsg-h-row" });
			row.createDiv({ text: path, cls: "vsg-h-path" });
			const b = row.createDiv({ cls: "vsg-h-row-actions" });
			const f = this.app.vault.getAbstractFileByPath(path);
			if (f instanceof TFile) this.button(b, t("health.compare"), () => p.compareWithGitHub(f));
			this.button(b, t("repo.use"), async () => {
				await p.useRepositoryVersion(path);
				this.refresh();
			});
		}
		if (paths.length > max) box.createDiv({ cls: "vsg-muted", text: t("u.andMore", { n: paths.length - max }) });
	}

	/** Botão só de ícone que busca de novo o estado no GitHub e redesenha o painel (não sincroniza). */
	private refreshButton(parent: HTMLElement) {
		const label = t("h.refresh");
		const b = parent.createEl("button", { cls: "clickable-icon vsg-h-refresh", attr: { "aria-label": t("h.refresh") } });
		setIcon(b, this.plugin.icon("refresh"));
		setTooltip(b, `${label}: ${t("h.refreshTip")}`);
		b.addEventListener("click", () => void this.refresh(true));
		return b;
	}

	private section(title: string, icon: string): HTMLElement {
		const s = this.contentEl.createDiv({ cls: "vsg-h-section" });
		const h = s.createDiv({ cls: "vsg-h-title" });
		setIcon(h.createSpan({ cls: "vsg-h-icon" }), icon);
		h.createSpan({ text: title });
		return s;
	}

	/** A button whose action can't run twice at once, and whose errors are shown instead of lost. */
	private button(parent: HTMLElement, label: string, fn: () => unknown, cta = false) {
		const b = parent.createEl("button", { text: label, cls: cta ? "mod-cta" : "" });
		let busy = false;
		b.onClickEvent(async () => {
			if (busy) return;
			busy = true;
			b.disabled = true;
			try {
				await fn();
			} catch (e) {
				new Notice(localizeError(e, this.plugin.hostLabel()), 8000);
			} finally {
				busy = false;
				b.disabled = false;
			}
		});
		return b;
	}

	/** Escreve o texto com o nome do botão citado em negrito (a primeira vez que aparece), para achar o botão. */
	private withButtonName(el: HTMLElement, text: string, button: string): HTMLElement {
		const i = button ? text.indexOf(button) : -1;
		if (i < 0) {
			el.setText(text);
			return el;
		}
		el.appendText(text.slice(0, i));
		el.createEl("strong", { text: button });
		el.appendText(text.slice(i + button.length));
		return el;
	}

	private render() {
		const p = this.plugin;
		const el = this.contentEl;
		el.empty();
		el.addClass("vsg-health");

		// ---- Central, etapa 1: bloco "Agora" (o estado vem do modelo puro em central-model.ts) ----
		const input = p.centralInput();
		const state = nowState(input);
		const look = STATE_LOOK[state];
		const st = el.createDiv({ cls: "vsg-h-status" });
		const icon = st.createSpan({ cls: "vsg-h-big" });
		const text = st.createDiv();
		setIcon(icon, look.icon);
		st.addClass(`vsg-h-${look.cls}`);
		text.createDiv({ cls: "vsg-h-headline", text: t(look.headline) });
		if (p.isConfigured()) text.createDiv({
			cls: "vsg-muted",
			text: `${t("h.lastSync", { ago: ago(p.state.lastSync) })} · ${p.settings.owner || "?"}/${p.settings.repo || "?"} (${p.settings.branch}) · ${p.settings.mode === "sync" ? t("s.modeSync") : p.settings.mode === "push" ? t("s.modePush") : t("s.modePull")}${p.isEncrypted() ? ` · 🔒 ${t("health.encrypted")}` : ""}`,
		});
		const issue = p.configIssue();
		// Aviso curto, sem cara de link: a causa e "Clique em <botão>", com o nome do botão ao lado em
		// negrito; só o botão faz a ação (pedido do Lukas, 2026-12-24).
		if (issue) {
			const n = issueNotice(issue.code, `${p.settings.owner || "?"}/${p.settings.repo || "?"}`, t);
			this.withButtonName(text.createDiv({ cls: "vsg-h-accent" }), n.text, n.button);
		}
		// Pausado: diz até quando, no próprio cartão ("Pausado até 15:30", "até qui., 08:00" ou "até você retomar").
		if (p.isConfigured() && p.isPaused()) {
			const u = pauseUntilText(p.pausedUntil(), new Date(), (d) => d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }), (d) => d.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" }));
			text.createDiv({ cls: "vsg-h-paused", text: u.kind === "forever" ? t("pause.untilResumed") : u.kind === "today" ? t("pause.until", { time: u.time }) : t("pause.untilDay", { day: u.day, time: u.time }) });
		}
		// Revisão visual: atualizar fica no canto do cartão, só com ícone, longe de "Sincronizar agora".
		this.refreshButton(st);

		// ---- Central, etapa 2: "Sincronizar agora" sempre visível ----
		// Antes, com um problema de configuração, o botão era trocado pelo de correção (024 §5). Agora ele
		// fica, desativado e com o motivo, e o botão de correção aparece ao lado.
		const acts = el.createDiv({ cls: "vsg-h-actions vsg-h-main" });
		const sb = syncButton(input);
		const syncBtn = this.button(acts, t("health.syncNow"), () => p.sync("manual"), sb.enabled);
		if (!sb.enabled) {
			syncBtn.disabled = true;
			const why = sb.reason === "syncing" ? t("health.syncing") : (issue?.text ?? t("h.setupHint"));
			syncBtn.setAttr("aria-label", `${t("health.syncNow")}: ${why}`);
			syncBtn.setAttr("title", why);
		}
		if (sb.fix) {
			const action = sb.fix;
			// O mesmo rótulo que o aviso acima cita (fixButtonKey), para os dois nunca divergirem.
			const label = issue ? t(fixButtonKey(issue.code)) : t("health.wizard");
			this.button(acts, label, () => void p.fixConfigIssue(action), true);
		}
		if (p.isConfigured()) {
			if (p.isPaused()) this.button(acts, t("h.resume"), () => {
				p.resumeSync();
				this.refresh();
			});
			else {
				// Um botão só: ao tocar, abre o menu de pausa (30 min, 1 h, até amanhã, até retomar, personalizado).
				const pb = this.button(acts, t("h.pause"), () => undefined);
				pb.setAttr("aria-haspopup", "menu");
				pb.onclick = (evt) => openPauseMenu(p, evt, pb, () => this.refresh());
			}
		}
		this.button(acts, t("health.review"), () => p.openReview());
		if (!p.isConfigured()) {
			// Nothing to show until a host and repository are set up. A linha do assistente só aparece sem
			// um aviso no cartão: com ele, repetiria a mesma ideia (pedido do Lukas, 2026-12-24).
			if (!issue) el.createDiv({ cls: "vsg-muted", text: t("h.setupHint") });
			// Conflict copies are local files: they can be resolved without a repository.
			this.renderConflicts();
			this.renderHistory();
			this.renderFooter();
			return;
		}

		if (p.lastError) {
			const cause = p.lastErrorCause ?? p.lastError;
			const f = friendlyError(cause, p.hostLabel());
			const s = this.section(f.title, "alert-octagon");
			s.addClass("vsg-h-error");
			this.withButtonName(s.createDiv(), f.hint, f.action === "settings" ? t("health.openSettings") : "");
			// Central, etapa 1 (ataque): o detalhe passa pela limpeza do log antes de aparecer na tela.
			const detail = safeDetail(localizeError(cause, p.hostLabel()), p.secretsForDisplay());
			s.createDiv({ cls: "vsg-muted", text: detail === f.hint ? ago(p.lastErrorAt) : `${ago(p.lastErrorAt)} · ${detail}` });
			// Central, etapa 9: "o que significa" e "o que fazer".
			this.renderHelp(s, errorCodeOf(cause));
			if (f.action === "settings") this.button(s, t("health.openSettings"), () => p.openSettings(), true);
			// 062 (escondido a pedido do Lukas, não apagado): o botão "Tentar de novo" do cartão. Ele chamava
			// o mesmo sync("manual") do "Sincronizar agora" e, tocado logo depois de uma queda de rede,
			// falhava de novo. No lugar dele, a linha abaixo diz quando o plugin tenta sozinho.
			// Para reativar: tire o "// " da linha abaixo (e, se quiser, apague a chamada a renderRetry).
			// if (f.action === "retry") this.button(s, t("health.tryAgain"), () => p.sync("manual"), true);
			if (f.action === "retry") this.renderRetry(s);
			if (f.action === "encryption") this.button(s, t("health.enterPassphrase"), () => p.openEncryption(() => void p.sync("manual")), true);
		}

		this.renderNext();
		this.renderLast();

		// ---- other sync tools ----
		if (p.otherSync.length) {
			const s = this.section(t("os.title"), "alert-triangle");
			s.addClass("vsg-h-error");
			s.createDiv({ text: t("os.found", { list: p.otherSync.map((x) => (x === ".git" ? t("os.gitFolder") : x)).join(", ") }) });
			s.createDiv({ cls: "vsg-muted", text: t("os.hint") });
		}

		// ---- pending ----
		const pend = this.section(t("health.pending"), "clock");
		const edited = p.pendingLocalCount();
		pend.createDiv({ text: edited ? t("health.editedN", { n: edited }) : t("health.noEdits") });
		if (edited) this.renderPendingFiles(pend);
		if (this.remoteInfo?.ahead || p.remoteAhead) pend.createDiv({ text: t("health.remoteAhead"), cls: "vsg-h-accent" });
		else if (this.remoteInfo?.ahead === false) pend.createDiv({ text: t("health.remoteSame"), cls: "vsg-muted" });
		else if (this.loadingRemote) pend.createDiv({ text: t("health.checking"), cls: "vsg-muted" });
		// Sem resposta: a linha fica, para nada embaixo subir (D6). O motivo está no bloco do GitHub.
		else if (this.remoteInfo?.error) pend.createDiv({ text: t("h.remoteUnknown"), cls: "vsg-muted" });
		const ds = p.deviceScope();
		if (ds.include.length || ds.exclude.length || ds.maxDownloadMB) {
			const bits = [ds.include.length && t("h.only", { list: ds.include.join(", ") }), ds.exclude.length && t("h.excluding", { list: ds.exclude.join(", ") }), ds.maxDownloadMB && t("h.noDownloadsOver", { mb: ds.maxDownloadMB })].filter(Boolean);
			pend.createDiv({ cls: "vsg-muted", text: t("h.deviceScope", { what: bits.join("; ") }) });
		}
		// A pausa, a economia de bateria e o próximo sync passaram para o bloco "Próximo sync" (Central, etapa 4).

		// ---- shared folders ----
		const shared = p.sharedHostsCached();
		if (shared.length) {
			const s = this.section(t("health.shared"), "folder-sync");
			const noBackup = new Set(p.sharedWithoutBackup().map((f) => f.id));
			for (const h of shared) {
				const row = s.createDiv({ cls: "vsg-h-row" });
				const name = row.createDiv({ text: `${h.def.folder} → ${h.def.owner}/${h.def.repo} `, cls: "vsg-h-path" });
				// Selo "sem criptografia" (021 §1): visível também no painel, não só nas configurações.
				name.createSpan({ cls: "vsg-badge vsg-badge-warn", text: t("sh.badgeOpen"), attr: { title: t("sh.badgeOpenTip"), "aria-label": t("sh.badgeOpenTip") } });
				const status = !h.activeOnThisDevice() ? t("h.notOnDevice") : !p.dest.sharingEnabled() ? t("h.sharingOff") : !p.dest.sharedConfirmed(h.def) ? `⚠ ${t("h.sharedUnconfirmed")}` : h.lastError ? `⚠ ${h.lastError}` : t("health.lastSynced", { ago: ago(h.lastSync || h.state.lastSync) });
				row.createDiv({ cls: h.lastError ? "vsg-h-accent" : "vsg-muted", text: status });
				// EXT-02: desligada ou não confirmada aqui, a pasta não vai para repositório nenhum.
				if (noBackup.has(h.def.id)) row.createDiv({ cls: "vsg-h-accent", text: `⚠ ${t("h.sharedNoBackup")}` });
			}
		}

		this.renderConflicts();

		// ---- on demand ----
		const onDemand = p.remoteOnlyFiles();
		if (onDemand.length) {
			const s = this.section(t("h.onDemand", { n: onDemand.length }), "cloud-download");
			const mb = onDemand.reduce((n, f) => n + f.size, 0) / 1048576;
			s.createDiv({ cls: "vsg-muted", text: t("h.onDemandHint", { mb: mb.toFixed(1) }) });
			const row = s.createDiv({ cls: "vsg-h-actions" });
			this.button(row, t("s.onDemandBrowse"), () => p.openRemoteOnly());
		}

		// ---- names other devices can't store ----
		const badNames = p.unportableNames();
		if (badNames.length) {
			const s = this.section(t("h.badNames", { n: badNames.length }), "file-warning");
			s.createDiv({ cls: "vsg-muted", text: t("h.badNamesHint") });
			const ul = s.createEl("ul", { cls: "vsg-list" });
			for (const x of badNames.slice(0, 30)) ul.createEl("li", { text: x });
		}

		this.renderSkipped();

		// ---- devices ----
		this.renderDevicesArea();

		// ---- GitHub ----
		const gh = this.section(p.hostLabel(), "server");
		if (!this.remoteInfo && this.loadingRemote) {
			// Um texto do tamanho do verdadeiro, pintado como barra: numa Central estreita a cota quebra em duas
			// linhas, e com só "…" as Ferramentas desciam uma linha quando ela chegava (D6).
			gh.createDiv({ cls: "vsg-muted", attr: { "aria-hidden": "true" } }).createSpan({ cls: "vsg-h-skel-text", text: t("h.budget", { budget: budgetText(5000, 5000, Date.now()) }) });
		} else gh.createDiv({ cls: "vsg-muted", text: t("h.budget", { budget: this.remoteInfo?.budget ?? "…" }) });
		const expires = p.tokenExpiryDays();
		if (expires !== null && expires <= 14) {
			const button = t("h.newToken");
			this.withButtonName(gh.createDiv({ cls: "vsg-h-accent" }), expires <= 0 ? t("c.tokenExpiresToday", { button }) : t("c.tokenExpires", { days: expires, button }), button);
			this.button(gh, t("h.newToken"), () => p.openTokenPage(), true);
		}
		if (this.remoteInfo?.error) gh.createDiv({ cls: "vsg-muted", text: t("h.checkFailed", { host: p.hostLabel(), error: this.remoteInfo.error }) });

		// ---- tools ----
		const tools = this.section(t("health.tools"), "wrench");
		const tl = tools.createDiv({ cls: "vsg-h-actions" });
		this.button(tl, t("health.timeline"), () => p.openTimeline());
		this.button(tl, t("hist.title"), () => p.openHistory());
		this.button(tl, t("health.snapshot"), () => p.snapshot(true));
		// Os dois "Igualar" viraram um só botão, que mostra o que difere e pergunta o lado que vence (beta.12).
		// Os comandos antigos continuam na paleta de comandos para quem já sabe o lado.
		// this.button(tl, t("health.reset"), () => p.resetToGitHub());
		// this.button(tl, t("cmd.overwrite"), () => p.overwriteRemote());
		this.button(tl, t("dv.title"), () => p.resolveDivergence());
		this.button(tl, t("health.freeSpace"), () => p.freeUpSpace());
		this.button(tl, t("link.addDevice"), () => p.openSetupLink());
		this.button(tl, t("health.wizard"), () => p.openWizard());
		this.button(tl, p.batterySaver() ? t("h.batterySaverOff") : t("h.batterySaverTurnOn"), () => {
			p.setBatterySaver(!p.batterySaver());
			this.refresh();
		});
		this.button(tl, t("health.settings"), () => p.openSettings());

		this.renderHistory();
		this.renderFooter();
		this.measureDevices();
	}

	/** Central, etapa 9: as duas frases fixas do catálogo para o código do erro. */
	private renderHelp(parent: HTMLElement, code: string | null | undefined) {
		const h = helpFor(helpKind(code));
		parent.createDiv({ cls: "vsg-h-help", text: t("c.means", { text: t(h.means) }) });
		parent.createDiv({ cls: "vsg-h-help", text: t("c.todo", { text: t(h.todo) }) });
	}

	/** 062: no cartão de erro, quando o plugin tenta de novo sozinho, ou por que não tenta. */
	private renderRetry(parent: HTMLElement) {
		const plan = this.plugin.retryPlan;
		let text: string;
		if (plan.kind === "scheduled") text = t("h.retry.at", { time: new Date(plan.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) });
		else if (plan.kind === "paused") text = t("h.retry.paused");
		else if (plan.kind === "batterySaver") text = t("h.retry.battery");
		else text = t("h.retry.manual");
		parent.createDiv({ cls: "vsg-h-retry", text, attr: { "aria-live": "polite" } });
	}

	/** Central, etapa 4: quando será o próximo sync e por quê. */
	private renderNext() {
		const p = this.plugin;
		const n = p.nextSyncInfo();
		const time = (at: number) => new Date(at).toLocaleTimeString();
		let line: string;
		switch (n.kind) {
			case "blocked":
				line = t("c.next.blocked");
				break;
			case "paused":
				line = n.until === Infinity ? t("c.next.pausedForever") : t("c.next.paused", { time: time(n.until) });
				break;
			case "batterySaver":
				line = t("c.next.battery");
				break;
			case "afterEdit":
				line = t("c.next.afterEdit", { time: time(n.at) });
				break;
			case "interval":
				line = t("c.next.interval", { time: time(n.at), n: p.settings.intervalMin });
				break;
			case "retry":
				line = t("c.next.retry", { time: time(n.at) });
				break;
			case "onEdit":
				line = t("c.next.onEdit", { n: n.seconds });
				break;
			case "onStartOrResume":
				line = t("c.next.onStart");
				break;
			default:
				line = t("c.next.manual");
		}
		const s = this.section(t("c.nextTitle"), "clock");
		s.createDiv({ cls: n.kind === "paused" || n.kind === "blocked" ? "vsg-h-accent" : "vsg-muted", text: line });
	}

	/** Central, etapa 7: o último sync, com o gatilho e as contagens. */
	private renderLast() {
		const p = this.plugin;
		const v = lastRunView(p.runs.runs);
		const s = this.section(t("c.lastTitle"), "history");
		if (v.kind === "none") return void s.createDiv({ cls: "vsg-muted", text: t("c.last.none") });
		s.createDiv({ cls: "vsg-muted", text: t("c.last.when", { time: when(v.at), trigger: triggerLabel(v.trigger) }) });
		if (v.kind === "skipped") return void s.createDiv({ cls: "vsg-h-accent", text: t("c.last.skipped", { cause: this.causeText(v.cause) }) });
		const head: Record<typeof v.kind, Key> = { error: "c.last.error", upToDate: "c.last.upToDate", done: "c.last.done", fileErrors: "c.last.fileErrors", cancelled: "c.last.cancelled" };
		s.createDiv({ cls: v.kind === "error" || v.kind === "fileErrors" ? "vsg-h-accent" : "", text: t(head[v.kind]) });
		if (v.kind !== "upToDate" && v.kind !== "cancelled") s.createDiv({ cls: "vsg-muted", text: t("c.last.counts", { up: v.up, down: v.down, deleted: v.deleted, conflicts: v.conflicts }) });
		if (v.kind === "error") {
			if (v.error) s.createDiv({ cls: "vsg-muted", text: safeDetail(v.error, p.secretsForDisplay()) });
			this.renderHelp(s, v.errorCode);
		}
	}

	private causeText(code: string): string {
		const p = this.plugin;
		return t(causeKey(code), { repo: `${p.settings.owner}/${p.settings.repo}` });
	}

	/** Central, etapa 10: arquivos pulados no último sync, com o motivo e "tentar de novo" quando adianta. */
	private renderSkipped() {
		const p = this.plugin;
		const notes: SkipNote[] = p.lastReport?.skipNotes ?? [];
		if (!notes.length) return;
		const byKey = new Map(notes.map((n) => [`${n.code}\u0000${n.path}`, n]));
		const exists = (path: string) => !!this.app.vault.getAbstractFileByPath(path);
		const items = skippedItems(notes, exists, p.syncedPathTest());
		if (!items.length) return;
		const s = this.section(t("health.skipped", { n: items.length }), "eye-off");
		for (const it of items.slice(0, 50)) {
			const note = byKey.get(`${it.code}\u0000${it.path}`);
			const row = s.createDiv({ cls: "vsg-h-row" });
			row.createDiv({ cls: "vsg-h-path", text: `${it.path} (${t(`skip.${it.code}` as Key, note?.params ?? {})})` });
			if (it.retry) {
				const b = row.createDiv({ cls: "vsg-h-row-actions" });
				this.button(b, t("c.retry"), () => p.retrySkipped(it.path));
			}
		}
		if (items.length > 50) s.createDiv({ cls: "vsg-muted", text: t("u.andMore", { n: items.length - 50 }) });
	}

	/** Central, etapa 6: histórico das últimas execuções com filtros. */
	private renderHistory() {
		const p = this.plugin;
		const all = p.runs.runs;
		const s = this.section(t("c.historyTitle", { n: all.length }), "list");
		if (!all.length) return void s.createDiv({ cls: "vsg-muted", text: t("c.history.empty") });
		// Botão segmentado (Material 3): os 4 filtros numa linha só, o escolhido marcado.
		const bar = s.createDiv({ cls: "vsg-h-filters", attr: { role: "group", "aria-label": t("c.historyTitle", { n: all.length }) } });
		const filters: [HistoryFilter, Key][] = [["all", "c.f.all"], ["errors", "c.f.errors"], ["skipped", "c.f.skipped"], ["conflicts", "c.f.conflicts"]];
		for (const [f, key] of filters) {
			const b = bar.createEl("button", { text: t(key), cls: f === this.historyFilter ? "mod-cta" : "" });
			b.setAttr("aria-pressed", String(f === this.historyFilter));
			b.onClickEvent(() => {
				this.historyFilter = f;
				this.render();
			});
		}
		const shown = filterRuns(all, this.historyFilter);
		if (!shown.length) return void s.createDiv({ cls: "vsg-muted", text: t("c.history.emptyFilter") });
		for (const r of shown) this.renderRun(s, r);
	}

	private renderRun(parent: HTMLElement, r: SyncRun) {
		const p = this.plugin;
		const row = parent.createDiv({ cls: "vsg-h-run" });
		const v = lastRunView([r]);
		const result =
			v.kind === "skipped"
				? t("c.last.skipped", { cause: this.causeText(v.cause) })
				: v.kind === "none"
					? ""
					: t(({ error: "c.last.error", upToDate: "c.last.upToDate", done: "c.last.done", fileErrors: "c.last.fileErrors", cancelled: "c.last.cancelled" } as const)[v.kind]);
		row.createDiv({ text: `${when(r.end)} · ${triggerLabel(r.trigger)} · ${result}` });
		if (r.result === "ok" || r.result === "error") row.createDiv({ cls: "vsg-muted", text: t("c.last.counts", { up: r.up, down: r.down, deleted: r.deleted, conflicts: r.conflicts }) });
		if (r.error) row.createDiv({ cls: "vsg-muted", text: safeDetail(r.error, p.secretsForDisplay()) });
		if (r.skipped.length) row.createDiv({ cls: "vsg-muted", text: `${t("health.skipped", { n: r.skipped.length + r.skippedMore })}: ${r.skipped.slice(0, 5).map((x) => x.path).join(", ")}${r.skipped.length + r.skippedMore > 5 ? " …" : ""}` });
	}

	/** Central, etapas 8 e 11: rodapé de diagnóstico. */
	private renderFooter() {
		const p = this.plugin;
		const s = this.section(t("c.footer"), "stethoscope");
		const row = s.createDiv({ cls: "vsg-h-actions" });
		this.button(row, t("health.log"), () => p.openLog());
		this.button(row, t("cmd.diagnostics"), () => p.copyDiagnostics());
		if (p.isConfigured()) this.button(row, t("c.copyPlan"), () => p.copySyncPlan());
		this.button(row, t("c.clearAll"), async () => {
			if (await p.clearLogConfirmed()) this.refresh();
		});
	}
}

/** A Central como aba do painel lateral (a opção "Painel lateral" nas configurações). */
export class HealthView extends ItemView {
	readonly body: HealthBody;
	private plugin: VaultSyncPlugin;

	constructor(leaf: WorkspaceLeaf, plugin: VaultSyncPlugin) {
		super(leaf);
		this.plugin = plugin;
		this.body = new HealthBody(this.app, plugin, this.contentEl);
	}
	getViewType() {
		return HEALTH_VIEW;
	}
	getDisplayText() {
		return t("health.title");
	}
	getIcon() {
		// Beta.4: o mesmo branch do Git da faixa e do comando (antes, um batimento cardíaco).
		return this.plugin.icon("status");
	}
	async onOpen() {
		this.body.open();
	}
	/** Re-render local info immediately; optionally re-query GitHub. */
	refresh(withRemote = false) {
		this.body.refresh(withRemote);
	}
}

/**
 * A Central como janela por cima das notas, no celular e no PC (o padrão desde 2026-12-25, pedido do
 * Lukas): abre pelo botão, fecha com o X, Esc ou o voltar do celular, e não aparece sozinha quando o
 * Obsidian abre. Quando uma ação da Central abre uma nota, a janela fecha para a nota ficar visível.
 */
export class HealthModal extends Modal {
	readonly body: HealthBody;
	private onDone: () => void;

	constructor(app: App, plugin: VaultSyncPlugin, onDone: () => void) {
		super(app);
		this.onDone = onDone;
		this.body = new HealthBody(app, plugin, this.contentEl);
	}
	onOpen() {
		this.modalEl.addClass("vsg-health-modal");
		// No celular: folha presa embaixo, abaixo da barra de status, que fecha arrastando para baixo.
		asSheet(this);
		this.setTitle(t("health.title"));
		this.body.open();
		// "Abrir" uma cópia de conflito, o histórico de uma nota etc. abrem uma nota atrás da janela.
		const ref = this.app.workspace.on("file-open", () => this.close());
		this.closeRefs.push(() => this.app.workspace.offref(ref));
	}
	private closeRefs: (() => void)[] = [];
	onClose() {
		for (const off of this.closeRefs.splice(0)) off();
		this.contentEl.empty();
		this.onDone();
	}
	refresh(withRemote = false) {
		this.body.refresh(withRemote);
	}
}
