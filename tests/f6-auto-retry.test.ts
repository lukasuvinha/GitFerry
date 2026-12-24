// 062: o "Tentar de novo" do cartão de erro falhava logo depois de uma queda de rede, e o "Sincronizar
// agora" funcionava um minuto depois (log da beta.8 no Android, 19:45/19:46). Os dois botões chamavam a
// mesma função (sync("manual")): o que mudava era só o momento. A troca (opção b do Lukas): o cartão não
// tem mais botão; o plugin tenta de novo sozinho, com espera crescente, e o cartão diz quando.
// Este arquivo testa:
// - a reprodução: tempo limite, nova tentativa imediata com a rede ainda fora (falha de novo), depois a
//   rede volta (funciona); nada fica travado entre uma e outra;
// - o erro de DNS do Android (UnknownHostException) reconhecido como falta de rede;
// - as regras puras da nova tentativa (src/auto-retry.ts): quais erros, quanto esperar, pausa e bateria;
// - a linha "Last error" do diagnóstico, que dizia "none" logo depois de uma falha resolvida;
// - guardas de código: o botão comentado no lugar, o gatilho "retry", o evento "online".
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { GitHub } from "../src/github.ts";
import { RemoteError, SyncError, friendlyError } from "../src/errors.ts";
import { FakeGitHub, device } from "./support/fakes.ts";
import { RETRY_STEPS_MIN, isTransient, lastErrorLine, planRetry, retryDelayMs } from "../src/auto-retry.ts";
import { nextSync, type NextInput } from "../src/next-sync.ts";
import { errorCodeOf, helpKind } from "../src/message-help.ts";
import { TRIGGERS } from "../src/sync-runs.ts";

const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const never = <T>() => new Promise<T>(() => {});
const ok = (json: unknown = {}) => ({ status: 200, json, headers: {}, arrayBuffer: new ArrayBuffer(0), text: "" }) as any;
const ANDROID_DNS = 'java.net.UnknownHostException: Unable to resolve host "api.github.com": No address associated with hostname';
const noResponse = () => new RemoteError("GitHub did not respond within 30 s", 0, { host: "GitHub", code: "noResponse", params: { host: "GitHub", sec: 30 } });

/** Cliente real com o transporte trocado e limites de milissegundos (como em tests/timeout). */
function client(send: () => Promise<any>) {
	const gh = new GitHub(() => ({ token: "t", apiBase: "https://api.github.com", owner: "o", repo: "r" }));
	gh.send = () => send();
	gh.delay = async () => {};
	gh.limits = { read: 20, list: 20, write: 20, blobBase: 20, perMB: 0, unknownDownload: 20, max: 1000 };
	return gh;
}

// ---------- reprodução ----------

test("repro: timeout, then an immediate retry while the network is still down fails the same way; once it is back, the same call works", async () => {
	let network: "hung" | "up" = "hung";
	const gh = client(() => (network === "up" ? Promise.resolve(ok({ login: "me" })) : never()));
	// 19:45: a requisição fica sem resposta e é cortada no tempo limite.
	await assert.rejects(gh.getUser(), (e) => e instanceof RemoteError && e.code === "noResponse");
	// 19:46: "Tentar de novo" logo em seguida: a rede ainda não voltou, o mesmo erro.
	await assert.rejects(gh.getUser(), (e) => e instanceof RemoteError && e.code === "noResponse");
	// Pouco depois a rede volta: a mesma chamada funciona. Nada ficou preso entre uma e outra.
	network = "up";
	assert.deepEqual(await gh.getUser(), { login: "me" });
});

test("repro: a sync cut by a timeout leaves nothing locked; the next sync runs and finishes as soon as GitHub answers", async () => {
	const repo = new FakeGitHub();
	const phone = device("Phone", repo);
	phone.fs.put("n.md", "v1\n");
	const orig = repo.getRef.bind(repo);
	let down = true;
	(repo as any).getRef = async (b: string) => {
		if (down) throw noResponse();
		return orig(b);
	};
	await assert.rejects(phone.sync(), /did not respond/);
	await assert.rejects(phone.sync(), /did not respond/, "immediate retry, network still down: same error, not 'busy'");
	down = false;
	await phone.sync();
	assert.equal(repo.headFiles().get("n.md"), "v1\n");
});

test("repro: both the panel card and 'Sync now' call the same sync('manual'), so the button could not be 'fixed': only its timing differed", () => {
	const h = src("src/health.ts");
	assert.match(h, /t\("health\.syncNow"\), \(\) => p\.sync\("manual"\)/);
	// O botão antigo do cartão continua no arquivo, comentado no lugar, com a nota de como reativar.
	assert.match(h, /\/\/ if \(f\.action === "retry"\) this\.button\(s, t\("health\.tryAgain"\), \(\) => p\.sync\("manual"\), true\);/);
	assert.match(h, /reativar/i);
	assert.doesNotMatch(h.replace(/^\s*\/\/.*$/gm, ""), /health\.tryAgain/, "no live 'Try again' button left in the card");
});

// ---------- erro de DNS do Android ----------

test("Android DNS failure (UnknownHostException) reads as 'no connection', not as a generic failure", () => {
	const f = friendlyError(new RemoteError(ANDROID_DNS, 0, { host: "GitHub" }), "GitHub");
	assert.equal(f.title, friendlyError(new RemoteError("x", 0, { host: "GitHub", code: "network" }), "GitHub").title);
	for (const m of ["java.net.SocketTimeoutException: timeout", "java.net.ConnectException: Failed to connect to api.github.com/140.82.112.6:443", "javax.net.ssl.SSLHandshakeException: connection closed", "Unable to resolve host \"api.github.com\""]) {
		assert.equal(isTransient(new RemoteError(m, 0, { host: "GitHub" })), true, m);
	}
});

test("Android DNS failure: the card's 'what it means / what to do' is the connection help, not 'open an issue'", () => {
	assert.equal(helpKind(errorCodeOf(new RemoteError(ANDROID_DNS, 0, { host: "GitHub" }))), "offline");
	assert.equal(helpKind(errorCodeOf(new Error("net::ERR_INTERNET_DISCONNECTED"))), "offline");
	// Sem cara de rede, continua genérico; com código, o código manda.
	assert.equal(errorCodeOf(new Error("Cannot read properties of undefined")), null);
	assert.equal(errorCodeOf(new RemoteError("Not Found", 404, { host: "GitHub" })), "notFound");
	assert.equal(errorCodeOf(noResponse()), "noResponse");
});

// ---------- quais erros ganham nova tentativa ----------

test("transient: no response, network, DNS, server error, incomplete download and 'another device pushed' are retried", () => {
	assert.equal(isTransient(noResponse()), true);
	assert.equal(isTransient(new RemoteError("x", 0, { host: "GitHub", code: "network" })), true);
	assert.equal(isTransient(new RemoteError(ANDROID_DNS, 0, { host: "GitHub" })), true);
	assert.equal(isTransient(new RemoteError("Server Error", 502, { host: "GitHub" })), true);
	assert.equal(isTransient(new RemoteError("x", 0, { host: "GitHub", code: "incompleteDownload" })), true);
	assert.equal(isTransient(new SyncError("branchMoved")), true);
	assert.equal(isTransient(new Error("net::ERR_INTERNET_DISCONNECTED")), true);
});

test("not transient: bad token, no access, repository missing, encryption, rate limit and unknown errors wait for the user", () => {
	for (const code of ["badToken", "noToken", "noWriteAccess", "repoNotFound", "encLocked", "encMismatch", "rateLimit", "tooLarge"] as const) {
		assert.equal(isTransient(new RemoteError("x", 401, { host: "GitHub", code })), false, code);
	}
	assert.equal(isTransient(new SyncError("encLocked")), false);
	assert.equal(isTransient(new Error("Cannot read properties of undefined")), false);
	assert.equal(isTransient(new RemoteError("Not Found", 404, { host: "GitHub" })), false);
});

test("bad input to isTransient never throws", () => {
	for (const [i, v] of [null, undefined, "", "network down", 42, {}, { message: 3 }, Object.create(null)].entries()) assert.doesNotThrow(() => isTransient(v), `input #${i}`);
	assert.equal(isTransient("net::ERR_NAME_NOT_RESOLVED"), true);
	assert.equal(isTransient(null), false);
});

// ---------- espera crescente ----------

test("growing wait: 1, 2, 5, 15, 30 minutes, then every 30 minutes", () => {
	assert.deepEqual(RETRY_STEPS_MIN, [1, 2, 5, 15, 30]);
	assert.deepEqual([0, 1, 2, 3, 4, 5, 9, 100].map((a) => retryDelayMs(a) / 60_000), [1, 2, 5, 15, 30, 30, 30, 30]);
});

test("growing wait: a broken attempt count (negative, NaN, fraction, huge) never makes a zero or endless wait", () => {
	for (const a of [-1, NaN, Infinity, -Infinity, 1.7, 1e12]) {
		const d = retryDelayMs(a);
		assert.ok(d >= 60_000 && d <= 30 * 60_000, `${a} -> ${d}`);
	}
});

// ---------- plano: pausa e bateria ----------

const NOW = 1_800_000_000_000;

test("plan: a transient failure schedules the next try with the attempt's wait", () => {
	assert.deepEqual(planRetry({ err: noResponse(), attempt: 0, now: NOW, paused: false, batterySaver: false }), { kind: "scheduled", at: NOW + 60_000, attempt: 1, notBefore: NOW + 30_000 });
	assert.deepEqual(planRetry({ err: noResponse(), attempt: 3, now: NOW, paused: false, batterySaver: false }), { kind: "scheduled", at: NOW + 15 * 60_000, attempt: 4, notBefore: NOW + 30_000 });
});

test("plan: while paused or in battery saver nothing is scheduled, and the reason is kept for the card", () => {
	assert.deepEqual(planRetry({ err: noResponse(), attempt: 0, now: NOW, paused: true, batterySaver: false }), { kind: "paused" });
	assert.deepEqual(planRetry({ err: noResponse(), attempt: 0, now: NOW, paused: false, batterySaver: true }), { kind: "batterySaver" });
	// Pausa vence a bateria: a mensagem da pausa é a que explica.
	assert.deepEqual(planRetry({ err: noResponse(), attempt: 0, now: NOW, paused: true, batterySaver: true }), { kind: "paused" });
});

test("plan: an error that needs the user (bad token) is never retried by itself, even many times", () => {
	const bad = new RemoteError("x", 401, { host: "GitHub", code: "badToken" });
	for (let a = 0; a < 50; a++) assert.deepEqual(planRetry({ err: bad, attempt: a, now: NOW, paused: false, batterySaver: false }), { kind: "none" });
});

test("plan (abuse): a failing network for a whole day makes at most ~50 tries, not one per second", () => {
	let now = NOW;
	let attempt = 0;
	let tries = 0;
	while (now < NOW + 24 * 3600_000) {
		const p = planRetry({ err: noResponse(), attempt, now, paused: false, batterySaver: false });
		assert.equal(p.kind, "scheduled");
		if (p.kind !== "scheduled") break;
		now = p.at;
		attempt = p.attempt;
		tries++;
	}
	assert.ok(tries <= 52, `${tries} tries in 24 h`);
});

// ---------- próximo sync ----------

const base: NextInput = { now: NOW, blocked: false, pausedUntil: 0, batterySaver: false, intervalMin: 0, nextIntervalAt: 0, syncOnChange: false, changeDebounceSec: 30, changeDueAt: 0, syncOnStartup: false, syncOnResume: false, retryAt: 0 };

test("next sync: a scheduled retry shows when it comes first; a sooner periodic sync still wins", () => {
	assert.deepEqual(nextSync({ ...base, retryAt: NOW + 60_000 }), { kind: "retry", at: NOW + 60_000 });
	assert.deepEqual(nextSync({ ...base, retryAt: NOW + 5 * 60_000, intervalMin: 1, nextIntervalAt: NOW + 30_000 }), { kind: "interval", at: NOW + 30_000 });
	assert.deepEqual(nextSync({ ...base, retryAt: NOW - 1 }), { kind: "manualOnly" }, "a past retry is not shown");
	assert.equal(nextSync({ ...base, retryAt: NOW + 60_000, pausedUntil: NOW + 3600_000 }).kind, "paused");
	assert.equal(nextSync({ ...base, retryAt: NaN }).kind, "manualOnly");
});

// ---------- "Last error" do diagnóstico ----------

const runs = [
	{ end: NOW - 3 * 3600_000, trigger: "interval", result: "error", error: ANDROID_DNS },
	{ end: NOW - 120_000, trigger: "manual", result: "error", error: "GitHub did not respond within 30 s" },
	{ end: NOW - 60_000, trigger: "manual", result: "upToDate" },
] as const;

test("diagnostics: after a failure that a later sync fixed, 'Last error' still shows the failure, its time and that it was resolved", () => {
	const line = lastErrorLine(null, 0, runs as any);
	assert.match(line, /^Last error: none now/);
	assert.match(line, /last failure .*T.*Z \(manual\): GitHub did not respond within 30 s/);
	assert.ok(line.includes(new Date(NOW - 120_000).toISOString()));
});

test("diagnostics: with a current error, the line shows it with its time; with no failure at all, 'none'", () => {
	assert.equal(lastErrorLine("boom", NOW, []), `Last error: boom (${new Date(NOW).toISOString()})`);
	assert.equal(lastErrorLine(null, 0, []), "Last error: none");
	assert.equal(lastErrorLine(null, 0, [{ end: NOW, trigger: "manual", result: "ok" }] as any), "Last error: none");
	assert.equal(lastErrorLine("boom", NaN, []), "Last error: boom");
});

// ---------- guardas de código ----------

test("wiring: 'retry' is a trigger, battery saver blocks it, the 'online' event brings it forward, and the card says when", () => {
	assert.ok((TRIGGERS as readonly string[]).includes("retry"));
	const m = src("src/main.ts");
	assert.match(m, /type Trigger = [^;]*"retry"/);
	assert.match(m, /batterySaver\(\) && \(trigger === "change" \|\| trigger === "interval" \|\| trigger === "open" \|\| trigger === "background" \|\| trigger === "retry"\)/);
	assert.match(m, /registerDomEvent\(window, "online"/);
	assert.match(m, /planRetry\(/);
	assert.match(m, /lastErrorLine\(/);
	const h = src("src/health.ts");
	assert.match(h, /h\.retry\.(at|paused|battery|manual)/);
	assert.match(h, /retry: "c\.trig\.retry"/);
});

test("texts: the card's retry lines and the trigger name exist in all 8 languages", async () => {
	for (const lang of ["en", "pt", "es", "de", "fr", "ja", "ko", "zh"]) {
		const mod = await import(`../src/locales/${lang}.ts`);
		const cat = (mod.default ?? Object.values(mod)[0]) as Record<string, string>;
		for (const k of ["h.retry.at", "h.retry.paused", "h.retry.battery", "h.retry.manual", "c.trig.retry", "c.next.retry"]) assert.ok(cat[k], `${lang}: ${k}`);
		assert.match(cat["h.retry.at"], /\{time\}/, lang);
		assert.match(cat["c.next.retry"], /\{time\}/, lang);
	}
});
