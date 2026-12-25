// A janela da Central numa janela estreita de computador (360 px, interface de PC): cabe na largura.
import { browser } from "@wdio/globals";
import { describe, it, before } from "mocha";
import assert from "node:assert/strict";
import { centralView, openCentral } from "../support/central.ts";

describe("Central no PC estreito (360 px)", function () {
	before(async function () {
		await browser.reloadObsidian({ vault: "e2e/vault" });
	});

	it("a janela da Central abre visível e nada passa da largura", async function () {
		await openCentral();
		const v = await centralView();
		console.log(`[e2e] central no PC estreito: ${JSON.stringify(v)}`);
		assert.equal(v.width, 360);
		assert.equal(v.healthModal, true, JSON.stringify(v));
		assert.equal(v.visible, true, JSON.stringify(v));
		assert.deepEqual(v.overflow, []);
		await browser.keys("Escape");
	});
});
