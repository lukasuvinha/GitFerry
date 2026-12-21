// Notas de versão em inglês e em português (decisão do Lukas, 2026-12-20, relatório 033): cada versão do
// GitFerry tem a seção em CHANGELOG.md e a mesma seção em CHANGELOG.pt-BR.md. O workflow de release monta
// as notas com as duas (scripts/release-notes.ts) e recusa publicar se faltar uma.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { releaseNotes, section } from "../scripts/release-notes.ts";

const en = readFileSync(new URL("../CHANGELOG.md", import.meta.url), "utf8");
const pt = readFileSync(new URL("../CHANGELOG.pt-BR.md", import.meta.url), "utf8");
const manifest = JSON.parse(readFileSync(new URL("../manifest.json", import.meta.url), "utf8")) as { version: string };

/** Versões do GitFerry: as seções acima do histórico do Vault Sync for Git. */
function gitferryVersions(text: string): string[] {
	const mine = text.split("The entries below are the history of Vault Sync for Git")[0];
	return [...mine.matchAll(/^## (\S+)/gm)].map((m) => m[1]);
}

// ---------- a regra no repositório ----------

test("every GitFerry version in CHANGELOG.md has its Portuguese section in CHANGELOG.pt-BR.md", () => {
	const versions = gitferryVersions(en);
	assert.ok(versions.includes("0.1.0") && versions.includes(manifest.version), versions.join(", "));
	for (const v of versions) assert.ok(section(pt, v)?.trim(), `CHANGELOG.pt-BR.md has no section for ${v}`);
});

test("the current version's release notes have the English text and a Portuguese section", () => {
	const notes = releaseNotes(manifest.version, en, pt);
	assert.ok(notes.startsWith(section(en, manifest.version)!.trim().slice(0, 40)));
	assert.match(notes, /\n---\n\n## Português\n\n/);
	assert.ok(notes.includes(section(pt, manifest.version)!.trim()));
});

// ---------- o script ----------

const EN = "# Changelog\n\n## 1.2.0 (2027-01-01)\n\n**Fixed**\n- a\n\n## 1.1.0 (2026-01-01)\n\n- old\n";
const PT = "# Histórico\n\n## 1.2.0 (2027-01-01)\n\n**Corrigido**\n- a\n\n## 1.1.0 (2026-01-01)\n\n- antigo\n";

test("release notes: English section, a rule, then the Portuguese section", () => {
	assert.equal(releaseNotes("1.2.0", EN, PT), "**Fixed**\n- a\n\n---\n\n## Português\n\n**Corrigido**\n- a\n");
});

test("release notes: a version is matched exactly (1.2.0 is not 1.2.0-beta.1, dots are not wildcards)", () => {
	const en = "## 1.2.0-beta.1 (x)\n\nbeta\n\n## 1x2x0 (y)\n\nwrong\n\n## 1.2.0 (z)\n\nfinal\n";
	const pt = "## 1.2.0 (z)\n\nfinal pt\n## 1.2.0-beta.1 (x)\n\nbeta pt\n";
	assert.equal(section(en, "1.2.0")?.trim(), "final");
	assert.equal(section(en, "1.2.0-beta.1")?.trim(), "beta");
	assert.equal(section(pt, "1.2.0")?.trim(), "final pt");
});

test("release notes: refused when the Portuguese section is missing or empty", () => {
	assert.throws(() => releaseNotes("1.2.0", EN, "# Histórico\n"), /pt-BR.*1\.2\.0/);
	assert.throws(() => releaseNotes("1.2.0", EN, "## 1.2.0 (x)\n\n   \n## 1.1.0\n"), /pt-BR.*1\.2\.0/);
});

test("release notes: refused when the English section is missing", () => {
	assert.throws(() => releaseNotes("9.9.9", EN, PT), /CHANGELOG\.md.*9\.9\.9/);
});

test("release notes: bad versions (empty, spaces, regex characters) are refused, not matched loosely", () => {
	for (const v of ["", " ", "1.2.*", "(.*)", "1.2.0\n## x"]) assert.throws(() => releaseNotes(v, EN, PT), /version/i, JSON.stringify(v));
});
