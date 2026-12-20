// O GitFerry só fala com o GitHub. Um data.json antigo (do Vault Sync for Git, copiado à mão, ou de um
// aparelho desatualizado) pode citar GitLab, Gitea/Codeberg, Bitbucket, Gitee ou Azure DevOps. Essas
// configurações nunca são redirecionadas para o GitHub (isso poderia mandar o vault para um repositório
// qualquer com o mesmo nome): viram "não configurado", e o usuário escolhe o repositório de novo.
// Também apaga as opções de recursos removidos (espelho, LFS, conflitos como PR). Módulo puro.

import type { Provider, SharedFolder, VaultSyncSettings } from "./types.ts";

export const PROVIDERS: readonly Provider[] = ["github"];

export function isKnownProvider(p: unknown): p is Provider {
	return typeof p === "string" && (PROVIDERS as readonly string[]).includes(p);
}

/** What a removed host was used for, kept so the user can see what to set up again. */
export interface RemovedHostRecord {
	provider: string;
	owner: string;
	repo: string;
	branch: string;
}

export interface RemovedHostsResult {
	/** The main repository used a removed host: sync is paused until a new repository is set. */
	main: RemovedHostRecord | null;
	/** Shared folders on a removed host (left as they are; they are skipped at runtime). */
	shared: string[];
}

/** Opções de recursos que não existem mais no GitFerry (só leitura de data.json antigo). */
const LEGACY_KEYS = ["mirror", "lfsThresholdMB"] as const;

/**
 * Normaliza, no lugar, as configurações lidas do data.json. O repositório principal num host removido
 * mantém as outras opções, mas perde dono e repositório (guardados em `removedHost`), então nenhum sync
 * roda até o usuário informar um repositório. Pastas compartilhadas em host removido ficam como estão:
 * continuam fora do repositório principal e são puladas (ver `isKnownProvider`).
 */
export function dropRemovedHosts(s: VaultSyncSettings): RemovedHostsResult {
	const out: RemovedHostsResult = { main: null, shared: [] };
	if (!isKnownProvider(s.provider)) {
		out.main = { provider: String(s.provider), owner: s.owner ?? "", repo: s.repo ?? "", branch: s.branch ?? "" };
		s.removedHost = out.main;
		s.provider = "github";
		s.owner = "";
		s.repo = "";
	}
	const raw = s as unknown as Record<string, unknown>;
	for (const k of LEGACY_KEYS) delete raw[k];
	for (const f of s.sharedFolders ?? []) {
		// Conflito como pull request saiu: o conflito sempre vira cópia de conflito.
		delete (f as unknown as Record<string, unknown>).conflicts;
		if (!isKnownProvider(f.provider)) out.shared.push(f.folder);
	}
	return out;
}

/** True while the main repository still points at a removed host (set by dropRemovedHosts). */
export function removedHostPending(s: VaultSyncSettings): boolean {
	return !!s.removedHost && (!s.owner || !s.repo);
}

/** The main repository must not sync: it is (or was, until a new repository is entered) on a removed host. */
export function mainSyncBlocked(s: VaultSyncSettings): boolean {
	return removedHostPending(s) || !isKnownProvider(s.provider);
}

/** Shared folders that can sync (on, complete, and on a supported host). */
export function syncableSharedFolders(list: SharedFolder[] | null | undefined): SharedFolder[] {
	return (list ?? []).filter((f) => f.enabled && f.folder && f.owner && f.repo && isKnownProvider(f.provider));
}

/** Which notice to show after loading settings: "main" (sync paused), "other" (shared folders), or none. */
export function removedHostNotice(r: RemovedHostsResult, s: VaultSyncSettings): "main" | "other" | null {
	if (r.main || removedHostPending(s)) return "main";
	return r.shared.length ? "other" : null;
}
