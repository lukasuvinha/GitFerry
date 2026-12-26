// "Resolver divergência": junta os dois botões "Igualar" das Ferramentas num só (pedido do Lukas na
// beta.12, 2026-12-25). Nada de lógica nova de apagar: a comparação reaproveita a do "Igualar este
// dispositivo ao repositório" (resetToRemote), parando antes de qualquer escrita; depois a pessoa escolhe o
// lado que vence e roda a ação antiga, que ainda mostra a lista exata e pede confirmação.
import type { SyncMode } from "./plan.ts";
import { SyncCancelled } from "./sync.ts";
import type { ResetPlan, SyncEngine } from "./sync.ts";

export interface Divergence {
	/** Arquivos que só existem neste dispositivo. */
	onlyHere: string[];
	/** Arquivos que só existem no repositório. */
	onlyRepo: string[];
	/** Arquivos que existem nos dois, com conteúdo diferente. */
	different: string[];
}

export type Side = "repo" | "device";

/**
 * Compara este dispositivo com o repositório sem mudar nada. resetToRemote calcula o plano e só escreve
 * depois que a confirmação devolve true; aqui ela devolve false sempre (o mesmo caminho de quando a pessoa
 * cancela). Devolve null quando os dois lados já são iguais.
 */
export async function compareSides(engine: Pick<SyncEngine, "resetToRemote">): Promise<Divergence | null> {
	let seen: ResetPlan | null = null;
	try {
		await engine.resetToRemote(async (plan) => {
			seen = plan;
			return false;
		});
	} catch (e) {
		if (!(e instanceof SyncCancelled)) throw e;
	}
	const plan = seen as ResetPlan | null;
	if (!plan) return null;
	const sorted = (a: string[]) => [...a].sort();
	return { onlyHere: sorted(plan.remove), onlyRepo: sorted(plan.download), different: sorted(plan.overwrite) };
}

/**
 * Que lado pode vencer. O repositório sempre pode (só mexe neste aparelho, com lixeira). Este dispositivo
 * só vence em "sync" e "push": um aparelho só de baixar nunca reescreve o repositório, e um modo
 * desconhecido também não.
 */
export function sideOptions(mode: SyncMode): Record<Side, boolean> {
	return { repo: true, device: mode === "sync" || mode === "push" };
}

/** A ação antiga de cada lado. Qualquer outro valor não roda nada. */
export function actionFor(side: string): "reset" | "overwrite" | null {
	if (side === "repo") return "reset";
	if (side === "device") return "overwrite";
	return null;
}
