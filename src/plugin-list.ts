// community-plugins.json vindo do repositório (P4). Módulo puro, testado em tests/f2-plugin-list.
//
// Desligamentos que chegam são aplicados. Ligamentos novos ficam "retidos": o arquivo no disco não os
// recebe (o Obsidian só liga o que está nele), e o aparelho pergunta antes. Para o sync, a leitura do
// arquivo devolve a lista com os retidos de volta (pluginListView): assim este aparelho nunca envia a
// remoção deles e os outros aparelhos continuam com o plugin ligado.

export interface HeldPlugins {
	/** Ids ligados no repositório e ainda não ligados aqui, na ordem em que chegaram. */
	held: string[];
	/** Retidos que o usuário recusou ligar aqui (não perguntar de novo). */
	declined: string[];
	/** Texto gravado no disco na última aplicação e o texto que veio do repositório. */
	written?: string;
	remote?: string;
}

const ID = /^[A-Za-z0-9._-]{1,128}$/;
const dec = (b: ArrayBuffer) => new TextDecoder().decode(b);
function enc(s: string): ArrayBuffer {
	const u = new TextEncoder().encode(s);
	return u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength);
}
const text = (ids: string[]) => JSON.stringify(ids, null, 2);

function ids(data: ArrayBuffer | null): string[] | null {
	if (!data) return null;
	try {
		const v = JSON.parse(dec(data)) as unknown;
		if (!Array.isArray(v)) return null;
		return v.filter((x): x is string => typeof x === "string" && ID.test(x));
	} catch {
		return null;
	}
}

export function incomingPluginList(
	remote: ArrayBuffer,
	disk: ArrayBuffer | null,
	state: HeldPlugins,
	selfId: string,
): { write: ArrayBuffer; state: HeldPlugins; added: string[]; selfAdded: boolean } {
	const r = ids(remote);
	// Não é uma lista: grava como veio (o Obsidian ignora um arquivo inválido).
	if (!r) return { write: remote, state, added: [], selfAdded: false };
	const here = new Set(ids(disk) ?? []);
	const inRemote = new Set(r);
	const held = state.held.filter((id) => inRemote.has(id) && !here.has(id));
	const added: string[] = [];
	for (const id of r) {
		if (id === selfId || here.has(id) || held.includes(id)) continue;
		held.push(id);
		added.push(id);
	}
	const list = r.filter((id) => !held.includes(id));
	const selfAdded = !list.includes(selfId);
	if (selfAdded) list.push(selfId);
	const written = text(list);
	// Com o GitFerry recolocado, a lista "do repositório" vista pelo sync inclui ele: o reparo sobe.
	const remoteText = selfAdded ? text([...r.filter((id) => id !== selfId), selfId]) : dec(remote);
	const declined = state.declined.filter((id) => held.includes(id));
	return { write: enc(written), state: { held, declined, written, remote: remoteText }, added, selfAdded };
}

/** O que o sync lê do arquivo no disco: a lista local com os retidos de volta. */
export function pluginListView(disk: ArrayBuffer, state: HeldPlugins, selfId: string): ArrayBuffer {
	if (!state.held.length) return disk;
	const raw = dec(disk);
	if (state.written !== undefined && state.remote !== undefined && raw === state.written) return enc(state.remote);
	const here = ids(disk);
	if (!here) return disk;
	const extra = state.held.filter((id) => !here.includes(id) && id !== selfId);
	return extra.length ? enc(text([...here, ...extra])) : disk;
}

/**
 * Onde o estado dos retidos mora (F2-3): dentro do estado do sync (sync-state.json), não no
 * armazenamento local do Obsidian. Os dois precisam viver e morrer juntos: com a base do sync intacta e
 * os retidos perdidos, a próxima mudança local na lista enviaria a remoção deles e desligaria os
 * plugins nos outros aparelhos. Sem base nenhuma, o sync recomeça do zero e não envia remoções.
 * O valor vem de um arquivo no disco, então é validado a cada leitura.
 */
export function heldStoreIn(holder: () => { heldPlugins?: HeldPlugins }): { get(): HeldPlugins; set(v: HeldPlugins): void } {
	const okIds = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && ID.test(x)) : []);
	return {
		get: () => {
			const v = holder().heldPlugins as Partial<HeldPlugins> | undefined;
			if (!v || typeof v !== "object") return { held: [], declined: [] };
			const out: HeldPlugins = { held: okIds(v.held), declined: okIds(v.declined) };
			if (typeof v.written === "string") out.written = v.written;
			if (typeof v.remote === "string") out.remote = v.remote;
			return out;
		},
		set: (v) => {
			holder().heldPlugins = v.held.length || v.declined.length ? v : undefined;
		},
	};
}

/** Liga aqui os retidos aceitos: devolve a nova lista do disco e o estado sem eles. */
export function acceptHeld(disk: ArrayBuffer | null, state: HeldPlugins, accept: string[]): { write: ArrayBuffer; state: HeldPlugins } {
	const here = ids(disk) ?? [];
	const list = [...here, ...accept.filter((id) => !here.includes(id))];
	const held = state.held.filter((id) => !accept.includes(id));
	return { write: enc(text(list)), state: { held, declined: state.declined.filter((id) => held.includes(id)) } };
}
