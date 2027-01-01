// The sync engine: scan local, read remote tree, decide, apply, push one atomic commit.

import { arrayBufferToBase64 } from "obsidian";
import type { App } from "obsidian";
import { Codec, PLAIN, RepoSubdirLayer } from "./codec.ts";
import type { DecodeOptions } from "./codec.ts";
import { renderCommitTemplate, templateFor } from "./commit-template.ts";
import { EncryptionLayer, looksEncryptedName, MARKER_PATH, markerPathFor, pickMarker } from "./crypto.ts";

/** Repository file listing the vault's empty folders (git can't store empty folders). */
export const FOLDERS_PATH = ".vault-sync/folders.json";
import { NotFastForward } from "./remote.ts";
import type { BlobHint, CommitRequest, CommitResult, Remote, TreeEntry, Upsert } from "./remote.ts";
import type { EncryptedNames } from "./encryption.ts";
import { compileGlobs } from "./glob.ts";
import { VaultIO } from "./io.ts";
import { heldStoreIn } from "./plugin-list.ts";
import { merge3 } from "./merge.ts";
import { decide, detectRenames, detectSimilarRenames } from "./plan.ts";
import { smartMerge } from "./smartmerge.ts";
import { markedOff, mentionsSync } from "./sync-mark.ts";
import type { Decision, SyncMode } from "./plan.ts";
import { emptyState } from "./types.ts";
import type {
	ConflictChoice,
	ConflictInfo,
	DeleteGuardChoice,
	LocalChanges,
	PendingPush,
	SyncOptions,
	SyncState,
	VaultSyncSettings,
} from "./types.ts";
import { asText, conflictCopyPath, encodeText, errMsg, gitBlobSha, isHiddenPath, isShaLike, pool, portableNameProblem, sleep, SHA_RE } from "./util.ts";
import { parsePointer } from "./lfs-guard.ts";
import { configPatterns } from "./scope-config.ts";
import { configPathAllowed, pluginListPath } from "./config-guard.ts";
import { t } from "./i18n.ts";
import { addSkip, localizeError, SyncError } from "./errors.ts";
import type { ErrCode, ErrParams, SkipCode, SkipNote, SkipSink } from "./errors.ts";

export interface SyncHost {
	app: App;
	settings: VaultSyncSettings;
	state: SyncState;
	gh: Remote;
	stateFilePath: string;
	deviceName(): string;
	log(msg: string): void;
	saveState(): Promise<void>;
	askConflict(info: ConflictInfo): Promise<ConflictChoice>;
	confirmDeletes(local: string[], remote: string[]): Promise<DeleteGuardChoice>;
	/** Live set of paths edited since the last sync (optional: without it every scan is full). */
	localChanges?(): LocalChanges;
	/** Called after a successful sync with the snapshot that sync covered. */
	markLocalChangesSynced?(covered: LocalChanges): void;
	/** Device-local scope (not synced between devices). */
	deviceScope?(): DeviceScope;
	/** Folders handled by another engine (shared folders): never touched by this one. */
	extraExcludes?(): string[];
	/** Human-readable progress for long syncs. */
	progress?(text: string): void;
	/** True once Obsidian unloaded the plugin (disable, update, reload): a running sync stops at the next safe point. */
	isUnloaded?(): boolean;
	/** True on Windows: remote names Windows can't store are skipped instead of failing. */
	windows?: boolean;
	/** This plugin's version, written into commit trailers. */
	pluginVersion?: string;
	/** Lines of the vault's .gitignore (read by the host before each sync). */
	gitignorePatterns?(): string[];
	/** Path/content transforms (encryption, folder mapping, LFS). Defaults to none. */
	codec?(): Codec;
	/**
	 * Checks this device's encryption setup against the repository's marker file (blob sha or null).
	 * Throws if the repo is encrypted and this device can't read it. Returns marker JSON to publish
	 * when this device is the first to encrypt the repository, else null. `names`: os nomes cifrados da
	 * listagem, que denunciam um vault criptografado cujo marcador sumiu (A1).
	 */
	checkEncryption?(markerSha: string | null, names?: EncryptedNames): Promise<string | null>;
	/** What started this sync ("manual", "interval", …) and a message the user typed for it, if any. */
	commitContext?(): { trigger?: string; message?: string | null };
	/**
	 * Notes left out on this device by `sync: false` in their frontmatter (`out`), and notes whose
	 * frontmatter Obsidian hasn't read yet (`unknown`: they wait for the next sync, keeping their baseline).
	 * Null: a opção está desligada. `fresh`: não usar uma resposta guardada.
	 */
	frontmatterScope?(fresh?: boolean): { out: Set<string>; unknown: Set<string> } | null;
}

export interface DeviceScope {
	/** If non-empty, only these folders/patterns are synced on this device. */
	include: string[];
	/** Extra exclude patterns for this device. */
	exclude: string[];
	/** Remote files larger than this are not downloaded to this device (0 = no limit). */
	maxDownloadMB: number;
	/**
	 * Issues #1/#2: arquivos LOCAIS maiores que isto não são lidos nem enviados por este aparelho (pulados
	 * com aviso). 0 ou ausente = só o limite global. Nunca sobe o limite global.
	 */
	maxLocalMB?: number;
	/** Files downloaded on demand: always synced on this device despite the size limit. */
	pinned?: string[];
}

export interface FreeSpacePlan {
	files: string[];
	bytes: number;
	/** Mudaram com a pergunta aberta: ficaram neste aparelho. */
	kept: string[];
}

export interface ResetPlan {
	overwrite: string[];
	download: string[];
	remove: string[];
}

/** "Make the repository match this device": uploads and deletions in one forward commit. */
export interface OverwritePlan {
	upload: string[];
	remove: string[];
}

export interface RestorePlan {
	changed: string[];
	added: string[];
	removed: string[];
}

export interface SyncReport {
	mode: SyncMode;
	upToDate: boolean;
	downloaded: string[];
	deletedLocal: string[];
	uploaded: string[];
	deletedRemote: string[];
	merged: string[];
	renamed: string[];
	conflictCopies: string[];
	/** Skipped paths with the reason, in English (log form). */
	skipped: string[];
	/** The same entries, translatable (see skippedLines). */
	skipNotes?: SkipNote[];
	errors: string[];
	commit: string | null;
	/** Deletions the user chose to skip at the delete guard. */
	guardKept?: string[];
}

export interface Preview {
	decisions: Decision[];
	skipped: string[];
	skipNotes?: SkipNote[];
	localShas: Map<string, string>;
	remoteShas: Map<string, string>;
	base: Record<string, string>;
}

/** The sync stopped on purpose (cancelled, or the plugin unloaded). Not shown as a failure. */
export class SyncCancelled extends SyncError {
	constructor(code: ErrCode = "cancelled", params: ErrParams = {}) {
		super(code, params);
	}
}

/**
 * A hidden path that may sync: it must start at the top of the vault (only those are listed from disk;
 * a hidden file inside a normal folder would look deleted on the next sync), and must not be .git,
 * .trash or an Obsidian settings folder (this device's, or another one such as ".obsidian-mobile").
 */
function hiddenSyncable(p: string, cfg: string, nested = false): boolean {
	if (!p.startsWith(".") && !nested) return false;
	// Never Git internals, trash, this plugin's metadata or a vault settings folder, at any depth
	// (nested vaults keep plugin settings with API keys there).
	return !p.split("/").some((seg) => seg === ".git" || seg === ".trash" || seg === ".vault-sync" || seg === cfg || /^\.obsidian/i.test(seg));
}
class StaleRemote extends Error {}
class EditedDuringSync extends SyncError {
	constructor(path: string) {
		super("editedDuringSync", { path });
	}
}

/** F14: a nota ganhou `sync: false` depois que este sync decidiu enviá-la. */
class MarkedDuringSync extends EditedDuringSync {
	readonly notePath: string;
	constructor(path: string) {
		super(path);
		this.notePath = path;
	}
}

interface RemoteEntry {
	sha: string;
	mode: string;
	/** Path in the repository (differs from the vault path when a codec maps paths). */
	raw: string;
	/** Stored size from the listing (for an LFS file: the pointer's size). */
	size?: number;
}

interface Upload {
	path: string;
	sha: string;
	mode: string;
	/** Tamanho local conhecido (issue #2: arquivos grandes são enviados um de cada vez). */
	size?: number;
	// Only set for generated content (merges, conflict copies). Plain uploads are read
	// lazily at push time so a huge first sync never holds the whole vault in memory.
	data?: ArrayBuffer;
	/** F14: conteúdo que já está no repositório (cópia ou renomeação do que veio de lá): `sync: false` não o segura. */
	published?: boolean;
}

// The config dir is walked from disk; between full scans do it at most this often.
const CONFIG_SCAN_MS = 5 * 60_000;
// Larger text files skip line-ending normalisation.
const EOL_MAX = 2 * 1024 * 1024;

/** Reject paths that could escape the vault or that git itself forbids. */
function safePath(p: string): boolean {
	if (!p || p.startsWith("/") || p.includes("\\") || p.includes("\0")) return false;
	return !p.split("/").some((seg) => seg === "" || seg === "." || seg === "..");
}


/** AUD-7: quantos registros de envios cortados ficam guardados à espera de um PATCH atrasado. */
const MAX_ORPHANS = 3;

/**
 * Issue #2: o registro pendente vem do arquivo de estado, que pode estar corrompido ou adulterado. Só
 * vale com a forma exata; qualquer outra coisa é descartada (cai no comportamento antigo, que não perde
 * nada) e nunca chega a uma requisição.
 */
function isPendingPush(p: unknown): p is PendingPush {
	if (!p || typeof p !== "object" || Array.isArray(p)) return false;
	const r = p as Record<string, unknown>;
	if (typeof r.commit !== "string" || !SHA_RE.test(r.commit)) return false;
	if (typeof r.parent !== "string" || !SHA_RE.test(r.parent)) return false;
	if (r.from !== null && (typeof r.from !== "string" || !SHA_RE.test(r.from))) return false;
	if (!r.base || typeof r.base !== "object" || Array.isArray(r.base)) return false;
	for (const [k, v] of Object.entries(r.base as Record<string, unknown>)) if (!safePath(k) || typeof v !== "string" || !SHA_RE.test(v)) return false;
	if (r.baseFolders !== undefined && (!Array.isArray(r.baseFolders) || !r.baseFolders.every((f) => typeof f === "string" && safePath(f)))) return false;
	return true;
}

export class SyncEngine {
	private io: VaultIO;
	private host: SyncHost;
	private opts: SyncOptions = {};
	private codec: Codec = PLAIN;
	private markerToAdd: string | null = null;
	private assertUnchanged: (path: string) => Promise<void> = async () => {};
	/** Set after repeated "behind" answers: the branch really was moved back, so treat it like a rewrite. */
	private acceptRewind = false;
	private pinnedRemote: Remote | null = null;
	/** Conflicts waiting to be sent as a pull request at the end of this run. */
	/** Repository metadata files (not vault files) and their blob shas at the head last listed. */
	private metaShas = new Map<string, string>();
	/**
	 * Every file entry of the listed repository tree, including ones this vault leaves out (symlinks,
	 * other folders): hosts that create-or-update per file must update, not create, them (kept from the multi-host engine; harmless on GitHub).
	 */
	private treePaths = new Map<string, string>();
	/** The codec a running sync uses: toggling encryption mid-sync must not switch it under that sync. */
	private pinnedCodec: Codec | null = null;

	constructor(host: SyncHost) {
		this.host = host;
		// Retidos (P4) dentro do estado do sync: host.state é lido a cada vez porque o host pode trocá-lo.
		this.io = new VaultIO(host.app, heldStoreIn(() => host.state));
	}

	// Settings are snapshotted for the duration of a sync, so edits in the settings tab can't switch
	// repository or branch halfway through.
	private snap: VaultSyncSettings | null = null;
	private get s(): VaultSyncSettings {
		return this.snap ?? this.host.settings;
	}

	private get repoKey() {
		// The codec is part of the identity: enabling encryption or a folder mapping starts a fresh,
		// non-deleting baseline instead of comparing against the wrong representation.
		return `${this.s.owner}/${this.s.repo}@${this.s.branch}${this.codec.id ? "#" + this.codec.id : ""}`;
	}

	private loadCodec() {
		this.codec = this.pinnedCodec ?? this.host.codec?.() ?? PLAIN;
	}

	/** Repository path of a vault path (for history lookups). */
	remotePathOf(path: string): Promise<string> {
		this.loadCodec();
		return this.codec.encodePath(path);
	}

	/** This vault's folder in the repository ("" = its root), from the codec. */
	private get repoSubdir(): string {
		return this.codec.layers.find((l): l is RepoSubdirLayer => l instanceof RepoSubdirLayer)?.repoSubdir ?? "";
	}

	/** Where this vault's encryption marker lives (inside its repository folder when it has one). */
	private get markerPath(): string {
		return markerPathFor(this.repoSubdir);
	}

	/** Vault path of a repository path, or null if it isn't a file this vault manages. */
	vaultPathOf(raw: string): Promise<string | null> {
		this.loadCodec();
		if (raw === MARKER_PATH || raw === this.markerPath) return Promise.resolve(null);
		return this.codec.transformsPaths ? this.codec.decodePath(raw) : Promise.resolve(raw);
	}

	/** File content as stored at `ref`, decoded (decrypted) for display or restore. */
	async readRemoteFile(path: string, ref: string, opts?: DecodeOptions): Promise<ArrayBuffer | null> {
		this.loadCodec();
		const data = await this.gh.getFileAt(await this.codec.encodePath(path), ref);
		return data ? this.codec.decode(path, data, opts) : null;
	}

	/** Decoded file list of a commit: vault path → stored entry. */
	async filesAt(commit: string, scope = this.buildScope(false)): Promise<Map<string, RemoteEntry & { size: number }>> {
		this.loadCodec();
		const out = new Map<string, RemoteEntry & { size: number }>();
		for (const e of await this.gh.listTree(await this.gh.getCommitTree(commit))) {
			if (e.type !== "blob" || (e.mode !== "100644" && e.mode !== "100755")) continue;
			const p = await this.vaultPathOf(e.path);
			if (p === null || !safePath(p) || !scope(p)) continue;
			out.set(p, { sha: e.sha, mode: e.mode, raw: e.path, size: e.size ?? 0 });
		}
		return out;
	}

	private async blob(path: string, sha: string): Promise<ArrayBuffer> {
		return this.codec.decode(path, await this.verifiedBlob(sha, path));
	}

	/**
	 * Downloads a stored blob and checks it against its git object id, so a truncated or empty
	 * response (e.g. a proxy cutting the body) is never written to the vault.
	 */
	/**
	 * Applies folder renames by letter case (see the caller). Returns the file renames still to do:
	 * the ones outside such folders, and ones whose file name changes too (with their new old path).
	 */
	private async renameCaseFolders(
		ctx: { base: Record<string, string>; localShas: Map<string, string>; eolSame: Set<string>; caseRenames: [string, string][] },
		cacheNext: SyncState["cache"],
		report: SyncReport,
	): Promise<[string, string][]> {
		const fold = (p: string) => p.normalize("NFC").toLowerCase();
		const groups = new Map<string, { to: string; pairs: [string, string][] }>();
		const rest: [string, string][] = [];
		for (const [from, to] of ctx.caseRenames) {
			const a = from.split("/");
			const b = to.split("/");
			let i = 0;
			while (i < a.length - 1 && a[i] === b[i]) i++;
			// Only the file name differs, or the paths don't line up: a plain file rename.
			if (a.length !== b.length || i >= a.length - 1 || fold(a[i]) !== fold(b[i])) {
				rest.push([from, to]);
				continue;
			}
			const oldDir = a.slice(0, i + 1).join("/");
			const newDir = b.slice(0, i + 1).join("/");
			const g = groups.get(oldDir) ?? { to: newDir, pairs: [] };
			if (g.to !== newDir) g.to = "";
			g.pairs.push([from, to]);
			groups.set(oldDir, g);
		}
		for (const [oldDir, g] of groups) {
			const moving = new Set(g.pairs.map(([from]) => from));
			const inside = [...ctx.localShas.keys()].filter((p) => p.startsWith(oldDir + "/"));
			const unchanged = g.pairs.every(([from]) => !!cacheNext[from]);
			// Every file of the folder here moves, none was edited during the sync, one target spelling.
			if (!g.to || !unchanged || inside.some((p) => !moving.has(p))) {
				rest.push(...g.pairs);
				continue;
			}
			try {
				for (const [from] of g.pairs) {
					const st = await this.io.stat(from);
					const c = cacheNext[from];
					if (!st || st.mtime !== c.m || st.size !== c.s) throw new EditedDuringSync(from);
				}
				await this.io.renameFolderCase(oldDir, g.to);
			} catch (e) {
				// Leave the folder; try the files one by one (they report their own problems).
				this.host.log(`Folder ${oldDir} was renamed to ${g.to} elsewhere; renaming it here failed (${errMsg(e)}), trying file by file.`);
				rest.push(...g.pairs);
				continue;
			}
			for (const [from, to] of g.pairs) {
				const moved = g.to + from.slice(oldDir.length);
				const c = cacheNext[from];
				const st = await this.io.stat(moved);
				if (st) cacheNext[moved] = { ...c, m: st.mtime, s: st.size };
				delete cacheNext[from];
				this.rekey(ctx, from, moved);
				this.tookCaseRename(from, moved);
				if (moved === to) report.renamed.push(`${from} → ${to}`);
				else rest.push([moved, to]); // its file name changes by case too
			}
			this.host.log(`Folder ${oldDir} was renamed to ${g.to} on another device: renamed here too.`);
		}
		return rest;
	}

	/** A conflict-copy name that isn't taken yet (two conflicts in the same minute get "-2", "-3", …). */
	private async freeCopyPath(path: string, device: string): Promise<string> {
		const now = new Date();
		for (let n = 1; ; n++) {
			const p = conflictCopyPath(path, device, now, n);
			if (!(await this.io.stat(p))) return p;
		}
	}

	/** Repository path and commit of each remote blob seen in the last listing (sha → hint). */
	private blobHints = new Map<string, BlobHint>();

	private async verifiedBlob(sha: string, path: string): Promise<ArrayBuffer> {
		const data = await this.gh.getBlob(sha, this.blobHints.get(sha));
		if (/^[0-9a-f]{40}$/i.test(sha) && (await gitBlobSha(data)) !== sha.toLowerCase()) {
			throw new SyncError("incompleteDownload", { path, host: this.gh.label, bytes: data.byteLength });
		}
		return data;
	}

	/** Which paths this plugin manages. With `device` (default) the device-local scope applies too. */
	buildScope(device = true): (path: string) => boolean {
		this.loadCodec();
		const cfg = this.host.app.vault.configDir;
		const sub = (l: string) => l.split("{config}").join(cfg);
		const patterns = this.s.excludePatterns.split("\n").map(sub);
		const ds = device ? this.host.deviceScope?.() : undefined;
		const excluded = compileGlobs([
			// Settings-folder parts that stay on each device, then the vault's .gitignore, then the
			// user's own patterns: later patterns win, so the user always has the last word.
			...(this.s.syncConfigDir ? configPatterns(this.s.configSync).map(sub) : []),
			...(this.s.useGitignore ? (this.host.gitignorePatterns?.() ?? []) : []),
			...patterns,
			...(ds?.exclude ?? []).map(sub),
			...(this.host.extraExcludes?.() ?? []),
			".git/",
			// Side files of an open SQLite database: syncing them mid-write corrupts the database elsewhere.
			"*-wal",
			"*-shm",
			"*-journal",
			this.host.stateFilePath,
			// Every engine's state files live in the plugin folder.
			this.host.stateFilePath.replace(/[^/]+$/, "sync-state*"),
		]);
		const includes = (ds?.include ?? []).map((x) => x.trim()).filter((x) => x && !x.startsWith("#"));
		// A codec that maps a folder (shared folders) only ever handles paths inside that folder.
		const prefix = (this.codec.layers.find((l) => "folderPrefix" in l) as { folderPrefix?: string } | undefined)?.folderPrefix;
		const included = includes.length ? compileGlobs(includes.map(sub)) : null;
		// Notes marked `sync: false` stay on this device: never uploaded, and their repository copy is left alone.
		const fmOut = device ? this.host.frontmatterScope?.()?.out : undefined;
		// Regra fixa (A1/P6): vale antes de tudo e nenhum padrão do usuário a desfaz.
		const guard = { pluginSettings: this.codec.layers.some((l) => l instanceof EncryptionLayer) };
		return (p: string) => {
			if (!configPathAllowed(p, cfg, guard)) return false;
			if (excluded(p)) return false;
			if (fmOut?.has(p)) return false;
			if (prefix && !p.startsWith(prefix)) return false;
			if (included && !included(p) && !p.startsWith(cfg + "/")) return false;
			if (!isHiddenPath(p)) return true;
			if (p.startsWith(cfg + "/")) return this.s.syncConfigDir && !isHiddenPath(p.slice(cfg.length + 1));
			// .gitignore files (the vault's and its subfolders') sync when .gitignore support is on.
			if ((p === ".gitignore" || p.endsWith("/.gitignore")) && this.s.useGitignore && hiddenSyncable(p, cfg, true)) return true;
			return this.s.syncHidden && hiddenSyncable(p, cfg, this.s.syncHiddenNested);
		};
	}

	/**
	 * EXT-01: a lista de plugins apagada no repositório nunca é apagada aqui: o Obsidian abriria sem nenhum
	 * plugin, nem o GitFerry. Sem base ela conta como nunca sincronizada: fica no aparelho e sobe de novo.
	 */
	private keepPluginList(ctx: { base: Record<string, string>; remoteShas: Map<string, string>; skipPaths: Set<string> }) {
		const list = pluginListPath(this.host.app.vault.configDir);
		if (!ctx.base[list] || ctx.remoteShas.has(list) || ctx.skipPaths.has(list)) return;
		const base = { ...ctx.base };
		delete base[list];
		ctx.base = base;
	}

	/** Dry run: what would happen, without touching anything. */
	async preview(mode: SyncMode): Promise<Preview> {
		this.loadCodec();
		const ctx = await this.gather(false, {}, true, { mode });
		for (const [from, to] of ctx.caseRenames) this.rekey(ctx, from, to);
		this.keepPluginList(ctx);
		const plan = decide(ctx.base, ctx.localShas, ctx.remoteShas, mode, ctx.scope, { pushKeepsRemote: true });
		let decisions = await this.similarRenames(detectRenames(plan.decisions, ctx.base, ctx.localShas, ctx.remoteShas), ctx.base, ctx.localShas, ctx.remoteShas, { cache: ctx.cacheNext, remote: ctx.remote });
		decisions = await this.keepMovedOutOfScope(decisions, ctx.base, ctx, () => {});
		return { decisions, skipped: ctx.skipped, skipNotes: ctx.skipNotes, localShas: ctx.localShas, remoteShas: ctx.remoteShas, base: ctx.base };
	}

	/** Renomeado só na caixa das letras em outro aparelho, e agora aqui: a base troca de nome junto. */
	private tookCaseRename(from: string, to: string) {
		const sha = this.host.state.base[from];
		if (!sha) return;
		this.tookRemote(from, null);
		this.tookRemote(to, sha);
	}

	/** A local file now known under another name (case-only rename): move its baseline and local hash along. */
	private rekey(ctx: { base: Record<string, string>; localShas: Map<string, string>; eolSame: Set<string> }, from: string, to: string) {
		const base = { ...ctx.base };
		if (base[from]) {
			base[to] = base[from];
			delete base[from];
		}
		ctx.base = base;
		const l = ctx.localShas.get(from);
		if (l) {
			ctx.localShas.delete(from);
			ctx.localShas.set(to, l);
		}
		if (ctx.eolSame.delete(from)) ctx.eolSame.add(to);
	}

	/**
	 * A file moved out of this device's scope (device include/exclude patterns) looks deleted here, but it
	 * still exists: keep it in the repository instead of deleting it for every device. Only runs when
	 * there are deletions to check; candidates are found by size first, then confirmed by content.
	 */
	private async keepMovedOutOfScope(decisions: Decision[], base: Record<string, string>, skipped: SkipSink, keep: (path: string) => void): Promise<Decision[]> {
		const cands = decisions.filter((d) => d.kind === "delete-remote" && !d.renamedTo && base[d.path]);
		const ds = this.host.deviceScope?.();
		const narrowed = !!ds && (ds.include.some((x) => x.trim() && !x.trim().startsWith("#")) || ds.exclude.length > 0);
		if (!cands.length || !narrowed) return decisions;
		const kept = new Set<string>();
		// Already found on an earlier sync (same content as then): keep it without rescanning.
		const known = this.host.state.keptMoved ?? {};
		for (const d of cands) {
			if (known[d.path] && known[d.path] === base[d.path]) {
				kept.add(d.path);
				keep(d.path);
			}
		}
		const rest = cands.filter((d) => !kept.has(d.path));
		const shared = this.buildScope(false);
		const mine = this.buildScope(true);
		const bySize = new Map<number, string[]>();
		if (rest.length) for (const f of this.io.listVault((p) => shared(p) && !mine(p))) if (f.size > 0) bySize.set(f.size, [...(bySize.get(f.size) ?? []), f.path]);
		for (const d of rest) {
			// The size from the last sync that saw the file (empty files never count as a match).
			const size = this.host.state.cache[d.path]?.s;
			if (!size) continue;
			for (const p of bySize.get(size) ?? []) {
				let same = false;
				try {
					same = (await this.codec.storedSha(d.path, await this.io.read(p))) === base[d.path];
				} catch {
					same = false;
				}
				if (!same) continue;
				kept.add(d.path);
				keep(d.path);
				addSkip(skipped, d.path, "movedOutOfScope", { to: p });
				break;
			}
		}
		return kept.size ? decisions.filter((d) => !(d.kind === "delete-remote" && kept.has(d.path))) : decisions;
	}

	/**
	 * Vault files that look changed since the last sync: new, deleted, or with a different mtime/size
	 * than when last hashed. In-memory only (no reads, no network), so it is cheap enough for the UI.
	 */
	quickLocalPending(): string[] {
		const state = this.host.state;
		const scope = this.buildScope();
		const cfgPrefix = this.host.app.vault.configDir + "/";
		const seen = new Set<string>();
		const out: string[] = [];
		for (const f of this.io.listVault(scope)) {
			seen.add(f.path);
			const c = state.cache[f.path];
			// A file whose only change is CRLF <-> LF syncs as unchanged, so it isn't pending either.
			const eolOnly = this.s.ignoreLineEndingChanges && !!c?.n && state.baseNorm?.[f.path] === c.n;
			if (!c || c.m !== f.mtime || c.s !== f.size || (state.base[f.path] !== c.h && !eolOnly)) out.push(f.path);
		}
		for (const p of Object.keys(state.base)) {
			if (!seen.has(p) && !p.startsWith(cfgPrefix) && !isHiddenPath(p) && scope(p)) out.push(p);
		}
		return out;
	}

	private scopeSignature(): string {
		const ds = this.host.deviceScope?.();
		return JSON.stringify([
			this.s.excludePatterns,
			this.s.syncConfigDir,
			this.s.syncConfigDir ? configPatterns(this.s.configSync) : [],
			this.s.syncHidden,
			this.s.syncHiddenNested,
			this.s.useGitignore ? (this.host.gitignorePatterns?.() ?? []) : false,
			this.s.maxFileSizeMB,
			ds?.include ?? [],
			ds?.exclude ?? [],
			ds?.maxDownloadMB ?? 0,
			ds?.maxLocalMB ?? 0,
			[...(ds?.pinned ?? [])].sort(),
			this.host.extraExcludes?.() ?? [],
			[...(this.host.frontmatterScope?.()?.out ?? [])].sort(),
		]);
	}

	/**
	 * Renamed-and-edited files: pair leftover delete + add decisions by content similarity. Only text
	 * files are read, and only when their known size (local scan, remote listing) is small: a deleted
	 * video next to a new note must never download the video.
	 */
	private async similarRenames(
		decisions: Decision[],
		base: Record<string, string>,
		local: Map<string, string>,
		remote: Map<string, string>,
		sizes: { cache: SyncState["cache"]; remote: Map<string, RemoteEntry> | null },
	): Promise<Decision[]> {
		const texts = new Map<string, string | null>();
		const MAX = 2 * 1024 * 1024;
		// asText answers null for an empty buffer only when the extension isn't a text type.
		const textType = (p: string) => asText(p, new ArrayBuffer(0)) !== null;
		const known = (path: string) => {
			const all = [sizes.cache[path]?.s, sizes.remote?.get(path)?.size, this.host.state.cache[path]?.s].filter((x): x is number => typeof x === "number");
			return all.length ? Math.max(...all) : undefined;
		};
		return detectSimilarRenames(decisions, base, local, remote, {
			// A few other notes in the same folder on this device (small text files only), to tell template
			// lines from real content. Only read when a delete + add pair already looks similar.
			siblings: async (path, exclude) => {
				const slash = path.lastIndexOf("/");
				const dir = slash < 0 ? "" : path.slice(0, slash + 1);
				const dot = path.lastIndexOf(".");
				const ext = dot > slash ? path.slice(dot).toLowerCase() : "";
				const near = [...local.keys()]
					.filter((p) => p.startsWith(dir) && !p.slice(dir.length).includes("/") && !exclude.has(p) && (p.lastIndexOf(".") > p.lastIndexOf("/") ? p.slice(p.lastIndexOf(".")).toLowerCase() : "") === ext)
					.filter((p) => (known(p) ?? Infinity) <= 256 * 1024)
					.sort()
					.slice(-6);
				const out: string[] = [];
				for (const p of near) {
					try {
						const t = asText(p, await this.io.read(p));
						if (t !== null) out.push(t);
					} catch {
						/* unreadable: just one sibling fewer */
					}
				}
				return out;
			},
			text: async (side, path, sha) => {
				const key = `${side}:${path}:${sha}`;
				if (texts.has(key)) return texts.get(key)!;
				let t: string | null = null;
				const size = known(path);
				if (textType(path) && !(size !== undefined && size > MAX)) {
					try {
						let data: ArrayBuffer | null;
						if (side === "local") data = await this.io.read(path);
						else {
							const raw = await this.verifiedBlob(sha, path);
							// A large-file (LFS) pointer is tiny; the file behind it may not be.
							const ptr = parsePointer(raw);
							data = ptr && ptr.size > MAX ? null : await this.codec.decode(path, raw);
						}
						t = data && data.byteLength <= MAX ? asText(path, data) : null;
					} catch {
						t = null;
					}
				}
				texts.set(key, t);
				return t;
			},
		});
	}

	/** Content of a local file (for diffs). */
	readLocal(path: string): Promise<ArrayBuffer> {
		return this.io.read(path);
	}

	/** Decoded content of a remote blob of `path` (for diffs). */
	readBlob(path: string, sha: string): Promise<ArrayBuffer> {
		this.loadCodec();
		return this.blob(path, sha);
	}

	async run(mode: SyncMode, opts: SyncOptions = {}): Promise<SyncReport> {
		const outer = this.snap === null;
		if (outer) {
			this.snap = { ...this.host.settings };
			// One client for the whole sync: a settings change mid-sync can't redirect it to another repository.
			this.pinnedRemote = this.host.gh;
			this.pinnedCodec = this.host.codec?.() ?? PLAIN;
		}
		try {
			return await this.runWithRetries(mode, opts);
		} finally {
			if (outer) {
				this.snap = null;
				this.pinnedRemote = null;
				this.pinnedCodec = null;
			}
		}
	}

	/** This device's download limit for `path` in bytes (0 = none; pinned files have none). */
	private downloadLimit(path: string): number {
		const ds = this.host.deviceScope?.();
		if (!ds?.maxDownloadMB || ds.pinned?.includes(path)) return 0;
		return ds.maxDownloadMB * 1024 * 1024;
	}

	/**
	 * Keeps empty folders across devices with a three-way comparison of folder lists (last sync, this
	 * device, the repository). Off with encryption or a folder mapping (names would leak / not map).
	 * Returns the new list to upload, if it changed, and records the new baseline.
	 */
	private async syncEmptyFolders(mode: SyncMode, foldersSha: string | null | undefined, scope: (p: string) => boolean): Promise<{ upload: string | null; base: string[] } | null> {
		if (!this.s.keepEmptyFolders || this.codec.transformsPaths || this.opts.only || this.opts.defer?.size) return null;
		const state = this.host.state;
		let remote: string[] = [];
		if (foldersSha) {
			try {
				const parsed = JSON.parse(new TextDecoder().decode(await this.verifiedBlob(foldersSha, FOLDERS_PATH))) as unknown;
				if (Array.isArray(parsed)) remote = parsed.filter((x): x is string => typeof x === "string" && safePath(x));
			} catch {
				remote = [];
			}
		}
		// Entries outside this device's scope (another device's folders) are kept as they are.
		const base = new Set((state.baseFolders ?? []).filter(scope));
		const local = new Set(this.io.listEmptyFolders(scope));
		const R = new Set(remote.filter(scope));
		const next = new Set(remote);
		if (mode !== "pull") {
			for (const f of local) if (!base.has(f)) next.add(f); // made empty here
			for (const f of base) {
				// Deleted here, or no longer empty here (its files sync on their own): drop it from the list.
				if (!local.has(f) && R.has(f)) next.delete(f);
			}
		}
		if (mode !== "push") {
			for (const f of R) {
				if (base.has(f) || local.has(f)) continue;
				// A name this device can't create (Windows) is skipped; it stays in the list for the others.
				if (this.host.windows && portableNameProblem(f)) continue;
				try {
					await this.io.makeFolder(f);
					this.tookFolders([...(state.baseFolders ?? []), f]);
				} catch (e) {
					this.host.log(`Couldn't create empty folder ${f}: ${errMsg(e)}`);
				}
			}
			for (const f of base) {
				if (R.has(f) || !local.has(f)) continue;
				try {
					await this.io.removeEmptyFolder(f);
					this.tookFolders((state.baseFolders ?? []).filter((x) => x !== f));
				} catch (e) {
					this.host.log(`Couldn't remove empty folder ${f}: ${errMsg(e)}`);
				}
			}
		}
		const sorted = (x: Iterable<string>) => [...x].sort();
		const nextList = sorted(next);
		const changed = JSON.stringify(nextList) !== JSON.stringify(sorted(remote));
		// The new baseline is only stored together with the rest of the state, after the push succeeded.
		// The baseline is what this device actually has in common with the list. In push mode, folders that
		// exist only in the repository were never created here, so they stay out (else they'd look deleted).
		const newBase = mode === "pull" ? sorted(R) : mode === "push" ? nextList.filter((f) => local.has(f) || base.has(f)) : nextList;
		// Names this device skips (Windows) never exist here, so they stay out of its baseline too.
		const here = (f: string) => scope(f) && !(this.host.windows && portableNameProblem(f));
		return { upload: mode !== "pull" && changed ? JSON.stringify(nextList, null, 1) + "\n" : null, base: newBase.filter(here) };
	}

	/** O mesmo que tookRemote, para uma pasta vazia criada ou removida aqui por causa de outro aparelho. */
	private tookFolders(folders: string[]) {
		this.host.state.baseFolders = folders;
		this.host.state.dirty = true;
		this.unsavedBase = true;
	}

	/** Commit trailer: the device, and this plugin's version (the status panel warns about mixed versions). */
	private trailer(device: string): string {
		return `Device: ${device}` + (this.host.pluginVersion ? `\nPlugin: ${this.host.pluginVersion}` : "");
	}
	/** Commit author from settings, when both name and email are set. */
	private author(): { name: string; email: string } | undefined {
		const name = (this.s.authorName ?? "").trim();
		const email = (this.s.authorEmail ?? "").trim();
		return name && email ? { name, email } : undefined;
	}

	private get gh(): Remote {
		return this.pinnedRemote ?? this.host.gh;
	}

	/** Stop at a safe point when the plugin was unloaded, so a reloaded copy never syncs alongside this one. */
	private checkAlive() {
		if (this.host.isUnloaded?.()) throw new SyncCancelled("unloaded");
	}

	/**
	 * F2 (091): anota que o arquivo daqui já partiu da versão `sha` do repositório (null: já não existe lá),
	 * assim que ela foi aplicada no disco. Se o envio não termina, a tentativa seguinte (deste sync ou de
	 * outro) compara com essa versão. Com a base antiga, o que veio de outro aparelho pareceria uma edição
	 * feita aqui e seria publicado de volta por cima do que ele fez depois. Definida em runOnce.
	 */
	private tookRemote: (path: string, sha: string | null) => void = () => {};
	/** Algo foi anotado e ainda não está no disco. */
	private unsavedBase = false;

	private async runWithRetries(mode: SyncMode, opts: SyncOptions): Promise<SyncReport> {
		this.acceptRewind = false;
		this.unsavedBase = false;
		try {
			for (let attempt = 0; ; attempt++) {
				try {
					return await this.runOnce(mode, opts);
				} catch (e) {
					if (e instanceof NotFastForward && attempt < 3) {
						this.host.log("Remote moved during sync (another device pushed). Retrying.");
						continue;
					}
					if (e instanceof MarkedDuringSync && attempt < 3) {
						// Nada foi publicado: a tentativa seguinte lê a nota de novo e a deixa de fora.
						delete this.host.state.cache[e.notePath];
						this.host.log("A note was marked sync: false during the sync. Starting over without it.");
						continue;
					}
					if (e instanceof StaleRemote) {
						if (attempt < 3) {
							this.host.log(`${this.gh.label} returned an older branch state. Waiting and retrying.`);
							await sleep(2000 * (attempt + 1));
							continue;
						}
						if (!this.acceptRewind) {
							// Still older after waiting: the branch was really moved back (e.g. "undo last commit"
							// with a force-push). Compare from scratch, like after a rewritten history; nothing is deleted.
							this.host.log(`The ${this.gh.label} branch was moved back to an earlier commit. Comparing from scratch; nothing will be deleted.`);
							this.acceptRewind = true;
							continue;
						}
					}
					throw e;
				}
			}
		} finally {
			// O sync não terminou: sem gravar, fechar o app agora traria a base antiga de volta. Depois de
			// descarregado o plugin não grava, porque outra cópia dele já pode estar usando o arquivo.
			if (this.unsavedBase && !this.host.isUnloaded?.()) {
				await this.host.saveState().catch((e: unknown) => this.host.log(`Couldn't save the sync state: ${errMsg(e)}`));
			}
		}
	}

	/** F14: a opção `sync: false` está ligada (definido no começo de cada comparação). */
	private honorsMark = false;
	/**
	 * F14: o conteúdo desta nota, no disco ou numa aba aberta, diz `sync: false`. Só notas que o Obsidian
	 * indexa, como sempre foi: um .md em pasta oculta ou na de configuração segue as regras dela.
	 */
	private staysHere(path: string, data: ArrayBuffer): boolean {
		if (!this.honorsMark || !/\.md$/i.test(path) || isHiddenPath(path) || path.startsWith(this.host.app.vault.configDir + "/")) return false;
		const text = asText(path, data);
		if (text !== null && markedOff(text)) return true;
		// Digitado agora e ainda não salvo: o disco não tem o campo, mas a pessoa já o escreveu.
		return this.io.openTexts(path).some(markedOff);
	}

	private async normHash(path: string, data: ArrayBuffer, sha: string): Promise<string | undefined> {
		if (data.byteLength > EOL_MAX) return undefined;
		const text = asText(path, data);
		if (text === null) return undefined;
		if (!text.includes("\r\n")) return sha;
		return this.codec.storedSha(path, encodeText(text.replace(/\r\n/g, "\n")));
	}

	private async gather(initIfEmpty: boolean, opts: SyncOptions = {}, readOnly = false, how: { mode?: SyncMode; noFastPath?: boolean } = {}) {
		const state = this.host.state;
		if (state.repoKey !== this.repoKey) {
			this.host.log(`Repository changed to ${this.repoKey}. Starting from a fresh baseline (no deletions).`);
			Object.assign(state, emptyState(this.repoKey));
			delete state.seenHead;
		}
		// AUD-1: o head salvo vai para a URL do compare. O readState já recusa um head fora do formato,
		// mas o estado pode chegar à memória por outro caminho; aqui é a segunda camada. Recomeçar do
		// zero é o mesmo caminho seguro da troca de repositório: nada é apagado.
		if ((state.head != null && !isShaLike(state.head)) || (state.seenHead != null && !isShaLike(state.seenHead))) {
			this.host.log("The saved sync state has an invalid commit id. Starting from a fresh baseline (no deletions).");
			Object.assign(state, emptyState(this.repoKey));
			delete state.seenHead;
		}
		// Antes de tudo (inclusive da leitura local, que usa a base): resolver um envio anterior cuja
		// resposta se perdeu.
		if (state.pending !== undefined || state.orphans !== undefined) await this.settlePending();
		// F14: a decisão guardada para as telas não serve aqui.
		const fm = this.host.frontmatterScope?.(true);
		this.honorsMark = !!fm;
		const declared = this.buildScope();
		// Notas cujo conteúdo diz `sync: false` antes de o índice do Obsidian saber: fora do escopo, como as
		// que ele já conhece (a cópia do repositório fica como está).
		const marked = new Set<string>();
		const baseScope = (p: string) => !marked.has(p) && declared(p);
		const maxBytes = this.s.maxFileSizeMB * 1024 * 1024;
		// Issues #1/#2: limite deste aparelho para arquivos locais (20 MB no celular). Só vale quando é menor
		// que o global, e não vale para arquivos que a pessoa baixou sob demanda (escolha explícita dela).
		const localDs = this.host.deviceScope?.();
		const deviceMB = localDs?.maxLocalMB && localDs.maxLocalMB > 0 && localDs.maxLocalMB * 1024 * 1024 < maxBytes ? localDs.maxLocalMB : 0;
		const pinnedLocal = new Set(localDs?.pinned ?? []);
		const tooLarge = (path: string, size: number): boolean => {
			if (deviceMB && size > deviceMB * 1024 * 1024 && !pinnedLocal.has(path)) {
				skip(path, "deviceTooLarge", { mb: deviceMB });
				return true;
			}
			if (size > maxBytes) {
				skip(path, "localTooLarge", { mb: this.s.maxFileSizeMB });
				return true;
			}
			return false;
		};
		const skipped: string[] = [];
		const skipNotes: SkipNote[] = [];
		const sink: SkipSink = { skipped, skipNotes };
		const skipPaths = new Set<string>();
		const skip = (path: string, why: SkipCode, params: ErrParams = {}) => {
			addSkip(sink, path, why, params);
			skipPaths.add(path);
		};
		const scope = (p: string) => baseScope(p) && !skipPaths.has(p);
		for (const p of opts.defer ?? []) skip(p, "deferred");

		// ---- local ----
		// Vault file stats come from Obsidian's in-memory index, so listing is cheap; only files whose
		// mtime/size changed (or that vault events flagged) are re-hashed. The config dir is walked from
		// disk only on full scans or every few minutes. We yield to the UI regularly so it never freezes.
		const now = Date.now();
		const changes: LocalChanges = this.host.localChanges?.() ?? { full: true, paths: new Set() };
		const covered: LocalChanges = { full: changes.full, paths: new Set(changes.paths) };
		const full = covered.full || !state.lastFullScan || now - state.lastFullScan > this.s.fullScanMinutes * 60_000;
		// Files Obsidian doesn't index (settings folder, hidden files) are found by walking the disk.
		const walksDisk = this.s.syncConfigDir || this.s.syncHidden || this.s.useGitignore;
		// A download of community-plugins.json was adjusted to keep this plugin on: re-read it now, so the
		// repaired list is uploaded instead of waiting for the next settings-folder scan.
		const selfRepaired = this.io.selfRepaired;
		this.io.selfRepaired = false;
		if (selfRepaired) {
			// The cache describes the downloaded bytes, not the repaired file: forget it so it is re-hashed.
			delete state.cache[pluginListPath(this.host.app.vault.configDir)];
			state.dirty = true;
		}
		const configDue = walksDisk && (full || selfRepaired || now - state.lastConfigScan > CONFIG_SCAN_MS);
		const cfgPrefix = this.host.app.vault.configDir + "/";
		const onDisk = (p: string) => p.startsWith(cfgPrefix) || isHiddenPath(p);

		this.host.progress?.(t("p.scanning"));
		// Stored forms changed (e.g. LFS turned on): cached hashes are stale, recompute them once.
		const cacheValid = (state.codecFingerprint ?? "") === this.codec.fingerprint;
		const files = this.io.listVault(baseScope);
		const walkConfig = walksDisk && (configDue || !cacheValid);
		if (walkConfig) {
			if (this.s.syncConfigDir) files.push(...(await this.io.listConfig(baseScope)));
			if (this.s.syncHidden || this.s.useGitignore) files.push(...(await this.io.listHidden(baseScope)));
			// Inside normal folders: everything hidden (opt-in), or just .gitignore files. The folder walk
			// behind it is shared with the .gitignore loader and only repeated when folders changed, on a
			// full scan, or every 30 minutes.
			if (this.s.syncHidden && this.s.syncHiddenNested) files.push(...(await this.io.listNestedHidden(baseScope, undefined, { full })));
			else if (this.s.useGitignore) files.push(...(await this.io.listNestedHidden(baseScope, new Set([".gitignore"]), { full })));
		}
		const localShas = new Map<string, string>();
		const cacheNext: SyncState["cache"] = {};
		let unknownLocal = false;
		let hashed = 0;
		for (const f of files) {
			if (tooLarge(f.path, f.size)) {
				// AUD-27: lembrar o tamanho atual de um arquivo da base pulado aqui, para que renomeá-lo ou
				// apagá-lo depois continue suspenso. `m: -1` nunca bate com o arquivo: o registro jamais vale
				// como leitura (o hash guardado é o da base, não o do conteúdo atual).
				const old = state.cache[f.path];
				if (old && state.base[f.path] !== undefined) cacheNext[f.path] = { ...old, m: -1, s: f.size };
				continue;
			}
			const c = cacheValid ? state.cache[f.path] : undefined;
			if (c && c.m === f.mtime && c.s === f.size && !covered.paths.has(f.path)) {
				cacheNext[f.path] = c;
				localShas.set(f.path, c.h);
				continue;
			}
			const data = await this.io.read(f.path);
			if (this.staysHere(f.path, data)) {
				// Sem registro no cache: enquanto o índice não alcança, cada sync lê a nota de novo.
				marked.add(f.path);
				continue;
			}
			// O índice ainda não leu esta nota. O conteúdo já respondeu acima, a não ser que o cabeçalho cite
			// `sync` de um jeito que só o Obsidian entende: aí ela espera, com a base como estava.
			if (fm?.unknown.has(f.path) && mentionsSync(asText(f.path, data) ?? "")) {
				skip(f.path, "frontmatterPending");
				continue;
			}
			const h = await this.codec.storedSha(f.path, data);
			const n = await this.normHash(f.path, data, h);
			cacheNext[f.path] = n ? { m: f.mtime, s: f.size, h, n } : { m: f.mtime, s: f.size, h };
			localShas.set(f.path, h);
			if (++hashed % 25 === 0) await sleep(0);
		}
		if (walksDisk && !walkConfig) {
			for (const [p, c] of Object.entries(state.cache)) {
				if (!onDisk(p) || !baseScope(p) || localShas.has(p)) continue;
				if (!tooLarge(p, c.s)) {
					cacheNext[p] = c;
					localShas.set(p, c.h);
				}
			}
			// A synced settings-folder/hidden file the reused cache doesn't know (e.g. a conflict copy written
			// by an older version) is unknown until the next disk walk, not deleted: keep its baseline.
			for (const p of Object.keys(state.base)) {
				if (onDisk(p) && baseScope(p) && !localShas.has(p) && !skipPaths.has(p) && !state.cache[p]) {
					skipPaths.add(p);
					unknownLocal = true;
				}
			}
		}
		// AUD-27: um arquivo da base acima do limite deste aparelho que sumiu daqui (renomeado ou apagado)
		// fica com a sincronização SUSPENSA neste aparelho: este aparelho não consegue enviar o nome novo,
		// então também não propaga a exclusão do antigo. O repositório e os outros aparelhos ficam com ele.
		if (deviceMB) {
			for (const p of Object.keys(state.base)) {
				// Fixados (baixados sob demanda) também: renomeado aqui, o nome novo não é fixado e seria pulado,
				// então propagar a exclusão do antigo perderia o arquivo nos outros aparelhos.
				if (localShas.has(p) || skipPaths.has(p) || !baseScope(p)) continue;
				const c = state.cache[p];
				if (c && c.s > deviceMB * 1024 * 1024) {
					skip(p, "deviceTooLarge", { mb: deviceMB });
					// Continua suspenso nos próximos syncs (o registro nunca vale como leitura: m = -1).
					cacheNext[p] = { ...c, m: -1 };
				}
			}
		}
		if (!readOnly) {
			if (full) state.lastFullScan = now;
			if (configDue) state.lastConfigScan = now;
		}

		// ---- remote ----
		this.host.progress?.(t("p.checking", { host: this.gh.label }));
		let head = await this.gh.getRef(this.s.branch);
		// A branch we synced before has vanished (deleted, renamed, or the token lost access). Never treat
		// that as "the remote is empty": it would delete everything locally.
		if (!head && (state.head || Object.keys(state.base).length)) {
			throw new SyncError("branchMissing", { branch: this.s.branch, repo: `${this.s.owner}/${this.s.repo}` });
		}
		if (!head && initIfEmpty) head = await this.initRemote();

		// Safety: never act on a remote state older than the one we already synced, and never
		// infer deletions across a rewritten history.
		let base = state.base;
		// A file whose only change is CRLF <-> LF counts as unchanged.
		const eolSame = new Set<string>();
		if (this.s.ignoreLineEndingChanges) {
			for (const [p, l] of localShas) {
				const b = base[p];
				const n = cacheNext[p]?.n;
				if (b && l !== b && n && state.baseNorm?.[p] === n) {
					localShas.set(p, b);
					eolSame.add(p);
				}
			}
		}
		// F2: um sync que não terminou já aplicou coisas de um commit mais novo que o último sync; é a partir
		// dele que se reconhece um branch que voltou atrás.
		const lastSeen = state.seenHead ?? state.head;
		if (head && lastSeen && head !== lastSeen) {
			const rel = await this.gh.compare(lastSeen, head);
			if (rel === "behind" && !this.acceptRewind) throw new StaleRemote();
			if (rel === "behind" || rel === "diverged" || rel === "missing") {
				this.host.log("Remote history was rewritten (force-push?). Comparing from scratch; nothing will be deleted.");
				base = {};
			}
		}

		// Fast path: nothing changed anywhere since last sync.
		const baseInScope = Object.keys(state.base).filter((p) => scope(p) && !state.keptMoved?.[p]);
		const unchangedLocal = localShas.size === baseInScope.length && [...localShas].every(([p, h]) => state.base[p] === h);
		// Anything that changes what this device syncs (patterns, folders, limits, on-demand downloads)
		// must trigger a full comparison, even when nothing changed on either side.
		const scopeSig = this.scopeSignature();
		// A folder emptied or created here is a change too (its list lives in the repository).
		const foldersSame =
			!this.s.keepEmptyFolders || this.codec.transformsPaths || how.mode === "pull" || this.s.mode === "pull" ||
			JSON.stringify(this.io.listEmptyFolders(scope).sort()) === JSON.stringify([...(state.baseFolders ?? [])].filter(scope).sort());
		if (!how.noFastPath && head && head === state.head && unchangedLocal && foldersSame && !state.dirty && state.scopeSig === scopeSig) {
			return { scope, skipPaths, skipped, skipNotes, localShas, cacheNext, head, treeSha: null, remote: null, remoteShas: localShas, upToDate: true, base, eolSame, covered, remoteOnly: state.remoteOnly ?? {}, scopeSig, unknownLocal, caseRenames: [] as [string, string][] };
		}

		const remote = new Map<string, RemoteEntry>();
		const remoteShas = new Map<string, string>();
		const remoteOnly: SyncState["remoteOnly"] = {};
		let treeSha: string | null = null;
		let markerSha: string | null = null;
		let markerLegacy = false;
		let foldersSha: string | null = null;
		const winSkipped = new Set<string>();
		// Folder + extension of each skipped name: a note renamed (and edited) into it shares both.
		const winSkippedSpots = new Set<string>();
		const winBad: string[] = [];
		const spot = (p: string) => `${p.slice(0, Math.max(0, p.lastIndexOf("/")))}|${/\.[^./]*$/.exec(p)?.[0] ?? ""}`;
		this.metaShas = new Map();
		this.treePaths = new Map();
		this.blobHints = new Map();
		// Local files renamed on another device by letter case only: [local path, new remote path].
		const caseRenames: [string, string][] = [];
		const encNames: EncryptedNames = { found: false, opened: false };
		if (head) {
			treeSha = await this.gh.getCommitTree(head);
			const dsc = this.host.deviceScope?.();
			const deviceMax = (dsc?.maxDownloadMB ?? 0) * 1024 * 1024;
			const pinned = new Set(dsc?.pinned ?? []);
			const fold = (p: string) => p.normalize("NFC").toLowerCase();
			const lowerLocal = new Map([...localShas.keys()].map((p) => [fold(p), p]));
			const seenLower = new Map<string, string>();
			const listed: { raw: TreeEntry; vp: string }[] = [];
			const tree = await this.gh.listTree(treeSha);
			// The encryption marker of this vault: its own copy inside its repository folder, or (migration)
			// the root copy older versions wrote, when this vault is the encrypted one.
			const markerFile = this.markerPath;
			const picked = pickMarker(tree, this.repoSubdir, this.codec.has("enc:"));
			markerSha = picked.sha;
			markerLegacy = picked.legacy;
			if (picked.sha && !picked.legacy) this.metaShas.set(markerFile, picked.sha);
			for (const raw of tree) {
				if (raw.type === "blob") this.treePaths.set(raw.path, raw.sha);
				if (raw.path === FOLDERS_PATH) foldersSha = raw.sha;
				if (raw.path === FOLDERS_PATH) this.metaShas.set(raw.path, raw.sha);
				// Marker files are never vault files (neither this vault's nor the root copy).
				if (raw.path === MARKER_PATH || raw.path === markerFile) continue;
				if (raw.type !== "blob" || (raw.mode !== "100644" && raw.mode !== "100755")) continue;
				// Map the repository path back to a vault path (decrypt names, strip folder prefix).
				const vp = this.codec.transformsPaths ? await this.codec.decodePath(raw.path) : raw.path;
				if (vp !== null) listed.push({ raw, vp });
				if (raw.path.startsWith(this.repoSubdir) && looksEncryptedName(raw.path.slice(this.repoSubdir.length))) {
					encNames.found = true;
					if (vp !== null && this.codec.has("enc:")) encNames.opened = true;
				}
			}
			const remotePaths = new Set(listed.map((x) => x.vp));
			for (const { raw, vp } of listed) {
				const e = { ...raw, path: vp };
				if (!baseScope(e.path)) continue;
				if (!safePath(e.path)) {
					addSkip(sink, e.path, "unsafePath");
					continue;
				}
				if (this.host.windows && portableNameProblem(e.path)) {
					// Windows can't create this name; writing it would fail on every sync.
					skip(e.path, "windowsName");
					winSkipped.add(e.sha);
					winSkippedSpots.add(spot(e.path));
					winBad.push(e.path);
					continue;
				}
				if ((e.size ?? 0) > maxBytes) {
					skip(e.path, "remoteTooLarge", { mb: this.s.maxFileSizeMB });
					continue;
				}
				const lower = fold(e.path);
				const localTwin = lowerLocal.get(lower);
				// Same name in another Unicode form (macOS/iOS store NFD, other systems NFC): the same file.
				// Local IO and the baseline use the local spelling, remote operations the repository path.
				if (localTwin && localTwin !== e.path && localTwin.normalize("NFC") === e.path.normalize("NFC") && !remotePaths.has(localTwin) && !seenLower.has(lower)) {
					e.path = localTwin;
				}
				// Big and not on this device: leave it in the repository, unless this device had it at the
				// last sync (then it was deleted or renamed here, and that must reach the repository).
				const wasHere = !!state.base[e.path] && !state.remoteOnly?.[e.path];
				if (deviceMax && (e.size ?? 0) > deviceMax && !localShas.has(e.path) && !pinned.has(e.path) && !wasHere) {
					skip(e.path, "onDemand");
					remoteOnly[e.path] = { sha: e.sha, size: e.size ?? 0 };
					continue;
				}
				const other = seenLower.get(lower) ?? (localTwin && localTwin !== e.path ? localTwin : undefined);
				// (Not when the exact spelling also exists here: then it is a separate local file, not a rename.)
				if (other && !seenLower.has(lower) && !state.base[e.path] && state.base[other] && !remotePaths.has(other) && !localShas.has(e.path)) {
					// The local file is gone from the repository and a new path differing only by letter case
					// appeared: renamed by case on another device. Rename here too instead of deleting it.
					if (how.mode === "push") {
						skip(e.path, "caseRenamedFrom", { other });
						skip(other, "caseRenamedTo", { other: e.path });
						continue;
					}
					caseRenames.push([other, e.path]);
				} else if (other && (seenLower.has(lower) || !state.base[e.path])) {
					skip(e.path, other.normalize("NFC") === e.path.normalize("NFC") ? "unicodeClash" : "caseClash", { other });
					continue;
				}
				seenLower.set(lower, e.path);
				remote.set(e.path, { sha: e.sha, mode: e.mode, raw: raw.path, size: e.size });
				// Where the blob lives, for hosts that can't send big files through their blob API.
				if (head) this.blobHints.set(e.sha, { path: raw.path, ref: head, size: e.size });
				remoteShas.set(e.path, e.sha);
			}
		}
		// Encryption: refuse to read an encrypted repo without the key, or to mix keys.
		if (this.host.checkEncryption && !readOnly) this.markerToAdd = await this.host.checkEncryption(head ? markerSha : null, encNames);
		else if (this.host.checkEncryption) await this.host.checkEncryption(head ? markerSha : null, encNames);
		// Migration: this vault's marker was only at the repository root. Its next commit writes a copy into
		// the vault's own folder (the root copy is left for other devices still on an older version).
		if (markerLegacy && markerSha && !readOnly && !this.markerToAdd && this.codec.has("enc:")) {
			this.markerToAdd = new TextDecoder().decode(await this.gh.getBlob(markerSha));
		}
		// Renamed elsewhere to a name Windows can't store: the old name looks deleted remotely. Keep the
		// note here (skip its old path too) instead of trashing it.
		// Renamed and edited at once: same folder and type as a name that is NEW in this sync (a name
		// seen before can't explain a later deletion). Such notes stay kept while that name exists.
		const seen = new Set(state.winSeen ?? []);
		const newSpots = new Set(winBad.filter((p) => !seen.has(p)).map(spot));
		const winKept: Record<string, string> = {};
		if (winSkipped.size) {
			for (const [p, sha] of Object.entries(base)) {
				if (remoteShas.has(p) || skipPaths.has(p)) continue;
				if (winSkipped.has(sha)) skip(p, "winRenamed");
				else if (newSpots.has(spot(p)) || (state.winKept?.[p] && winSkippedSpots.has(spot(p)))) {
					skip(p, "winMaybeRenamed");
					winKept[p] = spot(p);
				}
			}
		}
		const win = head ? { seen: winBad, kept: winKept } : undefined;
		if (opts.only) {
			// "Sync current file": every other path keeps its baseline and is left for a later sync.
			for (const p of new Set([...localShas.keys(), ...remoteShas.keys(), ...Object.keys(base)])) if (!opts.only.has(p)) skipPaths.add(p);
		}
		for (const p of skipPaths) {
			localShas.delete(p);
			remoteShas.delete(p);
			remote.delete(p);
		}
		return { scope, skipPaths, skipped, skipNotes, localShas, cacheNext, head, treeSha, remote, remoteShas, upToDate: false, base, eolSame, covered, remoteOnly, scopeSig, unknownLocal, caseRenames, foldersSha, win };
	}

	/**
	 * Issue #2 (commit fantasma). O sync anterior gravou `pending` antes de mover o branch e não chegou a
	 * terminar. Se o branch está no commit pendente, ou num commit que o contém (outro aparelho publicou
	 * em cima), aquele envio chegou ao GitHub: a base dele passa a valer. Se não está, o envio não chegou
	 * e o registro sai de `pending`. Se o GitHub não responde, o erro sobe e nada muda: falhar ao conferir
	 * não é motivo para esquecer.
	 *
	 * AUD-7: um registro que não chegou, com o branch ainda no ponto de partida (`parent`), pode ter o
	 * PATCH em voo (cortado pelo tempo limite, a requisição continua na rede). Ele vira "órfão possível"
	 * em `orphans` e é conferido nos syncs seguintes, inclusive na repetição depois de um PATCH recusado,
	 * que é quando um órfão atrasado aparece. Um órfão só pode chegar enquanto o branch está no `parent`
	 * dele (senão o GitHub recusa o PATCH, que não é forçado) e só vale na mesma base (`from`).
	 */
	private async settlePending(): Promise<void> {
		const state = this.host.state;
		const p: unknown = state.pending;
		let current: PendingPush | null = null;
		if (p !== undefined) {
			if (isPendingPush(p) && p.from === state.head) current = p;
			else this.host.log("Ignored a record of an unfinished sync that doesn't match this device's last sync.");
		}
		// Só órfãos bem formados (shas e caminhos validados antes de qualquer requisição) e da base atual.
		let orphans = (Array.isArray(state.orphans) ? (state.orphans as unknown[]) : []).filter((o): o is PendingPush => isPendingPush(o) && o.from === state.head).slice(-MAX_ORPHANS);
		if (!current && !orphans.length) {
			delete state.pending;
			delete state.orphans;
			return;
		}
		const head = await this.gh.getRef(this.s.branch);
		// O registro atual primeiro, depois os órfãos do mais novo para o mais velho.
		for (const rec of [...(current ? [current] : []), ...[...orphans].reverse()]) {
			if (!(await this.contains(head, rec.commit, rec.parent))) continue;
			state.head = rec.commit;
			delete state.seenHead;
			state.base = { ...rec.base };
			if (rec.baseFolders) state.baseFolders = [...rec.baseFolders];
			// Compara tudo uma vez (o atalho "nada mudou" não vale para uma base adotada).
			state.dirty = true;
			this.host.log(
				rec === current
					? `The previous sync reached ${this.gh.label} although its answer was lost (commit ${rec.commit.slice(0, 7)}). Continuing from it.`
					: `An earlier sync whose answer timed out reached ${this.gh.label} late (commit ${rec.commit.slice(0, 7)}). Continuing from it.`,
			);
			delete state.pending;
			delete state.orphans;
			return;
		}
		if (current) this.host.log(`The previous sync didn't reach ${this.gh.label}; its changes will be sent again.`);
		// Só pode chegar ainda quem parte do commit em que o branch está agora.
		orphans = [...orphans, ...(current ? [current] : [])].filter((o) => o.parent === head).slice(-MAX_ORPHANS);
		delete state.pending;
		if (orphans.length) state.orphans = orphans;
		else delete state.orphans;
	}

	/** Órfãos que não valem mais porque o aparelho mudou de base (fim de um sync que terminou). */
	private pruneOrphans(): void {
		const state = this.host.state;
		const kept = Array.isArray(state.orphans) ? state.orphans.filter((o) => isPendingPush(o) && o.from === state.head) : [];
		if (kept.length) state.orphans = kept.slice(-MAX_ORPHANS);
		else delete state.orphans;
	}

	/**
	 * O branch está em `commit`, ou num commit que o contém (outro aparelho publicou em cima)? Usado
	 * depois de uma resposta perdida: no registro pendente (028) e nas operações fora do sync (AUD-3).
	 * Branch ainda em `parent`: o movimento não aconteceu. Erro do GitHub ao conferir: sobe.
	 */
	private async reached(commit: string, parent: string): Promise<boolean> {
		return this.contains(await this.gh.getRef(this.s.branch), commit, parent);
	}

	private async contains(head: string | null, commit: string, parent: string): Promise<boolean> {
		if (head === commit) return true;
		if (!head || head === parent) return false;
		return (await this.gh.compare(commit, head)) === "ahead";
	}

	/**
	 * AUD-3 (028): restaurar versão, atualizar a criptografia e remover arquivos sem criptografia movem o
	 * branch fora do sync, sem registro pendente. Se a resposta do PATCH se perde (rede ou tempo limite)
	 * depois de o commit novo existir, confere no GitHub antes de mostrar erro: se o branch chegou ao
	 * commit, a operação deu certo e é tratada como tal (na atualização da criptografia isso importa: o
	 * aparelho só troca de formato se o GitHub trocou). Recusa por outro aparelho ter publicado antes
	 * (NotFastForward) não é resposta perdida e sobe como está. Se a conferência também falha, vale o
	 * erro original.
	 */
	private async commitConfirmingMove(req: CommitRequest): Promise<CommitResult> {
		// O sha só é conhecido dentro do beforeMove (o commit novo já existe, o branch ainda não se moveu).
		const box: { sha: string | null } = { sha: null };
		const before = req.beforeMove;
		try {
			return await this.gh.commit({
				...req,
				beforeMove: async (sha) => {
					await before?.(sha);
					box.sha = sha;
				},
			});
		} catch (e) {
			const sha = box.sha;
			if (sha === null || e instanceof NotFastForward) throw e;
			const landed = await this.reached(sha, req.parent).catch(() => false);
			if (!landed) throw e;
			this.host.log(`The answer to moving the branch was lost, but ${this.gh.label} applied it (commit ${sha.slice(0, 7)}).`);
			return { sha, fastForward: true };
		}
	}

	private async initRemote(): Promise<string> {
		const repo = await this.gh.getRepo();
		if (!repo) throw new SyncError("repoNotFound", { repo: `${this.s.owner}/${this.s.repo}` });
		const otherHead = repo.default_branch !== this.s.branch ? await this.gh.getRef(repo.default_branch) : null;
		if (otherHead) {
			await this.gh.createRef(`refs/heads/${this.s.branch}`, otherHead);
			this.host.log(`Created branch ${this.s.branch} from ${repo.default_branch}.`);
		} else {
			const content = "# Managed by GitFerry. Keeps git clients from rewriting line endings.\n* -text\n";
			await this.gh.putFile(".gitattributes", "Initialise vault repository", arrayBufferToBase64(encodeText(content)), this.s.branch);
			this.host.log("Initialised empty repository.");
		}
		const head = await this.gh.getRef(this.s.branch);
		if (!head) throw new SyncError("initFailed");
		return head;
	}

	private async runOnce(mode: SyncMode, opts: SyncOptions): Promise<SyncReport> {
		const host = this.host;
		const state = host.state;
		this.opts = opts;
		this.loadCodec();
		this.markerToAdd = null;
		const report: SyncReport = {
			mode,
			upToDate: false,
			downloaded: [],
			deletedLocal: [],
			uploaded: [],
			deletedRemote: [],
			merged: [],
			renamed: [],
			conflictCopies: [],
			skipped: [],
			errors: [],
			commit: null,
		};

		const ctx = await this.gather(mode !== "pull", opts, false, { mode });
		this.checkAlive();
		report.skipped = ctx.skipped;
		report.skipNotes = ctx.skipNotes;
		const cacheNext = ctx.cacheNext;
		const maxBytes = this.s.maxFileSizeMB * 1024 * 1024;

		if (ctx.upToDate) {
			report.upToDate = true;
			delete state.pending;
			this.pruneOrphans();
			state.cache = cacheNext;
			state.codecFingerprint = this.codec.fingerprint;
			state.lastSync = Date.now();
			await host.saveState();
			host.markLocalChangesSynced?.(ctx.covered);
			return report;
		}

		const remote = ctx.remote ?? new Map<string, RemoteEntry>();
		// ctx.base pode ser o próprio objeto do estado: esta comparação continua com a base do começo.
		state.base = { ...state.base };
		state.baseNorm = { ...state.baseNorm };
		this.tookRemote = (path, sha) => {
			const c = cacheNext[path];
			// O hash sem quebras de linha tem de ser o da mesma versão, ou voltar ao texto antigo não
			// contaria como edição.
			if (sha && c?.h === sha && c.n) state.baseNorm[path] = c.n;
			else delete state.baseNorm[path];
			if (sha) state.base[path] = sha;
			else delete state.base[path];
			if (ctx.head && ctx.head !== state.head) state.seenHead = ctx.head;
			// Só um sync completo confere o resto: o atalho "nada mudou" não vale até lá.
			state.dirty = true;
			this.unsavedBase = true;
		};
		// The next value of state.dirty; only stored with the rest of the state once this sync succeeded.
		let dirtyNext = false;
		// Some remote changes are deliberately left for later (push mode, "sync current file", deferred
		// in review, delete guard): the next sync must compare fully instead of taking the fast path.
		let behind = ctx.unknownLocal || !!opts.only || !!opts.defer?.size;

		// A folder renamed by letter case only on another device (Notes/ → notes/): when every file of the
		// folder here moves with it, rename the folder itself. Renaming the files one by one would leave
		// the old folder name on a case-insensitive disk, and the files would never really move.
		const caseRenames = await this.renameCaseFolders(ctx, cacheNext, report);

		// Renamed by letter case only on another device: rename the local file first (nothing is deleted),
		// then compare it under its new name like any other file.
		for (const [from, to] of caseRenames) {
			try {
				const c = cacheNext[from];
				const st = await this.io.stat(from);
				if (!c || !st || st.mtime !== c.m || st.size !== c.s) throw new EditedDuringSync(from);
				await this.io.rename(from, to);
				const moved = await this.io.stat(to);
				if (moved) cacheNext[to] = { ...c, m: moved.mtime, s: moved.size };
				delete cacheNext[from];
				this.rekey(ctx, from, to);
				this.tookCaseRename(from, to);
				report.renamed.push(`${from} → ${to}`);
			} catch (e) {
				// Leave both names as they are and try again next time.
				for (const p of [from, to]) {
					ctx.skipPaths.add(p);
					ctx.localShas.delete(p);
					ctx.remoteShas.delete(p);
					remote.delete(p);
				}
				addSkip(report, to, "caseRenameFailed", { from, error: localizeError(e, this.gh.label) }, { from, error: errMsg(e) });
				behind = true;
			}
		}

		this.keepPluginList(ctx);
		const plan = decide(ctx.base, ctx.localShas, ctx.remoteShas, mode, ctx.scope, { pushKeepsRemote: true });
		let decisions = await this.similarRenames(detectRenames(plan.decisions, ctx.base, ctx.localShas, ctx.remoteShas), ctx.base, ctx.localShas, ctx.remoteShas, { cache: cacheNext, remote });

		// Paths skipped for size/case keep their old base so they are not seen as deleted later. The base
		// of THIS comparison: after a rewritten history it is empty, and an old entry kept here would make
		// the file look deleted remotely on the next sync.
		const next: Record<string, string> = { ...plan.settled };
		const keepBase = (p: string) => {
			if (ctx.base[p]) next[p] = ctx.base[p];
			else delete next[p];
		};
		for (const p of ctx.skipPaths) if (ctx.base[p]) next[p] = ctx.base[p];
		decisions = await this.keepMovedOutOfScope(decisions, ctx.base, report, (p) => {
			next[p] = ctx.base[p];
			(state.keptMoved ??= {})[p] = ctx.base[p];
		});
		if ("win" in ctx && ctx.win) {
			state.winSeen = ctx.win.seen.length ? ctx.win.seen : undefined;
			state.winKept = Object.keys(ctx.win.kept).length ? ctx.win.kept : undefined;
		}
		// Forget kept files that came back into scope, changed, or left the repository.
		for (const p of Object.keys(state.keptMoved ?? {})) {
			if (ctx.localShas.has(p) || !ctx.base[p] || ctx.remoteShas.get(p) !== state.keptMoved![p]) delete state.keptMoved![p];
		}

		// ---- delete guard ----
		const delLocal = decisions.filter((d) => d.kind === "delete-local").map((d) => d.path);
		// Renames are not deletions.
		const delRemote = decisions.filter((d) => d.kind === "delete-remote" && !d.renamedTo).map((d) => d.path);
		const total = delLocal.length + delRemote.length;
		const baseCount = Object.keys(state.base).length;
		const limit = Math.max(this.s.deleteGuardMin, Math.ceil((baseCount * this.s.deleteGuardPercent) / 100));
		if (this.s.deleteGuardEnabled && total > limit) {
			const choice = await host.confirmDeletes(delLocal, delRemote);
			if (choice === "cancel") throw new SyncCancelled("guardCancelled");
			if (choice === "skip") {
				report.guardKept = [...delLocal, ...delRemote];
				for (const d of decisions) {
					if (d.kind === "delete-local" || d.kind === "delete-remote") keepBase(d.path);
				}
				decisions = decisions.filter((d) => d.kind !== "delete-local" && d.kind !== "delete-remote");
				behind = true;
			}
		}

		// The user may keep editing while a sync runs. Before replacing or deleting a local file, check it
		// is still exactly what was scanned; otherwise leave it for the next sync (where it becomes a
		// normal conflict) instead of overwriting the new edit.
		const scanned: SyncState["cache"] = { ...cacheNext };
		let editedDuringSync = false;
		this.assertUnchanged = async (path: string) => {
			const st = await this.io.stat(path);
			const c = scanned[path];
			const changed = c ? !st || st.mtime !== c.m || st.size !== c.s : st !== null;
			if (changed) throw new EditedDuringSync(path);
		};

		const uploads: Upload[] = [];
		const remoteDeletes: string[] = [];
		const renames: string[] = [];
		const device = host.deviceName();

		const recordWrite = async (path: string, sha: string, data?: ArrayBuffer) => {
			const st = await this.io.stat(path);
			if (!st) return;
			const n = data ? await this.normHash(path, data, sha) : undefined;
			cacheNext[path] = n ? { m: st.mtime, s: st.size, h: sha, n } : { m: st.mtime, s: st.size, h: sha };
		};
		const queueUpload = async (path: string, data?: ArrayBuffer, sha?: string, published = false) => {
			const hash = sha ?? (await this.codec.storedSha(path, data ?? (await this.io.read(path))));
			uploads.push({ path, data, sha: hash, published, mode: remote.get(path)?.mode ?? "100644", size: data?.byteLength ?? cacheNext[path]?.s });
		};
		const fail = (path: string, e: unknown) => {
			if (e instanceof EditedDuringSync) {
				editedDuringSync = true;
				addSkip(report, path, "editedDuringSync");
				keepBase(path);
				return;
			}
			report.errors.push(`${path}: ${errMsg(e)}`);
			host.log(`Error on ${path}: ${errMsg(e)}`);
			keepBase(path);
		};

		// ---- apply simple decisions (parallel) ----
		const simple = decisions.filter((d) => d.kind !== "conflict" && d.kind !== "rename-merge");
		let done = 0;
		const downloads = simple.filter((d) => d.kind === "download" || d.kind === "adopt-remote-edit").length;
		// Empty folders are pruned once all parallel writes are done: pruning inside the pool could trash a
		// folder another download is writing into at that moment.
		await this.io.deferPruning(() => pool(simple, 4, async (d) => {
			try {
				switch (d.kind) {
					case "move-local": {
						await this.assertUnchanged(d.path);
						if (!(await this.io.stat(d.from))) {
							// The old file vanished meanwhile: fall back to a plain download.
							const data = await this.blob(d.path, d.sha);
							await this.io.write(d.path, data);
							await recordWrite(d.path, d.sha, data);
						} else {
							// Renamed and edited remotely: fetch the new content first, so a failed download
							// leaves the file untouched under its old name instead of renamed with old content.
							const data = d.replace ? await this.blob(d.path, d.sha) : null;
							await this.assertUnchanged(d.from);
							await this.io.rename(d.from, d.path);
							if (data) {
								await this.io.write(d.path, data);
								await recordWrite(d.path, d.sha, data);
							} else {
								const old = cacheNext[d.from];
								const st = await this.io.stat(d.path);
								if (st) cacheNext[d.path] = { m: st.mtime, s: st.size, h: d.upload ?? d.sha, ...(old?.n ? { n: old.n } : {}) };
							}
						}
						delete cacheNext[d.from];
						delete next[d.from];
						next[d.path] = d.sha;
						this.tookRemote(d.from, null);
						this.tookRemote(d.path, d.sha);
						if (d.upload) await queueUpload(d.path, undefined, d.upload);
						report.renamed.push(`${d.from} → ${d.path}`);
						break;
					}
					case "adopt-remote-edit": {
						const data = await this.blob(d.path, d.sha);
						await this.assertUnchanged(d.path);
						await this.io.write(d.path, data);
						await recordWrite(d.path, d.sha, data);
						await queueUpload(d.path, data, d.sha, true);
						// No repositório o arquivo ainda tem o nome antigo: é lá que a versão recebida fica anotada.
						this.tookRemote(d.from, d.sha);
						remoteDeletes.push(d.from);
						renames.push(`${d.from} → ${d.path}`);
						report.renamed.push(`${d.from} → ${d.path} (with edits from ${this.gh.label})`);
						host.progress?.(t("p.downloading", { done: ++done, total: downloads }));
						break;
					}
					case "download": {
						const raw = await this.verifiedBlob(d.sha, d.path);
						// A large-file (LFS) pointer looks tiny in the listing; its real size decides.
						const ptr = parsePointer(raw);
						if (ptr && maxBytes > 0 && ptr.size > maxBytes) {
							// Same as a too-large file in the listing: skipped, its baseline left as it was.
							addSkip(report, d.path, "remoteTooLarge", { mb: this.s.maxFileSizeMB });
							ctx.skipPaths.add(d.path);
							keepBase(d.path);
							break;
						}
						const limit = this.downloadLimit(d.path);
						if (ptr && limit && ptr.size > limit) {
							addSkip(report, d.path, "onDemand");
							if (!(await this.io.stat(d.path))) ctx.remoteOnly[d.path] = { sha: d.sha, size: ptr.size };
							keepBase(d.path);
							break;
						}
						const data = await this.codec.decode(d.path, raw);
						await this.assertUnchanged(d.path);
						await this.io.write(d.path, data);
						await recordWrite(d.path, d.sha, data);
						next[d.path] = d.sha;
						this.tookRemote(d.path, d.sha);
						report.downloaded.push(d.path);
						host.progress?.(t("p.downloading", { done: ++done, total: downloads }));
						break;
					}
					case "delete-local":
						await this.assertUnchanged(d.path);
						await this.io.remove(d.path);
						delete next[d.path];
						delete cacheNext[d.path];
						this.tookRemote(d.path, null);
						report.deletedLocal.push(d.path);
						break;
					case "upload":
						// Push mode, changed on both sides: the repository's version is saved as a copy first.
						// If that fails, nothing is uploaded either (the repository keeps its version for now).
						if (d.keepRemote) await this.keepRemoteCopy(d.path, d.keepRemote, device, remote, report, queueUpload, recordWrite);
						await queueUpload(d.path, undefined, d.sha);
						if (d.renamedFrom) {
							renames.push(`${d.renamedFrom} → ${d.path}`);
							report.renamed.push(`${d.renamedFrom} → ${d.path}`);
						}
						break;
					case "delete-remote":
						remoteDeletes.push(d.path);
						break;
				}
			} catch (e) {
				fail(d.path, e);
				// A rename that didn't happen leaves the old path as it was: keep its baseline too, or the
				// untouched old file would read as new here next time and be uploaded again.
				if ((d.kind === "move-local" || d.kind === "adopt-remote-edit") && ctx.base[d.from]) next[d.from] = ctx.base[d.from];
			}
		}));

		// ---- conflicts (sequential, may prompt) ----
		for (const d of decisions) {
			if (d.kind !== "conflict" && d.kind !== "rename-merge") continue;
			try {
				if (d.kind === "conflict") await this.resolveConflict(d, mode, device, next, report, queueUpload, recordWrite);
				else await this.renameMerge(d, device, next, cacheNext, report, remoteDeletes, renames, queueUpload, recordWrite);
			} catch (e) {
				fail(d.path, e);
				if (d.kind === "rename-merge" && ctx.base[d.from]) next[d.from] = ctx.base[d.from];
			}
		}

		// ---- empty folders (.vault-sync/folders.json) ----
		const foldersUpdate = await this.syncEmptyFolders(mode, ctx.foldersSha, ctx.scope).catch((e: unknown) => {
			host.log(`Empty folders not synced: ${errMsg(e)}`);
			return null;
		});

		// ---- push one atomic commit ----
		// Content identical to GitHub (e.g. a merge that equals the remote) needs no upload.
		for (let i = uploads.length - 1; i >= 0; i--) {
			const u = uploads[i];
			if (remote.get(u.path)?.sha === u.sha) {
				next[u.path] = u.sha;
				uploads.splice(i, 1);
			}
		}
		let newHead = ctx.head;
		const folderUpsert = foldersUpdate?.upload ?? null;
		if (mode !== "pull" && (uploads.length || remoteDeletes.length || folderUpsert !== null) && ctx.head && ctx.treeSha) {
			this.checkAlive();
			const parent = ctx.head;
			const pushed = await this.push(ctx.head, ctx.treeSha, uploads, remoteDeletes, remote, device, renames, folderUpsert, async (sha) => {
				// Issue #2: a mesma base que este sync gravaria no fim, guardada antes de mover o branch.
				const pendingBase = { ...next };
				for (const u of uploads) pendingBase[u.path] = u.sha;
				for (const p of remoteDeletes) delete pendingBase[p];
				state.pending = { from: state.head, parent, commit: sha, base: pendingBase, ...(foldersUpdate ? { baseFolders: [...foldersUpdate.base] } : {}) };
				await host.saveState();
			});
			newHead = pushed.sha;
			// If the host merged us onto a newer head, our baseline is incomplete: compare fully next time.
			if (!pushed.fastForward) dirtyNext = true;
			report.commit = newHead;
			const renamedTargets = new Set(renames.map((r) => r.split(" → ")[1]));
			const renamedSources = new Set(renames.map((r) => r.split(" → ")[0]));
			for (const u of uploads) {
				next[u.path] = u.sha;
				if (!report.merged.includes(u.path) && !report.conflictCopies.includes(u.path) && !renamedTargets.has(u.path)) report.uploaded.push(u.path);
			}
			for (const p of remoteDeletes) {
				delete next[p];
				if (!renamedSources.has(p)) report.deletedRemote.push(p);
			}
		}

		// ---- conflicts sent as a pull request (team shared folders) ----

		// Anything whose new baseline isn't what the repository holds (e.g. remote edits kept out in push
		// mode) still has to be synced: never let the "nothing changed" fast path hide it.
		const pushed = new Set(report.commit ? [...uploads.map((u) => u.path), ...remoteDeletes] : []);
		for (const p of new Set([...ctx.remoteShas.keys(), ...Object.keys(next)])) {
			if (behind) break;
			if (ctx.skipPaths.has(p) || ctx.remoteOnly[p] || pushed.has(p)) continue;
			if (next[p] !== ctx.remoteShas.get(p)) behind = true;
		}

		const baseNorm: Record<string, string> = {};
		for (const [p, sha] of Object.entries(next)) {
			const c = cacheNext[p];
			if (c?.n && (c.h === sha || ctx.eolSame.has(p))) baseNorm[p] = c.n;
			else if (state.baseNorm?.[p] && state.base[p] === sha) baseNorm[p] = state.baseNorm[p];
		}

		state.head = newHead;
		delete state.seenHead;
		state.base = next;
		delete state.pending;
		this.pruneOrphans();
		if (foldersUpdate) state.baseFolders = foldersUpdate.base;
		state.remoteOnly = ctx.remoteOnly;
		state.scopeSig = ctx.scopeSig;
		state.codecFingerprint = this.codec.fingerprint;
		state.baseNorm = baseNorm;
		state.cache = cacheNext;
		state.lastSync = Date.now();
		state.dirty = dirtyNext || behind || editedDuringSync || report.errors.length > 0;
		this.unsavedBase = false;
		await host.saveState();
		host.markLocalChangesSynced?.(ctx.covered);
		return report;
	}

	/**
	 * Push mode, both sides changed `path`: saves the repository's version as a conflict copy next to it
	 * (uploaded too, so every device sees both), before this device's version replaces it in the
	 * repository. The local file itself is left alone. A version too large for this device stays in the
	 * repository's history instead.
	 */
	private async keepRemoteCopy(
		path: string,
		sha: string,
		device: string,
		remote: Map<string, RemoteEntry>,
		report: SyncReport,
		queueUpload: (path: string, data?: ArrayBuffer, sha?: string, published?: boolean) => Promise<void>,
		recordWrite: (path: string, sha: string, data?: ArrayBuffer) => Promise<void>,
	): Promise<void> {
		const maxBytes = this.s.maxFileSizeMB * 1024 * 1024;
		const limit = this.downloadLimit(path);
		const listed = remote.get(path)?.size ?? 0;
		const raw = limit && listed > limit ? null : await this.verifiedBlob(sha, path);
		const ptr = raw ? parsePointer(raw) : null;
		const size = ptr ? ptr.size : listed;
		if (!raw || (maxBytes > 0 && size > maxBytes) || (limit && size > limit)) {
			addSkip(report, path, "pushCopyTooLarge", { host: this.gh.label });
			this.host.log(`Push only: ${path} changed in ${this.gh.label} too; its version is too large to copy here and stays in the repository's history.`);
			return;
		}
		const data = await this.codec.decode(path, raw);
		const copy = await this.freeCopyPath(path, this.gh.label);
		await this.io.write(copy, data);
		// Recorded like any scanned file (see renameMerge), so the copy never reads as deleted later.
		const copySha = await this.codec.storedSha(copy, data);
		await recordWrite(copy, copySha, data);
		await queueUpload(copy, data, copySha, true);
		report.conflictCopies.push(copy);
		// The repository's version is saved in the copy: a retried push doesn't copy it again.
		this.tookRemote(path, sha);
		this.host.log(`Push only: ${path} changed here and in ${this.gh.label}; uploaded this device's version (${device}) and kept the ${this.gh.label} version as "${copy}".`);
	}

	/** One side renamed (and edited) a file that the other side edited: merge both under the new name. */
	private async renameMerge(
		d: Extract<Decision, { kind: "rename-merge" }>,
		device: string,
		next: Record<string, string>,
		cacheNext: SyncState["cache"],
		report: SyncReport,
		remoteDeletes: string[],
		renames: string[],
		queueUpload: (path: string, data?: ArrayBuffer, sha?: string, published?: boolean) => Promise<void>,
		recordWrite: (path: string, sha: string, data?: ArrayBuffer) => Promise<void>,
	): Promise<void> {
		const localPath = d.side === "remote" ? d.from : d.path;
		await this.assertUnchanged(localPath);
		if (d.side === "remote") await this.assertUnchanged(d.path);
		const baseText = asText(d.from, await this.blob(d.from, d.base));
		const localData = await this.io.read(localPath);
		const remoteData = await this.blob(d.side === "remote" ? d.path : d.from, d.remote);
		const localText = asText(localPath, localData);
		const remoteText = asText(d.path, remoteData);
		const res = baseText !== null && localText !== null && remoteText !== null ? merge3(baseText, localText, remoteText, { local: `this device (${device})`, remote: this.gh.label }) : null;

		if (res?.clean) {
			const merged = encodeText(res.text);
			const sha = await this.codec.storedSha(d.path, merged);
			// Write the merged file first; the old one is only removed once its content is safe elsewhere.
			await this.assertUnchanged(d.path);
			await this.io.write(d.path, merged);
			await recordWrite(d.path, sha, merged);
			if (d.side === "remote") {
				await this.assertUnchanged(d.from);
				await this.io.remove(d.from);
				delete cacheNext[d.from];
			}
			await queueUpload(d.path, merged, sha);
			report.merged.push(d.path);
		} else {
			// Overlapping edits: keep this device's version under the new name and the other side's as a copy.
			const copy = await this.freeCopyPath(d.path, d.side === "remote" ? device : this.gh.label);
			const keep = d.side === "remote" ? remoteData : localData;
			const other = d.side === "remote" ? localData : remoteData;
			await this.assertUnchanged(d.path);
			await this.io.write(d.path, keep);
			const keepSha = await this.codec.storedSha(d.path, keep);
			await recordWrite(d.path, keepSha, keep);
			await this.io.write(copy, other);
			// Recorded like any scanned file: settings-folder/hidden copies are only listed from the cache
			// between disk walks, and an unrecorded copy would look deleted there.
			const copySha = await this.codec.storedSha(copy, other);
			await recordWrite(copy, copySha, other);
			// Both versions are written: only now may the old file go.
			if (d.side === "remote") {
				await this.assertUnchanged(d.from);
				await this.io.remove(d.from);
				delete cacheNext[d.from];
			}
			await queueUpload(d.path, keep, keepSha, d.side === "remote");
			await queueUpload(copy, other, copySha, d.side !== "remote");
			report.conflictCopies.push(copy);
		}
		delete next[d.from];
		// If this attempt's push is refused (another device pushed), the retry compares against the
		// repository version merged here, instead of making a copy of the same edits.
		if (d.side === "remote") this.tookRemote(d.from, null);
		this.tookRemote(d.side === "remote" ? d.path : d.from, d.remote);
		if (d.side === "local") remoteDeletes.push(d.from);
		renames.push(`${d.from} → ${d.path}`);
		report.renamed.push(`${d.from} → ${d.path} (renamed and edited on both sides, merged)`);
		this.host.log(`${d.from} was renamed to ${d.path} while also edited elsewhere: ${res?.clean ? "merged both edits" : "kept both versions"}.`);
	}

	private async resolveConflict(
		d: Extract<Decision, { kind: "conflict" }>,
		mode: SyncMode,
		device: string,
		next: Record<string, string>,
		report: SyncReport,
		queueUpload: (path: string, data?: ArrayBuffer, sha?: string, published?: boolean) => Promise<void>,
		recordWrite: (path: string, sha: string, data?: ArrayBuffer) => Promise<void>,
	): Promise<void> {
		const host = this.host;
		await this.assertUnchanged(d.path);
		const localData = await this.io.read(d.path);
		const remoteData = await this.blob(d.path, d.remote);
		const localText = asText(d.path, localData);
		const remoteText = asText(d.path, remoteData);

		const writeRemote = async () => {
			await this.io.write(d.path, remoteData);
			await recordWrite(d.path, d.remote, remoteData);
			next[d.path] = d.remote;
			this.tookRemote(d.path, d.remote);
		};
		const keepBoth = async (uploadCopy: boolean) => {
			await this.assertUnchanged(d.path);
			const copy = await this.freeCopyPath(d.path, device);
			await this.io.write(copy, localData);
			// L2: gravar a cópia leva tempo. Se a nota foi salva nesse meio, a cópia já está velha: ela sai, e o
			// próximo sync resolve o conflito com o texto novo.
			if (!(await this.io.replaceIfUnchanged(d.path, localData, remoteData))) {
				await this.io.removeRecoverable(copy);
				throw new EditedDuringSync(d.path);
			}
			// Recorded like any scanned file (see renameMerge), so the copy never reads as deleted later.
			const copySha = await this.codec.storedSha(copy, localData);
			await recordWrite(copy, copySha, localData);
			await recordWrite(d.path, d.remote, remoteData);
			next[d.path] = d.remote;
			this.tookRemote(d.path, d.remote);
			if (uploadCopy) await queueUpload(copy, localData, copySha);
			report.conflictCopies.push(copy);
			host.log(`Conflict on ${d.path}: kept both, your version saved as "${copy}".`);
		};

		// A read-only device: the repository's list of enabled plugins wins (writing it keeps this plugin
		// on). A conflict copy of it would do nothing, and the plugin's own re-adding would make one on
		// every change elsewhere.
		if (mode === "pull" && d.path === pluginListPath(this.host.app.vault.configDir)) return writeRemote();
		if (mode === "pull") return keepBoth(false);

		// First sync with an existing vault on both sides: the setup wizard may say which side wins.
		// "The repository wins": the local version was never uploaded, so move it to the trash first,
		// always somewhere recoverable (never a permanent delete, whatever the deletion preference says).
		const replaceWithRemote = async () => {
			await this.assertUnchanged(d.path);
			await this.io.removeRecoverable(d.path);
			await writeRemote();
		};
		if (!d.base && this.opts.firstSyncPrefer === "remote") return void (await replaceWithRemote());
		if (!d.base && this.opts.firstSyncPrefer === "local") return void (await queueUpload(d.path, localData));

		// Structure-aware merge first (canvas/JSON by key and id, Markdown frontmatter by key).
		if (d.base && localText !== null && remoteText !== null && this.s.conflictStrategy !== "local" && this.s.conflictStrategy !== "remote") {
			const b = asText(d.path, await this.blob(d.path, d.base));
			const smart = b === null ? null : smartMerge(d.path, b, localText, remoteText, { local: `this device (${device})`, remote: this.gh.label });
			if (smart?.clean) {
				const merged = encodeText(smart.text);
				const sha = await this.codec.storedSha(d.path, merged);
				await this.assertUnchanged(d.path);
				await this.io.write(d.path, merged);
				await recordWrite(d.path, sha, merged);
				await queueUpload(d.path, merged, sha);
				this.tookRemote(d.path, d.remote);
				report.merged.push(d.path);
				host.log(`Merged ${d.path} (${smart.kind}-aware merge).`);
				return;
			}
		}

		let strategy: string = this.s.conflictStrategy;
		if (strategy === "ask") {
			const choice = await host.askConflict({
				path: d.path,
				remoteLabel: this.gh.label,
				localText,
				remoteText,
				localSize: localData.byteLength,
				remoteSize: remoteData.byteLength,
			});
			if (typeof choice === "object") {
				// Hand-picked result from the per-change conflict view.
				const merged = encodeText(choice.custom);
				const sha = await this.codec.storedSha(d.path, merged);
				await this.assertUnchanged(d.path);
				await this.io.write(d.path, merged);
				await recordWrite(d.path, sha, merged);
				await queueUpload(d.path, merged, sha);
				this.tookRemote(d.path, d.remote);
				report.merged.push(d.path);
				host.log(`Conflict on ${d.path}: resolved change by change.`);
				return;
			}
			strategy = choice;
		}

		switch (strategy) {
			case "local":
				await queueUpload(d.path, localData);
				host.log(`Conflict on ${d.path}: kept this device's version.`);
				return;
			case "remote":
				await replaceWithRemote();
				host.log(`Conflict on ${d.path}: took the ${this.gh.label} version.`);
				return;
			case "keep-both":
				return keepBoth(true);
			case "auto":
			case "markers": {
				if (localText === null || remoteText === null) return keepBoth(true);
				if (!d.base && strategy === "auto") return keepBoth(true);
				let baseText = "";
				if (d.base) {
					const b = asText(d.path, await this.blob(d.path, d.base));
					if (b === null) return keepBoth(true);
					baseText = b;
				}
				const res = merge3(baseText, localText, remoteText, { local: `this device (${device})`, remote: this.gh.label });
				if (!res || (!res.clean && strategy === "auto")) return keepBoth(true);
				const merged = encodeText(res.text);
				await this.assertUnchanged(d.path);
				await this.io.write(d.path, merged);
				await recordWrite(d.path, await this.codec.storedSha(d.path, merged), merged);
				await queueUpload(d.path, merged);
				this.tookRemote(d.path, d.remote);
				report.merged.push(d.path);
				host.log(
					res.clean
						? `Merged changes from both sides in ${d.path}.`
						: `Merged ${d.path} with ${res.conflicts} conflict marker block(s). Search for "<<<<<<<".`,
				);
				return;
			}
		}
	}

	private async push(
		head: string,
		baseTree: string,
		uploads: Upload[],
		deletes: string[],
		remote: Map<string, RemoteEntry>,
		device: string,
		renames: string[] = [],
		foldersJson: string | null = null,
		beforeMove?: (sha: string) => Promise<void>,
	): Promise<{ sha: string; fastForward: boolean }> {
		const codec = this.codec;
		const upserts: Upsert[] = [];
		for (const u of uploads) {
			upserts.push({
				path: remote.get(u.path)?.raw ?? (await codec.encodePath(u.path)),
				mode: u.mode,
				size: u.size,
				load: async () => {
					// Read late (bounded memory) and record the sha of exactly what was sent.
					const plain = u.data ?? (await this.io.read(u.path));
					// F14, última barreira: são estes bytes que sobem, e o que sobe fica no histórico.
					if (!u.published && this.staysHere(u.path, plain)) throw new MarkedDuringSync(u.path);
					u.data = undefined;
					const stored = await codec.encode(u.path, plain);
					u.sha = await gitBlobSha(stored);
					return stored;
				},
				// Inline text is byte-exact whenever the stored bytes are valid UTF-8 (asText checks).
				text: (b) => asText(u.path, b),
			});
		}
		if (this.markerToAdd) {
			const content = this.markerToAdd;
			upserts.push({ path: this.markerPath, mode: "100644", load: async () => encodeText(content), text: () => content });
		}
		if (foldersJson !== null) upserts.push({ path: FOLDERS_PATH, mode: "100644", load: async () => encodeText(foldersJson), text: () => foldersJson });
		const rawDeletes: string[] = [];
		for (const p of deletes) rawDeletes.push(remote.get(p)?.raw ?? (await codec.encodePath(p)));

		const res = await this.gh.commit({
			author: this.author(),
			branch: this.s.branch,
			parent: head,
			parentTree: baseTree,
			message: this.commitMessage(uploads, deletes, device, renames),
			upserts,
			deletes: rawDeletes,
			// Metadata files too: hosts that create-or-update per file must update them (multi-host legacy; harmless on GitHub).
			existing: new Map([...this.treePaths, ...[...remote.values()].map((e): [string, string] => [e.raw, e.sha]), ...this.metaShas]),
			progress: (done, total) => this.host.progress?.(t("p.uploading", { done, total })),
			beforeMove,
		});
		this.host.log(`Pushed commit ${res.sha.slice(0, 7)} (${uploads.length} changed, ${deletes.length} deleted).`);
		return res;
	}

	/**
	 * After switching an existing repository to encryption, the old unencrypted files are still there
	 * (sync ignores them). This deletes them in one commit. Their history keeps old copies.
	 */
	/**
	 * Re-encrypts every encrypted file of the repository in the newer content format (bound to its
	 * path) and publishes the new marker, in one commit. `next` is this vault's codec with the new
	 * encryption layer; names don't change (they use the same key). Files that aren't encrypted are
	 * left alone. Returns how many files were re-encrypted.
	 */
	async upgradeEncryption(next: Codec, markerJson: string): Promise<number> {
		this.loadCodec();
		if (!this.codec.has("enc:")) throw new SyncError("encryptionOff");
		const gh = this.gh;
		const head = await gh.getRef(this.s.branch);
		if (!head) return 0;
		const tree = await gh.getCommitTree(head);
		const sub = this.repoSubdir;
		const current = this.codec;
		const upserts: Upsert[] = [];
		const entries = await gh.listTree(tree);
		for (const e of entries) {
			if (e.type !== "blob" || e.path === MARKER_PATH || e.path === this.markerPath || e.path === ".gitattributes" || e.path === FOLDERS_PATH) continue;
			if (sub && !e.path.startsWith(sub)) continue;
			const vp = await current.decodePath(e.path);
			if (vp === null) continue; // not one of this vault's encrypted files
			upserts.push({
				path: e.path,
				mode: e.mode,
				// Read when sent (bounded memory): decrypt as stored, encrypt bound to its path.
				load: async () => next.encode(vp, await current.decode(vp, await this.verifiedBlob(e.sha, vp))),
			});
		}
		upserts.push({ path: this.markerPath, mode: "100644", load: async () => encodeText(markerJson), text: () => markerJson });
		const device = this.host.deviceName();
		const n = upserts.length - 1;
		await this.commitConfirmingMove({
			author: this.author(),
			branch: this.s.branch,
			parent: head,
			parentTree: tree,
			message: `${device}: upgrade end-to-end encryption (${n} file(s) re-encrypted)\n\n${this.trailer(device)}`,
			upserts,
			deletes: [],
			existing: new Map(entries.filter((x) => x.type === "blob").map((x): [string, string] => [x.path, x.sha])),
			progress: (done, total) => this.host.progress?.(t("p.uploading", { done, total })),
		});
		this.host.log(`Upgraded end-to-end encryption: ${n} files re-encrypted bound to their paths.`);
		return n;
	}

	async removeUnencryptedFiles(confirm: (files: string[]) => Promise<boolean>): Promise<string[]> {
		this.loadCodec();
		if (!this.codec.has("enc:")) throw new SyncError("encryptionOff");
		const gh = this.gh;
		const head = await gh.getRef(this.s.branch);
		if (!head) return [];
		const tree = await gh.getCommitTree(head);
		const foreign: string[] = [];
		// A vault in a folder of the repository: everything outside that folder belongs to others.
		const sub = this.repoSubdir;
		for (const e of await gh.listTree(tree)) {
			if (e.type !== "blob" || e.path === MARKER_PATH || e.path === this.markerPath || e.path === ".gitattributes") continue;
			if (sub && !e.path.startsWith(sub)) continue;
			if ((await this.codec.decodePath(e.path)) === null) foreign.push(e.path);
		}
		if (!foreign.length) return [];
		if (!(await confirm(foreign))) throw new SyncCancelled();
		const device = this.host.deviceName();
		await this.commitConfirmingMove({
			author: this.author(),
			branch: this.s.branch,
			parent: head,
			parentTree: tree,
			message: `${device}: remove ${foreign.length} unencrypted file(s)\n\n${this.trailer(device)}`,
			upserts: [],
			deletes: foreign,
		});
		this.host.log(`Removed ${foreign.length} unencrypted files from the repository.`);
		return foreign;
	}

	/**
	 * Remove local copies of files this device doesn't need (outside its device scope, or above its
	 * download limit) — only when the exact same content is safely on GitHub.
	 */
	async freeUpSpace(confirm: (plan: FreeSpacePlan) => Promise<boolean>): Promise<FreeSpacePlan> {
		const state = this.host.state;
		const shared = this.buildScope(false);
		const mine = this.buildScope(true);
		const max = (this.host.deviceScope?.().maxDownloadMB ?? 0) * 1024 * 1024;
		const pinned = new Set(this.host.deviceScope?.().pinned ?? []);
		this.loadCodec();
		const head = await this.gh.getRef(this.s.branch);
		if (!head) throw new SyncError("branchEmpty");
		const remote = new Map<string, string>();
		for (const [p, e] of await this.filesAt(head, shared)) remote.set(p, e.sha);

		const plan: FreeSpacePlan = { files: [], bytes: 0, kept: [] };
		// Notes marked `sync: false` are kept on this device on purpose (and ones not read yet may be):
		// they read as "not this device's" above, but are never removed here.
		const fm = this.host.frontmatterScope?.(true);
		for (const f of this.io.listVault(shared)) {
			if (fm?.out.has(f.path) || fm?.unknown.has(f.path)) continue;
			if (mine(f.path) && !(max && f.size > max && !pinned.has(f.path))) continue;
			const r = remote.get(f.path);
			if (!r) continue;
			const c = state.cache[f.path];
			const h = c && c.m === f.mtime && c.s === f.size ? c.h : await this.codec.storedSha(f.path, await this.io.read(f.path));
			if (h !== r) continue; // not safely on GitHub: keep it
			plan.files.push(f.path);
			plan.bytes += f.size;
		}
		if (!plan.files.length) return plan;
		if (!(await confirm(plan))) throw new SyncCancelled();
		const freed: string[] = [];
		plan.bytes = 0;
		for (const p of plan.files) {
			// F5: a pergunta pode ter ficado aberta por minutos. Só sai o que ainda é idêntico ao repositório.
			const size = (await this.io.stat(p))?.size;
			if (size === undefined) continue; // apagada pela pessoa: o próximo sync trata como exclusão dela
			if (!(await this.io.removeIf(p, async (data) => (await this.codec.storedSha(p, data)) === remote.get(p), true))) {
				plan.kept.push(p);
				continue;
			}
			freed.push(p);
			plan.bytes += size;
			delete state.cache[p];
			// Forget the baseline too: a missing local file must never later read as "deleted here".
			delete state.base[p];
			delete state.baseNorm[p];
		}
		plan.files = freed;
		// The next sync compares fully, so the freed files are listed as available on demand (the
		// "nothing changed" shortcut would skip that).
		state.dirty = true;
		await this.host.saveState();
		this.host.log(`Freed ${(plan.bytes / 1048576).toFixed(1)} MB: removed ${plan.files.length} local copies that are safe in the repository.${plan.kept.length ? ` Kept ${plan.kept.length} that changed meanwhile.` : ""}`);
		return plan;
	}

	/**
	 * Make this device match GitHub exactly. Files that would be overwritten or removed are moved
	 * to the trash first, so local-only work stays recoverable.
	 */
	async resetToRemote(confirm: (plan: ResetPlan) => Promise<boolean>): Promise<ResetPlan> {
		const state = this.host.state;
		this.loadCodec();
		// Always the real remote listing: the "nothing changed" shortcut would compare against local hashes.
		const ctx = await this.gather(false, {}, true, { noFastPath: true });
		const head = ctx.head;
		if (!head) throw new SyncError("resetEmpty");
		for (const [from, to] of ctx.caseRenames) {
			this.rekey(ctx, from, to);
			if (ctx.cacheNext[from]) ctx.cacheNext[to] = ctx.cacheNext[from];
		}
		const remoteShas = ctx.remoteShas;
		const plan: ResetPlan = { overwrite: [], download: [], remove: [] };
		for (const p of new Set([...ctx.localShas.keys(), ...remoteShas.keys()])) {
			// Exact bytes on disk (a line-ending-only difference still counts here).
			const l = ctx.localShas.has(p) ? (ctx.cacheNext[p]?.h ?? ctx.localShas.get(p)) : undefined;
			const r = remoteShas.get(p);
			if (r && l && l !== r) plan.overwrite.push(p);
			else if (r && !l) plan.download.push(p);
			else if (!r && l) plan.remove.push(p);
		}
		// F1: renomeada aqui só na caixa das letras. Num disco que ignora maiúsculas (Windows, macOS, celular), os
		// dois nomes são o mesmo arquivo: baixar um e depois remover o outro apagava a nota. É uma substituição.
		const fold = (p: string) => p.normalize("NFC").toLowerCase();
		const goneByFold = new Map(plan.remove.map((p) => [fold(p), p]));
		const localName = new Map<string, string>();
		for (const p of plan.download) {
			const here = goneByFold.get(fold(p));
			if (here !== undefined) localName.set(p, here);
		}
		if (localName.size) {
			const old = new Set(localName.values());
			plan.overwrite.push(...localName.keys());
			plan.download = plan.download.filter((p) => !localName.has(p));
			plan.remove = plan.remove.filter((p) => !old.has(p));
		}
		if (!plan.overwrite.length && !plan.download.length && !plan.remove.length) return plan;
		if (!(await confirm(plan))) throw new SyncCancelled("resetCancelled");

		const cacheNext = ctx.cacheNext;
		// Renamed by letter case only in the repository: take the new name first (content is handled below).
		for (const [from, to] of ctx.caseRenames) {
			await this.io.rename(from, to);
			delete cacheNext[from];
			delete cacheNext[to];
		}
		const write = async (p: string) => {
			const sha = remoteShas.get(p)!;
			const data = await this.blob(p, sha);
			// Só depois de baixar e abrir a versão do repositório: se ela for recusada, a local fica no lugar.
			const here = localName.get(p);
			if (here !== undefined) {
				await this.io.removeRecoverable(here);
				delete cacheNext[here];
			}
			// Também no que seria só baixado: uma nota criada aqui com a pergunta aberta vai para a lixeira.
			await this.io.removeRecoverable(p);
			await this.io.write(p, data);
			const st = await this.io.stat(p);
			const n = await this.normHash(p, data, sha);
			if (st) cacheNext[p] = n ? { m: st.mtime, s: st.size, h: sha, n } : { m: st.mtime, s: st.size, h: sha };
		};
		// Overwritten and removed files hold local work that isn't in the repository: they always go to a
		// recoverable trash, never a permanent delete. Empty folders are pruned after all writes finished.
		await this.io.deferPruning(async () => {
			await pool(plan.overwrite, 4, write);
			await pool(plan.download, 4, write);
			for (const p of plan.remove) {
				await this.io.removeRecoverable(p);
				delete cacheNext[p];
			}
		});

		const base: Record<string, string> = {};
		for (const [p, sha] of remoteShas) base[p] = sha;
		for (const p of ctx.skipPaths) if (ctx.base[p]) base[p] = ctx.base[p];
		state.head = head;
		delete state.seenHead;
		state.base = base;
		delete state.pending;
		delete state.orphans;
		state.baseNorm = {};
		for (const [p, sha] of Object.entries(base)) if (cacheNext[p]?.h === sha && cacheNext[p].n) state.baseNorm[p] = cacheNext[p].n!;
		state.cache = cacheNext;
		state.lastSync = Date.now();
		state.dirty = false;
		await this.host.saveState();
		this.host.log(
			`Reset to ${this.gh.label}: ${plan.overwrite.length} replaced, ${plan.download.length} downloaded, ${plan.remove.length} removed (old versions in trash).`,
		);
		return plan;
	}

	/**
	 * The opposite of resetToRemote: one new commit that makes the repository equal to this device
	 * (within scope). History is kept, nothing is force-pushed. Files only in the repository that this
	 * device chose not to download (on demand) or kept after moving them out of scope are left alone.
	 */
	async overwriteRemote(confirm: (plan: OverwritePlan) => Promise<boolean>): Promise<OverwritePlan> {
		const state = this.host.state;
		this.loadCodec();
		if (this.s.mode === "pull") throw new SyncError("overwritePullOnly");
		// Not read-only: like a normal sync, this run must publish the encryption marker if it is the first
		// encrypted push (checkEncryption sets markerToAdd).
		this.markerToAdd = null;
		const ctx = await this.gather(true, {}, false, { noFastPath: true });
		const remote = ctx.remote ?? new Map<string, RemoteEntry>();
		const plan: OverwritePlan = { upload: [], remove: [] };
		for (const [p, l] of ctx.localShas) if (ctx.remoteShas.get(p) !== (ctx.cacheNext[p]?.h ?? l)) plan.upload.push(p);
		for (const p of ctx.remoteShas.keys()) if (!ctx.localShas.has(p) && !state.keptMoved?.[p]) plan.remove.push(p);
		if (!plan.upload.length && !plan.remove.length) return plan;
		if (!(await confirm(plan))) throw new SyncCancelled();
		const uploads: Upload[] = [];
		for (const p of plan.upload) uploads.push({ path: p, sha: ctx.cacheNext[p]?.h ?? ctx.localShas.get(p)!, mode: remote.get(p)?.mode ?? "100644", size: ctx.cacheNext[p]?.s });
		const device = this.host.deviceName();
		const head = ctx.head;
		let newHead = head;
		// The repository now equals this device: that is the new baseline.
		const newBase = (): Record<string, string> => {
			const base: Record<string, string> = {};
			const removed = new Set(plan.remove);
			for (const [p, sha] of ctx.remoteShas) if (!removed.has(p)) base[p] = sha;
			for (const u of uploads) base[u.path] = u.sha;
			for (const p of ctx.skipPaths) if (ctx.base[p]) base[p] = ctx.base[p];
			return base;
		};
		if (head && ctx.treeSha) {
			// Issue #2: registrado antes de mover o branch, como no sync normal.
			newHead = (await this.push(head, ctx.treeSha, uploads, plan.remove, remote, device, [], null, async (sha) => {
				state.pending = { from: state.head, parent: head, commit: sha, base: newBase() };
				await this.host.saveState();
			})).sha;
		} else throw new SyncError("overwriteEmpty");
		state.head = newHead;
		delete state.seenHead;
		state.base = newBase();
		delete state.pending;
		delete state.orphans;
		state.cache = ctx.cacheNext;
		state.lastSync = Date.now();
		state.dirty = true; // compare fully once more, to settle line-ending and encoding details
		await this.host.saveState();
		this.host.log(`Repository set to this device: ${plan.upload.length} uploaded, ${plan.remove.length} removed (still in history).`);
		return plan;
	}

	/**
	 * Restore the whole vault, or one folder, to how it was at `commit`. Local changes are synced
	 * first, then the restore is pushed as a new commit on top (history is never rewritten), then
	 * pulled down to this device.
	 */
	async restoreTo(commit: string, folder: string, confirm: (plan: RestorePlan) => Promise<boolean>): Promise<RestorePlan> {
		this.loadCodec();
		if (this.s.mode === "pull") throw new SyncError("restorePullOnly");
		await this.run(this.s.mode);
		const gh = this.gh;
		const head = await gh.getRef(this.s.branch);
		if (!head) throw new SyncError("branchEmpty");
		// Restores act on GitHub for every device, so they use the shared scope, not this device's.
		const scope = this.buildScope(false);
		const prefix = folder.replace(/^\/+|\/+$/g, "");
		const inScope = (p: string) => scope(p) && (!prefix || p === prefix || p.startsWith(prefix + "/"));
		const headTree = await gh.getCommitTree(head);
		const cur = await this.filesAt(head, inScope);
		const tgt = await this.filesAt(commit, inScope);

		const plan: RestorePlan = { changed: [], added: [], removed: [] };
		const upserts: Upsert[] = [];
		const deletes: string[] = [];
		const pathOf = new Map<string, string>();
		for (const [p, e] of tgt) {
			const c = cur.get(p);
			if (!c) plan.added.push(p);
			else if (c.sha !== e.sha) plan.changed.push(p);
			else continue;
			pathOf.set(c?.raw ?? e.raw, p);
			// Reuse the old blob as stored (still encrypted if the repo is): no decrypt/re-encrypt.
			upserts.push({ path: c?.raw ?? e.raw, mode: e.mode, sha: e.sha, load: () => this.verifiedBlob(e.sha, p) });
		}
		for (const [p, c] of cur) {
			if (tgt.has(p)) continue;
			plan.removed.push(p);
			deletes.push(c.raw);
		}
		if (!upserts.length && !deletes.length) return plan;
		if (!(await confirm(plan))) throw new SyncCancelled("restoreCancelled");

		// A3: uma versão de antes da atualização está no formato 1, que os aparelhos agora recusam: regrava no
		// formato atual. As outras seguem como estão guardadas, sem decifrar.
		const enc = this.codec.layers.find((l): l is EncryptionLayer => l instanceof EncryptionLayer);
		if (enc?.format === 2) {
			await pool(upserts, 4, async (u) => {
				const read = u.load;
				if (!enc.isLegacy(await read())) return;
				const p = pathOf.get(u.path) as string;
				delete u.sha;
				u.load = async () => this.codec.encode(p, await this.codec.decode(p, await read(), { legacy: true }));
			});
		}

		const what = !prefix ? "vault" : this.hidesNames ? "a folder" : `"${prefix}"`;
		const message = `${this.host.deviceName()}: restore ${what} to ${commit.slice(0, 7)}\n\n${plan.changed.length} restored, ${plan.added.length} brought back, ${plan.removed.length} removed\n\n${this.trailer(this.host.deviceName())}`;
		let newCommit: string;
		try {
			newCommit = (await this.commitConfirmingMove({ author: this.author(), branch: this.s.branch, parent: head, parentTree: headTree, message, upserts, deletes })).sha;
		} catch (e) {
			if (e instanceof NotFastForward) throw new SyncError("restoreRaced");
			throw e;
		}
		this.host.log(`Restored ${what} to ${commit.slice(0, 7)} as commit ${newCommit.slice(0, 7)}.`);
		await this.run("sync");
		return plan;
	}

	/** With encryption on, commit messages and pull requests must not name files (names would leak). */
	private get hidesNames(): boolean {
		return this.codec.has("enc:");
	}

	private commitMessage(uploads: Upload[], deletes: string[], device: string, renames: string[] = []): string {
		const parts: string[] = [];
		const targets = new Set(renames.map((r) => r.split(" → ")[1]));
		const sources = new Set(renames.map((r) => r.split(" → ")[0]));
		const added = uploads.filter((u) => !this.host.state.base[u.path] && !targets.has(u.path)).length;
		const changed = uploads.filter((u) => this.host.state.base[u.path]).length;
		const deleted = deletes.filter((p) => !sources.has(p)).length;
		if (added) parts.push(`${added} added`);
		if (changed) parts.push(`${changed} updated`);
		if (renames.length) parts.push(`${renames.length} renamed`);
		if (deleted) parts.push(`${deleted} deleted`);
		const files = [
			...renames,
			...uploads.map((u) => u.path).filter((p) => !targets.has(p)),
			...deletes.filter((p) => !sources.has(p)),
		].slice(0, 10);
		const summary = parts.join(", ") || "sync";
		const ctx = this.host.commitContext?.() ?? {};
		const changedPaths = [
			...renames.map((r) => r.split(" → ")[1]),
			...uploads.map((u) => u.path).filter((p) => !targets.has(p)),
			...deletes.filter((p) => !sources.has(p)),
		];
		const custom = ctx.message?.replace(/[\r\n]+/g, " ").trim();
		const subject =
			custom ||
			renderCommitTemplate(templateFor(this.s.commitTemplate, this.s.commitTemplateAuto, ctx.trigger), {
				device,
				summary,
				count: uploads.length + deletes.length,
				files: this.hidesNames ? [] : changedPaths,
				trigger: ctx.trigger ?? "manual",
				date: new Date(),
			}) ||
			`${device}: ${summary}`;
		const total = renames.length + uploads.filter((u) => !targets.has(u.path)).length + deleted;
		const more = total - files.length;
		const list = `${files.map((f) => `- ${f}`).join("\n")}${more > 0 ? `\n- …and ${more} more` : ""}`;
		if (this.hidesNames) return `${subject}\n\n${this.trailer(device)}`;
		return `${subject}\n\n${list}\n\n${this.trailer(device)}`;
	}
}
