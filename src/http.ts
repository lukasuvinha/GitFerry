// Transporte HTTP mínimo usado pelo login por device flow (ghapp.ts): requestUrl do Obsidian (sem
// CORS, funciona no celular). Injetável para os testes. O cliente do repositório (github.ts) usa o
// requestUrl direto. O resto deste arquivo (retries, multipart, paginação dos outros hosts) saiu na Fase 1.

import { requestUrl } from "obsidian";
import { TimedOut, withTimeout } from "./util.ts";

export interface HttpResponse {
	status: number;
	json: unknown;
	arrayBuffer: ArrayBuffer;
	headers: Record<string, string>;
}

export interface HttpRequest {
	url: string;
	method: string;
	headers: Record<string, string>;
	body?: string | ArrayBuffer;
	contentType?: string;
}

export type Transport = (req: HttpRequest) => Promise<HttpResponse>;

const rawTransport: Transport = async (req) => {
	const res = await requestUrl({ url: req.url, method: req.method, headers: req.headers, body: req.body, contentType: req.contentType, throw: false });
	// Parsed only when read: a raw download (an attachment) never becomes a string, which
	// for a large file would need several times its size in memory (too much on a phone).
	let parsed: { value: unknown } | null = null;
	return {
		status: res.status,
		get json(): unknown {
			if (!parsed) {
				let value: unknown = null;
				try {
					value = res.json as unknown;
				} catch {
					/* not JSON */
				}
				parsed = { value };
			}
			return parsed.value;
		},
		arrayBuffer: res.arrayBuffer,
		headers: res.headers ?? {},
	};
};

/**
 * Tempo limite no transporte do login (device flow): sem ele, uma requisição presa deixava a janela de
 * login esperando para sempre. A mensagem contém "timed out", que o localizeError mostra como erro de rede.
 */
export function timedTransport(send: Transport, ms: number): Transport {
	return async (req) => {
		try {
			return await withTimeout(send(req), ms);
		} catch (e) {
			if (e instanceof TimedOut) throw new Error(`GitHub did not respond within ${Math.round(ms / 1000)} s (timed out).`);
			throw e;
		}
	};
}

/** O transporte usado pelo login: requestUrl com tempo limite de 30 s por requisição. */
export const obsidianTransport: Transport = timedTransport(rawTransport, 30_000);
