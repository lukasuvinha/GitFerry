// Aviso de versões diferentes (painel de status): em vez de um parágrafo com todos os aparelhos numa frase,
// um cartão com um aparelho por linha, versão em destaque e "mais antiga"/"mais nova" em relação a este.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compareVersions, versionRows } from "../src/devices.ts";

const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

// ---- comparar versões (semver: x.y.z e pré-versões como -beta.N) ----
test("versions: numbers compare as numbers, not as text (beta.10 is newer than beta.9)", () => {
	assert.equal(compareVersions("0.1.1-beta.10", "0.1.1-beta.9"), 1);
	assert.equal(compareVersions("0.1.1-beta.9", "0.1.1-beta.10"), -1);
	assert.equal(compareVersions("0.10.0", "0.9.9"), 1);
	assert.equal(compareVersions("1.0.0", "1.0.0"), 0);
});
test("versions: a release is newer than its betas; a later release is newer than any beta of the earlier one", () => {
	assert.equal(compareVersions("0.1.1", "0.1.1-beta.7"), 1);
	assert.equal(compareVersions("0.1.1-beta.7", "0.1.1"), -1);
	assert.equal(compareVersions("0.1.2-beta.1", "0.1.1"), 1);
	assert.equal(compareVersions("0.1.0", "0.1.1-beta.1"), -1);
});
test("versions: pre-release words compare in order (alpha < beta < rc), numbers before words", () => {
	assert.equal(compareVersions("1.0.0-alpha.1", "1.0.0-beta.1"), -1);
	assert.equal(compareVersions("1.0.0-rc.1", "1.0.0-beta.9"), 1);
	assert.equal(compareVersions("1.0.0-beta", "1.0.0-beta.1"), -1, "fewer parts = older");
	assert.equal(compareVersions("1.0.0-1", "1.0.0-alpha"), -1);
});
test("versions bad input: anything that is not a version can't be compared (null), it never throws", () => {
	for (const [a, b] of [
		["", "0.1.1"],
		["0.1", "0.1.1"],
		["v0.1.1", "0.1.1"],
		["0.1.1-", "0.1.1"],
		["0.1.1-beta..1", "0.1.1"],
		["01.1.1", "0.1.1"],
		["0.1.1 beta", "0.1.1"],
		["<b>0.1.1</b>", "0.1.1"],
		["9".repeat(400) + ".0.0", "0.1.1"],
		["0.1.1-" + "a.".repeat(300) + "a", "0.1.1"],
	]) {
		assert.equal(compareVersions(a, b), null, a.slice(0, 30));
		assert.equal(compareVersions(b, a), null, a.slice(0, 30));
	}
});
test("versions: build metadata (+...) does not change the order", () => {
	assert.equal(compareVersions("0.1.1+abc", "0.1.1"), 0);
});

// ---- linhas do aviso ----
test("warning rows: this device first, then the others oldest first, each with its state", () => {
	const rows = versionRows(
		[
			["Phone", "0.1.1-beta.9"],
			["Laptop", "0.1.1-beta.4"],
			["Desk", "0.1.1-beta.6"],
		],
		"Linux Mint",
		"0.1.1-beta.7",
	);
	assert.deepEqual(
		rows.map((r) => [r.name, r.version, r.state]),
		[
			["Linux Mint", "0.1.1-beta.7", "this"],
			["Laptop", "0.1.1-beta.4", "older"],
			["Desk", "0.1.1-beta.6", "older"],
			["Phone", "0.1.1-beta.9", "newer"],
		],
	);
});
test("warning rows: same version breaks ties by name; a version that can't be compared goes last as 'other'", () => {
	const rows = versionRows(
		[
			["Zeta", "0.1.1-beta.4"],
			["Alpha", "0.1.1-beta.4"],
			["Old fork", "custom-build"],
		],
		"Me",
		"0.1.1-beta.7",
	);
	assert.deepEqual(
		rows.map((r) => [r.name, r.state]),
		[
			["Me", "this"],
			["Alpha", "older"],
			["Zeta", "older"],
			["Old fork", "other"],
		],
	);
});
test("warning rows abuse: this device's own version can't be compared either → others are 'other', nothing is called older or newer", () => {
	const rows = versionRows([["Phone", "0.1.1-beta.9"]], "Me", "dev-build");
	assert.deepEqual(
		rows.map((r) => r.state),
		["this", "other"],
	);
});
test("warning rows: no other device with a different version → no rows (no warning)", () => {
	assert.deepEqual(versionRows([], "Me", "0.1.1-beta.7"), []);
});

// ---- a tela ----
test("warning card: a list (one device per row), version number and state label; names only as text", () => {
	const health = src("src/health.ts");
	assert.match(health, /versionRows\(sum\.mismatch/);
	assert.match(health, /vsg-h-versions/);
	assert.match(health, /createEl\("ul"/);
	assert.match(health, /vsg-h-version-num/);
	assert.doesNotMatch(health, /h\.versionMismatch"/, "the old one-paragraph warning is gone");
	assert.doesNotMatch(health, /innerHTML|outerHTML|insertAdjacentHTML/);
});
test("warning card: labels exist in every language", () => {
	for (const lang of ["en", "pt", "es", "de", "fr", "ja", "ko", "zh"]) {
		const l = src(`src/locales/${lang}.ts`);
		for (const k of ["h.versionsTitle", "h.versionsHint", "h.versionOlder", "h.versionNewer", "dev.thisDevice"]) assert.match(l, new RegExp(`"${k.replace(".", "\\.")}"`), `${lang}: ${k}`);
		assert.doesNotMatch(l, /"h\.versionMismatch"/, `${lang}: old key removed`);
	}
});
test("warning card CSS: left-aligned card, rows aligned, version does not shrink", () => {
	const css = src("styles.css");
	assert.match(css, /\.vsg-h-versions \{[^}]*text-align: left/);
	assert.match(css, /\.vsg-h-version-row \{[^}]*display: flex/);
	assert.match(css, /\.vsg-h-version-num \{[^}]*flex: none/);
});
