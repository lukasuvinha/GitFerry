// Arrastar para fechar a folha do celular (pedido do Lukas na beta.12, 2026-12-25): pelo cabeçalho, ou de
// qualquer ponto quando o conteúdo está no topo; soltar antes do limite volta a folha inteira.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DRAG_SLOP, dragDecision, dragOffset, shouldClose } from "../src/sheet-gesture.ts";

// ---------- caminho feliz ----------

test("sheet: pulling down on the header starts dragging the sheet, wherever the content is scrolled", () => {
	assert.equal(dragDecision({ onHeader: true, scrollTop: 300 }, 20, 2), "drag");
	assert.equal(dragDecision({ onHeader: true, scrollTop: 0 }, 20, 2), "drag");
});

test("sheet: pulling down on the content drags the sheet only when the content is at the top", () => {
	assert.equal(dragDecision({ onHeader: false, scrollTop: 0 }, 20, 2), "drag");
	assert.equal(dragDecision({ onHeader: false, scrollTop: 120 }, 20, 2), "scroll");
});

test("sheet: pulling up always scrolls (the sheet never moves up)", () => {
	assert.equal(dragDecision({ onHeader: false, scrollTop: 0 }, -20, 0), "scroll");
	assert.equal(dragDecision({ onHeader: true, scrollTop: 0 }, -20, 0), "scroll");
});

test("sheet: the sheet follows the finger down, never above its place", () => {
	assert.equal(dragOffset(150), 150);
	assert.equal(dragOffset(-40), 0);
});

test("sheet: released past a quarter of its height (or 200 px on a tall sheet) it closes", () => {
	assert.equal(shouldClose(200, 800, 0), true);
	assert.equal(shouldClose(150, 600, 0), true);
	assert.equal(shouldClose(220, 2000, 0), true);
});

test("sheet: released before the limit it goes back (the old behaviour asked for half the sheet)", () => {
	assert.equal(shouldClose(60, 800, 0), false);
	assert.equal(shouldClose(149, 600, 0.1), false);
});

test("sheet: a quick flick down closes even when short", () => {
	assert.equal(shouldClose(40, 800, 0.8), true);
	assert.equal(shouldClose(40, 800, 0.3), false);
});

// ---------- entradas ruins ----------

test("sheet bad input: a movement inside the slop is not decided yet (a tap stays a tap)", () => {
	assert.equal(dragDecision({ onHeader: true, scrollTop: 0 }, DRAG_SLOP - 1, 0), "undecided");
	assert.equal(dragDecision({ onHeader: false, scrollTop: 0 }, 0, 0), "undecided");
});

test("sheet bad input: a sideways movement is not a drag (horizontal lists and text selection keep working)", () => {
	assert.equal(dragDecision({ onHeader: true, scrollTop: 0 }, 12, 30), "scroll");
});

test("sheet bad input: NaN, negative or zero height never closes by accident", () => {
	assert.equal(shouldClose(Number.NaN, 800, 0), false);
	assert.equal(shouldClose(300, Number.NaN, Number.NaN), true);
	assert.equal(shouldClose(10, 0, 0), false);
	assert.equal(shouldClose(-50, 800, 5), false);
	assert.equal(dragOffset(Number.NaN), 0);
	assert.equal(dragDecision({ onHeader: false, scrollTop: Number.NaN }, 20, 0), "scroll");
});

// ---------- ataque / regra ----------

test("sheet rule: a fast flick upwards never closes", () => {
	assert.equal(shouldClose(0, 800, -3), false);
	assert.equal(shouldClose(10, 800, -3), false);
});

test("sheet rule: a tiny shake with high speed does not close (needs some distance)", () => {
	assert.equal(shouldClose(5, 800, 4), false);
});
