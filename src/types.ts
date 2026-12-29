import type { SyncMode } from "./plan.ts";
import { DEFAULT_CONFIG_SYNC } from "./scope-config.ts";
import type { ConfigSync } from "./scope-config.ts";
import type { HeldPlugins } from "./plugin-list.ts";

export type ConflictStrategy = "auto" | "markers" | "keep-both" | "ask" | "local" | "remote";
/**
 * "changes": a short notice when a sync changed files, plus errors. "auto" (default): "changes" on phones,
 * which have no status bar, and "errors" on desktop.
 */
export type NoticeLevel = "auto" | "all" | "changes" | "errors" | "silent";

// Stored in data.json. Safe to sync between devices: no secrets in here.
// The token, API base URL and device name live in device-local storage instead, so a
// synced data.json can never redirect a device's token to another server.
export type Provider = "github";

export interface VaultSyncSettings {
	provider: Provider;
	owner: string;
	repo: string;
	branch: string;

	mode: SyncMode;
	syncOnStartup: boolean;
	syncOnChange: boolean;
	changeDebounceSec: number;
	intervalMin: number;
	syncOnResume: boolean;
	syncOnBackground: boolean;

	syncConfigDir: boolean;
	/** Which parts of the settings folder sync (when syncConfigDir is on). */
	configSync: ConfigSync;
	/** Sync hidden files and folders at the top of the vault (e.g. .github/, .editorconfig). */
	syncHidden: boolean;
	/** Also hidden files and folders inside normal folders (e.g. Notes/.assets/). Lists every folder on disk. */
	syncHiddenNested: boolean;
	/** Also exclude what the vault's .gitignore lists (and sync the .gitignore itself). */
	useGitignore: boolean;
	excludePatterns: string;
	maxFileSizeMB: number;

	conflictStrategy: ConflictStrategy;
	reviewBeforeManualSync: boolean;
	ignoreLineEndingChanges: boolean;
	fullScanMinutes: number;

	deleteGuardEnabled: boolean;
	deleteGuardMin: number;
	deleteGuardPercent: number;

	dailySnapshot: boolean;

	commitTemplate: string;
	/** Template for automatic syncs (empty = the same as commitTemplate). */
	commitTemplateAuto: string;
	/** Folder of the repository the vault lives in ("" = the repository root). */
	repoSubdir: string;
	/** Status bar (desktop): time until the next scheduled sync. */
	statusCountdown: boolean;
	/** Status bar (desktop): the branch this vault syncs with. */
	statusBranch: boolean;
	/** Notes with `sync: false` in their frontmatter are never uploaded from this device. */
	respectFrontmatter: boolean;
	/** Commit author (empty = the host's default identity for the token). */
	authorName: string;
	authorEmail: string;
	/** Keep empty folders across devices (stored in .vault-sync/folders.json; off with encryption). */
	keepEmptyFolders: boolean;
	noticeLevel: NoticeLevel;
	/** Sync when a note is opened (at most every 30 seconds), to fetch its latest version. */
	syncOnOpen: boolean;
	/** Mark files in the file explorer: edited since the last sync, conflict copies. */
	explorerBadges: boolean;
	/** Mark lines changed since the last sync in the editor gutter. */
	changeMarkers: boolean;
	wizardShown: boolean;
	/** Folders synced to their own repositories (e.g. a team folder). No secrets in here. */
	sharedFolders: SharedFolder[];
	/**
	 * Set when data.json named a host that is no longer supported (GitLab, Gitea, Bitbucket, Gitee, Azure DevOps): what it pointed
	 * at. Sync stays paused until the user enters a repository again (see removed-hosts.ts).
	 */
	removedHost?: { provider: string; owner: string; repo: string; branch: string };
}

export interface SharedFolder {
	id: string;
	folder: string;
	/** Folder inside the repository the shared folder maps to ("" = the repository root). */
	subdir?: string;
	/** Store notes in GitHub-friendly Markdown (wikilinks as links, callouts as alerts); the vault keeps the exact text. */
	githubFormat?: boolean;
	provider: Provider;
	owner: string;
	repo: string;
	branch: string;
	enabled: boolean;
}

export const DEFAULT_SETTINGS: VaultSyncSettings = {
	provider: "github",
	owner: "",
	repo: "",
	branch: "main",

	mode: "sync",
	syncOnStartup: true,
	syncOnChange: true,
	changeDebounceSec: 30,
	intervalMin: 10,
	syncOnResume: true,
	syncOnBackground: true,

	syncConfigDir: false,
	configSync: DEFAULT_CONFIG_SYNC,
	syncHidden: false,
	syncHiddenNested: false,
	useGitignore: false,
	excludePatterns: [
		"# One pattern per line, gitignore style",
		".trash/",
		".DS_Store",
		"Thumbs.db",
		"{config}/workspace.json",
		"{config}/workspace-mobile.json",
		"{config}/workspaces.json",
		"{config}/cache",
		"{config}/plugins/*/node_modules/",
	].join("\n"),
	maxFileSizeMB: 50,

	conflictStrategy: "auto",
	reviewBeforeManualSync: false,
	ignoreLineEndingChanges: true,
	fullScanMinutes: 30,

	deleteGuardEnabled: true,
	deleteGuardMin: 10,
	deleteGuardPercent: 20,

	dailySnapshot: false,

	commitTemplate: "{{device}}: {{summary}}",
	commitTemplateAuto: "",
	repoSubdir: "",
	statusCountdown: false,
	statusBranch: false,
	respectFrontmatter: true,
	authorName: "",
	authorEmail: "",
	keepEmptyFolders: true,
	noticeLevel: "auto",
	syncOnOpen: false,
	explorerBadges: true,
	changeMarkers: true,
	wizardShown: false,
	sharedFolders: [],
};

// Per-device sync state, kept in the plugin folder and never synced.
export interface SyncState {
	version: 1;
	/** Device that wrote this state (guards against state copied in by another sync tool). */
	deviceId?: string;
	repoKey: string;
	head: string | null;
	/**
	 * F2 (091): commit mais novo já aplicado em parte por um sync que não terminou. `head` continua sendo o
	 * do último sync completo; este só serve para reconhecer um branch que voltou atrás.
	 */
	seenHead?: string;
	base: Record<string, string>;
	// h = git blob sha; n = sha of the LF-normalised text (text files with CRLF only).
	cache: Record<string, { m: number; s: number; h: string; n?: string }>;
	// Normalised-text hash of each base version, to recognise line-ending-only edits.
	baseNorm: Record<string, string>;
	lastFullScan: number;
	lastConfigScan: number;
	/** Codec fingerprint the cached hashes were computed with. */
	codecFingerprint: string;
	/** What was in scope at the last sync; when it changes, the next sync compares everything. */
	scopeSig?: string;
	/**
	 * Files moved out of this device's scope (found elsewhere in the vault with the same content):
	 * path → blob sha. Their repository copy is kept, without rescanning on every sync.
	 */
	keptMoved?: Record<string, string>;
	/** Windows: repository names this device can't store, as of the last sync. */
	winSeen?: string[];
	/** Windows: notes kept because they may have been renamed (and edited) into such a name: path → its spot. */
	winKept?: Record<string, string>;
	/** Plugins ligados pelo repositório e retidos neste aparelho (P4, F2-3: guardados junto com a base). */
	heldPlugins?: HeldPlugins;
	/** Empty folders as of the last sync (three-way base for .vault-sync/folders.json). */
	baseFolders?: string[];
	/** Remote files this device chose not to download (over its size limit), available on demand. */
	remoteOnly: Record<string, { sha: string; size: number }>;
	lastSync: number;
	lastSnapshot: number;
	dirty: boolean;
	/**
	 * Commit fantasma (issue #2): o commit que este aparelho está publicando, gravado ANTES de mover o
	 * branch. Se a resposta do GitHub se perde (rede, app fechado, tempo limite), o sync seguinte vê se o
	 * branch chegou nesse commit e, se chegou, adota esta base em vez da antiga. Some quando o sync termina.
	 */
	pending?: PendingPush;
	/**
	 * AUD-7: registros que não chegaram com o branch ainda no ponto de partida. O PATCH deles pode estar em
	 * voo (cortado pelo tempo limite, sem cancelamento) e chegar ao GitHub depois. No máximo 3; valem só
	 * enquanto o aparelho continua na mesma base (`from`).
	 */
	orphans?: PendingPush[];
}

/** O que valeria como base se a publicação de `commit` (feita a partir de `parent`) tivesse dado certo. */
export interface PendingPush {
	/** O `head` salvo neste estado quando o registro foi escrito: o registro só vale para essa base. */
	from: string | null;
	/** O commit de onde o envio partiu (o head lido do GitHub; pode ser mais novo que `from`). */
	parent: string;
	commit: string;
	base: Record<string, string>;
	baseFolders?: string[];
}

export const emptyState = (repoKey = ""): SyncState => ({
	version: 1,
	repoKey,
	head: null,
	base: {},
	cache: {},
	baseNorm: {},
	lastFullScan: 0,
	lastConfigScan: 0,
	codecFingerprint: "",
	remoteOnly: {},
	lastSync: 0,
	lastSnapshot: 0,
	dirty: false,
});

export type ConflictChoice = "local" | "remote" | "keep-both" | "markers" | { custom: string };

export interface ConflictInfo {
	path: string;
	/** Name of the remote side ("GitHub"). */
	remoteLabel?: string;
	/** Name of the local side (default "This device"). */
	localLabel?: string;
	/** Title override, and whether to offer "merge with markers" (default true). */
	title?: string;
	markers?: boolean;
	localText: string | null;
	remoteText: string | null;
	localSize: number;
	remoteSize: number;
}

export type DeleteGuardChoice = "proceed" | "skip" | "cancel";

/** Paths edited since the last sync, as reported by vault events. */
export interface LocalChanges {
	full: boolean;
	paths: Set<string>;
}

export interface SyncOptions {
	/** Paths left out of this sync (unchecked in review). They keep their old baseline. */
	defer?: Set<string>;
	/** Sync only these paths ("Sync current file"); everything else keeps its old baseline. */
	only?: Set<string>;
	/** First sync only (no baseline): which side wins when a file differs. Default: keep both. */
	firstSyncPrefer?: "local" | "remote";
}

/** Passed with the `gitferry:sync-done` workspace event (other plugins can listen to it). */
export interface SyncEventSummary {
	trigger: string;
	mode: SyncMode;
	upToDate: boolean;
	uploaded: number;
	downloaded: number;
	deleted: number;
	conflicts: number;
	/** Set when the sync failed (or was cancelled). */
	error?: string;
}
