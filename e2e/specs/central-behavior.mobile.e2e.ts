// Comportamento da Central no celular emulado: nada pula (D6), nomes inteiros (D8), movimento reduzido (D9).
import { browser } from "@wdio/globals";
import { describe, it } from "mocha";
import assert from "node:assert/strict";
import { behaviorTests } from "../support/behavior-tests.ts";
import { reduceMotion } from "../support/behavior.ts";
import { centralView, openCentral, sheetPoints, touchDrag } from "../support/central.ts";

/** Arrasta o título e devolve cada valor de "transition" que a folha recebeu, do toque ao fim. */
async function dragTransitions(dy: number): Promise<string[]> {
	await openCentral();
	const pts = await sheetPoints();
	assert.ok(pts);
	await browser.executeObsidian(() => {
		const m = document.querySelector<HTMLElement>(".modal.vsg-health-modal")!;
		const seen: string[] = ((globalThis as unknown as Record<string, unknown>).__seen = []);
		new MutationObserver(() => seen.push(m.style.transition)).observe(m, { attributes: true, attributeFilter: ["style"] });
	});
	await touchDrag(pts.title.x, pts.title.y, dy, 10, 60);
	return browser.executeObsidian(() => [...new Set((globalThis as unknown as Record<string, string[]>).__seen)]);
}

describe("Central: comportamento no celular emulado", function () {
	behaviorTests("celular");

	it("D9: a folha segue o dedo, mas com o movimento reduzido volta e fecha sem deslizar", async function () {
		const slides = (seen: string[]) => seen.some((x) => x.includes("180ms"));
		await reduceMotion(false);
		const normal = await dragTransitions(50);
		assert.equal(slides(normal), true, JSON.stringify(normal));
		await browser.keys("Escape");
		await browser.waitUntil(async () => !(await centralView()).healthModal, { timeout: 5000 });

		await reduceMotion(true);
		const back = await dragTransitions(50);
		assert.ok(back.length > 0, "a folha não seguiu o dedo");
		assert.equal(slides(back), false, JSON.stringify(back));
		assert.equal((await centralView()).healthModal, true, "um puxão curto não fecha");
		await browser.keys("Escape");
		await browser.waitUntil(async () => !(await centralView()).healthModal, { timeout: 5000 });
		const closing = await dragTransitions(320);
		assert.equal(slides(closing), false, JSON.stringify(closing));
		await browser.waitUntil(async () => !(await centralView()).healthModal, { timeout: 4000, timeoutMsg: "arrastar não fechou a folha" });
		await reduceMotion(false);
	});
});
