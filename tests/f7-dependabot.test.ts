// Dependabot (pedido do Lukas): o arquivo .github/dependabot.yml é lido pelo GitHub, não pelo plugin, então
// estes testes guardam as escolhas que importam para a segurança e para não afogar o repositório em PRs.
// Lido como texto (sem biblioteca de YAML, para não somar dependência só para isso).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const FILE = new URL("../.github/dependabot.yml", import.meta.url);
const yml = () => readFileSync(FILE, "utf8");
/** O bloco de um ecossistema: do "- package-ecosystem: X" até o próximo ecossistema ou o fim. */
const block = (eco: string) => {
	const s = yml();
	const i = s.indexOf(`- package-ecosystem: "${eco}"`);
	assert.ok(i >= 0, `${eco} missing`);
	const j = s.indexOf("- package-ecosystem:", i + 1);
	return s.slice(i, j < 0 ? undefined : j);
};

test("dependabot: the config exists, version 2, with exactly npm and github-actions", () => {
	assert.ok(existsSync(FILE));
	assert.match(yml(), /^version: 2$/m);
	const ecos = [...yml().matchAll(/- package-ecosystem: "([^"]+)"/g)].map((m) => m[1]);
	assert.deepEqual(ecos, ["npm", "github-actions"]);
});

test("dependabot: weekly checks, never daily (few PRs to review)", () => {
	for (const eco of ["npm", "github-actions"]) {
		assert.match(block(eco), /interval: "weekly"/, eco);
		assert.doesNotMatch(block(eco), /interval: "daily"/, eco);
	}
});

test("dependabot: a low cap of open PRs per ecosystem", () => {
	for (const eco of ["npm", "github-actions"]) {
		const n = Number(/open-pull-requests-limit: (\d+)/.exec(block(eco))?.[1]);
		assert.ok(n >= 1 && n <= 3, `${eco}: ${n}`);
	}
});

test("dependabot: npm updates are grouped, development apart from production", () => {
	const b = block("npm");
	assert.match(b, /dependency-type: "development"/);
	assert.match(b, /dependency-type: "production"/);
	assert.match(b, /update-types:\s*\n\s*- "minor"\s*\n\s*- "patch"/, "minor and patch together; majors come one by one");
});

test("dependabot: github-actions updates are grouped in one PR", () => {
	assert.match(block("github-actions"), /groups:\s*\n\s*actions:\s*\n\s*patterns:\s*\n\s*- "\*"/);
});

test("dependabot attack: a brand-new release waits a few days before a version PR (cooldown)", () => {
	for (const eco of ["npm", "github-actions"]) {
		const n = Number(/default-days: (\d+)/.exec(block(eco))?.[1]);
		assert.ok(n >= 3 && n <= 14, `${eco}: ${n}`);
	}
});

test("dependabot: the e2e stack (wdio) never gets a major bump by itself", () => {
	const b = block("npm");
	for (const name of ["@wdio/*", "wdio-obsidian-*", "obsidian-launcher"]) {
		assert.ok(b.includes(`dependency-name: "${name}"`), name);
	}
	assert.match(b, /version-update:semver-major/);
});

test("workflows: every action stays pinned to a full commit SHA (Dependabot updates the SHA and the comment)", () => {
	for (const f of ["ci.yml", "release.yml"]) {
		const s = readFileSync(new URL(`../.github/workflows/${f}`, import.meta.url), "utf8");
		for (const m of s.matchAll(/uses: (\S+)/g)) assert.match(m[1], /@[0-9a-f]{40}$/, `${f}: ${m[1]}`);
	}
});
