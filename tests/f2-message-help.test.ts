// Central, etapa 9 (025 §5): mensagens explicadas. Cada erro ganha "o que significa" e "o que fazer".
// O teste de i18n (tests/i18n.test.ts) já garante as mesmas chaves e placeholders nos 8 idiomas.
import { test } from "node:test";
import assert from "node:assert/strict";
import { HELP_KINDS, errorCodeOf, helpFor, helpKind } from "../src/message-help.ts";
import { RemoteError, SyncError } from "../src/errors.ts";
import { en } from "../src/locales/en.ts";
import { pt } from "../src/locales/pt.ts";

const ERR_CODES = Object.keys(en).filter((k) => k.startsWith("err.")).map((k) => k.slice(4));

// ---------- caminho feliz ----------

test("message help: known codes point at the right explanation", () => {
	assert.equal(helpKind("badToken"), "badToken");
	assert.equal(helpKind("noToken"), "notConnected");
	assert.equal(helpKind("rateLimitMin"), "rateLimit");
	assert.equal(helpKind("noResponse"), "noResponse");
	assert.equal(helpKind("network"), "offline");
	assert.equal(helpKind("encMismatch"), "otherKey");
	assert.equal(helpKind("lfsUnsupported"), "lfs");
});

test("message help: every kind has 'what it means' and 'what to do', in English and Portuguese", () => {
	for (const kind of HELP_KINDS) {
		const h = helpFor(kind);
		for (const key of [h.means, h.todo]) {
			assert.ok(key in en, `${key} missing in en`);
			assert.ok(key in pt, `${key} missing in pt`);
			assert.ok((en as Record<string, string>)[key].length > 10, key);
		}
	}
});

test("message help: every error code of the catalog has an explanation (none falls through by accident)", () => {
	// Os que não são falhas (cancelamentos pedidos pela pessoa, rótulo de host) ficam no genérico de propósito.
	const generic = new Set(["someHost", "cancelled", "unloaded", "guardCancelled", "resetCancelled", "restoreCancelled"]);
	for (const code of ERR_CODES) {
		if (generic.has(code)) assert.equal(helpKind(code), "generic", code);
		else assert.notEqual(helpKind(code), "generic", `err.${code} has no explanation`);
	}
});

test("message help: the code is read from coded errors and from HTTP statuses", () => {
	assert.equal(errorCodeOf(new SyncError("encLocked")), "encLocked");
	assert.equal(errorCodeOf(new RemoteError("x", 401, { host: "GitHub", code: "badToken" })), "badToken");
	assert.equal(errorCodeOf(new RemoteError("x", 429, { host: "GitHub" })), "rateLimit");
});

// ---------- entradas ruins ----------

test("message help (bad input): unknown, empty or odd codes fall back to the generic explanation", () => {
	for (const c of ["", "doesNotExist", "__proto__", "toString", "constructor", null, undefined]) assert.equal(helpKind(c), "generic", String(c));
	assert.equal(errorCodeOf(new Error("plain")), null);
	assert.equal(errorCodeOf("a string"), null);
	assert.equal(errorCodeOf(null), null);
});

// ---------- ataque ----------

test("message help (attack): the explanation never echoes text from the error (only fixed catalog keys)", () => {
	const h = helpFor(helpKind("badToken"));
	assert.match(h.means, /^help\.[a-zA-Z]+\.means$/);
	assert.match(h.todo, /^help\.[a-zA-Z]+\.todo$/);
	for (const kind of HELP_KINDS) assert.ok(!/\{/.test((en as Record<string, string>)[helpFor(kind).means]), `${kind}: no placeholders that could carry error text`);
});
