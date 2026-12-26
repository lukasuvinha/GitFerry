// Carimbo do destino (A2, F1-5, P3) e interruptor de compartilhamento (P5). Módulo puro, testado em
// tests/f2-destination.
//
// Ideia: o destino (repositório, branch, pasta no repositório) e cada pasta compartilhada só valem
// depois de escolhidos NESTE aparelho. A escolha fica gravada no armazenamento local (que não
// sincroniza), como o token. Toda mudança feita pela interface do plugin passa por saveSettings()
// (onSave); mudanças que chegam pelo data.json (outro aparelho, outro plugin, edição no disco) passam
// por loadSettings() (onLoad), que nunca carimba. Comparar com o que foi carregado por último impede
// que salvar uma opção qualquer depois "lave" um destino que chegou de fora.

import type { SharedFolder } from "./types.ts";

export interface KeyValue {
	get(key: string): string | null;
	set(key: string, value: string | null): void;
}

export interface DestinationSettings {
	provider?: unknown;
	owner?: unknown;
	repo?: unknown;
	branch?: unknown;
	repoSubdir?: unknown;
	sharedFolders?: unknown;
}

export type DestinationState = "ok" | "unconfirmed" | "changed";

const str = (v: unknown) => (typeof v === "string" ? v : "");
const sub = (v: unknown) => str(v).replace(/^\/+|\/+$/g, "");

/** JSON de uma lista: nenhum separador pode ser usado para forjar outra combinação de campos. */
function key(parts: string[]): string {
	return JSON.stringify(parts);
}

/** Identidade do destino principal; "" quando ainda não há repositório. Nomes do GitHub ignoram maiúsculas. */
export function mainKey(s: DestinationSettings): string {
	const owner = str(s.owner).trim();
	const repo = str(s.repo).trim();
	if (!owner || !repo) return "";
	return key([str(s.provider) || "github", owner.toLowerCase(), repo.toLowerCase(), str(s.branch) || "main", sub(s.repoSubdir)]);
}

/** Identidade de uma pasta compartilhada: inclui a pasta local, para que não possa ser trocada por outra. */
export function sharedKey(f: SharedFolder): string {
	return key([str(f.id), sub(f.folder), str(f.provider) || "github", str(f.owner).toLowerCase(), str(f.repo).toLowerCase(), str(f.branch) || "main", sub(f.subdir)]);
}

const MAIN_STAMP = "dest:main";
const sharedStamp = (id: string) => `dest:shared:${id}`;
const SHARING = "sharing:enabled";

export class DestinationGuard {
	private loaded = new Map<string, string>();
	private kv: KeyValue;
	constructor(kv: KeyValue) {
		this.kv = kv;
	}

	private slots(s: DestinationSettings): Map<string, string> {
		const out = new Map<string, string>([["main", mainKey(s)]]);
		const list = Array.isArray(s.sharedFolders) ? (s.sharedFolders as SharedFolder[]) : [];
		for (const f of list) if (f && typeof f === "object" && str(f.id)) out.set(`shared:${f.id}`, sharedKey(f));
		return out;
	}

	/** data.json lido do disco: lembra o que veio, sem carimbar nada. */
	onLoad(s: DestinationSettings) {
		this.loaded = this.slots(s);
	}

	/** Configurações salvas pela interface: carimba só o que mudou em relação ao último carregamento. */
	onSave(s: DestinationSettings) {
		const now = this.slots(s);
		for (const [slot, k] of now) {
			if (!k || this.loaded.get(slot) === k) continue;
			this.kv.set(slot === "main" ? MAIN_STAMP : sharedStamp(slot.slice("shared:".length)), k);
		}
		this.loaded = now;
	}

	check(s: DestinationSettings): DestinationState {
		const k = mainKey(s);
		if (!k) return "ok";
		const stamp = this.kv.get(MAIN_STAMP);
		if (stamp === k) return "ok";
		return stamp === null ? "unconfirmed" : "changed";
	}

	/**
	 * True quando o repositório (sem olhar branch e pasta) é o do carimbo. Serve só à operação que já estava
	 * rodando quando o data.json mudou: ela termina no destino antigo, que foi confirmado aqui.
	 */
	stampedRepo(provider: string, owner: string, repo: string): boolean {
		try {
			const k = JSON.parse(this.kv.get(MAIN_STAMP) ?? "null") as unknown;
			return Array.isArray(k) && k[0] === provider && k[1] === owner.trim().toLowerCase() && k[2] === repo.trim().toLowerCase();
		} catch {
			return false;
		}
	}

	/** Confirmação explícita do usuário neste aparelho. */
	confirm(s: DestinationSettings) {
		const k = mainKey(s);
		if (k) this.kv.set(MAIN_STAMP, k);
		this.loaded.set("main", k);
	}

	sharingEnabled(): boolean {
		return this.kv.get(SHARING) === "1";
	}
	setSharingEnabled(on: boolean) {
		this.kv.set(SHARING, on ? "1" : null);
	}

	/** True quando esta pasta compartilhada foi escolhida neste aparelho e o compartilhamento está ligado aqui. */
	sharedAllowed(f: SharedFolder): boolean {
		return this.sharingEnabled() && this.kv.get(sharedStamp(str(f.id))) === sharedKey(f);
	}
	sharedConfirmed(f: SharedFolder): boolean {
		return this.kv.get(sharedStamp(str(f.id))) === sharedKey(f);
	}
	confirmShared(f: SharedFolder) {
		this.kv.set(sharedStamp(str(f.id)), sharedKey(f));
		this.loaded.set(`shared:${f.id}`, sharedKey(f));
	}
}
