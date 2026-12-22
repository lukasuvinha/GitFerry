// What the sync engine needs from the git host. Implemented for GitHub (Git Data API) only; the
// interface stays so the engine is tested against a fake. Paths here are repository paths (after any codec).

import { RemoteError, SyncError } from "./errors.ts";

export interface TreeEntry {
	path: string;
	mode: string;
	type: "blob" | "tree" | "commit";
	sha: string;
	size?: number;
}

/** Where a blob can be found: a repository path at a commit (or branch). */
export interface BlobHint {
	path: string;
	ref: string;
	/** Tamanho em bytes, da listagem: o tempo limite do download cresce com ele. */
	size?: number;
}

export interface CommitInfo {
	sha: string;
	message: string;
	date: string;
	author: string;
}

export interface CommitFile {
	filename: string;
	status: string;
	previous?: string;
}

/** A file to write in a commit. `sha` reuses an existing blob; otherwise `load` provides the bytes. */
export interface Upsert {
	path: string;
	mode: string;
	sha?: string;
	load: () => Promise<ArrayBuffer>;
	/**
	 * Tamanho aproximado do arquivo, quando quem chama sabe (issue #2): arquivos grandes são enviados um de
	 * cada vez, para nunca haver dois deles inteiros na memória.
	 */
	size?: number;
	/** UTF-8 text form, when the host may send it inline (plain text files only). */
	text?: (bytes: ArrayBuffer) => string | null;
}

export interface CommitRequest {
	branch: string;
	parent: string;
	parentTree: string;
	message: string;
	upserts: Upsert[];
	deletes: string[];
	/** Repository path → blob sha at `parent`, when the caller already knows it (saves a tree listing). */
	existing?: Map<string, string>;
	/** Called as upload batches complete. */
	progress?: (done: number, total: number) => void;
	/** Commit author (the host's default identity when absent). */
	author?: { name: string; email: string };
	/**
	 * Chamado com o sha do commit novo depois de criado e antes de mover o branch (issue #2: o motor grava
	 * o registro pendente aqui). Se falhar, o branch não é movido.
	 */
	beforeMove?: (sha: string) => Promise<void>;
}

/** Kind of web page for a file on the host. */
export type WebLink = "file" | "history" | "repo";

export interface CommitResult {
	sha: string;
	/** False when the host committed on top of a newer head (it merged non-conflicting changes). */
	fastForward: boolean;
	/** Blob shas the host stored, by path, when known. */
	blobShas?: Map<string, string>;
}

export type Relation = "ahead" | "behind" | "identical" | "diverged" | "missing";

export class NotFastForward extends SyncError {
	constructor() {
		super("branchMoved");
	}
}

/**
 * AUD-23: um arquivo maior que o limite pedido (pelo tamanho nos metadados), recusado antes de baixar o
 * conteúdo. Usado só onde o chamador pede um limite (ex.: a lista de dispositivos).
 */
export class FileTooLarge extends Error {
	readonly path: string;
	readonly size: number;
	readonly maxBytes: number;
	constructor(path: string, size: number, maxBytes: number) {
		super(`${path} is too large (${size} bytes, limit ${maxBytes})`);
		this.name = "FileTooLarge";
		this.path = path;
		this.size = size;
		this.maxBytes = maxBytes;
	}
}

export { RemoteError };

export interface Remote {
	readonly kind: "github";
	readonly label: string;

	getUser(): Promise<{ login: string }>;
	getRepo(): Promise<{ private: boolean; archived?: boolean; default_branch: string; html_url: string; size: number } | null>;
	/** Grava um blob vazio para provar que o token tem escrita (não muda nenhum branch). */
	checkWrite(): Promise<void>;
	createRepo(name: string, org?: string): Promise<{ html_url: string }>;
	listRepos(maxPages?: number): Promise<{ owner: string; name: string; private: boolean; updated: string; defaultBranch: string }[]>;

	/** Head commit of a branch, or null if it (or the whole repo) is empty. */
	getRef(branch: string): Promise<string | null>;
	createRef(ref: string, sha: string): Promise<void>;
	getCommitTree(sha: string): Promise<string>;
	/** Full file list of a tree. */
	listTree(treeSha: string): Promise<TreeEntry[]>;
	/**
	 * Blob content by sha. `hint` (optional) says where the blob lives (repository path at commit
	 * `ref`); hosts whose blob endpoint has a size cap use it to fetch large files another way,
	 * and throw a clear error without it rather than return empty bytes.
	 */
	getBlob(sha: string, hint?: BlobHint): Promise<ArrayBuffer>;
	/** First commit in an empty repository. */
	putFile(path: string, message: string, base64: string, branch: string): Promise<void>;
	/** Atomic multi-file commit on top of `parent`. Throws NotFastForward if the host refuses. */
	commit(req: CommitRequest): Promise<CommitResult>;
	compare(base: string, head: string): Promise<Relation>;

	/** Newest first; `page` (1-based) pages through older commits, `perPage` at a time. */
	listCommits(branch: string, path?: string, perPage?: number, page?: number): Promise<CommitInfo[]>;
	/** Changed files of a commit vs its first parent; `previous` is the old path of a rename, when the host reports it. */
	getCommitFiles(sha: string): Promise<{ parent: string | null; files: CommitFile[] }>;
	/** Conteúdo do arquivo em `ref`; com `maxBytes`, recusa (FileTooLarge) pelo tamanho, antes de baixar. */
	getFileAt(path: string, ref: string, opts?: { maxBytes?: number }): Promise<ArrayBuffer | null>;
	listTags(): Promise<{ name: string; sha: string }[]>;
	rateLimit(): Promise<{ limit: number; remaining: number; reset: number } | null>;
	countFiles(branch: string): Promise<number>;
	/** Raw HTTP access for host-specific extras (e.g. Git LFS). */
	request(method: string, path: string, body?: unknown, opts?: { accept?: string; okStatuses?: number[] }): Promise<{ status: number; json: unknown; arrayBuffer: ArrayBuffer; headers: Record<string, string> }>;
	/** HTTPS clone URL base of the repo (used by Git LFS). */
	gitUrl(): string;
	authHeader(): string;
	/** When the token expires (epoch ms), if the host reports it; null = unknown or never. */
	tokenExpiresAt?(): number | null;
	/** Branches of the repository (name → head commit). */
	listBranches?(): Promise<{ name: string; sha: string }[]>;
	/**
	 * Web address of a repository path: the file at `ref` (a commit sha or branch), its history on
	 * branch `ref`, or the repository itself (path ignored). Null when the host has no such page.
	 */
	webUrl?(kind: WebLink, path: string, ref: string): string | null;
}
