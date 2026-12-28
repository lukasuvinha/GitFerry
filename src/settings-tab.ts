import { checkAccess } from "./access-check.ts";
import { LIMITS } from "./devices.ts";
import { MOBILE_FILE_LIMIT_MB } from "./device-scope.ts";
import { App, Modal, Notice, Platform, PluginSettingTab, requireApiVersion, Setting, TextComponent } from "obsidian";
import type { SettingDefinitionItem } from "obsidian";
import type VaultSyncPlugin from "./main.ts";
import { openPauseMenu } from "./pause-ui.ts";
import { choiceFor, placeOf, sideChoice } from "./panel-ui.ts";
import type { ConflictStrategy, NoticeLevel } from "./types.ts";
import type { SyncMode } from "./plan.ts";
import { localizeError } from "./errors.ts";
import { HOSTS } from "./hosts.ts";
import { SharedFolderModal } from "./shared-ui.ts";
import { confirmPlan, destructive, RepoSuggestModal } from "./ui.ts";
import { t } from "./i18n.ts";
import { DeviceSignInModal } from "./ghapp-ui.ts";
import type { PluginSyncMode } from "./scope-config.ts";
import { normalizeSubdir } from "./codec.ts";
import { previewCommitMessage } from "./commit-template.ts";

/** Runs `fn` when the field is committed (blur or Enter) instead of on every keystroke. */
function onCommit(c: TextComponent, fn: (v: string) => Promise<void>): TextComponent {
	c.inputEl.addEventListener("change", () => void fn(c.getValue()));
	return c;
}

interface Item {
	name: string;
	/** A string, or a factory for a fragment: a DocumentFragment is emptied once it is rendered. */
	desc?: string | (() => DocumentFragment);
	render: (s: Setting) => unknown;
	cls?: string;
	searchable?: boolean;
}

interface Group {
	heading?: string;
	/** Shown folded (in display()); basics stay open so the first screen is short. */
	collapsed?: boolean;
	items: Item[];
}

/**
 * The settings are described once, as data. `display()` renders them on every Obsidian version, and
 * `getSettingDefinitions()` exposes the same items to Obsidian 1.13+ so they appear in settings search.
 */
export class VaultSyncSettingTab extends PluginSettingTab {
	private plugin: VaultSyncPlugin;

	constructor(app: App, plugin: VaultSyncPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	private openGroups = new Set<string>();

	/** Closing settings with a field still focused fires no change event: blur it first so it saves. */
	hide(): void {
		const active = this.containerEl.ownerDocument.activeElement;
		if (active instanceof HTMLElement && this.containerEl.contains(active)) active.blur();
		super.hide();
	}

	/** Obsidian 1.13+ renders the tab from getSettingDefinitions(): rebuild those. Older versions use display(). */
	private refresh() {
		if (requireApiVersion("1.13.0")) this.update();
		else this.display();
	}

	/** Redraws the tab when it is on screen (e.g. after data.json changed on disk); does nothing otherwise. */
	refreshIfOpen() {
		if (this.containerEl.isShown()) this.refresh();
	}

	/**
	 * Obsidian 1.13+ keeps the definitions from the last update() and reuses them (e.g. when a search
	 * result opens a page), so counts in descriptions go stale. Rebuild them while the tab is closed;
	 * an open tab is left alone so nothing jumps while someone types in it.
	 */
	/** Rebuilds the tab after a change made elsewhere (sign-in, the setup wizard), whether or not it is on screen. */
	redraw() {
		if (this.containerEl.isShown()) this.refresh();
		else this.refreshIfHidden();
	}

	refreshIfHidden() {
		if (this.containerEl.isShown()) return;
		if (requireApiVersion("1.13.0")) this.update();
	}

	private groups(): Group[] {
		const p = this.plugin;
		const s = p.settings;
		const save = () => p.saveSettings();
		const host = HOSTS.github;
		const ds = p.deviceScope();
		const lines = (v: string) => v.split("\n").map((x) => x.trim()).filter(Boolean);
		/** Number field saved when committed (blur/Enter), clamped, and the stored value written back. */
		const numberField = (get: () => number, set: (n: number) => void, opts: { min: number; max: number; fallback: number; integer?: boolean; after?: () => void }) => (st: Setting): unknown =>
			st.addText((c) => {
				c.inputEl.type = "number";
				c.inputEl.inputMode = "decimal";
				onCommit(c.setValue(String(get())), async (v) => {
					let n = v.trim() === "" ? opts.fallback : Number(v);
					if (!Number.isFinite(n)) n = opts.fallback;
					if (opts.integer) n = Math.round(n);
					set(Math.min(opts.max, Math.max(opts.min, n)));
					c.setValue(String(get()));
					await save();
					opts.after?.();
				});
			});
		/** O GitHub recusa arquivos acima de 100 MB (sem LFS, que o GitFerry não tem). */
		const maxSizeCap = () => 100;

		type ToggleKey = "syncOnStartup" | "syncOnChange" | "syncOnResume" | "syncOnBackground" | "syncConfigDir" | "reviewBeforeManualSync" | "ignoreLineEndingChanges" | "deleteGuardEnabled" | "dailySnapshot" | "syncHidden" | "useGitignore" | "syncOnOpen" | "explorerBadges" | "keepEmptyFolders" | "syncHiddenNested" | "respectFrontmatter" | "statusCountdown" | "statusBranch";
		const toggle = (key: ToggleKey, reschedule = false, redraw = false) => (st: Setting): unknown =>
			st.addToggle((c) =>
				c.setValue(s[key]).onChange(async (v) => {
					s[key] = v;
					await save();
					if (reschedule) p.rescheduleTriggers();
					if (key === "explorerBadges" || key === "respectFrontmatter") p.refreshBadges();
					if (key === "statusCountdown" || key === "statusBranch") p.updateStatusExtras();
					if (redraw) this.refresh();
				}),
			);
		const cfgToggle = (key: "appearance" | "snippets" | "hotkeys" | "core" | "pluginList" | "pluginSettings") => (st: Setting): unknown =>
			st.addToggle((c) =>
				c.setValue(s.configSync[key]).onChange(async (v) => {
					s.configSync = { ...s.configSync, [key]: v };
					await save();
				}),
			);
		const cfgItems: Item[] = s.syncConfigDir
			? [
					{ name: t("s.cfgAppearance"), desc: t("s.cfgAppearanceDesc"), cls: "vsg-indent", render: cfgToggle("appearance") },
					{ name: t("s.cfgSnippets"), cls: "vsg-indent", render: cfgToggle("snippets") },
					{ name: t("s.cfgHotkeys"), cls: "vsg-indent", render: cfgToggle("hotkeys") },
					{ name: t("s.cfgCore"), desc: t("s.cfgCoreDesc"), cls: "vsg-indent", render: cfgToggle("core") },
					{ name: t("s.cfgPluginList"), desc: t("s.cfgPluginListDesc"), cls: "vsg-indent", render: cfgToggle("pluginList") },
					{ name: t("s.cfgPluginSettings"), desc: t("s.cfgPluginSettingsDesc"), cls: "vsg-indent", render: cfgToggle("pluginSettings") },
					{
						name: t("s.cfgPerPlugin"),
						desc: t("s.cfgPerPluginDesc", { n: Object.keys(s.configSync.plugins).length }),
						cls: "vsg-indent",
						render: (st) => st.addButton((b) => b.setButtonText(t("s.cfgPerPluginBtn")).onClick(() => new PluginSyncModal(this.app, p, () => this.refresh()).open())),
					},
				]
			: [];

		const tokenDesc = () =>
			createFragment((f) => {
				f.appendText(t("s.tokenDesc") + " ");
				const first = host.tokenSteps(p.getApiBase(), this.app.vault.getName())[0];
				f.appendText(first.text + " ");
				if (first.link) f.createEl("a", { text: first.link.label, href: first.link.href });
			});

		// Login pelo GitHub App quando o App do GitFerry estiver registrado; senão (ou em vez disso), token.
		// Conta como logado só enquanto os tokens existem e pertencem a este App.
		const usingApp = p.signedInNow();
		const auth: Item[] = [];
		if (usingApp) {
			auth.push({
				name: t("app.signedIn"),
				desc: t("app.signedInDesc"),
				render: (st) =>
					st.addButton((b) =>
						b.setButtonText(t("app.signOut")).onClick(() => {
							p.signOutApp();
							this.refresh();
						}),
					),
			});
		} else if (p.githubApp()) {
			auth.push({
				name: t("app.signIn"),
				desc: t("app.signInDesc"),
				render: (st) => st.addButton((b) => b.setButtonText(t("app.signInBtn")).setCta().onClick(() => new DeviceSignInModal(this.app, p.signInFlow(), () => this.refresh()).open())),
			});
		}
		if (!usingApp) {
			auth.push({
				name: t("s.token"),
				desc: tokenDesc,
				render: (st) =>
					st.addText((c) => {
						c.inputEl.type = "password";
						onCommit(c.setPlaceholder(t("s.tokenPlaceholder")).setValue(p.getToken()), async (v) => {
							p.setToken(v.trim());
						});
					}),
			});
		}
		return [
			{
				items: [
					{
						name: t("s.wizard"),
						desc: t("s.wizardDesc"),
						render: (st) => st.addButton((b) => b.setButtonText(t("s.wizardBtn")).setCta().onClick(() => p.openWizard())),
					},
					// Beta.4: no celular a Central era difícil de achar; daqui ela abre com um toque.
					{
						name: t("s.statusPanel"),
						desc: t("s.statusPanelDesc"),
						render: (st) => st.addButton((b) => b.setButtonText(t("s.statusPanelBtn")).onClick(() => void p.openHealth())),
					},
				],
			},
			{
				heading: t("s.hConnection"),
				items: [
					// A2: destino que chegou de fora (data.json) ou nunca foi escolhido aqui: o sync espera confirmação.
					...(p.destinationPending()
						? [
								{
									name: t("dest.pendingName"),
									desc: t(p.destinationPending() === "changed" ? "m.destChanged" : "m.destUnconfirmed", { repo: `${s.owner}/${s.repo}` }),
									cls: "mod-warning",
									render: (st: Setting) => st.addButton((b) => b.setButtonText(t("dest.confirm")).setCta().onClick(async () => {
										if (await p.confirmDestination()) this.refresh();
									})),
								} as Item,
							]
						: []),
					...auth,
					{
						name: t("s.owner"),
						desc: t("s.ownerDesc"),
						render: (st) =>
							st.addText((c) =>
								onCommit(c.setPlaceholder(t("s.ownerPlaceholder")).setValue(s.owner), async (v) => {
									s.owner = v.trim();
									await save();
								}),
							),
					},
					{
						name: t("s.repo"),
						desc: t("s.repoDesc"),
						render: (st) =>
							st
								.addText((c) =>
									onCommit(c.setPlaceholder(t("s.repoPlaceholder")).setValue(s.repo), async (v) => {
										s.repo = v.trim();
										await save();
									}),
								)
								.addButton((b) =>
									// Pick from the repositories this account (or the signed-in app) can use.
									b.setButtonText(t("s.branchChoose")).onClick(async () => {
										if (!p.getToken()) return void new Notice(t("m.needToken"));
										b.setDisabled(true);
										try {
											const repos = await p.gh.listRepos();
											if (!repos.length) return void new Notice(p.usingGitHubApp() ? t("app.noRepos") : t("w.noMatch"));
											new RepoSuggestModal(this.app, repos, (r) =>
												void (async () => {
													if (!r.private && !(await confirmPlan(this.app, t("w.publicTitle"), t("w.publicBody", { repo: `${r.owner}/${r.name}` }), [], t("w.useAnyway"), true))) return;
													s.owner = r.owner;
													s.repo = r.name;
													s.branch = r.defaultBranch || "main";
													await save();
													this.refresh();
												})(),
											).open();
										} catch (e) {
											new Notice(t("w.listFailed", { error: localizeError(e) }), 10000);
										} finally {
											b.setDisabled(false);
										}
									}),
								),
					},
					{
						name: t("s.branch"),
						desc: t("s.branchDesc"),
						render: (st) =>
							st
								.addText((c) =>
									onCommit(c.setValue(s.branch), async (v) => {
										s.branch = v.trim() || "main";
										c.setValue(s.branch);
										await save();
									}),
								)
								.addButton((b) =>
									b.setButtonText(t("s.branchChoose")).onClick(() => {
										if (!p.isConfigured()) return void new Notice(t("m.needRepo"));
										new BranchModal(this.app, p, async (name) => {
											s.branch = name;
											await save();
											this.refresh();
										}).open();
									}),
								),
					},
					{
						name: t("s.repoSubdir"),
						desc: t("s.repoSubdirDesc"),
						render: (st) =>
							st.addText((c) => {
								c.setPlaceholder("Vaults/personal");
								onCommit(c.setValue(s.repoSubdir ?? ""), async (v) => {
									const next = normalizeSubdir(v);
									c.setValue(next);
									if (next === normalizeSubdir(s.repoSubdir)) return;
									if (p.isSyncing()) {
										c.setValue(s.repoSubdir ?? "");
										return void new Notice(t("notice.busy"));
									}
									// Once this vault has synced, moving it to another folder of the repository starts a fresh
									// comparison there: say what that does, and warn when that folder already holds files.
									if (p.isConfigured() && p.state.lastSync > 0) {
										const count = await p.repoFolderFileCount(next);
										const where = next || t("s.subdirRoot");
										const intro = [t("s.subdirChangeBody", { folder: where }), count === null ? t("s.subdirMaybeFiles") : count > 0 ? t("s.subdirHasFiles", { count }) : ""].filter(Boolean).join(" ");
										const ok = await confirmPlan(this.app, t("s.subdirChangeTitle"), intro, [], t("s.subdirChangeConfirm"), !!count);
										if (!ok) return void c.setValue(s.repoSubdir ?? "");
										if (p.isSyncing()) {
											c.setValue(s.repoSubdir ?? "");
											return void new Notice(t("notice.busy"));
										}
									}
									s.repoSubdir = next;
									await save();
								});
							}),
					},
					{
						name: t("s.check"),
						desc: t("s.checkDesc"),
						render: (st) =>
							st
								.addButton((b) =>
									b.setButtonText(t("s.test")).onClick(async () => {
										try {
											const user = await p.gh.getUser();
											if (!s.owner) {
												s.owner = user.login;
												await save();
												this.refresh();
											}
											// 018, proposta 3: além de ler, grava um blob vazio (não muda branch nem histórico).
											const r = await checkAccess(p.gh, !!s.repo);
											const name = `${s.owner}/${s.repo}`;
											if (r.repo === "none") new Notice(t("s.testNoRepo", { user: user.login }));
											else if (r.repo === "missing") new Notice(t("s.testNotFound", { user: user.login, repo: name }));
											else {
												const lines = [t(r.repo === "private" ? "s.testOkPrivate" : "s.testOkPublic", { repo: name })];
												if (r.write === "ok") lines.push(t("s.testWriteOk", { repo: name }));
												else if (r.write === "archived") lines.push(t("s.testArchived", { repo: name }));
												else if (r.write === "denied") lines.push(localizeError(r.error));
												else lines.push(t("s.testWriteFailed", { repo: name, error: localizeError(r.error) }));
												new Notice(lines.join("\n"), r.write === "ok" ? 6000 : 12000);
											}
										} catch (e) {
											new Notice(t("s.testFailed", { error: localizeError(e) }));
										}
									}),
								)
								.addButton((b) =>
									b.setButtonText(t("s.createRepo")).onClick(async () => {
										try {
											const user = await p.gh.getUser();
											if (!s.owner) s.owner = user.login;
											if (!s.repo) s.repo = this.app.vault.getName().replace(/[^A-Za-z0-9._-]+/g, "-");
											await save();
											const repo = await p.gh.createRepo(s.repo, s.owner !== user.login ? s.owner : undefined);
											new Notice(t("s.created", { url: repo.html_url }));
											this.refresh();
										} catch (e) {
											new Notice(t("s.createFailed", { error: localizeError(e) }));
										}
									}),
								),
					},
					{
						name: t("link.addDevice"),
						desc: t("link.addDeviceDesc"),
						render: (st) => st.addButton((b) => b.setButtonText(t("link.createBtn")).onClick(() => p.openSetupLink())),
					},
					{
						name: t("s.device"),
						desc: t("s.deviceDesc"),
						render: (st) =>
							st.addText((c) => {
								// D8: a lista de dispositivos guarda até LIMITS.name letras; o campo para ali, à vista,
								// em vez de aceitar mais e cortar depois sem avisar.
								c.inputEl.maxLength = LIMITS.name;
								onCommit(c.setValue(p.deviceName()), async (v) => {
									p.setDeviceName(v.trim());
									c.setValue(p.deviceName());
								});
							}),
					},
				],
			},
			{
				heading: t("s.hBehaviour"),
				items: [
					{
						name: t("s.mode"),
						desc: t("s.modeDesc"),
						render: (st) =>
							st.addDropdown((d) =>
								d
									.addOptions({ sync: t("s.modeSync"), push: t("s.modePush"), pull: t("s.modePull") })
									.setValue(s.mode)
									.onChange(async (v) => {
										s.mode = v as SyncMode;
										await save();
									}),
							),
					},
					{ name: t("s.onStartup"), desc: t("s.onStartupDesc"), render: toggle("syncOnStartup", true) },
					{ name: t("s.onChange"), desc: t("s.onChangeDesc"), render: toggle("syncOnChange", true) },
					{
						name: t("s.delay"),
						desc: t("s.delayDesc"),
						render: (st) => {
							// Obsidian 1.13+ shows the value next to the slider; older versions show nothing, so
							// the description carries it there.
							const showValue = () => {
								if (!requireApiVersion("1.13.0")) st.setDesc(`${t("s.delayDesc")} ${t("s.delayNow", { n: s.changeDebounceSec })}`);
							};
							showValue();
							return st.addSlider((sl) =>
								sl.setLimits(5, 300, 5)
									.setValue(s.changeDebounceSec)
									.onChange(async (v) => {
										s.changeDebounceSec = v;
										showValue();
										await save();
										p.rescheduleTriggers();
									}),
							);
						},
					},
					{
						name: t("s.interval"),
						desc: t("s.intervalDesc"),
						render: numberField(() => s.intervalMin, (n) => (s.intervalMin = n === 0 ? 0 : Math.max(1, n)), { min: 0, max: 1440, fallback: 0, integer: true, after: () => p.rescheduleTriggers() }),
					},
					{ name: t("s.onResume"), desc: t("s.onResumeDesc"), render: toggle("syncOnResume", true) },
					{ name: t("s.onBackground"), desc: t("s.onBackgroundDesc"), render: toggle("syncOnBackground", true) },
					{ name: t("s.onOpen"), desc: t("s.onOpenDesc"), render: toggle("syncOnOpen") },
					{ name: t("s.badges"), desc: t("s.badgesDesc"), render: toggle("explorerBadges") },
					{
						name: t("s.changeMarkers"),
						desc: t("s.changeMarkersDesc"),
						render: (st) =>
							st.addToggle((c) =>
								c.setValue(s.changeMarkers).onChange(async (v) => {
									s.changeMarkers = v;
									await save();
									p.changeMarkers?.setEnabled(v);
								}),
							),
					},
				],
			},
			{
				heading: t("s.hScope"),
				collapsed: true,
				items: [
					{ name: t("s.configDir", { dir: this.app.vault.configDir }), desc: `${t("s.configDirDesc")} ${t("s.configDirWarn")}`, render: toggle("syncConfigDir", false, true) },
					...cfgItems,
					{ name: t("s.hidden"), desc: t("s.hiddenDesc"), render: toggle("syncHidden", false, true) },
					...(s.syncHidden ? [{ name: t("s.hiddenNested"), desc: t("s.hiddenNestedDesc"), render: toggle("syncHiddenNested") }] : []),
					{ name: t("s.gitignore"), desc: t("s.gitignoreDesc"), render: toggle("useGitignore") },
					{ name: t("s.emptyFolders"), desc: t("s.emptyFoldersDesc"), render: toggle("keepEmptyFolders") },
					{
						name: t("s.exclude"),
						desc: t("s.excludeDesc"),
						cls: "vsg-stacked",
						render: (st) =>
							st.addTextArea((c) => {
								c.inputEl.rows = 8;
								c.inputEl.addClass("vsg-textarea");
								onCommit(c.setValue(s.excludePatterns) as unknown as TextComponent, async (v) => {
									s.excludePatterns = v;
									await save();
								});
							}),
					},
					{ name: t("s.frontmatter"), desc: t("s.frontmatterDesc"), render: toggle("respectFrontmatter") },
					{
						name: t("s.maxSize"),
						desc: t("s.maxSizeDesc"),
						render: numberField(() => s.maxFileSizeMB, (n) => (s.maxFileSizeMB = Math.min(maxSizeCap(), n)), { min: 1, max: 2000, fallback: 50 }),
					},
				],
			},
			{
				heading: t("s.hEncryption"),
				collapsed: true,
				items: p.isEncrypted()
					? [
							{
								name: t("s.encOn"),
								desc: p.encryptionUpgradable() ? `${t("s.encOnDesc")} ${t("e.upgradeDesc")}` : t("s.encOnDesc"),
								render: (st) => {
									if (p.encryptionUpgradable()) st.addButton((b) => b.setButtonText(t("e.upgrade")).setCta().onClick(() => void p.upgradeEncryption()));
									return st
										.addButton((b) => b.setButtonText(t("s.encRemovePlain")).onClick(() => p.removeUnencryptedFiles()))
										.addButton((b) =>
											destructive(b.setButtonText(t("s.encLock"))).onClick(async () => {
												await p.lockEncryption();
												this.refresh();
											}),
										);
								},
							},
						]
					: [
							{
								name: t("s.encOff"),
								desc: t("s.encOffDesc"),
								render: (st) => st.addButton((b) => b.setButtonText(t("s.encTurnOn")).onClick(() => p.openEncryption(() => this.refresh()))),
							},
						],
			},
			{
				heading: t("s.hShared"),
				collapsed: true,
				items: [
					{ name: "", desc: t("s.sharedIntro"), render: () => undefined, searchable: false },
					// P5: o interruptor fica neste aparelho (não no data.json) e vem desligado.
					{
						name: t("s.sharingOn"),
						desc: t("s.sharingOnDesc"),
						render: (st) =>
							st.addToggle((c) =>
								c.setValue(p.dest.sharingEnabled()).onChange((v) => {
									p.dest.setSharingEnabled(v);
									this.refresh();
								}),
							),
					},
					...(s.sharedFolders ?? []).map(
						(f): Item => ({
							name: `${f.folder} ↔ ${f.owner}/${f.repo}`,
							desc:
								t("s.sharedRowDesc", { host: HOSTS[f.provider]?.label ?? f.provider, branch: f.branch }) +
								(f.githubFormat ? ` · ${t("sh.ghFormat")}` : "") +
								(p.dest.sharedConfirmed(f) ? "" : ` · ${t("h.sharedUnconfirmed")}`) +
								(p.sharedWithoutBackup().some((x) => x.id === f.id) ? ` · ⚠ ${t("h.sharedNoBackup")}` : ""),
							render: (st) => {
								// Selo "sem criptografia" (021 §1): toda pasta compartilhada hoje vai em texto puro.
								st.nameEl.createSpan({ cls: "vsg-badge vsg-badge-warn", text: t("sh.badgeOpen"), attr: { title: t("sh.badgeOpenTip"), "aria-label": t("sh.badgeOpenTip") } });
								return (p.dest.sharedConfirmed(f)
									? st
									: st.addButton((b) => b.setButtonText(t("dest.confirm")).onClick(async () => {
											if (await p.confirmSharedFolder(f)) this.refresh();
										}))
								)
									.addToggle((c) =>
										c.setValue(f.enabled).onChange(async (v) => {
											f.enabled = v;
											await save();
										}),
									)
									.addExtraButton((b) =>
										b
											.setIcon("trash")
											.setTooltip(t("s.sharedRemove"))
											.onClick(async () => {
												s.sharedFolders = s.sharedFolders.filter((x) => x.id !== f.id);
												p.setSharedToken(f, "");
												await save();
												this.refresh();
											}),
									);
							},
						}),
					),
					...(p.dest.sharingEnabled()
						? [
								{
									name: t("s.sharedAdd"),
									render: (st: Setting) => st.addButton((b) => b.setButtonText(t("s.sharedAddBtn")).onClick(() => new SharedFolderModal(this.app, p, () => this.refresh()).open())),
								} as Item,
							]
						: []),
				],
			},
			{
				heading: t("s.hDevice"),
				collapsed: true,
				items: [
					{ name: "", desc: t("s.deviceIntro"), render: () => undefined, searchable: false },
					{
						// Onde a Central abre, escolhido por aparelho: primeiro janela (padrão) ou painel lateral; o
						// lado só aparece com o painel (pedido do Lukas, 2026-12-25). Redesenha para mostrar ou
						// esconder o menu do lado.
						name: t("s.statusTab"),
						desc: t("s.statusTabDesc"),
						render: (st) =>
							st.addDropdown((d) =>
								d
									.addOptions({ modal: t("s.statusTabModal"), panel: t("s.statusTabPanel") })
									.setValue(placeOf(p.statusTab().choice))
									.onChange(async (v) => {
										const choice = choiceFor(v, p.statusTab(), Platform.isMobile);
										if (!choice) return;
										await p.setStatusTab(choice);
										this.refresh();
									}),
							),
					},
					...(p.statusTab().keep
						? [
								{
									// No celular as barras laterais são gavetas (abrem puxando da borda): o nome diz isso.
									name: t("s.statusTabSide"),
									cls: "vsg-indent",
									render: (st: Setting) =>
										st.addDropdown((d) =>
											d
												.addOptions(
													Platform.isMobile
														? { left: t("s.statusTabDrawerLeft"), right: t("s.statusTabDrawerRight") }
														: { right: t("s.statusTabRight"), left: t("s.statusTabLeft") },
												)
												.setValue(p.statusTab().side)
												.onChange(async (v) => {
													const side = sideChoice(v);
													if (!side) return;
													await p.setStatusTab(side);
													this.refresh();
												}),
										),
								} as Item,
							]
						: []),
					{
						name: t("s.battery"),
						desc: t("s.batteryDesc"),
						render: (st) => st.addToggle((c) => c.setValue(p.batterySaver()).onChange((v) => p.setBatterySaver(v))),
					},
					{
						name: t("s.pause"),
						desc: !p.isPaused()
							? t("s.pauseDesc")
							: Number.isFinite(p.pausedUntil())
								? t("s.pauseDescUntil", { time: new Date(p.pausedUntil()).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) })
								: t("s.pauseDescOn"),
						render: (st) =>
							p.isPaused()
								? st.addButton((b) =>
										b.setButtonText(t("h.resume")).setCta().onClick(() => {
											p.resumeSync();
											this.refresh();
										}),
									)
								: st.addButton((b) => {
										// O mesmo menu do painel: 30 min, 1 h, até amanhã, até retomar, personalizado.
										b.setButtonText(t("h.pause")).onClick((evt) => openPauseMenu(p, evt, b.buttonEl, () => this.refresh()));
										b.buttonEl.setAttr("aria-haspopup", "menu");
									}),
					},
					{
						name: t("s.include"),
						desc: t("s.includeDesc"),
						render: (st) =>
							st.addTextArea((c) => {
								c.inputEl.rows = 3;
								c.setPlaceholder(t("s.includePlaceholder"))
									.setValue(ds.include.join("\n"));
								onCommit(c as unknown as TextComponent, async (v) => p.setDeviceScope({ ...p.deviceScope(), include: lines(v) }));
							}),
					},
					{
						name: t("s.deviceExclude"),
						desc: t("s.deviceExcludeDesc"),
						render: (st) =>
							st.addTextArea((c) => {
								c.inputEl.rows = 3;
								c.setValue(ds.exclude.join("\n"));
								onCommit(c as unknown as TextComponent, async (v) => p.setDeviceScope({ ...p.deviceScope(), exclude: lines(v) }));
							}),
					},
					{
						name: t("s.maxDownload"),
						desc: t("s.maxDownloadDesc"),
						render: (st) =>
							st.addText((c) => {
								c.inputEl.type = "number";
								onCommit(c.setValue(String(ds.maxDownloadMB)), async (v) => {
									const n = Number(v);
									// Empty or invalid: back to this platform's default (20 MB on phones, none on desktop).
									const value = v.trim() === "" || !Number.isFinite(n) ? (Platform.isMobile ? MOBILE_FILE_LIMIT_MB : 0) : Math.max(0, n);
									p.setDeviceScope({ ...p.deviceScope(), maxDownloadMB: value });
									c.setValue(String(value));
								});
							}),
					},
					{
						// Issues #1/#2: limite para arquivos locais deste aparelho (ler e enviar).
						name: t("s.maxLocal"),
						desc: t("s.maxLocalDesc"),
						render: (st) =>
							st.addText((c) => {
								c.inputEl.type = "number";
								onCommit(c.setValue(String(ds.maxLocalMB ?? 0)), async (v) => {
									const n = Number(v);
									const value = v.trim() === "" || !Number.isFinite(n) || n < 0 ? (Platform.isMobile ? MOBILE_FILE_LIMIT_MB : 0) : n;
									p.setDeviceScope({ ...p.deviceScope(), maxLocalMB: value });
									c.setValue(String(value));
								});
							}),
					},
					{
						name: t("s.onDemand"),
						desc: t("s.onDemandDesc", { n: p.remoteOnlyFiles().length, pinned: p.pinned().length }),
						render: (st) =>
							st
								.addButton((b) => b.setButtonText(t("s.onDemandBrowse")).onClick(() => p.openRemoteOnly()))
								.addButton((b) =>
									b.setButtonText(t("s.onDemandForget")).onClick(() => {
										p.clearPinned();
										new Notice(t("s.onDemandForgotten"));
										this.refresh();
									}),
								),
					},
					{
						name: t("s.freeSpace"),
						desc: t("s.freeSpaceDesc"),
						render: (st) => st.addButton((b) => b.setButtonText(t("s.freeSpaceBtn")).onClick(() => p.freeUpSpace())),
					},
				],
			},
			{
				heading: t("s.hConflicts"),
				collapsed: true,
				items: [
					{
						name: t("s.strategy"),
						desc: t("s.strategyDesc"),
						render: (st) =>
							st.addDropdown((d) =>
								d
									.addOptions({
										auto: t("s.strategyAuto"),
										markers: t("s.strategyMarkers"),
										"keep-both": t("s.strategyBoth"),
										ask: t("s.strategyAsk"),
										local: t("s.strategyLocal"),
										remote: t("s.strategyRemote", { host: host.label }),
									})
									.setValue(s.conflictStrategy)
									.onChange(async (v) => {
										s.conflictStrategy = v as ConflictStrategy;
										await save();
									}),
							),
					},
					{ name: t("s.review"), desc: t("s.reviewDesc"), render: toggle("reviewBeforeManualSync") },
					{ name: t("s.eol"), desc: t("s.eolDesc"), render: toggle("ignoreLineEndingChanges") },
					{ name: t("s.guard"), desc: t("s.guardDesc"), render: toggle("deleteGuardEnabled") },
					{
						name: t("s.guardThreshold"),
						desc: t("s.guardThresholdDesc"),
						render: (st) =>
							st
								.addText((c) => {
									c.inputEl.type = "number";
									c.inputEl.setAttr("aria-label", t("s.guardMinLabel"));
									onCommit(c.setValue(String(s.deleteGuardMin)), async (v) => {
										s.deleteGuardMin = Math.max(0, Math.round(Number(v)) || 0);
										c.setValue(String(s.deleteGuardMin));
										await save();
									});
								})
								.addText((c) => {
									c.inputEl.type = "number";
									c.inputEl.setAttr("aria-label", t("s.guardPercentLabel"));
									onCommit(c.setValue(String(s.deleteGuardPercent)), async (v) => {
										s.deleteGuardPercent = Math.max(0, Math.min(100, Number(v) || 0));
										c.setValue(String(s.deleteGuardPercent));
										await save();
									});
								}),
					},
				],
			},
			{
				heading: t("s.hBackup"),
				collapsed: true,
				items: [{ name: t("s.snapshot"), desc: t("s.snapshotDesc"), render: toggle("dailySnapshot") }],
			},
			{
				heading: t("s.hAdvanced"),
				collapsed: true,
				items: [
					{
						name: t("s.commitMsg"),
						desc: t("s.commitMsgDesc"),
						render: (st) => {
							const preview = st.descEl.createDiv({ cls: "vsg-muted" });
							const show = (v: string) => preview.setText(t("s.commitPreview", { msg: previewCommitMessage(v, p.deviceName()) }));
							show(s.commitTemplate);
							st.addText((c) => {
								c.inputEl.addEventListener("input", () => show(c.getValue()));
								onCommit(c.setValue(s.commitTemplate), async (v) => {
									s.commitTemplate = v.trim() || "{{device}}: {{summary}}";
									c.setValue(s.commitTemplate);
									show(s.commitTemplate);
									await save();
								});
							});
						},
					},
					{
						name: t("s.commitMsgAuto"),
						desc: t("s.commitMsgAutoDesc"),
						render: (st) => {
							const preview = st.descEl.createDiv({ cls: "vsg-muted" });
							const show = (v: string) => preview.setText(t("s.commitPreview", { msg: previewCommitMessage(v.trim() || s.commitTemplate, p.deviceName(), "interval") }));
							show(s.commitTemplateAuto ?? "");
							st.addText((c) => {
								c.setPlaceholder(s.commitTemplate);
								c.inputEl.addEventListener("input", () => show(c.getValue()));
								onCommit(c.setValue(s.commitTemplateAuto ?? ""), async (v) => {
									s.commitTemplateAuto = v.trim();
									c.setValue(s.commitTemplateAuto);
									show(s.commitTemplateAuto);
									await save();
								});
							});
						},
					},
					{
						name: t("s.author"),
						desc: t("s.authorDesc"),
						render: (st) =>
							st
								.addText((c) => {
									c.setPlaceholder(t("s.authorName"));
									c.inputEl.setAttr("aria-label", t("s.authorName"));
									onCommit(c.setValue(s.authorName ?? ""), async (v) => {
										s.authorName = v.trim();
										await save();
									});
								})
								.addText((c) => {
									c.inputEl.type = "email";
									c.setPlaceholder(t("s.authorEmail"));
									c.inputEl.setAttr("aria-label", t("s.authorEmail"));
									onCommit(c.setValue(s.authorEmail ?? ""), async (v) => {
										s.authorEmail = v.trim();
										await save();
									});
								}),
					},
					{
						name: t("s.fullScan"),
						desc: t("s.fullScanDesc"),
						render: numberField(() => s.fullScanMinutes, (n) => (s.fullScanMinutes = n), { min: 1, max: 1440, fallback: 30, integer: true }),
					},
					{
						name: t("s.notices"),
						render: (st) =>
							st.addDropdown((d) =>
								d
									.addOptions({ auto: t("s.noticesAuto"), all: t("s.noticesAll"), changes: t("s.noticesChanges"), errors: t("s.noticesErrors"), silent: t("s.noticesNone") })
									.setValue(s.noticeLevel)
									.onChange(async (v) => {
										s.noticeLevel = v as NoticeLevel;
										await save();
									}),
							),
					},
					...(Platform.isMobile
						? []
						: [
								{ name: t("s.statusCountdown"), desc: t("s.statusCountdownDesc"), render: toggle("statusCountdown") },
								{ name: t("s.statusBranch"), desc: t("s.statusBranchDesc"), render: toggle("statusBranch") },
							]),
					{
						name: t("s.resetState"),
						desc: t("s.resetStateDesc"),
						render: (st) =>
							st.addButton((b) =>
								b.setButtonText(t("s.resetBtn")).onClick(async () => {
									if (p.isSyncing()) return void new Notice(t("notice.busy"));
									if (!(await confirmPlan(this.app, t("s.resetState"), t("s.resetConfirm"), [], t("s.resetBtn"), true))) return;
									if (await p.resetState()) new Notice(t("s.resetDone"));
								}),
							),
					},
					// 018, proposta 2: o log fica gravado neste aparelho; aqui dá para ver e apagar.
					{
						name: t("s.syncLog"),
						desc: t("s.syncLogDesc"),
						render: (st) =>
							st
								.addButton((b) => b.setButtonText(t("s.syncLogOpen")).onClick(() => p.openLog()))
								.addButton((b) =>
									// 026, decisão 2: o mesmo botão único da Central, que limpa o log e o histórico.
									// AUD-17: pede a mesma confirmação da Central antes de apagar.
									b.setButtonText(t("c.clearAll")).onClick(() => void p.clearLogConfirmed()),
								),
					},
				],
			},
		];
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();
		for (const g of this.groups()) {
			let parent: HTMLElement = containerEl;
			if (g.heading && g.collapsed) {
				// Folded sections remember whether they were open while the settings stay open.
				const det = containerEl.createEl("details", { cls: "vsg-group" });
				det.open = this.openGroups.has(g.heading);
				det.createEl("summary", { cls: "vsg-group-summary", text: g.heading });
				const heading = g.heading;
				det.addEventListener("toggle", () => (det.open ? this.openGroups.add(heading) : this.openGroups.delete(heading)));
				parent = det;
			} else if (g.heading) new Setting(containerEl).setName(g.heading).setHeading();
			for (const item of g.items) {
				const desc = typeof item.desc === "function" ? item.desc() : item.desc;
				if (!item.name) {
					parent.createEl("p", { cls: "setting-item-description", text: typeof desc === "string" ? desc : (desc?.textContent ?? "") });
					continue;
				}
				const st = new Setting(parent).setName(item.name);
				if (desc) st.setDesc(desc);
				if (item.cls) st.setClass(item.cls);
				item.render(st);
				wrapButtons(st);
			}
		}
	}

	/**
	 * Obsidian 1.13+: the tab is rendered from these definitions (and they feed settings search).
	 * Folded sections become sub-pages, so the first screen only shows the basics.
	 */
	getSettingDefinitions(): SettingDefinitionItem[] {
		const toGroup = (g: Group): SettingDefinitionItem => ({
			type: "group" as const,
			heading: g.heading,
			items: g.items.map((item) => ({
				name: item.name,
				desc: typeof item.desc === "function" ? item.desc() : item.desc,
				searchable: item.searchable ?? Boolean(item.name),
				render: (st: Setting) => {
					// Obsidian has already applied name and description.
					if (item.cls) st.setClass(item.cls);
					item.render(st);
					wrapButtons(st);
				},
			})),
		});
		return this.groups().map((g) =>
			g.collapsed && g.heading ? { type: "page" as const, name: g.heading, items: [toGroup({ ...g, heading: undefined })] } : toGroup(g),
		);
	}
}

/** Per-plugin choice for the settings folder: follow the switches, or sync code and/or settings. */
class PluginSyncModal extends Modal {
	private plugin: VaultSyncPlugin;
	private onDone: () => void;

	constructor(app: App, plugin: VaultSyncPlugin, onDone: () => void) {
		super(app);
		this.plugin = plugin;
		this.onDone = onDone;
	}

	async onOpen() {
		const { contentEl } = this;
		this.titleEl.setText(t("s.cfgPerPlugin"));
		contentEl.createEl("p", { cls: "vsg-muted", text: t("s.cfgPerPluginIntro") });
		const adapter = this.app.vault.adapter;
		const dir = `${this.app.vault.configDir}/plugins`;
		let folders: string[] = [];
		try {
			folders = (await adapter.list(dir)).folders.map((f) => f.split("/").pop() ?? f).sort();
		} catch {
			/* no plugins folder */
		}
		if (!folders.length) contentEl.createEl("p", { text: t("s.cfgNoPlugins") });
		const s = this.plugin.settings;
		for (const id of folders) {
			// A pasta do GitFerry nunca sincroniza (regra fixa): não há o que escolher para ela.
			if (id.toLowerCase() === this.plugin.manifest.id.toLowerCase()) continue;
			let name = id;
			try {
				name = (JSON.parse(await adapter.read(`${dir}/${id}/manifest.json`)) as { name?: string }).name || id;
			} catch {
				/* folder without a manifest */
			}
			new Setting(contentEl)
				.setName(name)
				.setDesc(id)
				.addDropdown((d) =>
					d
						.addOptions({ default: t("s.cfgFollow"), settings: t("s.cfgSettingsOnly"), none: t("s.cfgNone") })
						.setValue(s.configSync.plugins[id] ?? "default")
						.onChange(async (v) => {
							const plugins = { ...s.configSync.plugins };
							if (v === "default") delete plugins[id];
							else plugins[id] = v as PluginSyncMode;
							s.configSync = { ...s.configSync, plugins };
							await this.plugin.saveSettings();
						}),
				);
		}
	}

	onClose() {
		this.contentEl.empty();
		this.onDone();
	}
}

/** Pick a branch of the repository, or create a new one from the current branch. */
class BranchModal extends Modal {
	private plugin: VaultSyncPlugin;
	private onPick: (name: string) => Promise<void>;

	constructor(app: App, plugin: VaultSyncPlugin, onPick: (name: string) => Promise<void>) {
		super(app);
		this.plugin = plugin;
		this.onPick = onPick;
	}

	async onOpen() {
		const { contentEl } = this;
		const p = this.plugin;
		this.titleEl.setText(t("s.branchPick"));
		contentEl.createEl("p", { cls: "vsg-muted", text: t("s.branchIntro") });
		const status = contentEl.createDiv({ cls: "vsg-muted", text: t("w.loadingRepos") });
		let newName = "";
		new Setting(contentEl)
			.setName(t("s.branchNew"))
			.addText((c) => c.onChange((v) => (newName = v.trim())))
			.addButton((b) =>
				b.setButtonText(t("w.create")).onClick(async () => {
					if (!/^[\w./-]+$/.test(newName) || newName.includes("..")) return void new Notice(t("s.branchInvalid"));
					try {
						const head = await p.gh.getRef(p.settings.branch);
						if (!head) throw new Error(t("s.branchNoHead", { branch: p.settings.branch }));
						await p.gh.createRef(`refs/heads/${newName}`, head);
						await this.onPick(newName);
						this.close();
					} catch (e) {
						new Notice(t("w.createFailed", { error: localizeError(e) }), 8000);
					}
				}),
			);
		try {
			const branches = (await p.gh.listBranches?.()) ?? [];
			status.remove();
			if (!branches.length) contentEl.createEl("p", { text: t("s.branchNone") });
			for (const br of branches.sort((a, b) => a.name.localeCompare(b.name))) {
				new Setting(contentEl)
					.setName(br.name)
					.setDesc(br.name === p.settings.branch ? t("s.branchCurrent") : br.sha.slice(0, 7))
					.addButton((b) =>
						b
							.setButtonText(t("s.branchUse"))
							.setDisabled(br.name === p.settings.branch)
							.onClick(async () => {
								await this.onPick(br.name);
								this.close();
							}),
					);
			}
		} catch (e) {
			status.setText(t("w.listFailed", { error: localizeError(e) }));
		}
	}

	onClose() {
		this.contentEl.empty();
	}
}

/** Rows with several buttons wrap on narrow screens (phones) instead of running off the edge. */
function wrapButtons(st: Setting) {
	if (st.controlEl.querySelectorAll("button").length > 1) st.setClass("vsg-wrap-controls");
}
