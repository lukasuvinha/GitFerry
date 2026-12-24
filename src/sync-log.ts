// Log persistente (018, proposta 2; 021 §2.2). Testado em tests/f2-sync-log.
//
// O log ficava só na memória e sumia quando o sistema fechava o Obsidian (comum no Android): a prova do
// que deu errado ia junto. Aqui as últimas linhas vão para sync-log.json, na pasta do plugin, que nunca
// sincroniza (config-guard). Arquivo separado do sync-state.json para não engordar o arquivo crítico do
// estado e para sobreviver ao "Redefinir estado".
//
// Segurança (A15 do 002): cada linha é limpa NA ENTRADA, antes de ir para a memória ou para o disco:
// formatos conhecidos de token (redactSecrets) e, além disso, os segredos atuais pelo texto exato (pega
// um formato novo que a lista não conhece). Quebras de linha viram espaço, para um nome de nota com "\n"
// não forjar linhas falsas no log.

import { redactSecrets } from "./util.ts";

export const LOG_MAX_LINES = 200;
export const LOG_MAX_BYTES = 50_000;
const LINE_MAX = 1000;
/** Arquivo maior que isso não é lido (foi editado à mão ou corrompido): o log recomeça vazio. */
const FILE_MAX = 200_000;
/** Segredo curto demais não é usado na substituição: trocaria pedaços comuns do texto. */
const SECRET_MIN = 8;

export interface LogStore {
	exists(path: string): Promise<boolean>;
	read(path: string): Promise<string>;
	write(path: string, text: string): Promise<void>;
	remove(path: string): Promise<void>;
}

export function sanitizeLogLine(line: string, secrets: string[]): string {
	let out = redactSecrets(line);
	for (const s of secrets) if (s && s.length >= SECRET_MIN) out = out.split(s).join("[token]");
	// eslint-disable-next-line no-control-regex -- caracteres de controle (inclui \r e \n) não entram no log
	out = out.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ");
	return out.length > LINE_MAX ? `${out.slice(0, LINE_MAX)}…` : out;
}

export class PersistentLog {
	lines: string[] = [];
	private dirty = false;

	private store: LogStore;
	private path: string;
	private secrets: () => string[];

	constructor(store: LogStore, path: string, secrets: () => string[]) {
		this.store = store;
		this.path = path;
		this.secrets = secrets;
	}

	add(line: string): string {
		const clean = sanitizeLogLine(line, this.secrets());
		this.lines.push(clean);
		this.trim();
		this.dirty = true;
		return clean;
	}

	/** Lê o arquivo; qualquer problema (falta, corrompido, formato errado, grande demais) = log vazio. */
	async load(): Promise<void> {
		try {
			if (!(await this.store.exists(this.path))) return;
			const text = await this.store.read(this.path);
			if (text.length > FILE_MAX) return;
			const data = JSON.parse(text) as unknown;
			if (!data || typeof data !== "object") return;
			const { version, lines } = data as { version?: unknown; lines?: unknown };
			if (version !== 1 || !Array.isArray(lines) || !lines.every((l) => typeof l === "string")) return;
			// O arquivo pode ter sido editado: as linhas passam pela mesma limpeza da entrada.
			const secrets = this.secrets();
			this.lines = [...lines.map((l) => sanitizeLogLine(l, secrets)), ...this.lines];
			this.trim();
		} catch {
			/* log vazio */
		}
	}

	/** Grava só se algo mudou desde a última gravação. */
	async flush(): Promise<void> {
		if (!this.dirty) return;
		this.dirty = false;
		try {
			await this.store.write(this.path, JSON.stringify({ version: 1, lines: this.lines }));
		} catch {
			this.dirty = true;
		}
	}

	async clear(): Promise<void> {
		this.lines = [];
		this.dirty = false;
		try {
			if (await this.store.exists(this.path)) await this.store.remove(this.path);
		} catch {
			/* nada a fazer: o arquivo some na próxima gravação */
		}
	}

	private trim() {
		if (this.lines.length > LOG_MAX_LINES) this.lines.splice(0, this.lines.length - LOG_MAX_LINES);
		let size = JSON.stringify(this.lines).length;
		while (size > LOG_MAX_BYTES && this.lines.length) size -= JSON.stringify(this.lines.shift()).length + 1;
	}
}

/**
 * Texto de "Copiar diagnóstico" (Central, etapa 8). Antes só passava pela lista de formatos de token;
 * agora cada linha passa pela mesma limpeza do log, que também tira os segredos atuais pelo texto exato
 * (pega um formato que a lista não conhece) e as quebras de linha dentro de uma linha.
 */
export function diagnosticsText(lines: string[], secrets: string[]): string {
	return lines.map((l) => sanitizeLogLine(l, secrets)).join("\n");
}

/**
 * Os segredos deste aparelho que somem do log, do histórico e do diagnóstico, além dos formatos conhecidos
 * de token (redactSecrets): o token principal, os tokens das pastas compartilhadas e, desde o AUD-49 (065),
 * a chave da criptografia. A senha em si nunca fica guardada; o que fica (no armazenamento de segredos) é a
 * chave-mestra derivada dela, que abre o cofre tanto quanto a senha. Registro ausente ou quebrado não
 * acrescenta nada e nunca lança.
 */
export function logSecretList(token: string, shared: string[], encryption: string | null): string[] {
	const out = [token, ...shared];
	if (encryption) {
		try {
			const rec = JSON.parse(encryption) as unknown;
			const master = rec && typeof rec === "object" && !Array.isArray(rec) ? (rec as { master?: unknown }).master : undefined;
			if (typeof master === "string") out.push(master);
		} catch {
			/* registro quebrado: ficam só os tokens */
		}
	}
	return out.filter((x) => typeof x === "string" && !!x);
}
