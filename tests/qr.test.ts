// QR code do link de configuração (Adicionar outro dispositivo). Pedido do Lukas na beta.12 (2026-12-25):
// no celular não aparecia QR nenhum (o original escondia de propósito); agora há um botão "Mostrar QR code"
// no celular e no PC. O desenho é feito aqui, localmente, sem serviço externo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { qrPath } from "../src/qr.ts";

const LINK = "obsidian://gitferry-setup?d=eyJwcm92aWRlciI6ImdpdGh1YiIsIm93bmVyIjoibWUiLCJyZXBvIjoidmF1bHQifQ";

// ---------- caminho feliz ----------

test("qr: a setup link becomes one SVG path with a quiet zone", () => {
	const q = qrPath(LINK);
	assert.ok(q);
	// Versão 1 tem 21 módulos; com 4 de margem de cada lado o quadro tem pelo menos 29.
	assert.ok(q.size >= 29, String(q.size));
	assert.ok(q.d.startsWith("M"));
	assert.ok(q.d.length > 100);
});

test("qr: the same link always draws the same code (nothing random, nothing sent anywhere)", () => {
	assert.deepEqual(qrPath(LINK), qrPath(LINK));
});

test("qr: a longer link gives a bigger code", () => {
	const short = qrPath(LINK)!;
	const long = qrPath(LINK + "x".repeat(400))!;
	assert.ok(long.size > short.size);
});

// ---------- entradas ruins ----------

test("qr bad input: an empty link draws nothing", () => {
	assert.equal(qrPath(""), null);
});

test("qr bad input: a link too long for a QR code returns null (the modal says to copy the link)", () => {
	assert.equal(qrPath("a".repeat(3000)), null);
	assert.equal(qrPath("a".repeat(100_000)), null);
});

test("qr bad input: accents and emoji go in as UTF-8 (two different letters never draw the same code)", () => {
	// Sem UTF-8, "ā" (U+0101) e "\u0001" virariam o mesmo byte 0x01 e o mesmo desenho.
	assert.notDeepEqual(qrPath(`${LINK}ā`), qrPath(`${LINK}\u0001`));
	assert.ok(qrPath(`${LINK}&n=Ação-日本-🙂`));
});

// ---------- ataque ----------

test("qr attack: markup inside the link never reaches the SVG path (only M, h, v, z and numbers)", () => {
	const q = qrPath(`${LINK}"><script>alert(1)</script><svg onload=alert(1)>`);
	assert.ok(q);
	assert.match(q.d, /^[Mhvz0-9,\-]+$/);
});

test("qr attack: a non-string value is refused instead of crashing the modal", () => {
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	assert.equal(qrPath(undefined as any), null);
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	assert.equal(qrPath({ toString: () => LINK } as any), null);
});
