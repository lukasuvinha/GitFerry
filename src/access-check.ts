// Teste do token (018, proposta 3; 021 §2.3). Testado em tests/f2-token-check.
//
// Ler não prova que o token grava: um token fine-grained sem "Contents: Read and write" passa em todas
// as leituras e só falha no primeiro envio. Por isso o teste grava um blob vazio, um objeto solto que
// não entra em nenhum commit nem branch, não aparece no site, não dispara Actions e não leva nada do
// cofre (o conteúdo é vazio; o identificador é o mesmo em qualquer repositório do mundo).

import { RemoteError } from "./errors.ts";

export interface AccessClient {
	getUser(): Promise<{ login: string }>;
	getRepo(): Promise<{ private: boolean; archived?: boolean } | null>;
	checkWrite(): Promise<void>;
}

export interface AccessReport {
	login: string;
	/** none = nenhum repositório escolhido; missing = o token não enxerga o repositório. */
	repo: "none" | "missing" | "private" | "public";
	/** untested = não houve o que testar; archived = repositório arquivado (recusa gravações por isso, não pelo token). */
	write: "ok" | "denied" | "archived" | "untested" | "error";
	/** O erro da gravação, para a mensagem (já sem o texto do servidor no caso "denied"). */
	error?: unknown;
}

/** Conta → repositório → gravação de teste. Um token inválido lança o erro da conta (badToken). */
export async function checkAccess(c: AccessClient, hasRepo: boolean): Promise<AccessReport> {
	const { login } = await c.getUser();
	if (!hasRepo) return { login, repo: "none", write: "untested" };
	const info = await c.getRepo();
	if (!info) return { login, repo: "missing", write: "untested" };
	const repo = info.private ? "private" : "public";
	// Arquivado: o GitHub recusaria a gravação, mas a causa não é o token. Nem tenta.
	if (info.archived) return { login, repo, write: "archived" };
	try {
		await c.checkWrite();
		return { login, repo, write: "ok" };
	} catch (e) {
		const denied = e instanceof RemoteError && e.code === "noWriteAccess";
		return { login, repo, write: denied ? "denied" : "error", error: e };
	}
}
