// Lista de dispositivos do painel de status (antes da 0.1.1).
//
// Por que existe: a seção "Dispositivos" só deduzia a lista dos últimos 50 commits (trailers Device: e
// Plugin:). Aparelho que parou de sincronizar ficava na lista, nome trocado virava outro aparelho e um
// aparelho ainda no Vault Sync for Git entrava no aviso de versões diferentes.
//
// Onde fica: .vault-sync/devices.json no repositório (ao lado do encryption.json). Não no data.json,
// porque a pasta do próprio GitFerry nunca sincroniza: a escolha valeria só num aparelho. O sync ignora
// .vault-sync/, então o arquivo nunca aparece no cofre. Guarda só nomes de aparelho (que já estão nos
// commits) e o número de dias: nunca token, chave ou outro segredo.
//
// Módulo sem Obsidian: regras puras (testadas em tests/f4-devices) e a leitura e gravação pelo Remote
// (testadas com aparelhos simulados em tests/f4-devices-e2e).

import { NotFastForward, type Remote } from "./remote.ts";
import type { Key } from "./i18n.ts";

export const DEVICES_FILE = ".vault-sync/devices.json";

/** Limites contra um arquivo adulterado no repositório: nome curto e listas pequenas. */
export const LIMITS = { name: 64, entries: 200 } as const;

/** AUD-23: maior que isso, a lista nem é baixada (o arquivo real tem poucos KB). */
export const DEVICES_MAX_BYTES = 256 * 1024;

/** Opções da tela para "esconder sem sync há mais de N dias". */
export const STALE_CHOICES = [7, 30, 90, 365] as const;

export interface DeviceList {
	/** Aparelhos sem sync há mais que isso (dias) ficam escondidos. */
	staleDays: number;
	/** Nomes escondidos na mão (o nome principal, depois de juntar). */
	hidden: string[];
	/** Nome antigo → nome novo do mesmo aparelho. Objeto sem protótipo: "__proto__" é só um nome. */
	aliases: Record<string, string>;
	/**
	 * Nomes antigos juntados com "Juntar mesmo assim", depois do aviso de dois aparelhos em uso. Sem isto a
	 * tela ignoraria a junção logo depois de a pessoa confirmar. Ausente quando não há nenhum.
	 */
	confirmed?: string[];
}

/** Bytes do texto num ArrayBuffer próprio (o Upsert pede ArrayBuffer, não Uint8Array). */
function encodeUtf8(text: string): ArrayBuffer {
	const bytes = new TextEncoder().encode(text);
	const out = new ArrayBuffer(bytes.byteLength);
	new Uint8Array(out).set(bytes);
	return out;
}

const emptyAliases = (): Record<string, string> => Object.create(null) as Record<string, string>;

export const DEFAULT_DEVICE_LIST: DeviceList = Object.freeze({ staleDays: 30, hidden: [], aliases: emptyAliases() });

/** O arquivo de cada cofre: com o cofre numa pasta do repositório, fica dentro dela (como o encryption.json). */
export function devicesPathFor(repoSubdir: string): string {
	const sub = repoSubdir.replace(/^\/+|\/+$/g, "");
	return sub ? `${sub}/${DEVICES_FILE}` : DEVICES_FILE;
}

// Controles (C0, DEL, C1) e marcas de direção/invisíveis que podem disfarçar um nome (ex.: RLO faz
// "\u202Egpj.exe" parecer "exe.jpg"). A tela usa só textContent, então isto é contra disfarce, não XSS.
// eslint-disable-next-line no-control-regex -- os controles são justamente o que se quer tirar do nome
const HIDDEN_CHARS = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;

/** Nome de aparelho limpo para guardar e mostrar: sem controles nem marcas de direção, aparado e curto. */
export function cleanName(raw: string): string {
	return Array.from(String(raw).replace(HIDDEN_CHARS, "").trim()).slice(0, LIMITS.name).join("").trim();
}

function clampDays(n: unknown): number | null {
	if (typeof n !== "number" || !Number.isFinite(n)) return null;
	return Math.min(365, Math.max(1, Math.floor(n)));
}

/** Lê o arquivo. Qualquer coisa estranha (JSON quebrado, tipo errado, lixo) volta ao padrão, campo a campo. */
export function parseDeviceList(text: string | null): DeviceList {
	let raw: unknown = null;
	try {
		raw = text ? JSON.parse(text) : null;
	} catch {
		raw = null;
	}
	const out: DeviceList = { staleDays: DEFAULT_DEVICE_LIST.staleDays, hidden: [], aliases: emptyAliases() };
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
	const o = raw as Record<string, unknown>;
	out.staleDays = clampDays(o.staleDays) ?? out.staleDays;
	if (Array.isArray(o.hidden)) {
		for (const h of o.hidden) {
			if (out.hidden.length >= LIMITS.entries) break;
			const n = typeof h === "string" ? cleanName(h) : "";
			if (n && !out.hidden.includes(n)) out.hidden.push(n);
		}
	}
	if (o.aliases && typeof o.aliases === "object" && !Array.isArray(o.aliases)) {
		let count = 0;
		for (const [k, v] of Object.entries(o.aliases as Record<string, unknown>)) {
			if (count >= LIMITS.entries) break;
			const from = cleanName(k);
			const to = typeof v === "string" ? cleanName(v) : "";
			if (!from || !to || from === to || Object.prototype.hasOwnProperty.call(out.aliases, from)) continue;
			out.aliases[from] = to;
			count++;
		}
	}
	out.hidden.sort();
	// Só vale para uma junção que existe na lista: o resto é lixo (ou adulteração) e some na próxima gravação.
	if (Array.isArray(o.confirmed)) setConfirmed(out, o.confirmed.filter((c): c is string => typeof c === "string"));
	return out;
}

/** Guarda as confirmações limpas, sem repetição e só de nomes juntados; sem nenhuma, o campo não existe. */
function setConfirmed(list: DeviceList, names: readonly string[]) {
	const ok = [...new Set(names)].filter((n) => own(list.aliases, n)).sort();
	if (ok.length) list.confirmed = ok;
	else delete list.confirmed;
}

/** Texto estável (chaves e nomes em ordem): a mesma lista sempre gera o mesmo arquivo. */
export function serializeDeviceList(list: DeviceList): string {
	const aliases: Record<string, string> = {};
	for (const k of Object.keys(list.aliases).sort()) Object.defineProperty(aliases, k, { value: list.aliases[k], enumerable: true });
	return JSON.stringify({ v: 1, staleDays: list.staleDays, hidden: [...list.hidden].sort(), aliases, ...(list.confirmed?.length ? { confirmed: [...list.confirmed].sort() } : {}) }, null, 2) + "\n";
}

export interface SeenDevice {
	name: string;
	/** Hora do commit mais recente do aparelho (0 se a data não for válida: nunca parece recente). */
	ts: number;
	version: string | null;
}

/** O aparelho que fez o commit: trailer "Device:", ou o título "Nome:" das versões antigas ("" se nenhum). */
function nameIn(message: string): string {
	const raw = /^Device: (.+)$/m.exec(message)?.[1] ?? /^([^:\n]{1,40}):/.exec(message)?.[1];
	return raw ? cleanName(raw) : "";
}

/** O nome do aparelho de cada commit, na ordem recebida (mais novo primeiro), com repetições. */
export function nameOrder(commits: readonly { message: string }[]): string[] {
	return commits.map((c) => nameIn(c.message)).filter((n) => n !== "");
}

/**
 * Dois nomes se alternam nos commits (A B A B)? Um aparelho renomeado para de usar o nome antigo; dois
 * aparelhos em uso se revezam. Pede 4 trechos, e não 3, porque trocar o nome e desfazer (A B A) é comum.
 */
function takeTurns(order: readonly string[], a: string, b: string): boolean {
	let runs = 0;
	let last = "";
	for (const n of order) {
		if ((n !== a && n !== b) || n === last) continue;
		last = n;
		runs++;
	}
	return runs >= 4;
}

/** Juntar `from` com `to` parece juntar dois aparelhos diferentes? Cada lado traz também os nomes já juntados a ele. */
export function joinLooksWrong(order: readonly string[], from: readonly string[], to: readonly string[]): boolean {
	return from.some((a) => to.some((b) => a !== b && takeTurns(order, a, b)));
}

/** Aparelhos vistos nos commits (mais novo primeiro): trailer "Device:", ou o título "Nome:" das versões antigas. */
export function seenFromCommits(commits: readonly { message: string; date: string }[]): SeenDevice[] {
	const out = new Map<string, SeenDevice>();
	for (const c of commits) {
		const name = nameIn(c.message);
		if (!name || out.has(name)) continue;
		const ts = Date.parse(c.date);
		const v = /^Plugin: (.+)$/m.exec(c.message)?.[1];
		out.set(name, { name, ts: Number.isFinite(ts) ? ts : 0, version: v ? cleanName(v) || null : null });
	}
	return [...out.values()];
}

const own = (o: Record<string, string>, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);

/** Nome principal: segue os nomes juntados (A → B → C) e para num laço em vez de travar. Não segue as junções `ignored`. */
export function canonical(list: DeviceList, name: string, ignored: readonly string[] = []): string {
	let cur = name;
	const seen = new Set<string>([cur]);
	while (own(list.aliases, cur) && !ignored.includes(cur)) {
		const next = list.aliases[cur];
		if (seen.has(next) || seen.size > LIMITS.entries) break;
		seen.add(next);
		cur = next;
	}
	return cur;
}

export interface DeviceRow {
	/** Nome principal. */
	name: string;
	ts: number;
	version: string | null;
	/** Nomes antigos juntados a este, que apareceram nos commits. */
	aka: string[];
	thisDevice: boolean;
	/** null = ativo; "manual" = escondido na mão; "stale" = sem sync há mais de staleDays. */
	hidden: null | "manual" | "stale";
}

export interface DeviceSummary {
	active: DeviceRow[];
	hidden: DeviceRow[];
	/** Aparelhos ativos (não este) com outra versão do plugin: [nome, versão]. */
	mismatch: [string, string][];
	/** Junções da lista que não valem na tela: os dois nomes são de aparelhos em uso. */
	ignored: { name: string; target: string }[];
}

/**
 * Junta o que os commits mostram com as escolhas da lista. Este aparelho nunca fica escondido (é quem
 * está olhando) e sempre aparece com o próprio nome: a lista vem do repositório e pode estar errada (083).
 * O aviso de versões só conta aparelhos ativos e não escondidos. `order` é o nameOrder dos mesmos commits.
 */
export function summarizeDevices(seen: readonly SeenDevice[], list: DeviceList, opts: { now: number; thisDevice: string; myVersion: string; order?: readonly string[] }): DeviceSummary {
	const order = opts.order ?? [];
	const ignored = Object.keys(list.aliases)
		.filter((k) => !list.confirmed?.includes(k) && takeTurns(order, k, list.aliases[k]))
		.sort()
		.map((name) => ({ name, target: list.aliases[name] }));
	const skip = ignored.map((j) => j.name);
	const myName = cleanName(opts.thisDevice);
	const me = canonical(list, myName, skip);
	const rows = new Map<string, DeviceRow>();
	for (const d of seen) {
		const main = canonical(list, d.name, skip);
		const name = main === me ? myName : main;
		let row = rows.get(name);
		if (!row) {
			row = { name, ts: d.ts, version: d.version, aka: [], thisDevice: main === me, hidden: null };
			rows.set(name, row);
		} else if (d.ts > row.ts) {
			row.ts = d.ts;
			row.version = d.version;
		}
		if (d.name !== name && !row.aka.includes(d.name)) row.aka.push(d.name);
	}
	const staleBefore = opts.now - list.staleDays * 86_400_000;
	const active: DeviceRow[] = [];
	const hidden: DeviceRow[] = [];
	for (const row of rows.values()) {
		row.aka.sort();
		if (!row.thisDevice) row.hidden = list.hidden.includes(row.name) ? "manual" : row.ts < staleBefore ? "stale" : null;
		(row.hidden ? hidden : active).push(row);
	}
	const mismatch = active.filter((r) => !r.thisDevice && r.version && r.version !== opts.myVersion).map((r): [string, string] => [r.name, r.version!]);
	return { active, hidden, mismatch, ignored };
}

const copy = (list: DeviceList): DeviceList => {
	const aliases = emptyAliases();
	for (const k of Object.keys(list.aliases)) aliases[k] = list.aliases[k];
	return { staleDays: list.staleDays, hidden: [...list.hidden], aliases, ...(list.confirmed ? { confirmed: [...list.confirmed] } : {}) };
};

export function hideDevice(list: DeviceList, name: string, ignored: readonly string[] = []): DeviceList {
	const n = canonical(list, cleanName(name), ignored);
	if (!n || list.hidden.includes(n) || list.hidden.length >= LIMITS.entries) return list;
	const next = copy(list);
	next.hidden = [...next.hidden, n].sort();
	return next;
}

export function showDevice(list: DeviceList, name: string, ignored: readonly string[] = []): DeviceList {
	const n = canonical(list, cleanName(name), ignored);
	if (!list.hidden.includes(n)) return list;
	const next = copy(list);
	next.hidden = next.hidden.filter((h) => h !== n);
	return next;
}

export interface MergeOptions {
	/** Junções que a tela está ignorando (DeviceSummary.ignored): não contam para achar o nome principal. */
	ignored?: readonly string[];
	/** A pessoa viu o aviso de dois aparelhos em uso e juntou mesmo assim. */
	confirmed?: boolean;
}

/** Junta o nome antigo ao novo (o aparelho foi renomeado). Recusa laço, nome vazio e o mesmo nome. */
export function mergeDevice(list: DeviceList, oldName: string, newName: string, opts: MergeOptions = {}): DeviceList {
	const ignored = opts.ignored ?? [];
	const from = cleanName(oldName);
	const to = canonical(list, cleanName(newName), ignored);
	if (!from || !to || canonical(list, from, ignored) === to || Object.keys(list.aliases).length >= LIMITS.entries) return list;
	const next = copy(list);
	// O destino passa a ser um nome principal: uma junção ignorada dele levaria este nome para o aparelho errado.
	delete next.aliases[to];
	// Quem apontava para o nome antigo passa a apontar direto para o novo (sem cadeias longas).
	const moved = [from, ...Object.keys(next.aliases).filter((k) => next.aliases[k] === from && !ignored.includes(k))];
	for (const k of moved) next.aliases[k] = to;
	next.hidden = next.hidden.filter((h) => h !== from);
	const before = (next.confirmed ?? []).filter((c) => c !== from);
	setConfirmed(next, opts.confirmed ? [...before, ...moved] : before);
	return next;
}

/**
 * Separa um nome juntado. Na linha deste aparelho (`thisDevice`) o nome mostrado pode ser o principal da
 * lista, e não um nome antigo: aí quem está juntado é este aparelho, e é a junção dele que sai.
 */
export function unmergeDevice(list: DeviceList, oldName: string, thisDevice = ""): DeviceList {
	let from = cleanName(oldName);
	const mine = cleanName(thisDevice);
	if (!own(list.aliases, from) && own(list.aliases, mine) && canonical(list, mine) === from) from = mine;
	if (!own(list.aliases, from)) return list;
	const next = copy(list);
	delete next.aliases[from];
	setConfirmed(next, next.confirmed ?? []);
	return next;
}

export function setStaleDays(list: DeviceList, days: number): DeviceList {
	const d = clampDays(days);
	if (d === null || d === list.staleDays) return list;
	const next = copy(list);
	next.staleDays = d;
	return next;
}

/** A lista no commit `ref` (padrão se o arquivo não existe ou não se lê). */
export async function readDeviceList(gh: Pick<Remote, "getFileAt">, path: string, ref: string): Promise<DeviceList> {
	// AUD-23: o limite vai junto, para um arquivo gigante ser recusado pelo tamanho, sem ser baixado.
	// Recusado ou ilegível, a lista volta ao padrão; a próxima escolha grava um arquivo pequeno por cima.
	const data = await gh.getFileAt(path, ref, { maxBytes: DEVICES_MAX_BYTES }).catch(() => null);
	if (!data || data.byteLength > DEVICES_MAX_BYTES) return parseDeviceList(null);
	return parseDeviceList(new TextDecoder().decode(data));
}

export interface WriteDeviceListOptions {
	branch: string;
	path: string;
	message: string;
	author?: { name: string; email: string };
}

/**
 * Grava uma escolha: relê a lista no commit atual, aplica só esta mudança e faz um commit só com o
 * arquivo, movendo o branch só a partir desse commit (avanço rápido). Se outro aparelho gravou antes,
 * relê e tenta de novo, até `tries` vezes: duas mudanças ao mesmo tempo não se apagam.
 */
export async function writeDeviceList(
	gh: Pick<Remote, "getRef" | "getCommitTree" | "getFileAt" | "commit">,
	opts: WriteDeviceListOptions,
	edit: (list: DeviceList) => DeviceList,
	tries = 3,
): Promise<"saved" | "unchanged"> {
	for (let i = 0; ; i++) {
		const head = await gh.getRef(opts.branch);
		if (!head) throw new Error(`Branch ${opts.branch} not found`);
		const current = await readDeviceList(gh, opts.path, head);
		const text = serializeDeviceList(edit(current));
		if (text === serializeDeviceList(current)) return "unchanged";
		try {
			await gh.commit({
				branch: opts.branch,
				parent: head,
				parentTree: await gh.getCommitTree(head),
				message: opts.message,
				upserts: [{ path: opts.path, mode: "100644", load: async () => encodeUtf8(text), text: () => text }],
				deletes: [],
				...(opts.author ? { author: opts.author } : {}),
			});
			return "saved";
		} catch (e) {
			if (!(e instanceof NotFastForward) || i + 1 >= tries) throw e;
		}
	}
}

/** Uma ação do menu "⋯" de um aparelho no painel de status. */
export type DeviceMenuItem = { kind: "hide" } | { kind: "show" } | { kind: "merge"; target: string } | { kind: "unmerge"; target: string };

/**
 * As ações do menu "⋯" de uma linha de aparelho. São as mesmas que a linha mostrava como botões antes da
 * revisão visual, na mesma ordem: nada some, só muda de lugar. Este aparelho nunca se esconde nem se junta
 * a outro (só separa nomes antigos dele); um aparelho escondido por inatividade não tem Esconder nem
 * Mostrar (ele volta sozinho ao sincronizar, ou mudando os dias).
 */
export function deviceMenu(row: DeviceRow, names: readonly string[]): DeviceMenuItem[] {
	const items: DeviceMenuItem[] = [];
	if (!row.thisDevice) {
		if (row.hidden === "manual") items.push({ kind: "show" });
		else if (!row.hidden) items.push({ kind: "hide" });
		const seen = new Set<string>();
		for (const n of names) {
			if (!n || n === row.name || seen.has(n)) continue;
			seen.add(n);
			items.push({ kind: "merge", target: n });
		}
	}
	for (const old of row.aka) items.push({ kind: "unmerge", target: old });
	return items;
}

/**
 * O texto de uma linha da lista de dispositivos, no padrão de lista do Material 3: a linha 1 é só o nome
 * (inteiro, quebrando linha se precisar) e a linha 2 junta o resto, começando por versão e último sync
 * ("0.1.1-beta.4 · há 20 h"). "Este dispositivo" vai na linha 2 para o nome nunca ficar mais comprido.
 * `tr` é o tradutor e `agoText` o "há quanto tempo" já formatado: assim a função fica pura e testável.
 */
export function deviceLines(row: DeviceRow, staleDays: number, tr: (key: Key, params?: Record<string, string | number>) => string, agoText: string): { name: string; meta: string } {
	const meta: string[] = [];
	if (row.thisDevice) meta.push(tr("dev.thisDevice"));
	if (row.version) meta.push(row.version);
	meta.push(agoText);
	if (row.aka.length) meta.push(tr("dev.aka", { names: row.aka.join(", ") }));
	if (row.hidden === "manual") meta.push(tr("dev.hiddenManual"));
	if (row.hidden === "stale") meta.push(tr("dev.hiddenStale", { n: staleDays }));
	return { name: row.name, meta: meta.join(" · ") };
}

/** Palavras que dizem o tipo do aparelho, na ordem em que valem: "Galaxy Tab" e "Android tablet" são tablets. */
const DEVICE_KINDS: readonly (readonly [RegExp, string])[] = [
	[/(?:^|[^a-z])iphone(?![a-z])/i, "smartphone"],
	[/(?:^|[^a-z])(?:ipad|tablet|tab)(?![a-z])/i, "tablet"],
	[/(?:^|[^a-z])(?:smartphone|phone|celular|android|pixel|galaxy)(?![a-z])/i, "smartphone"],
	[/(?:^|[^a-z])(?:macbook|notebook|laptop|chromebook)(?![a-z])/i, "laptop"],
	[/(?:^|[^a-z])(?:linux|windows|mac|imac|pc|desktop)(?![a-z])/i, "monitor"],
];

/**
 * O ícone de uma linha da lista de dispositivos (docs/DESIGN.md, D4). Os commits só trazem o nome e a versão,
 * então o tipo sai do nome: os nomes padrão do plugin ("Android", "Linux", "Windows"…) e as palavras comuns.
 * Um nome que não diz nada ganha o ícone neutro: é melhor não dizer do que dizer errado.
 */
export function deviceIcon(name: string): string {
	return DEVICE_KINDS.find(([re]) => re.test(name))?.[1] ?? "monitor-smartphone";
}

// ---------- aviso de versões diferentes ----------

const NUM = "(0|[1-9][0-9]*)";
const PRE_ID = "(?:0|[1-9][0-9]*|[0-9]*[A-Za-z-][0-9A-Za-z-]*)";
const SEMVER = new RegExp(`^${NUM}\\.${NUM}\\.${NUM}(?:-(${PRE_ID}(?:\\.${PRE_ID})*))?(?:\\+[0-9A-Za-z.-]+)?$`);

/** Partes de uma versão semver ("0.1.1-beta.7"), ou null se não for uma. A versão vem dos commits de outros aparelhos: texto de fora. */
function parseVersion(v: string): { core: number[]; pre: string[] } | null {
	if (v.length > 64) return null;
	const m = SEMVER.exec(v);
	if (!m) return null;
	const core = [Number(m[1]), Number(m[2]), Number(m[3])];
	if (!core.every(Number.isSafeInteger)) return null;
	return { core, pre: m[4] ? m[4].split(".") : [] };
}

/**
 * Compara duas versões pela regra do semver: números como números (beta.10 > beta.9), a versão final é mais
 * nova que as betas dela, e o "+build" não conta. 1 = a mais nova, -1 = a mais antiga, 0 = iguais, null = uma
 * delas não é versão (nunca lança erro: aí o aviso só diz "diferente", sem chamar de antiga ou nova).
 */
export function compareVersions(a: string, b: string): -1 | 0 | 1 | null {
	const x = parseVersion(a);
	const y = parseVersion(b);
	if (!x || !y) return null;
	for (let i = 0; i < 3; i++) if (x.core[i] !== y.core[i]) return x.core[i] > y.core[i] ? 1 : -1;
	if (!x.pre.length || !y.pre.length) return x.pre.length === y.pre.length ? 0 : x.pre.length ? -1 : 1;
	for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
		const p = x.pre[i];
		const q = y.pre[i];
		if (p === undefined) return -1;
		if (q === undefined) return 1;
		if (p === q) continue;
		const pn = /^[0-9]+$/.test(p);
		const qn = /^[0-9]+$/.test(q);
		if (pn && qn) return Number(p) > Number(q) ? 1 : -1;
		if (pn !== qn) return pn ? -1 : 1;
		return p > q ? 1 : -1;
	}
	return 0;
}

export interface VersionRow {
	name: string;
	version: string;
	/** this = este aparelho (a referência); older/newer = em relação a este; other = não dá para comparar. */
	state: "this" | "older" | "newer" | "other";
}

/**
 * As linhas do aviso: este aparelho primeiro (a referência), depois os outros do mais antigo para o mais novo
 * (quem mais precisa atualizar aparece antes), empate pelo nome; versões que não dá para comparar no fim.
 * Sem outro aparelho com versão diferente, nenhuma linha (e nenhum aviso).
 */
export function versionRows(mismatch: readonly (readonly [string, string])[], thisDevice: string, mine: string): VersionRow[] {
	if (!mismatch.length) return [];
	const others = mismatch.map(([name, version]): VersionRow & { cmp: number | null } => {
		const c = compareVersions(version, mine);
		return { name, version, cmp: c, state: c === null ? "other" : c < 0 ? "older" : c > 0 ? "newer" : "other" };
	});
	others.sort((a, b) => {
		if ((a.state === "other") !== (b.state === "other")) return a.state === "other" ? 1 : -1;
		const v = a.state === "other" ? 0 : (compareVersions(a.version, b.version) ?? 0);
		return v || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
	});
	return [{ name: thisDevice, version: mine, state: "this" }, ...others.map(({ name, version, state }) => ({ name, version, state }))];
}
