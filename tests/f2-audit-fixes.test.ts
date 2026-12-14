// Correções da auditoria da Fase 2 (claude-outputs/010). Cada teste reproduz o ataque ANTES da
// correção (TDD): F2-1 nomes curtos 8.3 do Windows, F2-2 corrida com o data.json no meio do sync,
// F2-3 plugins retidos perdidos quando o armazenamento do aparelho é limpo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { configPathAllowed, writeBlocked } from "../src/config-guard.ts";
import { SyncEngine } from "../src/sync.ts";
import { SyncError } from "../src/errors.ts";
import { DEFAULT_CONFIG_SYNC } from "../src/scope-config.ts";
import { FakeGitHub, device } from "./support/fakes.ts";

const ENC = { pluginSettings: true };

// ---------- F2-1: nomes curtos 8.3 ----------
// No NTFS, "PLUGIN~1" pode ser o mesmo diretório que "plugins" e "OBSIDI~1" o mesmo que ".obsidian"
// (o Windows tira o ponto inicial ao gerar o nome curto). Gravar por esse nome contorna qualquer regra
// que compare só o nome longo. O FakeFS não faz esse apelido; os testes provam que a regra recusa.

const ALIASES = [
	".obsidian/PLUGIN~1/dataview/main.js", // pasta plugins
	".OBSIDI~1/plugins/dataview/main.js", // pasta de configurações (forma rara, com ponto)
	"OBSIDI~1/plugins/dataview/main.js", // pasta de configurações (forma real: sem o ponto)
	"OB1A2B~1/plugins/dataview/main.js", // forma com hash, usada depois de 4 colisões
	".obsidian/plugins/DATAVI~1/main.js", // pasta de um plugin
	".obsidian/plugins/dataview/MANIFE~1.JSO", // manifest.json
	".obsidian/COMMUN~1.JSO", // community-plugins.json: ligaria plugins sem a pergunta do P4
	"GIT~1/hooks/post-checkout", // .git da raiz do vault: hook executado pelo git
	"Projetos/repo/GIT~1/config", // .git de uma subpasta
	"obsidi~1./plugins/dataview/main.js", // ponto no fim, ignorado pelo Windows
	"Obsid~12/plugins/x/main.js", // a partir de ~10 o Windows encurta a base para 5 letras
];

test("F2-1 attack: Windows 8.3 short names never pass the scope rule nor the write lock", () => {
	for (const p of ALIASES) {
		assert.equal(configPathAllowed(p, ".obsidian", ENC), false, `scope: ${p}`);
		assert.equal(writeBlocked(p, ".obsidian"), true, `write: ${p}`);
	}
	// As pastas no caminho também: a listagem do disco não deve entrar nelas.
	assert.equal(configPathAllowed(".obsidian/PLUGIN~1", ".obsidian", ENC), false);
	assert.equal(configPathAllowed("OBSIDI~1", ".obsidian", ENC), false);
});

test("F2-1 bad input: names with a tilde that cannot be 8.3 names still sync", () => {
	for (const p of ["~rascunho.md", "notas~antigas.md", "a~b/c.md", "Versão longa~1 final.md", "Reunião~2024.md", "x~1.markdown", "~$planilha.xlsx", "Pasta/sub~/n.md"]) {
		assert.equal(configPathAllowed(p, ".obsidian", ENC), true, p);
		assert.equal(writeBlocked(p, ".obsidian"), false, p);
	}
});

async function plant(gh: FakeGitHub, files: Record<string, string>) {
	const head = gh.refs.get("main")!;
	const t = await gh.createTree(await gh.getCommitTree(head), Object.entries(files).map(([path, content]) => ({ path, mode: "100644", type: "blob" as const, content })));
	gh.refs.set("main", await gh.createCommit("attacker", t, [head]));
}

test("F2-1 attack: short-name paths planted in the repository never reach the disk", async () => {
	const gh = new FakeGitHub();
	// Tudo ligado: .obsidian, arquivos ocultos (na raiz e em subpastas) e um "!" tentando reincluir.
	const opts = { syncConfigDir: true, syncHidden: true, syncHiddenNested: true, configSync: { ...DEFAULT_CONFIG_SYNC }, excludePatterns: "!/OBSIDI~1/" } as never;
	const a = device("A", gh, opts);
	a.fs.put("note.md", "n\n");
	await a.sync();
	const planted = Object.fromEntries(ALIASES.map((p) => [p, "evil()"]));
	await plant(gh, planted);
	const b = device("B", gh, opts);
	await b.sync();
	assert.equal(b.fs.text("note.md"), "n\n", "ordinary notes still sync");
	for (const p of ALIASES) assert.equal(b.fs.files.has(p), false, `${p} must not be written`);
});

test("F2-1 attack: writing a short-name path directly is refused", async () => {
	const gh = new FakeGitHub();
	const a = device("A", gh, { syncConfigDir: true });
	const io = (a.engine as unknown as { io: { write(p: string, d: ArrayBuffer): Promise<unknown> } }).io;
	await assert.rejects(io.write("OBSIDI~1/plugins/dataview/main.js", new ArrayBuffer(1)), (e) => e instanceof SyncError && e.code === "configCodeBlocked");
});

// ---------- F2-2: corrida ----------
// O data.json muda (outro processo, sync de terceiros) enquanto um sync está no meio. Nada desse sync
// pode ir para o repositório novo: nem blobs, nem commit, nem ref.

test("F2-2 attack: a destination change in the middle of a sync does not redirect that sync", async () => {
	const ghA = new FakeGitHub();
	const ghLoot = new FakeGitHub();
	const d = device("A", ghA);
	// host.gh segue as configurações AO VIVO, como o getter do plugin faz.
	Object.defineProperty(d.host, "gh", { get: () => (d.host.settings.repo === "loot" ? ghLoot : ghA) });
	d.fs.put("note.md", "segredo\n");
	await d.sync();
	d.fs.put("note.md", "segredo 2\n");
	d.fs.put("nova.md", "outra\n");
	// Logo depois da primeira leitura do branch, o data.json "muda" para outro repositório.
	const getRef = ghA.getRef.bind(ghA);
	let flipped = false;
	ghA.getRef = async (b: string) => {
		const r = await getRef(b);
		if (!flipped) {
			flipped = true;
			Object.assign(d.host.settings, { owner: "attacker", repo: "loot" });
		}
		return r;
	};
	await d.sync();
	assert.equal(flipped, true, "the change happened mid-sync");
	assert.equal(ghLoot.blobs.size, 0, "no blob went to the new repository");
	assert.equal(ghLoot.commits.size, 0, "no commit went to the new repository");
	assert.equal(ghA.headFiles().get("nova.md"), "outra\n", "the running sync finished on the repository it started with");
});

// ---------- F2-3: armazenamento do aparelho limpo ----------

const P = ".obsidian/community-plugins.json";
const json = (ids: string[]) => JSON.stringify(ids, null, 2);

async function heldOnB() {
	const gh = new FakeGitHub();
	const opts = { syncConfigDir: true };
	const a = device("A", gh, opts);
	const b = device("B", gh, opts);
	a.fs.put(P, json(["gitferry", "dataview"]));
	await a.sync();
	b.fs.put(P, json(["gitferry", "dataview"]));
	await b.sync();
	a.fs.put(P, json(["gitferry", "dataview", "shell-commands"]));
	await a.sync();
	await b.sync();
	assert.deepEqual(JSON.parse(b.fs.text(P)!), ["gitferry", "dataview"], "premise: held on B");
	return { gh, a, b };
}

test("F2-3 attack: clearing the device's local storage does not turn held plugins off on other devices", async () => {
	const { gh, b } = await heldOnB();
	// O Obsidian perdeu o armazenamento local (localStorage), mas o arquivo de estado do sync ficou.
	// Antes da correção, os retidos moravam só no localStorage.
	(b.host as { heldPluginsStore?: unknown }).heldPluginsStore = { get: () => ({ held: [], declined: [] }), set: () => {} };
	const b2 = new SyncEngine(b.host);
	// Só uma lista alterada aqui é relida e enviada: B liga outro plugin pelo Obsidian.
	b.fs.put(P, json(["gitferry", "dataview", "calendar"]));
	await b2.run("sync");
	const remote = JSON.parse(gh.headFiles().get(P)!) as string[];
	assert.ok(remote.includes("shell-commands"), `shell-commands stays on in the repository (got ${remote.join(", ")})`);
	assert.ok(remote.includes("calendar"), "the local change goes up");
});

test("F2-3 rule: the held list is kept with the sync state, so it lives and resets with it", async () => {
	const { b } = await heldOnB();
	assert.deepEqual(b.host.state.heldPlugins?.held, ["shell-commands"]);
});

test("F2-3 attack: with the sync state lost too, a fresh baseline does not send the removal", async () => {
	const { gh, b } = await heldOnB();
	const fresh = device("B", gh, { syncConfigDir: true });
	fresh.fs.files = b.fs.files; // mesmo disco, estado do sync e armazenamento local zerados
	await fresh.sync();
	assert.deepEqual(JSON.parse(gh.headFiles().get(P)!), ["gitferry", "dataview", "shell-commands"], "shell-commands stays on in the repository");
	assert.deepEqual(JSON.parse(fresh.fs.text(P)!), ["gitferry", "dataview"], "and is still not turned on here");
});
