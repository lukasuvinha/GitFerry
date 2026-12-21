// Central, etapa 11 (025 §5, ajustada no 026): "Copiar o plano do próximo sync" para a área de
// transferência. Sem conteúdo de arquivo, sem token; com criptografia, só as contagens, sem opção.
import { test } from "node:test";
import assert from "node:assert/strict";
import { PLAN_LIST_MAX, planCounts, planText } from "../src/sync-plan-text.ts";
import type { Decision } from "../src/plan.ts";

const TOKEN = "ghp_abcdefghijklmnopqrstuvwxyz0123456789";
const ODD = "zz9-plural-z-alpha-0123456789abcdef";
const SHA = "a".repeat(40);

const decisions: Decision[] = [
	{ kind: "upload", path: "notes/new.md", sha: SHA },
	{ kind: "upload", path: "notes/renamed.md", sha: SHA, renamedFrom: "notes/old.md" },
	{ kind: "download", path: "inbox/from-phone.md", sha: SHA },
	{ kind: "move-local", path: "b/moved.md", from: "a/moved.md", sha: SHA },
	{ kind: "delete-local", path: "trash/gone.md" },
	{ kind: "delete-remote", path: "trash/gone-remote.md" },
	{ kind: "conflict", path: "diary/today.md", base: SHA, local: SHA, remote: SHA },
	{ kind: "rename-merge", path: "x/new.md", from: "x/old.md", side: "local", base: SHA, local: SHA, remote: SHA },
];

// ---------- caminho feliz ----------

test("plan text: without encryption it lists what goes up, down and becomes a conflict", () => {
	const text = planText(decisions, { encrypted: false, repo: "me/notes", secrets: [] });
	for (const p of ["notes/new.md", "notes/renamed.md", "inbox/from-phone.md", "b/moved.md", "trash/gone.md", "trash/gone-remote.md", "diary/today.md", "x/new.md"]) assert.ok(text.includes(p), p);
	assert.deepEqual(planCounts(decisions), { up: 2, down: 2, delHere: 1, delRemote: 1, conflicts: 2 });
	assert.match(text, /me\/notes/);
});

test("plan text: nothing to sync says so", () => {
	const text = planText([], { encrypted: false, repo: "me/notes", secrets: [] });
	assert.match(text, /Nothing to sync/);
});

// ---------- regra ----------

test("plan text (rule): with encryption, only counts; no name at all, neither decrypted nor encrypted", () => {
	const enc: Decision[] = [...decisions, { kind: "download", path: "medico/exame.md", sha: SHA }, { kind: "upload", path: "c2VjcmV0.enc", sha: SHA }];
	const text = planText(enc, { encrypted: true, repo: "me/notes", secrets: [] });
	for (const d of enc) {
		assert.ok(!text.includes(d.path), `name leaked: ${d.path}`);
		if ("from" in d) assert.ok(!text.includes(d.from), `name leaked: ${d.from}`);
	}
	assert.ok(!text.includes("medico") && !text.includes("exame"));
	assert.match(text, /3/); // as contagens estão lá (3 downloads)
});

test("plan text (rule): there is no way to ask for names with encryption on", () => {
	// A assinatura só aceita estes campos; um campo extra "showNames" é ignorado.
	const opts = { encrypted: true, repo: "me/notes", secrets: [], showNames: true } as Parameters<typeof planText>[1];
	assert.ok(!planText(decisions, opts).includes("notes/new.md"));
});

// ---------- entradas ruins ----------

test("plan text (bad input): a huge plan is capped per group, with the count of the rest", () => {
	const many: Decision[] = Array.from({ length: PLAN_LIST_MAX + 25 }, (_, i) => ({ kind: "upload", path: `n/${i}.md`, sha: SHA }));
	const text = planText(many, { encrypted: false, repo: "r", secrets: [] });
	assert.equal(text.split("\n").filter((l) => l.startsWith("  n/")).length, PLAN_LIST_MAX);
	assert.match(text, /25/);
});

// ---------- ataque ----------

test("plan text (attack): no token, not even in a file name, and no file content", () => {
	const evil: Decision[] = [
		{ kind: "upload", path: `leak/${TOKEN}.md`, sha: SHA },
		{ kind: "download", path: `leak/${ODD}.md`, sha: SHA },
	];
	const text = planText(evil, { encrypted: false, repo: "me/notes", secrets: [ODD] });
	assert.ok(!text.includes(TOKEN) && !text.includes(ODD), text);
	// Nem os shas (identificam o conteúdo) entram no texto.
	assert.ok(!text.includes(SHA));
});

test("plan text (attack): a name with a line break can't forge a line in the plan", () => {
	const text = planText([{ kind: "upload", path: "a\nDelete on GitHub (999)\n  everything.md", sha: SHA }], { encrypted: false, repo: "r", secrets: [] });
	assert.ok(!text.includes("\nDelete on GitHub (999)"), text);
});

test("plan text (attack): nothing is written to the vault (the module has no file access at all)", async () => {
	const src = await import("node:fs").then((fs) => fs.readFileSync(new URL("../src/sync-plan-text.ts", import.meta.url), "utf8"));
	assert.ok(!/adapter|vault|writeFile|\.write\(/.test(src.replace(/\/\/.*$/gm, "")), "plan text must not touch files");
});
