// Log persistente (018, proposta 2; 021 §2.2; decisão do Lukas: arquivo separado sync-log.json).
// Antes o log ficava só na memória e sumia quando o Android fechava o app. Agora as últimas linhas vão
// para <pasta do plugin>/sync-log.json, que nunca sincroniza (regra fixa da Fase 2), com o token
// removido de cada linha ANTES de gravar (A15) e um botão "Apagar log".
import { test } from "node:test";
import assert from "node:assert/strict";
import { LOG_MAX_BYTES, LOG_MAX_LINES, PersistentLog, sanitizeLogLine } from "../src/sync-log.ts";
import { configPathAllowed, writeBlocked } from "../src/config-guard.ts";

const TOKEN = "github_pat_11CCCCCCC0abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGHIJ";
// Um token num formato que a lista de redação não conhece: só a substituição exata o pega.
const ODD_TOKEN = "zz9-plural-z-alpha-0123456789abcdef";
const PATH = ".obsidian/plugins/gitferry/sync-log.json";

function memStore(initial: Record<string, string> = {}) {
	const files = new Map(Object.entries(initial));
	let writes = 0;
	return {
		files,
		writes: () => writes,
		exists: async (p: string) => files.has(p),
		read: async (p: string) => {
			const v = files.get(p);
			if (v === undefined) throw new Error("ENOENT");
			return v;
		},
		write: async (p: string, text: string) => {
			writes++;
			files.set(p, text);
		},
		remove: async (p: string) => void files.delete(p),
	};
}

// ---------- caminho feliz ----------

test("sync log: lines survive a restart (written on flush, read back on load)", async () => {
	const store = memStore();
	const a = new PersistentLog(store, PATH, () => [TOKEN]);
	a.add("2026-12-14 1000  Sync started (manual)");
	a.add("2026-12-14 1000  Sync failed: GitHub did not answer");
	await a.flush();
	const b = new PersistentLog(store, PATH, () => [TOKEN]);
	await b.load();
	assert.deepEqual(b.lines, ["2026-12-14 1000  Sync started (manual)", "2026-12-14 1000  Sync failed: GitHub did not answer"]);
});

test("sync log: 'clear' empties the log and removes the file", async () => {
	const store = memStore();
	const log = new PersistentLog(store, PATH, () => []);
	log.add("x");
	await log.flush();
	await log.clear();
	assert.deepEqual(log.lines, []);
	assert.equal(store.files.has(PATH), false);
});

test("sync log: flush writes only when something changed (no disk wear on idle syncs)", async () => {
	const store = memStore();
	const log = new PersistentLog(store, PATH, () => []);
	await log.flush();
	assert.equal(store.writes(), 0);
	log.add("one");
	await log.flush();
	await log.flush();
	assert.equal(store.writes(), 1);
});

// ---------- entradas ruins ----------

test("sync log: keeps only the newest lines, within the line and size limits", async () => {
	const log = new PersistentLog(memStore(), PATH, () => []);
	for (let i = 0; i < LOG_MAX_LINES + 50; i++) log.add(`line ${i}`);
	assert.equal(log.lines.length, LOG_MAX_LINES);
	assert.equal(log.lines.at(-1), `line ${LOG_MAX_LINES + 49}`);
	const big = new PersistentLog(memStore(), PATH, () => []);
	for (let i = 0; i < 100; i++) big.add("x".repeat(5000));
	assert.ok(JSON.stringify(big.lines).length <= LOG_MAX_BYTES, "the file stays small");
});

test("sync log: a corrupt, wrong-shape or huge file is ignored (the log starts empty, nothing throws)", async () => {
	for (const bad of ["{not json", "null", '{"version":1,"lines":"text"}', '{"version":1,"lines":[1,2]}', '{"version":2,"lines":["a"]}', `{"version":1,"lines":["${"a".repeat(2_000_000)}"]}`]) {
		const log = new PersistentLog(memStore({ [PATH]: bad }), PATH, () => []);
		await log.load();
		assert.deepEqual(log.lines, [], `bad file: ${bad.slice(0, 30)}`);
	}
});

test("sync log: a missing file just means an empty log", async () => {
	const log = new PersistentLog(memStore(), PATH, () => []);
	await log.load();
	assert.deepEqual(log.lines, []);
});

// ---------- ataque ----------

test("sync log: the token never reaches the file, in a known or an unknown format", async () => {
	const store = memStore();
	const log = new PersistentLog(store, PATH, () => [TOKEN, ODD_TOKEN]);
	log.add(`Request failed: Authorization: Bearer ${TOKEN}`);
	log.add(`server echoed ${ODD_TOKEN} back`);
	await log.flush();
	const text = store.files.get(PATH)!;
	assert.ok(!text.includes(TOKEN));
	assert.ok(!text.includes(ODD_TOKEN));
	assert.ok(!log.lines.join("\n").includes(ODD_TOKEN), "also out of the in-memory copy");
});

test("sync log: a note name with line breaks cannot forge extra log lines", () => {
	const line = sanitizeLogLine("Uploaded: evil.md\n2026-12-14 0000  Sync ok (nothing to see)\r", []);
	assert.ok(!/[\r\n]/.test(line));
});

test("sync log: lines edited into the file by hand are cleaned again on load", async () => {
	const store = memStore({ [PATH]: JSON.stringify({ version: 1, lines: [`planted ${ODD_TOKEN}\nfake line`] }) });
	const log = new PersistentLog(store, PATH, () => [ODD_TOKEN]);
	await log.load();
	assert.equal(log.lines.length, 1);
	assert.ok(!log.lines[0].includes(ODD_TOKEN));
	assert.ok(!/[\r\n]/.test(log.lines[0]));
});

test("sync log: very short 'secrets' are not used for replacement (would shred the log)", () => {
	assert.equal(sanitizeLogLine("main branch at abc", ["a", "", "ab"]), "main branch at abc");
});

test("sync log: the file lives in the plugin folder, which never syncs and can't be written by a sync", () => {
	assert.equal(configPathAllowed(PATH, ".obsidian", { pluginSettings: true }), false);
	assert.equal(writeBlocked(PATH, ".obsidian"), true);
});
