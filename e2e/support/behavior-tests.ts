// Os mesmos testes de D6, D8 e D9 no computador e no celular emulado (central-behavior*.e2e.ts).
import { browser } from "@wdio/globals";
import { after, before, it } from "mocha";
import assert from "node:assert/strict";
import * as path from "node:path";
import { commitsFromNow, cutTexts, holdGitHub, moved, overlaps, reduceMotion, releaseGitHub, tops } from "./behavior.ts";
import { closeCentral, openCentral } from "./central.ts";
import { connectFakeGitHub, remoteWrite, syncNow } from "./gitferry.ts";

const RESULTS = process.env.E2E_RESULTS ?? path.resolve("e2e/results");
// O maior nome que a lista guarda (LIMITS.name = 64), sem espaço para quebrar, e um com espaços.
const LONG = ["W".repeat(64), "Notebook do trabalho da sala de reuniões"];

export function behaviorTests(where: string): void {
	const shot = (name: string) => browser.saveScreenshot(path.join(RESULTS, `${name}-${where}.png`));
	const showDevices = async () => (await browser.$(".vsg-health .vsg-h-devices")).scrollIntoView({ block: "center" });

	before(async function () {
		await browser.reloadObsidian({ vault: "e2e/vault" });
		await connectFakeGitHub();
		await commitsFromNow();
		await syncNow();
		await remoteWrite("a.md", "oi\n", LONG[0]);
		await remoteWrite("b.md", "oi\n", LONG[1], "0.1.1-beta.4");
		await remoteWrite("c.md", "oi\n", "Tablet");
		await syncNow();
	});
	after(async function () {
		await reduceMotion(false);
	});

	it("D6: na primeira vez, um esqueleto ocupa a lista até o GitHub responder", async function () {
		await holdGitHub();
		await openCentral();
		const a = await tops();
		assert.deepEqual(await overlaps(), [], "carregando");
		await showDevices();
		await shot("d6-esqueleto-primeira");
		await releaseGitHub();
		const b = await tops();
		assert.deepEqual(await overlaps(), [], "depois da resposta");
		assert.equal(a.loading, true, "sem esqueleto ao carregar");
		assert.equal(b.loading, false);
		assert.equal(b.devices, 4);
		await closeCentral();
	});

	it("D6: nas vezes seguintes nada sai do lugar quando a lista chega", async function () {
		await holdGitHub();
		await openCentral();
		const a = await tops();
		assert.deepEqual(await overlaps(), [], "carregando");
		await showDevices();
		await shot("d6-esqueleto");
		await releaseGitHub();
		await shot("d6-lista");
		const b = await tops();
		assert.deepEqual(await overlaps(), [], "depois da resposta");
		assert.equal(a.loading, true);
		assert.equal(b.devices, 4);
		assert.deepEqual(moved(a, b), []);
		await closeCentral();
	});

	it("D6 (ruim): se o GitHub não responde, a Central diz isso no lugar da lista e os botões não se mexem", async function () {
		await holdGitHub();
		await openCentral();
		const a = await tops();
		assert.deepEqual(await overlaps(), [], "carregando");
		await releaseGitHub(true);
		const b = await tops();
		assert.deepEqual(await overlaps(), [], "depois da resposta");
		await showDevices();
		await shot("d6-erro");
		assert.equal(a.loading, true);
		assert.equal(b.loading, false);
		assert.equal(b.devices, 0);
		assert.match(await browser.executeObsidian(() => document.querySelector(".vsg-h-devices")?.textContent ?? ""), /couldn't be loaded/);
		// O aviso de erro do bloco do GitHub é uma linha a mais: só o que vem antes dela é comparado.
		const until = (t: typeof a) => ({ ...t, items: t.items.slice(0, t.items.findIndex(([n]) => n === "GitHub") + 1) });
		assert.ok(until(a).items.length > 3);
		assert.deepEqual(moved(until(a), until(b)), []);
		await closeCentral();
	});

	it("D8: nomes de até 64 caracteres aparecem inteiros na lista e no aviso de versões, com o ⋮ no lugar", async function () {
		await openCentral();
		await browser.waitUntil(async () => (await tops()).devices === 4, { timeout: 10_000 });
		await showDevices();
		await shot("d8-nomes");
		assert.deepEqual(await cutTexts(), []);
		assert.deepEqual(await overlaps(), []);
		const shown = await browser.executeObsidian(() => ({
			names: [...document.querySelectorAll(".vsg-health .vsg-h-device-name")].map((e) => e.textContent),
			more: [...document.querySelectorAll<HTMLElement>(".vsg-h-device")].flatMap((row) => {
				const b = row.querySelector<HTMLElement>(".vsg-h-more")?.getBoundingClientRect();
				const r = row.getBoundingClientRect();
				return b && (Math.abs(b.right - r.right) > 2 || Math.abs(b.top + b.height / 2 - r.top - r.height / 2) > 3) ? [row.textContent] : [];
			}),
		}));
		for (const n of LONG) assert.equal(shown.names.filter((x) => x === n).length, 2, `${n}: na lista e no aviso`);
		assert.deepEqual(shown.more, [], "⋮ fora do lugar");
		await closeCentral();
	});

	it("D9: com o movimento reduzido ligado no sistema o ícone de sync não gira; desligado, gira", async function () {
		const spin = () =>
			browser.executeObsidian(() => {
				const probe = document.body.createDiv();
				const out = ["vsg-syncing", "vsg-spinning", "vsg-h-busy"].map((cls) => {
					const el = probe.createDiv({ cls });
					const svg = (cls === "vsg-h-busy" ? el.createSpan({ cls: "vsg-h-big" }) : el).createSvg("svg");
					return getComputedStyle(svg).animationName;
				});
				probe.remove();
				return out;
			});
		await reduceMotion(false);
		assert.deepEqual(await spin(), ["vsg-spin", "vsg-spin", "vsg-spin"]);
		await reduceMotion(true);
		assert.deepEqual(await spin(), ["none", "none", "none"]);
		await reduceMotion(false);
	});
}
