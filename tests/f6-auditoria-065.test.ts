// Auditoria 065 (ciclo beta): os quatro achados aprovados pelo Lukas, cada um com o ataque reproduzido.
// - AUD-42: a nova tentativa automática começava 1 minuto depois de um envio cortado pelo tempo limite,
//   com o envio antigo ainda na rede (o requestUrl não cancela). No celular, um arquivo grande ficaria
//   duas vezes na memória. Agora a espera é de pelo menos o tempo limite do pedido que falhou.
// - AUD-43: os comandos de instalação conferiam só os arquivos citados no SHA256SUMS: uma lista sem o
//   main.js (ou vazia, no PowerShell) deixava copiar o main.js sem conferência. Agora os 3 são exigidos.
// - AUD-47: a contagem de tentativas só zerava num sync bem-sucedido; depois de um erro que não é
//   passageiro, a próxima queda de rede já começava esperando 15 ou 30 minutos.
// - AUD-49: a chave da criptografia guardada no aparelho (derivada da senha) não estava na lista de
//   textos apagados do log, do histórico e do diagnóstico.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { GitHub } from "../src/github.ts";
import { RemoteError, SyncError } from "../src/errors.ts";
import { attemptAfter, onlineAt, planRetry, retryDelayMs } from "../src/auto-retry.ts";
import { logSecretList, sanitizeLogLine } from "../src/sync-log.ts";

const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const timedOut = (sec: number) => new RemoteError(`GitHub did not respond within ${sec} s`, 0, { host: "GitHub", code: "noResponse", params: { host: "GitHub", sec } });
const base = { attempt: 0, now: 1_000_000, paused: false, batterySaver: false };

// ---------- AUD-42 ----------

test("AUD-42 attack: a 20 MB upload cut by its timeout is not retried while it can still be on the network", () => {
	const gh = new GitHub(() => ({ token: "t", apiBase: "https://api.github.com", owner: "o", repo: "r" }));
	const body = Math.ceil((20 * 1024 * 1024 * 4) / 3) + 100; // base64 de 20 MB no corpo JSON
	const limit = gh.timeoutFor("POST", "/repos/o/r/git/blobs", body);
	const err = timedOut(Math.round(limit / 1000));
	const plan = planRetry({ ...base, err });
	assert.equal(plan.kind, "scheduled");
	assert.ok(plan.kind === "scheduled" && plan.at - base.now >= limit, `espera ${plan.kind === "scheduled" ? plan.at - base.now : 0} ms < limite ${limit} ms`);
});

test("AUD-42: the wait is the larger of the step and the timeout, at every attempt", () => {
	// Tempo limite curto (30 s): vale o degrau normal (1 min, 2 min...).
	for (let a = 0; a < 6; a++) {
		const p = planRetry({ ...base, attempt: a, err: timedOut(30) });
		assert.ok(p.kind === "scheduled" && p.at - base.now === retryDelayMs(a));
	}
	// Tempo limite longo (326 s): a espera nunca fica abaixo dele, mas também não passa do degrau quando o degrau é maior.
	assert.ok(((p) => p.kind === "scheduled" && p.at - base.now === 326_000)(planRetry({ ...base, attempt: 1, err: timedOut(326) })));
	assert.ok(((p) => p.kind === "scheduled" && p.at - base.now === 15 * 60_000)(planRetry({ ...base, attempt: 3, err: timedOut(326) })));
	// SyncError com o mesmo código também conta.
	const s = planRetry({ ...base, err: new SyncError("noResponse", { host: "GitHub", sec: 200 }) });
	assert.ok(s.kind === "scheduled" && s.at - base.now === 200_000);
});

test("AUD-42 bad input: a broken or hostile 'sec' never shortens the wait nor schedules for ever", () => {
	for (const sec of [NaN, -5, "300", null, Infinity, 1e12, {}]) {
		const err = new RemoteError("x", 0, { code: "noResponse", params: { sec } as never });
		const p = planRetry({ ...base, err });
		assert.equal(p.kind, "scheduled");
		const wait = p.kind === "scheduled" ? p.at - base.now : 0;
		assert.ok(wait >= 60_000 && wait <= 20 * 60_000, `sec=${String(sec)} -> ${wait}`);
	}
	// Outro erro passageiro (5xx) não usa o tempo limite.
	const p = planRetry({ ...base, err: new RemoteError("x", 503, { code: "server", params: { sec: 900 } as never }) });
	assert.ok(p.kind === "scheduled" && p.at - base.now === 60_000);
});

test("AUD-42 attack: the 'network is back' event does not pull the retry before the old request's time limit", () => {
	const plan = planRetry({ ...base, err: timedOut(326) });
	assert.ok(plan.kind === "scheduled" && plan.notBefore === base.now + 326_000);
	// O evento "online" 10 s depois da falha: a tentativa vai para o "não antes de", não para daqui a 5 s.
	assert.equal(onlineAt(plan, base.now + 10_000), base.now + 326_000);
	// Sem tempo limite no erro (rede caiu de vez): continua indo para daqui a 5 s.
	const net = planRetry({ ...base, err: "offline" });
	assert.equal(onlineAt(net, base.now + 10_000), base.now + 15_000);
	// Já perto da hora: não atrasa.
	assert.equal(onlineAt(net, net.kind === "scheduled" ? net.at - 1000 : 0), net.kind === "scheduled" ? net.at : 0);
	assert.equal(onlineAt({ kind: "none" }, 1), null);
});

test("AUD-42 code guard: the 'online' handler uses onlineAt", () => {
	const main = src("src/main.ts");
	const h = main.slice(main.indexOf('registerDomEvent(window, "online"'), main.indexOf("private applyRetry("));
	assert.match(h, /onlineAt\(/);
	assert.doesNotMatch(h, /Date\.now\(\) \+ 5000/);
});

// ---------- AUD-47 ----------

test("AUD-47 attack: four network drops, then a bad token, then the network drops again: the first wait is 1 minute again", () => {
	let attempt = 0;
	for (let i = 0; i < 4; i++) attempt = attemptAfter(planRetry({ ...base, attempt, err: timedOut(30) }), attempt);
	assert.equal(attempt, 4);
	attempt = attemptAfter(planRetry({ ...base, attempt, err: new RemoteError("bad", 401, { code: "badToken" }) }), attempt);
	assert.equal(attempt, 0);
	const p = planRetry({ ...base, attempt, err: timedOut(30) });
	assert.ok(p.kind === "scheduled" && p.at - base.now === 60_000);
});

test("AUD-47: pause and battery saver keep the count (the failure was passing; only the retry was held)", () => {
	assert.equal(attemptAfter({ kind: "paused" }, 3), 3);
	assert.equal(attemptAfter({ kind: "batterySaver" }, 3), 3);
	assert.equal(attemptAfter({ kind: "scheduled", at: 1, attempt: 5 }, 3), 5);
	assert.equal(attemptAfter({ kind: "none" }, 3), 0);
});

test("AUD-47 code guard: the sync's catch uses attemptAfter, and the start of a sync does not reset the count", () => {
	const main = src("src/main.ts");
	assert.match(main, /this\.retryAttempt = attemptAfter\(plan, this\.retryAttempt\)/);
	// applyRetry({kind:"none"}) roda no começo de todo sync: zerar ali quebraria a espera crescente.
	const apply = main.slice(main.indexOf("private applyRetry("), main.indexOf("onunload()"));
	assert.doesNotMatch(apply, /retryAttempt = 0/);
});

// ---------- AUD-49 ----------

const MASTER = "q83vEjRWeJq83vEjRWeJq83vEjRWeJq83vEjRWeJq8Q=";

test("AUD-49 attack: the encryption key stored on this device is hidden from log lines", () => {
	const secrets = logSecretList("ghp_x", ["tok_shared_12345"], JSON.stringify({ meta: { v: 2 }, master: MASTER }));
	assert.ok(secrets.includes(MASTER));
	const line = sanitizeLogLine(`debug dump ${MASTER} end`, secrets);
	assert.ok(!line.includes(MASTER), line);
	assert.ok(!line.includes(MASTER.slice(0, 20)));
});

test("AUD-49 bad input: a missing, broken or odd encryption record adds nothing and never throws", () => {
	for (const raw of [null, "", "not json", "null", "[]", '{"master":5}', '{"master":""}', '{"meta":{}}', "{".repeat(10_000)]) {
		assert.deepEqual(logSecretList("tok_main_123", [], raw), ["tok_main_123"], String(raw).slice(0, 20));
	}
	// Vazios saem da lista; os tokens continuam lá.
	assert.deepEqual(logSecretList("", ["", "tok_shared_12345"], null), ["tok_shared_12345"]);
});

test("AUD-49 code guard: the plugin's secret list comes from logSecretList with the stored encryption record", () => {
	const main = src("src/main.ts");
	const body = main.slice(main.indexOf("private logSecrets(): string[]"), main.indexOf("async clearLog()"));
	assert.match(body, /logSecretList\(/);
	assert.match(body, /getSecret\("encryption"\)/);
});

// ---------- AUD-43 ----------

const FILES = ["main.js", "manifest.json", "styles.css"] as const;

/** O bloco de código logo depois do título, no README. */
function block(readme: string, heading: string, lang: string): string {
	const at = readme.indexOf(heading);
	assert.ok(at >= 0, heading);
	const m = new RegExp("```" + lang + "\\n([\\s\\S]*?)\\n```").exec(readme.slice(at));
	assert.ok(m, `${heading}: bloco ${lang}`);
	return m[1];
}

/**
 * Roda a linha do README de verdade, com um curl falso que copia de uma pasta (a "release") em vez de
 * baixar. `sums` decide o conteúdo do SHA256SUMS da release falsa.
 */
function runInstall(line: string, sums: (hashes: Record<string, string>) => string, opts: { shasum?: boolean } = {}) {
	const root = mkdtempSync(join(tmpdir(), "gf-install-"));
	const rel = join(root, "release");
	const bin = join(root, "bin");
	const home = join(root, "home");
	mkdirSync(rel);
	mkdirSync(bin);
	const vault = join(home, "path/to/vault");
	mkdirSync(join(vault, ".obsidian"), { recursive: true });
	const hashes: Record<string, string> = {};
	for (const f of FILES) {
		writeFileSync(join(rel, f), `conteúdo de ${f}\n`);
		hashes[f] = createHash("sha256").update(readFileSync(join(rel, f))).digest("hex");
	}
	writeFileSync(join(rel, "SHA256SUMS"), sums(hashes));
	// curl -fsSL -o ARQ URL: copia ARQ da release falsa.
	writeFileSync(join(bin, "curl"), `#!/bin/sh\nwhile [ "$1" != "-o" ]; do shift; done\ncp "$REL/$2" "$2"\n`);
	chmodSync(join(bin, "curl"), 0o755);
	if (opts.shasum) {
		// macOS: "shasum -a 256 -c ARQ" vira "sha256sum -c ARQ" aqui.
		writeFileSync(join(bin, "shasum"), `#!/bin/sh\nshift 2\nexec sha256sum "$@"\n`);
		chmodSync(join(bin, "shasum"), 0o755);
	}
	const r = spawnSync("bash", ["-c", line], { env: { ...process.env, HOME: home, REL: rel, PATH: `${bin}:${process.env.PATH}` }, encoding: "utf8" });
	const dest = join(vault, ".obsidian/plugins/gitferry");
	return { status: r.status, out: `${r.stdout}${r.stderr}`, installed: FILES.filter((f) => existsSync(join(dest, f))), rel };
}

const hasSha256sum = spawnSync("sha256sum", ["--version"]).status === 0;
const all = (h: Record<string, string>) => FILES.map((f) => `${h[f]}  ${f}\n`).join("");

for (const readme of ["README.md", "README.pt-BR.md"]) {
	for (const os of ["Linux", "macOS"] as const) {
		const line = () => block(src(readme), `### ${os}`, "bash");
		const shasum = os === "macOS";
		test(`AUD-43 attack (${readme}, ${os}): SHA256SUMS without main.js refuses to install anything`, { skip: !hasSha256sum && "sem sha256sum" }, () => {
			const r = runInstall(line(), (h) => `${h["manifest.json"]}  manifest.json\n${h["styles.css"]}  styles.css\n`, { shasum });
			assert.notEqual(r.status, 0, r.out);
			assert.deepEqual(r.installed, []);
			assert.match(r.out, /main\.js/);
		});
		test(`AUD-43 attack (${readme}, ${os}): empty SHA256SUMS or a look-alike name refuses`, { skip: !hasSha256sum && "sem sha256sum" }, () => {
			for (const sums of [() => "", (h: Record<string, string>) => all(h).replace("  main.js", "  mainXjs")]) {
				const r = runInstall(line(), sums, { shasum });
				assert.notEqual(r.status, 0, r.out);
				assert.deepEqual(r.installed, []);
			}
		});
		test(`AUD-43 (${readme}, ${os}): a changed main.js still fails the hash, and the full list installs the 3 files`, { skip: !hasSha256sum && "sem sha256sum" }, () => {
			const bad = runInstall(line(), (h) => all(h).replace(h["main.js"], "0".repeat(64)), { shasum });
			assert.notEqual(bad.status, 0, bad.out);
			assert.deepEqual(bad.installed, []);
			const good = runInstall(line(), all, { shasum });
			assert.equal(good.status, 0, good.out);
			assert.deepEqual(good.installed, [...FILES]);
		});
	}

	test(`AUD-43 (${readme}, PowerShell): the check walks the 3 file names, not the lines of SHA256SUMS`, () => {
		const ps = block(src(readme), "### Windows (PowerShell)", "powershell");
		// O laço que confere é sobre os 3 nomes; cada um precisa estar na lista, ou para.
		assert.match(ps, /foreach \(\$f in "main\.js","manifest\.json","styles\.css"\) \{ if \(-not \$S\.ContainsKey\(\$f\)\) \{ throw/);
		assert.match(ps, /Get-FileHash \(Join-Path \$T \$f\) -Algorithm SHA256\)\.Hash -ne \$S\[\$f\]/);
		// O antigo laço sobre as linhas do arquivo (que com a lista vazia não conferia nada) não volta.
		assert.doesNotMatch(ps, /Get-FileHash \(Join-Path \$T \$n\)/);
		// Só copia depois da conferência.
		assert.ok(ps.indexOf("ContainsKey") < ps.indexOf("Copy-Item"));
	});
}

test("AUD-43: English and Portuguese README carry the same commands (only the messages differ)", () => {
	const strip = (s: string) => s.replace(/"[^"]*"/g, '""');
	for (const [h, lang] of [["### Linux", "bash"], ["### macOS", "bash"], ["### Windows (PowerShell)", "powershell"]] as const) {
		assert.equal(strip(block(src("README.pt-BR.md"), h, lang)), strip(block(src("README.md"), h, lang)), h);
	}
	// Sanidade: o comando roda num bash de verdade (sintaxe).
	execFileSync("bash", ["-n", "-c", block(src("README.md"), "### Linux", "bash")]);
});
