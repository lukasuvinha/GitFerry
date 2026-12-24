// Add a shared folder (a folder synced to its own repository).

import { AbstractInputSuggest, App, Modal, Notice, Setting, TFolder } from "obsidian";
import { makeRemote } from "./hosts.ts";
import type VaultSyncPlugin from "./main.ts";
import type { SharedFolder } from "./types.ts";
import { localizeError } from "./errors.ts";
import { t as tr } from "./i18n.ts";
import { countFilesInFolder, mustTypeFolderName, openFolderWarningKey, typedFolderNameMatches, type RepoVisibility } from "./shared-open.ts";
import { destructive } from "./ui.ts";
import { actionRow } from "./action-row.ts";

/**
 * Confirmação de pasta aberta (021 §1): diz quantos arquivos saem do perímetro cifrado e, se o
 * repositório for público ou de visibilidade desconhecida, exige digitar o nome da pasta. Usada ao
 * adicionar uma pasta e ao confirmar neste aparelho uma pasta que chegou pelo data.json.
 */
export function confirmOpenShare(app: App, o: { folder: string; repo: string; vaultEncrypted: boolean; visibility: RepoVisibility }): Promise<boolean> {
	const n = countFilesInFolder(o.folder, app.vault.getFiles().map((f) => f.path));
	return new Promise((resolve) => new OpenShareModal(app, { ...o, n }, resolve).open());
}

class OpenShareModal extends Modal {
	private ok = false;
	constructor(app: App, private o: { folder: string; repo: string; vaultEncrypted: boolean; visibility: RepoVisibility; n: number }, private done: (ok: boolean) => void) {
		super(app);
	}
	onOpen() {
		const { folder, repo, n } = this.o;
		this.titleEl.setText(tr("sh.openTitle"));
		this.contentEl.createEl("p", { cls: "vsg-h-accent", text: tr(openFolderWarningKey(this.o.vaultEncrypted), { n, folder, repo }) });
		let typed = "";
		const typing = mustTypeFolderName(this.o.visibility);
		let confirmBtn: { setDisabled(d: boolean): unknown } | null = null;
		if (typing) {
			this.contentEl.createEl("p", { text: tr("sh.typeName", { folder }) });
			new Setting(this.contentEl).addText((t) =>
				t.onChange((v) => {
					typed = v;
					confirmBtn?.setDisabled(!typedFolderNameMatches(folder, typed));
				}),
			);
		}
		actionRow(new Setting(this.contentEl))
			.addButton((b) => b.setButtonText(tr("u.cancel")).onClick(() => this.close()))
			.addButton((b) => {
				confirmBtn = b;
				destructive(b.setButtonText(tr("sh.openConfirm")));
				b.setDisabled(typing);
				b.onClick(() => {
					// Confere de novo no clique: o botão desabilitado é só conforto.
					if (typing && !typedFolderNameMatches(folder, typed)) return;
					this.ok = true;
					this.close();
				});
			});
	}
	onClose() {
		this.contentEl.empty();
		this.done(this.ok);
	}
}

class FolderInputSuggest extends AbstractInputSuggest<TFolder> {
	constructor(app: App, private input: HTMLInputElement, private onPick: (f: string) => void) {
		super(app, input);
	}
	getSuggestions(q: string): TFolder[] {
		return this.app.vault
			.getAllLoadedFiles()
			.filter((f): f is TFolder => f instanceof TFolder && !f.isRoot() && f.path.toLowerCase().includes(q.toLowerCase()))
			.slice(0, 30);
	}
	renderSuggestion(f: TFolder, el: HTMLElement) {
		el.setText(f.path);
	}
	selectSuggestion(f: TFolder) {
		this.input.value = f.path;
		this.onPick(f.path);
		this.close();
	}
}

export class SharedFolderModal extends Modal {
	private def: SharedFolder;
	private token = "";
	constructor(app: App, private plugin: VaultSyncPlugin, private done: () => void, folder = "") {
		super(app);
		this.def = { id: Math.random().toString(36).slice(2, 10), folder, provider: "github", owner: "", repo: "", branch: "main", enabled: true };
	}
	onOpen() {
		const { contentEl } = this;
		this.titleEl.setText(tr("s.sharedAdd"));
		contentEl.createEl("p", {
			cls: "vsg-muted",
			text: tr("sh.intro"),
		});
		new Setting(contentEl).setName(tr("sh.folder")).addText((t) => {
			t.setPlaceholder(tr("sh.folderPlaceholder"))
				.setValue(this.def.folder)
				.onChange((v) => (this.def.folder = v.trim().replace(/^\/+|\/+$/g, "")));
			new FolderInputSuggest(this.app, t.inputEl, (f) => (this.def.folder = f));
		});
		new Setting(contentEl).setName(tr("s.owner")).setDesc(tr("sh.ownerDesc")).addText((t) => t.onChange((v) => (this.def.owner = v.trim())));
		new Setting(contentEl).setName(tr("s.repo")).addText((t) => t.onChange((v) => (this.def.repo = v.trim())));
		new Setting(contentEl).setName(tr("s.branch")).addText((t) => t.setValue("main").onChange((v) => (this.def.branch = v.trim() || "main")));
		new Setting(contentEl)
			.setName(tr("sh.subdir"))
			.setDesc(tr("sh.subdirDesc"))
			.addText((t) => t.onChange((v) => (this.def.subdir = v.trim().replace(/^\/+|\/+$/g, "") || undefined)));
		new Setting(contentEl)
			.setName(tr("sh.ghFormat"))
			.setDesc(tr("sh.ghFormatDesc"))
			.addToggle((t) => t.setValue(!!this.def.githubFormat).onChange((v) => (this.def.githubFormat = v || undefined)));
		new Setting(contentEl)
			.setName(tr("sh.token"))
			.setDesc(tr("sh.tokenDesc"))
			.addText((t) => {
				t.inputEl.type = "password";
				t.onChange((v) => (this.token = v.trim()));
			});
		contentEl.createEl("p", {
			cls: "vsg-muted",
			text: tr("sh.note"),
		});
		const msg = contentEl.createDiv({ cls: "vsg-muted" });
		let busy = false;
		new Setting(contentEl).addButton((b) =>
			b
				.setButtonText(tr("sh.add"))
				.setCta()
				.onClick(async () => {
					if (busy) return;
					const d = this.def;
					if (!d.folder || !d.owner || !d.repo) return void msg.setText(tr("sh.required"));
					if ((this.plugin.settings.sharedFolders ?? []).some((f) => d.folder === f.folder || d.folder.startsWith(f.folder + "/") || f.folder.startsWith(d.folder + "/")))
						return void msg.setText(tr("sh.overlap"));
					busy = true;
					b.setDisabled(true);
					msg.setText(tr("sh.checking"));
					// The main token is only ever used for the same host (exactly as the sync itself does).
					const own = this.token;
					let visibility: RepoVisibility = "unknown";
					try {
						const remote = makeRemote(d.provider, () => ({
							...(own ? { token: own, bearer: false } : this.plugin.borrowedAuth(d.provider)),
							apiBase: this.plugin.getApiBaseFor(d.provider),
							owner: d.owner,
							repo: d.repo,
						}));
						const info = await remote.getRepo();
						if (!info) throw new Error(tr("sh.notFound"));
						visibility = info.private ? "private" : "public";
					} catch (e) {
						busy = false;
						b.setDisabled(false);
						return void msg.setText(tr("sh.noAccess", { repo: `${d.owner}/${d.repo}`, error: localizeError(e) }));
					}
					// Pasta aberta: confirmação com a contagem de arquivos (e o nome digitado se o repositório for público).
					if (!(await confirmOpenShare(this.app, { folder: d.folder, repo: `${d.owner}/${d.repo}`, vaultEncrypted: this.plugin.isEncrypted(), visibility }))) {
						busy = false;
						b.setDisabled(false);
						return void msg.setText("");
					}
					// Save the folder's own token only once it is known to work (empty = use the main token).
					this.plugin.setSharedToken(d, this.token);
					this.plugin.settings.sharedFolders = [...(this.plugin.settings.sharedFolders ?? []), d];
					await this.plugin.saveSettings();
					new Notice(tr("sh.added", { folder: d.folder, repo: `${d.owner}/${d.repo}` }));
					this.close();
					this.done();
				}),
		);
	}
	onClose() {
		this.contentEl.empty();
	}
}
