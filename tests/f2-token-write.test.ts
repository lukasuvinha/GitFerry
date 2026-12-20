// Token que lê mas não grava (bug visto no Android com a 0.1.0): um token fine-grained sem
// "Contents: Read and write", ou com o repositório público mas não marcado, baixa tudo e recusa o envio.
// O GitHub responde 403 "Resource not accessible by personal access token" (ou 404) só nas gravações.
// Estes testes usam o cliente GitHub de verdade (src/github.ts) contra uma API simulada no nível do
// HTTP, com as respostas reais, e conferem que:
//   1. o erro chega ao chamador com um código próprio e uma mensagem que diz a causa (permissão de
//      gravação), em vez do genérico "acesso recusado";
//   2. o sync manual no celular sempre mostra o resultado, mesmo quando não há nada para enviar.
import { test } from "node:test";
import assert from "node:assert/strict";
import { GitHub } from "../src/github.ts";
import { localizeError, RemoteError } from "../src/errors.ts";
import { noticeVisible } from "../src/notice-level.ts";
import { device, FakeGitHub } from "./support/fakes.ts";

const TOKEN = "github_pat_11AAAAAAA0abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGHIJ";

/** Roda `fn` com a interface do Obsidian no idioma `lang`. */
async function inLanguage<T>(lang: string, fn: () => Promise<T> | T): Promise<T> {
	const g = globalThis as any;
	const saved = g.window;
	g.window = { ...(saved ?? {}), localStorage: { getItem: (k: string) => (k === "language" ? lang : null) } };
	try {
		return await fn();
	} finally {
		g.window = saved;
	}
}

interface ApiOpts {
	/** Resposta a toda gravação (POST/PATCH/PUT/DELETE). null = aceita. */
	write: { status: number; body: unknown; headers?: Record<string, string> } | null;
	/** Resposta às leituras do conteúdo (ref, commit, árvore). null = aceita. */
	read?: { status: number; body: unknown } | null;
}

/**
 * API do GitHub simulada no fetch (o requestUrl de teste usa fetch). O repositório tem um commit com a
 * árvore vazia, então o único trabalho do sync é enviar a nota nova do aparelho.
 */
function fakeApi(o: ApiOpts) {
	const calls: string[] = [];
	const orig = globalThis.fetch;
	const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
		new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "x-ratelimit-remaining": "4999", ...headers } });
	globalThis.fetch = (async (url: string, init?: RequestInit) => {
		const u = new URL(url);
		const method = (init?.method ?? "GET").toUpperCase();
		calls.push(`${method} ${u.pathname}`);
		if (method !== "GET" && method !== "HEAD" && o.write) return json(o.write.status, o.write.body, o.write.headers);
		if (method === "GET" && o.read && u.pathname.includes("/git/")) return json(o.read.status, o.read.body);
		if (u.pathname === "/repos/me/vault") return json(200, { private: false, default_branch: "main", html_url: "", size: 1 });
		if (u.pathname.endsWith("/git/ref/heads/main")) return json(200, { object: { sha: "c0" } });
		if (u.pathname.endsWith("/git/commits/c0")) return json(200, { tree: { sha: "t0" } });
		if (u.pathname.endsWith("/git/trees/t0")) return json(200, { truncated: false, tree: [] });
		if (method === "POST" && u.pathname.endsWith("/git/trees")) return json(201, { sha: "t1" });
		if (method === "POST" && u.pathname.endsWith("/git/commits")) return json(201, { sha: "c1" });
		if (method === "PATCH" && u.pathname.endsWith("/git/refs/heads/main")) return json(200, { object: { sha: "c1" } });
		return json(404, { message: "Not Found" });
	}) as typeof fetch;
	return { calls, restore: () => (globalThis.fetch = orig) };
}

/** Um aparelho com uma nota nova e o cliente GitHub real apontando para a API simulada. */
function phone() {
	const d = device("phone", new FakeGitHub());
	(d.host as any).gh = new GitHub(() => ({ token: TOKEN, apiBase: "https://api.github.com", owner: "me", repo: "vault" }));
	const logs: string[] = [];
	d.host.log = (m: string) => void logs.push(m);
	d.fs.put("teste.md", "nota de teste\n");
	return { ...d, logs };
}

async function syncError(o: ApiOpts): Promise<{ err: unknown; calls: string[]; head: string | null }> {
	const api = fakeApi(o);
	const d = phone();
	try {
		await d.engine.run("sync");
		return { err: null, calls: api.calls, head: d.host.state.head };
	} catch (e) {
		return { err: e, calls: api.calls, head: d.host.state.head };
	} finally {
		api.restore();
	}
}

const NO_WRITE_403 = { status: 403, body: { message: "Resource not accessible by personal access token", documentation_url: "https://docs.github.com/rest/git/trees#create-a-tree", status: "403" } };

// ---------- caminho feliz ----------

test("token com gravação: a nota nova sobe num commit e o branch avança", async () => {
	const r = await syncError({ write: null });
	assert.equal(r.err, null);
	assert.ok(r.calls.includes("POST /repos/me/vault/git/trees"));
	assert.ok(r.calls.includes("PATCH /repos/me/vault/git/refs/heads/main"));
	assert.equal(r.head, "c1");
});

// ---------- o ataque / a falha real: lê, mas não grava ----------

test("403 'Resource not accessible by personal access token' na gravação: erro próprio que diz a causa", async () => {
	const r = await syncError({ write: NO_WRITE_403 });
	assert.ok(r.err instanceof RemoteError, `esperava RemoteError, veio ${String(r.err)}`);
	const e = r.err as RemoteError;
	assert.equal(e.code, "noWriteAccess");
	assert.equal(e.status, 403);
	// Mensagem em inglês (log e diagnóstico) e traduzida (aviso e painel) falam de permissão de gravação.
	assert.match(e.message, /write/i);
	assert.match(e.message, /me\/vault/);
	const pt = await inLanguage("pt", () => localizeError(e));
	assert.match(pt, /permissão de escrita/);
	assert.match(pt, /Contents/);
	// Nada foi gravado: o branch não andou e o estado não registrou um envio.
	assert.ok(!r.calls.some((c) => c.startsWith("PATCH")));
	assert.notEqual(r.head, "c1");
});

test("404 na gravação depois de ler o repositório (público, mas não marcado no token): mesmo erro próprio", async () => {
	const r = await syncError({ write: { status: 404, body: { message: "Not Found", status: "404" } } });
	assert.ok(r.err instanceof RemoteError);
	assert.equal((r.err as RemoteError).code, "noWriteAccess");
	assert.equal((r.err as RemoteError).status, 404);
});

test("o texto do GitHub na resposta nunca vaza o token para o log ou o aviso", async () => {
	const echo = { status: 403, body: { message: `Resource not accessible by personal access token ${TOKEN}` } };
	const r = await syncError({ write: echo });
	const e = r.err as RemoteError;
	assert.equal(e.code, "noWriteAccess");
	assert.ok(!e.message.includes(TOKEN));
	assert.ok(!(await inLanguage("pt", () => localizeError(e))).includes(TOKEN));
});

// ---------- entradas ruins: outras recusas continuam com a explicação delas ----------

test("403 por limite de requisições na gravação continua sendo limite, não falta de permissão", async () => {
	const reset = Math.floor(Date.now() / 1000) + 3600;
	const r = await syncError({ write: { status: 403, body: { message: "API rate limit exceeded" }, headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(reset) } } });
	assert.equal((r.err as RemoteError).code, "rateLimitMin");
});

test("403 numa leitura (token sem Contents nem para ler) fica no 'acesso recusado' genérico", async () => {
	const r = await syncError({ write: null, read: NO_WRITE_403 });
	const e = r.err as RemoteError;
	assert.ok(e instanceof RemoteError);
	assert.notEqual(e.code, "noWriteAccess");
	assert.equal(e.status, 403);
});

test("401 (token inválido ou vencido) continua como token inválido", async () => {
	const r = await syncError({ write: { status: 401, body: { message: "Bad credentials" } } });
	assert.equal((r.err as RemoteError).code, "badToken");
});

test("422 na atualização do branch (branch protegido) não vira falta de permissão", async () => {
	const api = fakeApi({ write: null });
	const orig = globalThis.fetch;
	globalThis.fetch = (async (url: string, init?: RequestInit) => {
		if ((init?.method ?? "GET").toUpperCase() === "PATCH") {
			return new Response(JSON.stringify({ message: "Protected branch update failed" }), { status: 422, headers: { "content-type": "application/json" } });
		}
		return orig(url, init);
	}) as typeof fetch;
	const d = phone();
	try {
		await assert.rejects(d.engine.run("sync"), (e: unknown) => e instanceof RemoteError && e.code !== "noWriteAccess" && /Protected branch/.test(e.message));
	} finally {
		globalThis.fetch = orig;
		api.restore();
	}
});

// ---------- aviso: o sync manual sempre responde ----------

test("aviso: sync manual mostra o resultado em qualquer nível e aparelho, mesmo sem mudanças", () => {
	for (const level of ["auto", "all", "changes", "errors", "silent"] as const) {
		for (const mobile of [true, false]) {
			assert.equal(noticeVisible(level, mobile, { manual: true, important: false, changedFiles: false }), true, `${level}/${mobile ? "celular" : "pc"}`);
		}
	}
});

test("aviso: no sync automático as regras do nível continuam valendo", () => {
	// Celular no "auto" = "changes": falha aparece, "nada mudou" não incomoda.
	assert.equal(noticeVisible("auto", true, { manual: false, important: true, changedFiles: false }), true);
	assert.equal(noticeVisible("auto", true, { manual: false, important: false, changedFiles: false }), false);
	assert.equal(noticeVisible("auto", true, { manual: false, important: false, changedFiles: true }), true);
	// PC no "auto" = "errors": só falhas.
	assert.equal(noticeVisible("auto", false, { manual: false, important: false, changedFiles: true }), false);
	assert.equal(noticeVisible("auto", false, { manual: false, important: true, changedFiles: false }), true);
	// "silent" cala o automático, inclusive falhas (o painel de status e o log continuam registrando).
	assert.equal(noticeVisible("silent", true, { manual: false, important: true, changedFiles: false }), false);
	assert.equal(noticeVisible("all", false, { manual: false, important: false, changedFiles: false }), true);
});
