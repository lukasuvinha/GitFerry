// F12 (relatórios 091 e 097) no Obsidian de verdade: snapshot clicado enquanto um sync grava o estado.
import { browser } from "@wdio/globals";
import { describe, it, before } from "mocha";
import assert from "node:assert/strict";
import { connectFakeGitHub, repoFiles } from "../support/gitferry.ts";

/* eslint-disable @typescript-eslint/no-explicit-any */
describe("snapshot durante um sync", function () {
	before(async function () {
		await browser.reloadObsidian({ vault: "e2e/vault" });
		await connectFakeGitHub();
	});

	it("em 60 tentativas, o sync e o snapshot dão certo e o arquivo de estado nunca some", async function () {
		const r = await browser.executeObsidian(async ({ app }) => {
			const p = (app as any).plugins.plugins.gitferry;
			const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
			const out = { sync: 0, snapshot: 0, semArquivo: 0, sobrouTmp: 0, estadoVelho: 0 };
			// O plugin escreve "Snapshot failed" no log, em inglês, qualquer que seja o idioma.
			const log = p.log.bind(p);
			p.log = (m: string) => {
				if (m.startsWith("Snapshot failed")) out.snapshot++;
				log(m);
			};
			for (let i = 0; i < 60; i++) {
				await app.vault.create(`f12-${i}.md`, `x${i}`);
				p.lastError = null;
				const s = p.sync("manual");
				await wait(i % 30);
				await Promise.all([s, p.snapshot(true)]);
				if (p.lastError) out.sync++;
				if (await app.vault.adapter.exists(`${p.stateFilePath}.tmp`)) out.sobrouTmp++;
				if (!(await app.vault.adapter.exists(p.stateFilePath))) out.semArquivo++;
				else if (JSON.parse(await app.vault.adapter.read(p.stateFilePath)).head !== p.state.head) out.estadoVelho++;
			}
			p.log = log;
			return out;
		});
		assert.deepEqual(r, { sync: 0, snapshot: 0, semArquivo: 0, sobrouTmp: 0, estadoVelho: 0 });
		assert.equal((await repoFiles())["f12-59.md"], "x59");
	});
});
