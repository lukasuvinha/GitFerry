// Onde a Central abre, no celular emulado (412 px, interface de celular, toque). Pedido do Lukas
// (2026-12-25): no Android, "Abrir" mexia na aba escondida na gaveta lateral e nada mudava na tela.
// Padrão agora: janela por cima das notas. Com o painel lateral escolhido, "Abrir" abre a gaveta e foca a aba.
import { browser } from "@wdio/globals";
import { describe, it, before, after } from "mocha";
import assert from "node:assert/strict";
import * as path from "node:path";
import { buttonCorners, centralView, collapseSides, fakeStatusBar, mainRow, openCentral, setPlace, sheet, sheetPoints, smallTargets, stacked, touchDrag } from "../support/central.ts";
import { connectFakeGitHub, remoteWrite } from "../support/gitferry.ts";

const RESULTS = process.env.E2E_RESULTS ?? path.resolve("e2e/results");

/** Toca em "Atualizar" da Central, para ela buscar os aparelhos de novo. */
async function tapRefresh(): Promise<void> {
	await browser.executeObsidian(() => document.querySelector<HTMLElement>(".vsg-health .vsg-h-refresh")!.click());
}

describe("Central no celular emulado: janela por padrão; painel lateral revelado", function () {
	before(async function () {
		await browser.reloadObsidian({ vault: "e2e/vault" });
		await browser.executeObsidian(() => localStorage.setItem("language", "pt-BR"));
	});
	after(async function () {
		await setPlace("modal");
		await browser.executeObsidian(() => localStorage.removeItem("language"));
	});

	it("ao abrir o Obsidian no celular, a Central não aparece sozinha e não há aba dela na gaveta", async function () {
		const v = await centralView();
		assert.equal(v.width, 412);
		assert.equal(v.healthModal, false, JSON.stringify(v));
		assert.equal(v.leaves, 0, JSON.stringify(v));
	});

	it("Abrir mostra a janela na tela, sem nada passar da largura; o X fecha e volta para as notas", async function () {
		await collapseSides();
		await openCentral();
		const v = await centralView();
		await browser.saveScreenshot(path.join(RESULTS, "central-janela-celular.png"));
		console.log(`[e2e] central no celular (janela): ${JSON.stringify(v)}`);
		assert.equal(v.healthModal, true, JSON.stringify(v));
		assert.equal(v.visible, true, JSON.stringify(v));
		assert.deepEqual(v.overflow, []);
		// Toca onde o X aparece (canto de cima, à direita da janela), como o dedo faria.
		const x = await browser.executeObsidian(() => {
			const m = document.querySelector<HTMLElement>(".modal.vsg-health-modal")!.getBoundingClientRect();
			const cands = [...document.querySelectorAll<HTMLElement>(".modal-container .modal-close-button, .modal-container [aria-label='Close'], .modal-container .modal-header-button")];
			const el = cands.find((c) => c.getBoundingClientRect().width > 0) ?? null;
			const r = el?.getBoundingClientRect();
			return r ? { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), cls: el!.className } : { x: Math.round(m.right - 34), y: Math.round(m.top + 34), cls: "(posição do X na captura)" };
		});
		console.log(`[e2e] central no celular: X em ${JSON.stringify(x)}`);
		await browser.action("pointer", { parameters: { pointerType: "touch" } }).move({ x: x.x, y: x.y, origin: "viewport" }).down().pause(60).up().perform();
		await browser.waitUntil(async () => !(await centralView()).healthModal, { timeout: 5000, timeoutMsg: "o X não fechou a janela" });
	});

	it("com a barra de status do Android, o título e o X ficam abaixo dela e a janela vai até o fim da tela, sem faixa vazia", async function () {
		await fakeStatusBar(32);
		try {
			await openCentral();
			const g = await sheet();
			assert.ok(g, "a janela não abriu");
			await browser.saveScreenshot(path.join(RESULTS, "central-janela-barra-celular.png"));
			console.log(`[e2e] janela no celular com barra de status: ${JSON.stringify(g)}`);
			assert.ok(g.modalTop >= 32, `a janela começa embaixo da barra de status: ${JSON.stringify(g)}`);
			assert.ok(g.titleTop >= 32 && g.closeTop >= 32, `título ou X embaixo da barra de status: ${JSON.stringify(g)}`);
			assert.ok(g.modalBottom >= g.inner - 1, `sobra espaço embaixo da janela: ${JSON.stringify(g)}`);
			assert.ok(g.cardTop - g.headerBottom <= 16, `faixa vazia entre o título e o conteúdo: ${JSON.stringify(g)}`);
			await browser.keys("Escape");
			await browser.waitUntil(async () => !(await centralView()).healthModal, { timeout: 5000 });
		} finally {
			await fakeStatusBar(null);
		}
	});

	it("na janela do celular os botões continuam empilhados: Sincronizar agora na linha toda, Pausar e Revisar embaixo", async function () {
		await connectFakeGitHub();
		await openCentral();
		const m = await mainRow();
		assert.ok(m);
		await browser.saveScreenshot(path.join(RESULTS, "central-botoes-celular.png"));
		assert.equal(stacked(m), null, JSON.stringify(m));
		// D2: no celular o botão do próprio Obsidian já é bem arredondado; o da Central tem de ser igual a ele.
		const corners = await buttonCorners();
		assert.deepEqual(corners.wrong, [], `canto do Obsidian: ${corners.native}`);
		// D5: tudo o que se toca tem 48px, com um segundo aparelho na lista (o ⋮ só existe nos outros aparelhos).
		await remoteWrite("Do tablet.md", "oi\n", "Tablet antigo", "0.1.1-beta.4");
		await browser.executeObsidian(() => {
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			const gh = (globalThis as any).__gh;
			const orig = gh.listCommits.bind(gh);
			gh.listCommits = async (...a: unknown[]) => (await orig(...a)).map((c: { date: string }) => ({ ...c, date: new Date().toISOString() }));
		});
		await tapRefresh();
		await browser.waitUntil(() => browser.executeObsidian(() => !!document.querySelector(".vsg-health .vsg-h-more")), { timeout: 10_000, timeoutMsg: "o ⋮ do outro aparelho não apareceu" });
		assert.deepEqual(await smallTargets(".vsg-health", 48), []);
		await (await browser.$(".vsg-health .vsg-h-device")).scrollIntoView({ block: "center" });
		await browser.saveScreenshot(path.join(RESULTS, "central-dispositivos-celular.png"));
		await browser.keys("Escape");
		await browser.waitUntil(async () => !(await centralView()).healthModal, { timeout: 5000 });
	});

	it("Central longa (conectada): a folha para logo abaixo da barra de status, com o título e o X visíveis, e rola por dentro", async function () {
		await fakeStatusBar(32);
		try {
			await openCentral();
			const g = await sheet();
			assert.ok(g);
			await browser.saveScreenshot(path.join(RESULTS, "central-janela-longa-celular.png"));
			console.log(`[e2e] janela longa no celular com barra de status: ${JSON.stringify(g)}`);
			assert.ok(g.modalTop >= 32 && g.modalTop <= 34, `a folha devia parar logo abaixo da barra de status: ${JSON.stringify(g)}`);
			assert.ok(g.titleTop >= 32 && g.closeTop >= 32, JSON.stringify(g));
			assert.ok(g.modalBottom >= g.inner - 1, JSON.stringify(g));
			const scrolls = await browser.executeObsidian(() => {
				const c = document.querySelector<HTMLElement>(".modal.vsg-health-modal .modal-content");
				return !!c && c.scrollHeight > c.clientHeight + 10;
			});
			assert.equal(scrolls, true, "o conteúdo longo não rola dentro da folha");
			await browser.keys("Escape");
			await browser.waitUntil(async () => !(await centralView()).healthModal, { timeout: 5000 });
		} finally {
			await fakeStatusBar(null);
		}
	});

	it("arrastar o cabeçalho para baixo fecha a folha", async function () {
		await openCentral();
		const pts = await sheetPoints();
		assert.ok(pts);
		await touchDrag(pts.title.x, pts.title.y, 320);
		await browser.waitUntil(async () => !(await centralView()).healthModal, { timeout: 4000, timeoutMsg: "arrastar o cabeçalho não fechou a folha" });
	});

	it("com o conteúdo no topo, puxar para baixo de qualquer ponto fecha a folha", async function () {
		await openCentral();
		const pts = await sheetPoints();
		assert.ok(pts);
		assert.equal(pts.scrollTop, 0);
		await touchDrag(pts.content.x, pts.content.y, 320);
		await browser.waitUntil(async () => !(await centralView()).healthModal, { timeout: 4000, timeoutMsg: "puxar o conteúdo no topo não fechou a folha" });
	});

	it("soltar antes do limite volta a folha inteira", async function () {
		await openCentral();
		const pts = await sheetPoints();
		assert.ok(pts);
		const before = await sheet();
		await touchDrag(pts.title.x, pts.title.y, 50, 10, 60);
		await browser.pause(300);
		const after = await sheet();
		assert.ok(after, "a folha fechou com um puxão curto e lento");
		assert.equal(after.modalTop, before!.modalTop, `a folha não voltou ao lugar: ${JSON.stringify({ before, after })}`);
	});

	it("com o conteúdo rolado, puxar para baixo só rola o conteúdo (a folha fica)", async function () {
		const pts0 = await sheetPoints();
		assert.ok(pts0?.scrollable, "conteúdo curto demais para o teste");
		await browser.executeObsidian(() => {
			document.querySelector<HTMLElement>(".modal.vsg-health-modal .modal-content")!.scrollTop = 400;
		});
		await browser.pause(200);
		const pts = await sheetPoints();
		assert.ok(pts && pts.scrollTop > 100, JSON.stringify(pts));
		await touchDrag(pts.content.x, pts.content.y, 200);
		const after = await sheetPoints();
		assert.ok(after, "a folha fechou em vez de rolar");
		assert.ok(after.scrollTop < pts.scrollTop, `o conteúdo não rolou: ${pts.scrollTop} -> ${after.scrollTop}`);
		await browser.keys("Escape");
		await browser.waitUntil(async () => !(await centralView()).healthModal, { timeout: 5000 });
	});

	it("painel lateral à esquerda: com a gaveta fechada, Abrir abre a gaveta, foca a aba e a Central fica à vista", async function () {
		await setPlace("left");
		await collapseSides();
		let v = await centralView();
		assert.equal(v.side, "left", JSON.stringify(v));
		assert.equal(v.sideOpen, false, "a gaveta não fechou para o teste");
		await openCentral();
		v = await centralView();
		await browser.saveScreenshot(path.join(RESULTS, "central-painel-celular.png"));
		console.log(`[e2e] central no celular (painel lateral): ${JSON.stringify(v)}`);
		assert.equal(v.healthModal, false);
		assert.equal(v.sideOpen, true, JSON.stringify(v));
		assert.equal(v.active, true, JSON.stringify(v));
		assert.equal(v.visible, true, JSON.stringify(v));
	});
});
