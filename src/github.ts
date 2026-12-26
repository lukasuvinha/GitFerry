// Minimal GitHub REST client built on Obsidian's requestUrl, which works on desktop and
// mobile and is not subject to CORS. No git binary, no isomorphic-git.

import { arrayBufferToBase64, requestUrl } from "obsidian";
import type { RequestUrlParam, RequestUrlResponse } from "obsidian";
import { webBase } from "./auth.ts";
import { FileTooLarge, NotFastForward, RemoteError } from "./remote.ts";
import { codedRemoteError, SyncError } from "./errors.ts";
import type { BlobHint, CommitFile, CommitInfo, CommitRequest, CommitResult, Relation, Remote, TreeEntry, Upsert, WebLink } from "./remote.ts";
import { gitBlobSha, isShaLike, pool, sleep, TimedOut, withTimeout } from "./util.ts";

export type { CommitInfo, TreeEntry } from "./remote.ts";

export interface GitHubConfig {
	token: string;
	apiBase: string;
	owner: string;
	repo: string;
	/** Called once after a 401 with the token that failed (e.g. to refresh a sign-in token); true = retry. */
	onUnauthorized?: (failedToken: string) => Promise<boolean>;
	/**
	 * EXT-06: trava no único caminho até o repositório. Chamada antes de toda requisição a /repos/...;
	 * lança quando este destino não foi aprovado neste aparelho. Fica aqui, e não em cada comando, para que
	 * um comando novo já nasça protegido. Contas e listas (/user, /rate_limit) não passam por ela: o
	 * assistente precisa delas antes de existir um destino.
	 */
	guard?: () => void;
}

export interface NewTreeEntry {
	path: string;
	mode: string;
	type: "blob";
	sha?: string | null;
	content?: string;
}

export class GitHubError extends RemoteError {}

/**
 * Parses GitHub's `github-authentication-token-expiration` header ("2026-11-01 12:00:00 -0700" or
 * "... UTC"). Done by hand because Safari/iOS's Date.parse rejects that format.
 */
export function parseTokenExpiry(v: string | undefined): number | null {
	const m = /^(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d):(\d\d)\s*(?:(UTC|Z)|([+-])(\d\d):?(\d\d))?/i.exec((v ?? "").trim());
	if (!m) return null;
	const utc = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
	const offset = m[8] ? (m[8] === "-" ? -1 : 1) * (+m[9] * 60 + +m[10]) * 60_000 : 0;
	return utc - offset;
}

// Text up to this size is sent inline in tree requests (saves one API call per file).
const INLINE_MAX = 400 * 1024;
const TREE_CHUNK_BYTES = 3 * 1024 * 1024;
const TREE_CHUNK_ENTRIES = 400;
const UPLOAD_BATCH = 8;
/**
 * Issue #2: acima deste tamanho, um arquivo é enviado sozinho. Ler, cifrar, converter para base64 e
 * montar o corpo JSON cria várias cópias inteiras dele; dois desses ao mesmo tempo dobram o pico de
 * memória, e no celular é o pico que faz o sistema encerrar o Obsidian.
 */
export const LARGE_UPLOAD_BYTES = 4 * 1024 * 1024;
/** Issue #7: um id de 64 caracteres hexadecimais é de um repositório no formato SHA-256. */
const SHA256_ID = /^[0-9a-f]{64}$/i;
/** EXT-05: um id fora do formato mudaria o endereço pedido com o token. Conferido em todo id que vira URL. */
function needSha(sha: unknown, what: string): void {
	if (!isShaLike(sha)) throw new Error(`Invalid ${what} id: refusing to call the GitHub API.`);
}

function refuseSha256(sha: unknown): void {
	if (typeof sha === "string" && SHA256_ID.test(sha)) throw new SyncError("sha256Repo", { host: "GitHub" });
}

function header(res: RequestUrlResponse, name: string): string | undefined {
	const h = res.headers ?? {};
	const key = Object.keys(h).find((k) => k.toLowerCase() === name);
	return key ? h[key] : undefined;
}

// Shapes of the GitHub REST responses this client reads (only the fields used).
interface GhRepo { private: boolean; archived?: boolean; default_branch: string; html_url: string; size: number }
interface GhRepoListItem { owner: { login: string }; name: string; private: boolean; updated_at: string; default_branch: string }
interface GhRef { object: { sha: string } }
interface GhSha { sha: string }
interface GhCommit { tree: { sha: string } }
interface GhTree { tree: TreeEntry[]; truncated: boolean }
interface GhCommitListItem { sha: string; commit: { message: string; author?: { date?: string; name?: string }; committer?: { date?: string } } }
interface GhCommitDetail { parents?: { sha: string }[]; files?: { filename: string; status: string; previous_filename?: string }[] }
interface GhTag { name: string; commit: { sha: string } }
interface GhBranch { name: string; commit: { sha: string } }
interface GhRateLimit { resources: { core: { limit: number; remaining: number; reset: number } } }

function safeJson(res: RequestUrlResponse): { message?: string } | null {
	try {
		return res.json as { message?: string };
	} catch {
		return null;
	}
}

const encPath = (p: string) => p.split("/").map(encodeURIComponent).join("/");

export class GitHub implements Remote {
	readonly kind = "github" as const;
	readonly label = "GitHub";
	private cfg: () => GitHubConfig;
	private expiry: { token: string; at: number | null } | null = null;
	/** Waits between retries; replaceable in tests so they don't really sleep. */
	delay: (ms: number) => Promise<void> = sleep;
	/** Transporte (o requestUrl do Obsidian); trocado nos testes. */
	send: (req: RequestUrlParam) => Promise<RequestUrlResponse> = (req) => requestUrl(req);
	/**
	 * Tempos limite em ms (021 §2.1, 022 §5). Leituras pequenas: 30 s. Listagem da árvore (cofre grande,
	 * resposta de alguns MB): 90 s. Gravações (árvore, commit, branch): 45 s mais 10 s por MB enviado. Envio e
	 * download de arquivo: 60 s mais 10 s por MB, para não cortar anexo grande em rede lenta; download de
	 * tamanho desconhecido: 5 min. Teto: 20 min. Trocados nos testes por valores pequenos.
	 */
	limits = { read: 30_000, list: 90_000, write: 45_000, blobBase: 60_000, perMB: 10_000, unknownDownload: 300_000, max: 1_200_000 };

	/** Quanto esperar por uma requisição: `bodyBytes` é o tamanho enviado, `sizeHint` o do arquivo a baixar. */
	timeoutFor(method: string, path: string, bodyBytes: number, sizeHint?: number): number {
		const L = this.limits;
		const route = path.split("?")[0];
		// Tamanho em degraus de 0,1 MB (1 s cada): corpo pequeno fica com o limite base exato.
		const mb = (n: number | undefined) => (typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.floor((n / (1024 * 1024)) * 10) / 10 : 0);
		const grow = (n: number | undefined) => Math.min(L.max, Math.round(L.blobBase + mb(n) * L.perMB));
		if (/^(GET|HEAD)$/i.test(method)) {
			if (/\/git\/blobs\/[^/]+$/.test(route)) {
				const known = typeof sizeHint === "number" && Number.isFinite(sizeHint) && sizeHint >= 0;
				return known ? grow(sizeHint) : L.unknownDownload;
			}
			if (/\/git\/trees\//.test(route)) return L.list;
			return L.read;
		}
		if (/^POST$/i.test(method) && /\/git\/blobs$/.test(route)) return grow(bodyBytes);
		// Um bloco de árvore leva até 3 MB de texto embutido (TREE_CHUNK_BYTES): o limite cresce com o corpo.
		return Math.min(L.max, Math.round(L.write + mb(bodyBytes) * L.perMB));
	}
	constructor(cfg: () => GitHubConfig) {
		this.cfg = cfg;
	}

	tokenExpiresAt(): number | null {
		const e = this.expiry;
		return e && e.token === this.cfg().token ? e.at : null;
	}

	gitUrl(): string {
		const c = this.cfg();
		return `${webBase(c.apiBase)}/${c.owner}/${c.repo}.git`;
	}

	authHeader(): string {
		return `Basic ${btoa(`x-access-token:${this.cfg().token}`)}`;
	}

	/**
	 * One atomic commit: blobs → chained trees (bounded memory, bounded request size) → commit →
	 * fast-forward-only ref update.
	 */
	async commit(req: CommitRequest): Promise<CommitResult> {
		let tree = req.parentTree;
		let chunk: NewTreeEntry[] = [];
		let chunkBytes = 0;
		const blobShas = new Map<string, string>();
		const flush = async () => {
			if (!chunk.length) return;
			tree = await this.createTree(tree, chunk);
			chunk = [];
			chunkBytes = 0;
		};
		const ups = req.upserts;
		for (let i = 0; i < ups.length; i += UPLOAD_BATCH) {
			req.progress?.(Math.min(i + UPLOAD_BATCH, ups.length), ups.length);
			const batch = ups.slice(i, i + UPLOAD_BATCH);
			const isLarge = (u: Upsert) => !u.sha && (u.size ?? 0) > LARGE_UPLOAD_BYTES;
			// Low concurrency for writes: GitHub's secondary rate limit punishes parallel content creation.
			// Issue #2: os pequenos vão 2 de cada vez; os grandes, depois, um de cada vez.
			const one = async (u: Upsert) => {
				if (u.sha) {
					chunk.push({ path: u.path, mode: u.mode, type: "blob", sha: u.sha });
					chunkBytes += 100;
					return;
				}
				const data = await u.load();
				const text = data.byteLength <= INLINE_MAX ? (u.text?.(data) ?? null) : null;
				if (text !== null) {
					chunk.push({ path: u.path, mode: u.mode, type: "blob", content: text });
					chunkBytes += data.byteLength;
				} else {
					const sha = await this.createBlob(arrayBufferToBase64(data));
					blobShas.set(u.path, sha);
					chunk.push({ path: u.path, mode: u.mode, type: "blob", sha });
					chunkBytes += 100;
				}
			};
			await pool(batch.filter((u) => !isLarge(u)), 2, one);
			for (const u of batch.filter(isLarge)) await one(u);
			if (chunkBytes >= TREE_CHUNK_BYTES || chunk.length >= TREE_CHUNK_ENTRIES) await flush();
		}
		for (const p of req.deletes) {
			chunk.push({ path: p, mode: "100644", type: "blob", sha: null });
			if (chunk.length >= TREE_CHUNK_ENTRIES) await flush();
		}
		await flush();
		const sha = await this.createCommit(req.message, tree, [req.parent], req.author);
		// The PATCH below only refuses non-fast-forwards. If the branch was force-pushed back to an older
		// commit while we were uploading (a rollback), our commit would still fast-forward from there and
		// silently undo it. Only move the branch from exactly the commit we built on.
		if ((await this.getRef(req.branch)) !== req.parent) throw new NotFastForward();
		// Issue #2: o motor registra o commit antes do passo que pode "dar certo sem avisar" (o PATCH).
		await req.beforeMove?.(sha);
		if (!(await this.updateRef(req.branch, sha))) throw new NotFastForward();
		return { sha, fastForward: true, blobShas };
	}

	private get repoPath(): string {
		const c = this.cfg();
		return `/repos/${encodeURIComponent(c.owner)}/${encodeURIComponent(c.repo)}`;
	}

	async request(
		method: string,
		path: string,
		body?: unknown,
		opts: { accept?: string; okStatuses?: number[]; sizeHint?: number } = {},
	): Promise<RequestUrlResponse> {
		let c = this.cfg();
		if (path.startsWith("/repos/")) c.guard?.();
		if (!c.token) throw codedRemoteError((m, st, i) => new GitHubError(m, st, i), "noToken", 401, "GitHub");
		const url = (c.apiBase || "https://api.github.com").replace(/\/+$/, "") + path;
		let lastErr: unknown;
		let reauthed = false;
		let secondaryWaited = false;
		// Blobs, trees and commits are content-addressed and moving a branch to the same commit changes
		// nothing, so those are safe to repeat. Other writes (a new branch, the first file, a repository,
		// a pull request) may have been applied when the answer was lost: repeating them fails and reads
		// as "the branch moved", so they aren't repeated after a server or network error.
		const once = !/^(GET|HEAD)$/i.test(method) && !(/^POST$/i.test(method) && /\/git\/(blobs|trees|commits)$/.test(path)) && !(/^PATCH$/i.test(method) && /\/git\/refs\//.test(path));

		const payload = body !== undefined ? JSON.stringify(body) : undefined;
		const limit = this.timeoutFor(method, path, payload?.length ?? 0, opts.sizeHint);

		for (let attempt = 0; attempt < 4; attempt++) {
			let res: RequestUrlResponse;
			try {
				res = await withTimeout(this.send({
					url,
					method,
					headers: {
						Authorization: `Bearer ${c.token}`,
						Accept: opts.accept ?? "application/vnd.github+json",
						"X-GitHub-Api-Version": "2022-11-28",
						// GitHub marks responses cacheable for 60s and Obsidian's HTTP layer honours that.
						// A stale branch head would look like remote deletions, so always revalidate.
						"Cache-Control": "no-cache",
						Pragma: "no-cache",
					},
					contentType: body !== undefined ? "application/json" : undefined,
					body: payload,
					throw: false,
				}), limit);
			} catch (e) {
				// Tempo limite: não repete. Repetir multiplicaria a espera (4 x o limite) e empilharia
				// requisições órfãs; o próximo sync tenta de novo. No PATCH do branch, o registro pendente
				// (028) resolve no sync seguinte se o GitHub aplicou sem a resposta chegar.
				if (e instanceof TimedOut) {
					throw codedRemoteError((m, st, i) => new GitHubError(m, st, i), "noResponse", 0, "GitHub", { sec: Math.round(limit / 1000) });
				}
				// Network failure (offline, DNS, TLS). Retry with backoff.
				lastErr = e;
				if (once) break;
				// No point waiting after the last attempt: report the failure right away.
				if (attempt < 3) await this.delay(1000 * 2 ** attempt);
				continue;
			}

			if (res.status < 300 || opts.okStatuses?.includes(res.status)) {
				if (res.status < 300) {
					// Not every endpoint sends the header: keep what we learned for this token.
					const at = parseTokenExpiry(header(res, "github-authentication-token-expiration"));
					if (at !== null || this.expiry?.token !== c.token) this.expiry = { token: c.token, at };
				}
				return res;
			}

			const data = safeJson(res);
			const msg = data?.message ?? `HTTP ${res.status}`;

			if (res.status === 403 || res.status === 429) {
				const retryAfter = Number(header(res, "retry-after"));
				const remaining = header(res, "x-ratelimit-remaining");
				const reset = Number(header(res, "x-ratelimit-reset"));
				let waitMs = 0;
				if (retryAfter) waitMs = retryAfter * 1000;
				else if (remaining === "0" && reset) waitMs = reset * 1000 - Date.now() + 1000;
				if (waitMs > 0 && waitMs <= 60_000 && attempt < 3) {
					await this.delay(waitMs);
					continue;
				}
				if (waitMs > 0) {
					throw codedRemoteError((m, st, i) => new GitHubError(m, st, i), "rateLimitMin", res.status, "GitHub", { min: Math.ceil(waitMs / 60000) });
				}
				// Secondary rate limits often come without Retry-After; GitHub asks clients to wait at
				// least a minute. Do that once, then give up with a readable message.
				if (/secondary rate limit/i.test(msg)) {
					if (!secondaryWaited && attempt < 3) {
						secondaryWaited = true;
						await this.delay(60_000);
						continue;
					}
					throw codedRemoteError((m, st, i) => new GitHubError(m, st, i), "secondaryRateLimit", res.status, "GitHub");
				}
			}
			if (res.status >= 500 && attempt < 3) {
				lastErr = new GitHubError(msg, res.status, { host: "GitHub" });
				if (once) break;
				await this.delay(1000 * 2 ** attempt);
				continue;
			}
			if (res.status === 401) {
				if (!reauthed && c.onUnauthorized && (await c.onUnauthorized(c.token))) {
					reauthed = true;
					c = this.cfg();
					attempt--;
					continue;
				}
				throw codedRemoteError((m, st, i) => new GitHubError(m, st, i), "badToken", 401, "GitHub");
			}
			// Uma gravação no repositório recusada com 403 (o limite de requisições já foi tratado acima) ou
			// 404 quer dizer token que lê mas não grava: fine-grained sem "Contents: Read and write", ou
			// repositório público que não foi marcado no token. O genérico "acesso recusado" não dizia isso.
			// A mensagem é nossa: o texto da resposta não entra, então nada que o servidor ecoe vai para o log.
			if ((res.status === 403 || res.status === 404) && !/^(GET|HEAD)$/i.test(method) && path.startsWith(`${this.repoPath}/`)) {
				throw codedRemoteError((m, st, i) => new GitHubError(m, st, i), "noWriteAccess", res.status, "GitHub", { repo: `${c.owner}/${c.repo}`, status: res.status });
			}
			throw new GitHubError(`${msg} (${method} ${path.split("?")[0]})`, res.status, { host: "GitHub" });
		}
		if (lastErr instanceof RemoteError) throw lastErr;
		if (lastErr instanceof Error) throw new GitHubError(lastErr.message, 0, { host: "GitHub" });
		throw codedRemoteError((m, st, i) => new GitHubError(m, st, i), "network", 0, "GitHub");
	}

	private async json<T>(method: string, path: string, body?: unknown): Promise<T> {
		return (await this.request(method, path, body)).json as T;
	}

	// ---- account / repo ----

	async getUser(): Promise<{ login: string }> {
		return this.json<{ login: string }>("GET", "/user");
	}

	async getRepo(): Promise<{ private: boolean; archived?: boolean; default_branch: string; html_url: string; size: number } | null> {
		const res = await this.request("GET", this.repoPath, undefined, { okStatuses: [404] });
		return res.status === 404 ? null : (res.json as GhRepo);
	}

	/** Repositories the token can see, most recently updated first. */
	async listRepos(maxPages = 3): Promise<{ owner: string; name: string; private: boolean; updated: string; defaultBranch: string }[]> {
		const out: { owner: string; name: string; private: boolean; updated: string; defaultBranch: string }[] = [];
		// Signed in through the GitHub App (user-to-server tokens start with ghu_): /user/repos lists every
		// repository the user can see, but the app can only sync those it is installed on.
		if (this.cfg().token.startsWith("ghu_")) {
			const inst = await this.json<{ installations: { id: number }[] }>("GET", "/user/installations?per_page=100");
			for (const i of inst.installations ?? []) {
				for (let page = 1; page <= maxPages; page++) {
					const res = await this.json<{ repositories: GhRepoListItem[] }>("GET", `/user/installations/${i.id}/repositories?per_page=100&page=${page}`);
					const list = res.repositories ?? [];
					for (const r of list) out.push({ owner: r.owner.login, name: r.name, private: r.private, updated: r.updated_at, defaultBranch: r.default_branch });
					if (list.length < 100) break;
				}
			}
			return out.sort((a, b) => b.updated.localeCompare(a.updated));
		}
		for (let page = 1; page <= maxPages; page++) {
			const list = await this.json<GhRepoListItem[]>("GET", `/user/repos?per_page=100&page=${page}&sort=updated&affiliation=owner,collaborator,organization_member`);
			for (const r of list) out.push({ owner: r.owner.login, name: r.name, private: r.private, updated: r.updated_at, defaultBranch: r.default_branch });
			if (list.length < 100) break;
		}
		return out;
	}

	/** Number of files on a branch (0 if the branch or repo is empty). */
	async countFiles(branch: string): Promise<number> {
		const head = await this.getRef(branch);
		if (!head) return 0;
		return (await this.listTree(await this.getCommitTree(head))).filter((e) => e.type === "blob").length;
	}

	async createRepo(name: string, org?: string): Promise<{ html_url: string }> {
		const path = org ? `/orgs/${encodeURIComponent(org)}/repos` : "/user/repos";
		return this.json<{ html_url: string }>("POST", path, {
			name,
			private: true,
			auto_init: false,
			description: "Obsidian vault (synced by GitFerry)",
		});
	}

	// ---- refs / commits / trees / blobs ----

	/** Head commit sha of a branch, or null if the branch (or the whole repo) is empty/missing. */
	async getRef(branch: string): Promise<string | null> {
		const res = await this.request("GET", `${this.repoPath}/git/ref/heads/${encPath(branch)}?_=${Date.now()}`, undefined, {
			okStatuses: [404, 409],
		});
		if (res.status === 404 || res.status === 409) return null;
		const sha = (res.json as GhRef).object.sha;
		// Issue #7: todo sync, envio, histórico e gravação começa pelo commit do branch. Recusar aqui para
		// antes de qualquer envio ou exclusão.
		refuseSha256(sha);
		return sha;
	}

	async createRef(ref: string, sha: string): Promise<void> {
		await this.json<unknown>("POST", `${this.repoPath}/git/refs`, { ref, sha });
	}

	/** Fast-forward only. Returns false if someone else pushed first. */
	async updateRef(branch: string, sha: string): Promise<boolean> {
		const res = await this.request(
			"PATCH",
			`${this.repoPath}/git/refs/heads/${encPath(branch)}`,
			{ sha, force: false },
			{ okStatuses: [409, 422] },
		);
		if (res.status < 300) return true;
		// Only a non-fast-forward means "another device pushed first"; anything else (e.g. a protected
		// branch) is a real error the user must see, not something to retry.
		const msg = String(safeJson(res)?.message ?? "");
		if (/fast[- ]forward/i.test(msg) || res.status === 409) return false;
		throw new GitHubError(`Could not update branch ${branch}: ${msg || `HTTP ${res.status}`}`, res.status, { host: "GitHub" });
	}

	/**
	 * How `head` relates to `base`: "ahead" (head contains base), "behind" (head is older),
	 * "identical", "diverged" (history rewritten), or "missing" (base commit no longer exists).
	 */
	async compare(base: string, head: string): Promise<Relation> {
		// AUD-1, terceira camada: um sha fora do formato mudaria o endereço pedido com o token.
		if (!isShaLike(base) || !isShaLike(head)) throw new Error("Invalid commit id: refusing to call the GitHub compare API.");
		const res = await this.request("GET", `${this.repoPath}/compare/${base}...${head}?per_page=1`, undefined, {
			okStatuses: [404],
		});
		return res.status === 404 ? "missing" : (res.json as { status: Relation }).status;
	}

	async getCommitTree(sha: string): Promise<string> {
		needSha(sha, "commit");
		return (await this.json<GhCommit>("GET", `${this.repoPath}/git/commits/${sha}`)).tree.sha;
	}

	async getTree(sha: string, recursive: boolean): Promise<{ tree: TreeEntry[]; truncated: boolean }> {
		needSha(sha, "tree");
		return this.json<GhTree>("GET", `${this.repoPath}/git/trees/${sha}${recursive ? "?recursive=1" : ""}`);
	}

	/** Full file list of a tree, walking sub-trees if GitHub truncated the recursive listing. */
	async listTree(sha: string): Promise<TreeEntry[]> {
		const res = await this.getTree(sha, true);
		if (!res.truncated) return res.tree;
		const out: TreeEntry[] = [];
		const walk = async (treeSha: string, prefix: string) => {
			const t = await this.getTree(treeSha, false);
			// A folder too large to list in full: a partial list would make the missing files look
			// deleted in the repository, so stop instead.
			if (t.truncated) throw new SyncError("repoTooLarge", { host: "GitHub" });
			for (const e of t.tree) {
				const p = prefix ? `${prefix}/${e.path}` : e.path;
				if (e.type === "tree") await walk(e.sha, p);
				else out.push({ ...e, path: p });
			}
		};
		await walk(sha, "");
		return out;
	}

	async getBlob(sha: string, hint?: BlobHint): Promise<ArrayBuffer> {
		// AUD-1: os shas da base salva também chegam aqui (marcas de alteração no editor).
		needSha(sha, "blob");
		const res = await this.request("GET", `${this.repoPath}/git/blobs/${sha}`, undefined, {
			accept: "application/vnd.github.raw+json",
			// O tempo limite do download cresce com o tamanho do arquivo, quando a listagem informou.
			sizeHint: hint?.size,
		});
		return res.arrayBuffer;
	}

	/**
	 * Teste de gravação (018, proposta 3): cria o blob vazio, que só existe solto (sem commit nem branch).
	 * 403/404 aqui vira "noWriteAccess" pela regra de request().
	 */
	async checkWrite(): Promise<void> {
		await this.createBlob("");
	}

	async createBlob(base64: string): Promise<string> {
		return (await this.json<GhSha>("POST", `${this.repoPath}/git/blobs`, { content: base64, encoding: "base64" })).sha;
	}

	async createTree(baseTree: string | null, tree: NewTreeEntry[]): Promise<string> {
		const body: Record<string, unknown> = { tree };
		if (baseTree) body.base_tree = baseTree;
		return (await this.json<GhSha>("POST", `${this.repoPath}/git/trees`, body)).sha;
	}

	async createCommit(message: string, tree: string, parents: string[], author?: { name: string; email: string }): Promise<string> {
		const body: Record<string, unknown> = { message, tree, parents };
		if (author) body.author = { name: author.name, email: author.email, date: new Date().toISOString() };
		const sha = (await this.json<GhSha>("POST", `${this.repoPath}/git/commits`, body)).sha;
		// Issue #7 (repositório vazio): o commit criado fica solto e o branch não é movido.
		refuseSha256(sha);
		return sha;
	}

	/** Creates the first commit in an empty repo (the Git Data API refuses to work on empty repos). */
	async putFile(path: string, message: string, base64: string, branch: string): Promise<void> {
		await this.json<unknown>("PUT", `${this.repoPath}/contents/${encPath(path)}`, { message, content: base64, branch });
	}

	/** Core API budget. This endpoint does not count against the limit. */
	async rateLimit(): Promise<{ limit: number; remaining: number; reset: number } | null> {
		return (await this.json<GhRateLimit>("GET", "/rate_limit")).resources.core;
	}

	async listTags(): Promise<{ name: string; sha: string }[]> {
		const out: { name: string; sha: string }[] = [];
		for (let page = 1; page <= 30; page++) {
			const list = await this.json<GhTag[]>("GET", `${this.repoPath}/tags?per_page=100&page=${page}`);
			for (const t of list) out.push({ name: t.name, sha: t.commit.sha });
			if (list.length < 100) break;
		}
		return out;
	}

	/** All branches (GET /repos/{owner}/{repo}/branches), up to 3000. */
	async listBranches(): Promise<{ name: string; sha: string }[]> {
		const out: { name: string; sha: string }[] = [];
		for (let page = 1; page <= 30; page++) {
			const list = await this.json<GhBranch[]>("GET", `${this.repoPath}/branches?per_page=100&page=${page}`);
			for (const b of list) out.push({ name: b.name, sha: b.commit.sha });
			if (list.length < 100) break;
		}
		return out;
	}

	webUrl(kind: WebLink, path: string, ref: string): string | null {
		const c = this.cfg();
		const repo = `${webBase(c.apiBase)}/${encodeURIComponent(c.owner)}/${encodeURIComponent(c.repo)}`;
		if (kind === "repo") return repo;
		const tail = path ? `/${encPath(path)}` : "";
		return `${repo}/${kind === "file" ? "blob" : "commits"}/${encPath(ref)}${tail}`;
	}

	// ---- history ----

	async listCommits(branch: string, path?: string, perPage = 30, page = 1): Promise<CommitInfo[]> {
		const q = new URLSearchParams({ sha: branch, per_page: String(perPage) });
		if (page > 1) q.set("page", String(page));
		if (path) q.set("path", path);
		const list = await this.json<GhCommitListItem[]>("GET", `${this.repoPath}/commits?${q.toString()}`);
		return list.map((c) => ({
			sha: c.sha,
			message: c.commit.message,
			date: c.commit.author?.date ?? c.commit.committer?.date ?? "",
			author: c.commit.author?.name ?? "",
		}));
	}

	async getCommitFiles(sha: string): Promise<{ parent: string | null; files: CommitFile[] }> {
		needSha(sha, "commit");
		// Files come 300 per page (GitHub stops at 3000 in total).
		const c = await this.json<GhCommitDetail>("GET", `${this.repoPath}/commits/${sha}?per_page=300&page=1`);
		const files = [...(c.files ?? [])];
		for (let page = 2, last = files.length; page <= 10 && last >= 300; page++) {
			const more = (await this.json<GhCommitDetail>("GET", `${this.repoPath}/commits/${sha}?per_page=300&page=${page}`)).files ?? [];
			files.push(...more);
			last = more.length;
		}
		return {
			parent: c.parents?.[0]?.sha ?? null,
			files: files.map((f) => (f.previous_filename ? { filename: f.filename, status: f.status, previous: f.previous_filename } : { filename: f.filename, status: f.status })),
		};
	}

	/** File content at a commit, or null if it did not exist there. */
	/**
	 * A file's bytes at `ref`. The contents endpoint is only asked for the blob sha: its raw (and
	 * base64) content is transcoded when GitHub takes binary data for UTF-16 text (seen with encrypted
	 * files: 60 bytes came back as 90), while the blob endpoint returns the stored bytes exactly.
	 */
	async getFileAt(path: string, ref: string, opts?: { maxBytes?: number }): Promise<ArrayBuffer | null> {
		const res = await this.request("GET", `${this.repoPath}/contents/${encPath(path)}?ref=${encodeURIComponent(ref)}`, undefined, {
			accept: "application/vnd.github.object+json",
			okStatuses: [404],
		});
		if (res.status === 404) return null;
		const e = res.json as { type?: string; sha?: string; size?: unknown } | null;
		if (!e || e.type !== "file" || !e.sha) return null;
		// Issue #7: a conferência abaixo é SHA-1. Num repositório SHA-256 ela nunca bate: dizer a causa real
		// em vez de "download incompleto", e sem baixar nada.
		refuseSha256(e.sha);
		// AUD-23: com limite, o tamanho vem dos metadados e um arquivo grande (ou sem tamanho válido) é
		// recusado antes de baixar o conteúdo.
		if (opts?.maxBytes !== undefined) {
			const size = typeof e.size === "number" && Number.isFinite(e.size) && e.size >= 0 ? e.size : Number.POSITIVE_INFINITY;
			if (size > opts.maxBytes) throw new FileTooLarge(path, size, opts.maxBytes);
		}
		const data = await this.getBlob(e.sha);
		// An older version shown or restored must be the stored bytes exactly.
		if ((await gitBlobSha(data)) !== e.sha.toLowerCase()) throw new SyncError("incompleteDownload", { path, host: "GitHub", bytes: data.byteLength });
		return data;
	}
}
