// Ajudantes dos testes: ligam o GitFerry já carregado no Obsidian a um GitHub de mentira em memória.
// O endereço da API do plugin continua fixo em github.com: só a conexão deste cofre de teste é trocada,
// e nenhuma requisição sai para a rede. O "token" é um valor fictício que nunca é enviado a lugar nenhum.
import { browser } from "@wdio/globals";
import { appendFileSync, readFileSync } from "node:fs";
import * as path from "node:path";

const FAKE = readFileSync(path.resolve("e2e/.build/fake-github.js"), "utf8");
const RESULTS = process.env.E2E_RESULTS ?? path.resolve("e2e/results");

/** Liga o plugin a um repositório de mentira novo (vazio). */
export async function connectFakeGitHub(): Promise<void> {
	await browser.executeObsidian(async ({ app, obsidian }, code: string) => {
		const g = globalThis as Record<string, unknown>;
		g.__obsidian = obsidian;
		(0, eval)(code);
		const Fake = g.__GitFerryFake as new () => unknown;
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		const gh = new Fake() as any;
		// Um repositório que já tem o branch main (um commit inicial vazio), como um criado no GitHub.
		const tree = await gh.createTree(null, []);
		gh.refs.set("main", await gh.createCommit("Initial commit", tree, []));
		// A Central consulta o orçamento da API; o de mentira responde um orçamento folgado.
		gh.rateLimit = async () => ({ limit: 5000, remaining: 4999, reset: 0 });
		g.__gh = gh;
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		const p = (app as any).plugins.plugins.gitferry;
		p.settings.owner = "me";
		p.settings.repo = "vault";
		p.getToken = () => "e2e-fake-token-never-sent";
		p.dest.confirm(p.settings);
		p.remoteCache = { kind: "github|me|vault", remote: gh };
		p.setDeviceName("E2E");
	}, FAKE);
}

/** Um sync completo, como o botão "Sincronizar agora". */
export async function syncNow(): Promise<void> {
	await browser.executeObsidian(async ({ app }) => {
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		await (app as any).plugins.plugins.gitferry.sync("manual");
	});
}

/** Arquivos no branch main do repositório de mentira: caminho → texto. */
export async function repoFiles(): Promise<Record<string, string>> {
	return browser.executeObsidian(() => {
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		const gh = (globalThis as any).__gh;
		return Object.fromEntries(gh.headFiles());
	});
}

/** Tamanho em bytes de um arquivo no repositório de mentira (undefined se não está lá). */
export async function repoSize(file: string): Promise<number | undefined> {
	return browser.executeObsidian((_o, f: string) => {
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		return (globalThis as any).__gh.rawFiles().get(f)?.byteLength;
	}, file);
}

/** Outro "aparelho" grava direto no repositório (um commit por fora do Obsidian). */
/** Um commit de outro aparelho no repositório (o nome do aparelho vai na mensagem, como o plugin faz). */
export async function remoteWrite(file: string, text: string, device = "Phone", version = "0.1.1"): Promise<void> {
	await browser.executeObsidian(async (_o, f: string, t: string, d: string, v: string) => {
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		const gh = (globalThis as any).__gh;
		const parent = gh.refs.get("main");
		const parentTree = gh.commits.get(parent).tree;
		const bytes = new TextEncoder().encode(t);
		await gh.commit({ branch: "main", parent, parentTree, message: `${d}: 1 file updated\n\nDevice: ${d}\nPlugin: ${v}`, upserts: [{ path: f, mode: "100644", load: async () => bytes.buffer, text: () => t }], deletes: [] });
	}, file, text, device, version);
}

/** Marca início e fim de um teste, para cruzar com as amostras de CPU e memória. */
export async function measured<T>(name: string, fn: () => Promise<T>): Promise<T> {
	const start = Date.now();
	try {
		return await fn();
	} finally {
		appendFileSync(path.join(RESULTS, "marks.jsonl"), JSON.stringify({ name, start, end: Date.now() }) + "\n");
	}
}
