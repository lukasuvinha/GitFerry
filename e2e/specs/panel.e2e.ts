// Revisão visual do painel de status no Obsidian de verdade: botões alinhados em larguras de celular,
// intermediária e de PC (medido pelas posições reais na tela), o botão de atualizar só com ícone e o
// menu "⋯" dos aparelhos. Tira uma captura de cada largura (e2e/results/painel-*.png).
import { browser } from "@wdio/globals";
import { describe, it, before } from "mocha";
import assert from "node:assert/strict";
import * as path from "node:path";
import { buttonCorners } from "../support/central.ts";
import { connectFakeGitHub, remoteWrite, syncNow } from "../support/gitferry.ts";

const LONG_NAME = "Linux Mint - XCSSETCODEGHOST";
const LONGEST_NAME = "Notebook-do-trabalho-XCSSETCODEGHOST-999";
const OLD_DEVICE = "Tablet antigo";
const RESULTS = process.env.E2E_RESULTS ?? path.resolve("e2e/results");
const WIDTHS = [
	{ name: "celular", w: 412, h: 915 },
	{ name: "intermediaria", w: 720, h: 900 },
	// A janela de teste tem uns 1230 px úteis: 1100 px cabe inteiro (uma aba larga no PC).
	{ name: "pc", w: 1100, h: 900 },
];

/** Mede os grupos de botões: alturas iguais por linha, larguras iguais por grupo e nada saindo da caixa. */
async function layoutProblems(): Promise<string[]> {
	return browser.executeObsidian(() => {
		const out: string[] = [];
		const view = document.querySelector(".vsg-health") as HTMLElement | null;
		if (!view) return ["painel não encontrado"];
		const groups = [...view.querySelectorAll<HTMLElement>(".vsg-h-actions, .vsg-h-filters")];
		if (!groups.length) out.push("nenhum grupo de botões");
		for (const g of groups) {
			const box = g.getBoundingClientRect();
			const all = [...g.querySelectorAll<HTMLElement>(":scope > button")];
			// A ação principal ocupa a linha inteira de propósito; as outras têm a mesma largura.
			const bs = g.classList.contains("vsg-h-main") ? all.slice(1) : all;
			const r = bs.map((b) => b.getBoundingClientRect());
			for (const [i, x] of r.entries()) {
				if (x.right > box.right + 1 || x.left < box.left - 1) out.push(`${bs[i].textContent}: sai da caixa`);
			}
			const widths = new Set(r.map((x) => Math.round(x.width)));
			if (widths.size > 1) out.push(`${g.className}: larguras diferentes ${[...widths].join("/")}`);
			const byRow = new Map<number, number[]>();
			for (const x of r) byRow.set(Math.round(x.top), [...(byRow.get(Math.round(x.top)) ?? []), Math.round(x.height)]);
			for (const [top, hs] of byRow) if (new Set(hs).size > 1) out.push(`${g.className}: alturas diferentes na linha ${top}`);
			if (g.classList.contains("vsg-h-filters") && byRow.size !== 1) out.push("filtros do histórico em mais de uma linha");
		}
		// Lista de dispositivos: ⋮ fixo à direita e centralizado na linha, nome em no máximo 2 linhas.
		for (const rowEl of view.querySelectorAll<HTMLElement>(".vsg-h-device")) {
			const nameEl = rowEl.querySelector<HTMLElement>(".vsg-h-device-name");
			const metaEl = rowEl.querySelector<HTMLElement>(".vsg-h-device-meta");
			const name = nameEl?.textContent ?? (rowEl.textContent ?? "?").slice(0, 40);
			if (!nameEl || !metaEl) out.push(`${name}: sem linha 1/linha 2`);
			else {
				const lh = parseFloat(getComputedStyle(nameEl).lineHeight) || 24;
				if (nameEl.getBoundingClientRect().height > lh * 2 + 2) out.push(`${name}: nome com mais de 2 linhas`);
				if (metaEl.getBoundingClientRect().top < nameEl.getBoundingClientRect().bottom - 1) out.push(`${name}: linha 2 não está embaixo do nome`);
			}
			// D4: ícone desenhado no começo da linha, à esquerda do nome.
			const svg = rowEl.querySelector<SVGElement>(".vsg-h-device-icon svg");
			if (!svg || !nameEl) out.push(`${name}: sem ícone`);
			else {
				const i = svg.getBoundingClientRect();
				if (i.width < 12 || i.right > nameEl.getBoundingClientRect().left) out.push(`${name}: ícone fora do lugar`);
			}
			// O ⋮ é medido mesmo sem a estrutura nova, para o teste também acusar o defeito no painel antigo.
			const more = rowEl.querySelector<HTMLElement>(".vsg-h-more");
			if (!more) continue;
			const r = rowEl.getBoundingClientRect();
			const m = more.getBoundingClientRect();
			const info = rowEl.querySelector<HTMLElement>(".vsg-h-device-info")!.getBoundingClientRect();
			if (Math.abs(r.right - m.right) > 2) out.push(`${name}: ⋮ não está colado à direita (${Math.round(r.right - m.right)} px)`);
			if (Math.abs((m.top + m.bottom) / 2 - (r.top + r.bottom) / 2) > 3) out.push(`${name}: ⋮ não está centralizado na linha`);
			if (m.left < info.right - 1) out.push(`${name}: ⋮ por cima do texto`);
			if (m.top >= info.bottom) out.push(`${name}: ⋮ caiu para baixo do texto`);
		}
		return out;
	});
}

describe("Painel de status: revisão visual", function () {
	before(async function () {
		await browser.reloadObsidian({ vault: "e2e/vault" });
		await connectFakeGitHub();
		// O GitHub de mentira data os commits de janeiro de 2026; aqui eles ficam com a hora atual, para os
		// aparelhos aparecerem ativos (e não escondidos por inatividade).
		await browser.executeObsidian(() => {
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			const gh = (globalThis as any).__gh;
			const orig = gh.listCommits.bind(gh);
			gh.listCommits = async (...a: unknown[]) => (await orig(...a)).map((c: { date: string }) => ({ ...c, date: new Date().toISOString() }));
		});
		await syncNow();
		// Um segundo aparelho no repositório, para a lista de dispositivos ter uma linha com opções.
		await remoteWrite("Do celular.md", "oi\n");
		// Nomes longos como o da captura da beta.6 ("Linux Mint - XCSSETCODEGHOST") e um de 40 caracteres
		// (o máximo que o plugin guarda), para provar que o ⋮ não desce.
		await remoteWrite("Do PC.md", "oi\n", LONG_NAME);
		await remoteWrite("Do PC 2.md", "oi\n", LONGEST_NAME);
		// Um aparelho com versão mais antiga que esta, para o aviso de versões ter "mais antiga" e "mais nova".
		await remoteWrite("Do tablet.md", "oi\n", OLD_DEVICE, "0.1.1-beta.4");
		await syncNow();
		await browser.executeObsidian(async ({ app }) => {
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			const ws = app.workspace as any;
			ws.leftSplit?.collapse?.();
			ws.rightSplit?.collapse?.();
			await app.workspace.getLeaf("tab").setViewState({ type: "gitferry-health", active: true });
		});
		await browser.waitUntil(() => browser.executeObsidian(() => (document.querySelector(".vsg-health")?.textContent ?? "").includes("Phone")), { timeout: 15_000, timeoutMsg: "a lista de dispositivos não apareceu" });
	});

	for (const size of WIDTHS) {
		it(`botões alinhados na largura de ${size.name} (${size.w}px)`, async function () {
			// O chromedriver do Electron não muda o tamanho da janela ("unknown command"): a largura é a do
			// próprio painel, que é o que muda entre celular, barra lateral e PC.
			await browser.executeObsidian((_o, w: number) => {
				const v = document.querySelector(".vsg-health") as HTMLElement;
				v.style.width = `${w}px`;
				v.style.maxWidth = `${w}px`;
			}, size.w);
			await browser.pause(400);
			const problems = await layoutProblems();
			await browser.saveScreenshot(path.join(RESULTS, `painel-${size.name}.png`));
			assert.deepEqual(problems, []);
		});
	}

	it("D2: botões e filtros têm o mesmo canto de um botão do próprio Obsidian", async function () {
		const r = await buttonCorners();
		assert.deepEqual(r.wrong, [], `canto do Obsidian: ${r.native}`);
		assert.notEqual(r.native, "20px");
		// D5: no PC o botão de uma linha tem a altura do botão do Obsidian (o alvo de 48px é só do celular).
		const h = await browser.executeObsidian(() => {
			const probe = document.body.createEl("button", { text: "x" });
			const native = Math.round(probe.getBoundingClientRect().height);
			probe.remove();
			return { native, sync: Math.round(document.querySelector(".vsg-health .vsg-h-main > button")!.getBoundingClientRect().height) };
		});
		assert.equal(h.sync, h.native, JSON.stringify(h));
	});

	for (const size of [WIDTHS[0], WIDTHS[2]]) {
		it(`aviso de versões (${size.name}): cartão à esquerda, um aparelho por linha, versão em texto alinhada à direita`, async function () {
			const r = await browser.executeObsidian((_o, w: number) => {
				const v = document.querySelector(".vsg-health") as HTMLElement;
				v.style.width = `${w}px`;
				v.style.maxWidth = `${w}px`;
				const card = document.querySelector<HTMLElement>(".vsg-health .vsg-h-versions");
				if (!card) return null;
				const box = card.getBoundingClientRect();
				const rows = [...card.querySelectorAll<HTMLElement>(".vsg-h-version-row")].map((li) => {
					const num = li.querySelector<HTMLElement>(".vsg-h-version-num")!.getBoundingClientRect();
					const info = li.querySelector<HTMLElement>(".vsg-h-device-info")!.getBoundingClientRect();
					const name = li.querySelector<HTMLElement>(".vsg-h-device-name")!;
					const row = li.getBoundingClientRect();
					const lh = parseFloat(getComputedStyle(name).lineHeight) || 24;
					return {
						name: name.textContent ?? "",
						meta: li.querySelector(".vsg-h-device-meta")?.textContent ?? "",
						version: li.querySelector(".vsg-h-version-num")?.textContent ?? "",
						numRight: Math.round(num.right),
						numCenter: Math.round(num.top + num.height / 2 - (row.top + row.height / 2)),
						overlap: info.right > num.left + 1,
						top: Math.round(row.top),
						nameLines: Math.round(name.getBoundingClientRect().height / lh),
						left: Math.round(info.left - box.left),
					};
				});
				return {
					align: getComputedStyle(card).textAlign,
					title: card.querySelector(".vsg-h-versions-title")?.textContent ?? "",
					cardRight: Math.round(box.right),
					rows,
				};
			}, size.w);
			await browser.pause(300);
			await (await browser.$(".vsg-health .vsg-h-versions")).scrollIntoView({ block: "center" });
			await browser.saveScreenshot(path.join(RESULTS, `aviso-versoes-${size.name}.png`));
			assert.ok(r, "o cartão do aviso não apareceu");
			assert.equal(r.align, "left");
			assert.equal(r.title, "Devices on different versions");
			// Este aparelho primeiro (referência); depois o mais antigo; depois os mais novos, pelo nome.
			assert.deepEqual(
				r.rows.map((x) => [x.meta, x.version]),
				[
					["This device", r.rows[0].version],
					["older", "0.1.1-beta.4"],
					["newer", "0.1.1"],
					["newer", "0.1.1"],
					["newer", "0.1.1"],
				],
			);
			assert.deepEqual(r.rows.slice(1).map((x) => x.name), [OLD_DEVICE, LONG_NAME, LONGEST_NAME, "Phone"]);
			const rights = new Set(r.rows.map((x) => x.numRight));
			assert.equal(rights.size, 1, `versões alinhadas à direita: ${[...rights].join("/")}`);
			assert.ok([...rights][0] <= r.cardRight, "a versão fica dentro do cartão");
			for (const x of r.rows) {
				assert.ok(Math.abs(x.numCenter) <= 2, `${x.name}: versão centralizada na linha (${x.numCenter})`);
				assert.equal(x.overlap, false, `${x.name}: nome não passa por baixo da versão`);
				assert.ok(x.nameLines <= 2, `${x.name}: nome em no máximo 2 linhas`);
			}
			// D3: a versão é texto, sem moldura nem fundo de chip.
			const boxed = await browser.executeObsidian(() =>
				[...document.querySelectorAll<HTMLElement>(".vsg-h-version-num")].filter((el) => {
					const c = getComputedStyle(el);
					return c.borderTopWidth !== "0px" || c.backgroundColor !== "rgba(0, 0, 0, 0)";
				}).length,
			);
			assert.equal(boxed, 0, "versão com moldura ou fundo");
			assert.equal(new Set(r.rows.map((x) => x.left)).size, 1, "nomes alinhados à esquerda");
			for (let i = 1; i < r.rows.length; i++) assert.ok(r.rows[i].top > r.rows[i - 1].top, "um aparelho embaixo do outro");
		});
	}

	it("dispositivos: nome longo só na linha 1, linha 2 com versão e último sync; Revisar sem reticências", async function () {
		const r = await browser.executeObsidian((_o, long: string) => {
			const rowEl = [...document.querySelectorAll<HTMLElement>(".vsg-h-device")].find((el) => el.querySelector(".vsg-h-device-name")?.textContent === long);
			return { found: !!rowEl, meta: rowEl?.querySelector(".vsg-h-device-meta")?.textContent ?? "", buttons: [...document.querySelectorAll(".vsg-h-main button")].map((b) => b.textContent ?? "") };
		}, LONG_NAME);
		assert.equal(r.found, true, "a linha 1 tem só o nome");
		assert.match(r.meta, /^0\.1\.1 · /, `linha 2: ${r.meta}`);
		assert.ok(r.buttons.includes("Review"), JSON.stringify(r.buttons));
		assert.ok(!r.buttons.some((t) => t.includes("…")), "sem reticências nos botões");
	});

	it("atualizar: só ícone, com nome acessível, sem o texto ↻", async function () {
		// Volta à largura natural do painel antes dos testes seguintes.
		await browser.executeObsidian(() => {
			const v = document.querySelector(".vsg-health") as HTMLElement;
			v.style.width = "";
			v.style.maxWidth = "";
		});
		const r = await browser.executeObsidian(() => {
			const b = document.querySelector(".vsg-h-refresh") as HTMLElement | null;
			return { label: b?.getAttribute("aria-label"), text: b?.textContent ?? "", svg: !!b?.querySelector("svg"), any: document.querySelector(".vsg-health")?.textContent?.includes("↻") };
		});
		// setTooltip do Obsidian grava a dica também como nome acessível: o leitor de tela lê o nome e o aviso.
		assert.equal(r.label, "Refresh panel: Checks GitHub again and redraws this panel. It doesn't sync.");
		assert.equal(r.svg, true);
		assert.equal(r.text.trim(), "");
		assert.equal(r.any, false);
	});

	it("aparelhos: o menu ⋯ do outro aparelho tem Esconder e Juntar; este aparelho não tem o botão", async function () {
		const rows = await browser.executeObsidian(() =>
			[...document.querySelectorAll(".vsg-h-device")].map((el) => ({ text: el.textContent ?? "", more: !!el.querySelector(".vsg-h-more") })),
		);
		const mine = rows.find((r) => r.text.includes("E2E"));
		const phone = rows.find((r) => r.text.includes("Phone"));
		assert.equal(mine?.more, false, `este aparelho sem opções (nada a oferecer): ${JSON.stringify(rows)}`);
		assert.equal(phone?.more, true, JSON.stringify(rows));
		// O botão da linha do Phone (agora há outros aparelhos na lista).
		const idx = rows.findIndex((r) => r.text.includes("Phone"));
		const btn = (await browser.$$(".vsg-h-device"))[idx].$(".vsg-h-more");
		await btn.click();
		const menu = await browser.$(".menu");
		await menu.waitForDisplayed({ timeout: 5000 });
		const items = await browser.executeObsidian(() => [...document.querySelectorAll(".menu .menu-item-title")].map((e) => e.textContent));
		await browser.saveScreenshot(path.join(RESULTS, "painel-menu-dispositivo.png"));
		await browser.keys("Escape");
		assert.equal(items[0], "Hide");
		assert.ok(items.includes("Join with E2E"), JSON.stringify(items));
		assert.ok(items.includes(`Join with ${LONG_NAME}`), JSON.stringify(items));
	});

	// Relatório 083: um "Juntar com…" sem confirmação, no celular, fez o PC se chamar "Galaxy S25".
	const deviceNames = () => browser.executeObsidian(() => [...document.querySelectorAll(".vsg-h-device .vsg-h-device-name")].map((e) => e.textContent ?? ""));
	const aliases = () =>
		browser.executeObsidian(async () => {
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			const gh = (globalThis as any).__gh;
			const data = await gh.getFileAt(".vault-sync/devices.json", gh.refs.get("main")).catch(() => null);
			return data ? (JSON.parse(new TextDecoder().decode(data)).aliases as Record<string, string>) : {};
		});
	/** ⋮ da linha do aparelho → "Join with <target>"; devolve o texto da janela que pergunta. */
	async function openJoin(name: string, target: string): Promise<string> {
		const idx = (await deviceNames()).indexOf(name);
		await (await browser.$$(".vsg-h-device"))[idx].$(".vsg-h-more").click();
		await browser.$(".menu").waitForDisplayed({ timeout: 5000 });
		await browser.$(`//div[contains(@class,"menu-item-title")][text()="Join with ${target}"]`).click();
		await browser.$(".modal").waitForDisplayed({ timeout: 5000 });
		return browser.executeObsidian(() => document.querySelector(".modal")?.textContent ?? "");
	}
	const press = (text: string) => browser.$(`//div[contains(@class,"modal")]//button[text()="${text}"]`).click();

	it("juntar pergunta antes, e Cancelar não muda nada", async function () {
		const text = await openJoin(OLD_DEVICE, "Phone");
		assert.match(text, /Join Tablet antigo with Phone\?/);
		assert.doesNotMatch(text, /taking turns/);
		await press("Cancel");
		await browser.pause(500);
		assert.deepEqual(await aliases(), {});
	});

	it("dois aparelhos em uso: juntar avisa; a junção já gravada é ignorada, com aviso e Separar", async function () {
		for (const i of [1, 2]) {
			await remoteWrite(`s25-${i}.md`, "a\n", "Galaxy S25");
			await remoteWrite(`mint-${i}.md`, "b\n", "Linux");
		}
		await syncNow();
		await browser.$(".vsg-h-refresh").click();
		await browser.waitUntil(async () => (await deviceNames()).includes("Galaxy S25"), { timeout: 15_000 });
		const text = await openJoin("Linux", "Galaxy S25");
		assert.match(text, /taking turns/);
		assert.match(text, /Join anyway/);
		await browser.saveScreenshot(path.join(RESULTS, "juntar-aviso.png"));
		await press("Cancel");

		// A junção como a beta.13 gravava, sem confirmação.
		await browser.executeObsidian(async () => {
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			const gh = (globalThis as any).__gh;
			const parent = gh.refs.get("main");
			const body = JSON.stringify({ v: 1, staleDays: 30, hidden: [], aliases: { Linux: "Galaxy S25" } });
			const bytes = new TextEncoder().encode(body);
			await gh.commit({ branch: "main", parent, parentTree: gh.commits.get(parent).tree, message: "Device list updated\n\nDevice: Galaxy S25\nPlugin: 0.1.1", upserts: [{ path: ".vault-sync/devices.json", mode: "100644", load: async () => bytes.buffer, text: () => body }], deletes: [] });
		});
		await browser.$(".vsg-h-refresh").click();
		const card = await browser.$(".vsg-h-wrongjoin");
		await card.waitForDisplayed({ timeout: 15_000 });
		const names = await deviceNames();
		assert.ok(names.includes("Linux") && names.includes("Galaxy S25"), JSON.stringify(names));
		assert.deepEqual(await aliases(), { Linux: "Galaxy S25" }, "mostrar não apaga a escolha");
		// Na largura do celular nada sai do cartão.
		const out = await browser.executeObsidian(() => {
			const v = document.querySelector(".vsg-health") as HTMLElement;
			v.style.width = v.style.maxWidth = "412px";
			const c = document.querySelector(".vsg-h-wrongjoin") as HTMLElement;
			const right = c.getBoundingClientRect().right;
			return [...c.querySelectorAll<HTMLElement>("*")].filter((e) => e.getBoundingClientRect().right > right + 1).map((e) => e.className);
		});
		await card.scrollIntoView({ block: "center" });
		await browser.saveScreenshot(path.join(RESULTS, "juncao-errada.png"));
		assert.deepEqual(out, []);
		await card.$("button").click();
		await browser.waitUntil(async () => !Object.keys(await aliases()).length, { timeout: 15_000, timeoutMsg: "Separar não gravou" });
		await card.waitForExist({ reverse: true, timeout: 15_000 });
	});
});
