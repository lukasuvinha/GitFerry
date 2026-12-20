// Teste do token ao salvar (018, proposta 3; 021 §2.3).
// O botão "Testar" só fazia leituras: um token fine-grained sem "Contents: Read and write" passava e a
// falha só aparecia no primeiro envio (o caso do Android). Agora o teste também grava um blob vazio:
// um objeto solto, que não entra em commit nem branch, não aparece no site e não leva dado do cofre.
// Os testes usam o cliente GitHub real (src/github.ts) contra uma API simulada no nível do HTTP.
import { test } from "node:test";
import assert from "node:assert/strict";
import { GitHub } from "../src/github.ts";
import { checkAccess } from "../src/access-check.ts";
import { localizeError, RemoteError } from "../src/errors.ts";

const TOKEN = "github_pat_11BBBBBBB0abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGHIJ";

interface Api {
	user?: { status: number; body: unknown };
	repo?: { status: number; body: unknown };
	/** Resposta ao POST de blob; "network" = falha de rede. */
	blob?: { status: number; body: unknown } | "network";
}

function fakeApi(o: Api) {
	const calls: { method: string; path: string; body: string | null }[] = [];
	const orig = globalThis.fetch;
	const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "x-ratelimit-remaining": "4999" } });
	globalThis.fetch = (async (url: string, init?: RequestInit) => {
		const u = new URL(url);
		const method = (init?.method ?? "GET").toUpperCase();
		calls.push({ method, path: u.pathname, body: typeof init?.body === "string" ? init.body : null });
		if (u.pathname === "/user") return o.user ? json(o.user.status, o.user.body) : json(200, { login: "me" });
		if (u.pathname === "/repos/me/vault") return o.repo ? json(o.repo.status, o.repo.body) : json(200, { private: true, archived: false, default_branch: "main", html_url: "", size: 1 });
		if (method === "POST" && u.pathname === "/repos/me/vault/git/blobs") {
			if (o.blob === "network") throw new TypeError("fetch failed");
			return o.blob ? json(o.blob.status, o.blob.body) : json(201, { sha: "e69de29bb2d1d6434b8b29ae775ad8c2e48c5391" });
		}
		return json(404, { message: "Not Found" });
	}) as typeof fetch;
	return { calls, restore: () => (globalThis.fetch = orig) };
}

async function run(o: Api, hasRepo = true) {
	const api = fakeApi(o);
	const gh = new GitHub(() => ({ token: TOKEN, apiBase: "https://api.github.com", owner: "me", repo: "vault" }));
	// Sem esperas de retentativa nos testes.
	(gh as any).delay = async () => {};
	try {
		return { report: await checkAccess(gh, hasRepo), calls: api.calls, err: null as unknown };
	} catch (e) {
		return { report: null, calls: api.calls, err: e };
	} finally {
		api.restore();
	}
}

const writes = (calls: { method: string }[]) => calls.filter((c) => c.method !== "GET" && c.method !== "HEAD");

// ---------- caminho feliz ----------

test("token check: a token that reads and writes reports ok, with a single empty blob as the only write", async () => {
	const { report, calls } = await run({});
	assert.equal(report?.login, "me");
	assert.equal(report?.repo, "private");
	assert.equal(report?.write, "ok");
	const w = writes(calls);
	assert.equal(w.length, 1, "exactly one write");
	assert.equal(w[0].path, "/repos/me/vault/git/blobs");
	assert.deepEqual(JSON.parse(w[0].body!), { content: "", encoding: "base64" }, "the blob is empty: no vault data leaves the device");
});

test("token check: a public repository is reported as public", async () => {
	const { report } = await run({ repo: { status: 200, body: { private: false, archived: false, default_branch: "main", html_url: "", size: 1 } } });
	assert.equal(report?.repo, "public");
	assert.equal(report?.write, "ok");
});

// ---------- entradas ruins ----------

test("token check: no repository chosen yet checks only the account, without writing", async () => {
	const { report, calls } = await run({}, false);
	assert.equal(report?.repo, "none");
	assert.equal(report?.write, "untested");
	assert.equal(writes(calls).length, 0);
});

test("token check: a repository the token can't see is 'missing', and nothing is written", async () => {
	const { report, calls } = await run({ repo: { status: 404, body: { message: "Not Found" } } });
	assert.equal(report?.repo, "missing");
	assert.equal(report?.write, "untested");
	assert.equal(writes(calls).length, 0);
});

test("token check: an archived repository says so instead of blaming the token, and nothing is written", async () => {
	const { report, calls } = await run({ repo: { status: 200, body: { private: true, archived: true, default_branch: "main", html_url: "", size: 1 } } });
	assert.equal(report?.write, "archived");
	assert.equal(writes(calls).length, 0);
});

test("token check: a network failure on the write test is an error, not 'no write access'", async () => {
	const { report } = await run({ blob: "network" });
	assert.equal(report?.write, "error");
	assert.ok(!(report?.error instanceof RemoteError && report.error.code === "noWriteAccess"));
});

test("token check: an invalid token fails at the account step with the 'bad token' error", async () => {
	const { err, calls } = await run({ user: { status: 401, body: { message: "Bad credentials" } } });
	assert.ok(err instanceof RemoteError && err.code === "badToken");
	assert.equal(writes(calls).length, 0);
});

// ---------- ataque / regra ----------

test("token check: a token that reads but can't write (403) is caught here, before any sync", async () => {
	const { report } = await run({ blob: { status: 403, body: { message: "Resource not accessible by personal access token" } } });
	assert.equal(report?.repo, "private", "reading worked");
	assert.equal(report?.write, "denied");
});

test("token check: 404 on the write (public repo not selected in the token) is also 'denied'", async () => {
	const { report } = await run({
		repo: { status: 200, body: { private: false, archived: false, default_branch: "main", html_url: "", size: 1 } },
		blob: { status: 404, body: { message: "Not Found" } },
	});
	assert.equal(report?.write, "denied");
});

test("token check: a server that echoes the token in its error does not leak it into the message", async () => {
	const { report } = await run({ blob: { status: 403, body: { message: `denied for ${TOKEN}` } } });
	assert.equal(report?.write, "denied");
	assert.ok(!localizeError(report!.error).includes(TOKEN));
	assert.ok(!String((report!.error as Error).message).includes(TOKEN));
});
