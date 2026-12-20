// Fase 1: GitFerry e o plugin original (Vault Sync for Git) no mesmo vault. Os dois enviariam para o
// mesmo branch; o push só-fast-forward evita perda, mas gera corridas e cópias de conflito. Por isso o
// GitFerry PAUSA enquanto o original estiver ligado NESTE aparelho.
import { test } from "node:test";
import assert from "node:assert/strict";
import { detectOtherSync, ORIGINAL_PLUGIN_ID, originalPluginEnabled } from "../src/othersync.ts";

function app(enabled: unknown, community: unknown = []) {
	const files: Record<string, string> = { ".obsidian/community-plugins.json": JSON.stringify(community) };
	return {
		plugins: enabled === undefined ? undefined : { enabledPlugins: enabled },
		vault: { configDir: ".obsidian", adapter: { exists: async (p: string) => p in files, read: async (p: string) => files[p] } },
	} as never;
}

// ---------- caminho feliz ----------

test("coexistence: GitFerry alone (or with unrelated plugins) is not blocked", () => {
	assert.equal(ORIGINAL_PLUGIN_ID, "vault-sync-git");
	assert.equal(originalPluginEnabled(app(new Set(["gitferry", "dataview"]))), false);
	assert.equal(originalPluginEnabled(app(new Set())), false);
});

test("coexistence: the original plugin turned on in this vault blocks GitFerry's sync", () => {
	assert.equal(originalPluginEnabled(app(new Set(["gitferry", "vault-sync-git"]))), true);
});

// ---------- entradas ruins ----------

test("coexistence: missing or odd internal API never throws (and does not block)", () => {
	for (const enabled of [undefined, null, ["vault-sync-git"], "vault-sync-git", 42, {}]) {
		assert.doesNotThrow(() => originalPluginEnabled(app(enabled)));
		assert.equal(originalPluginEnabled(app(enabled)), false, JSON.stringify(enabled));
	}
	assert.equal(originalPluginEnabled({} as never), false);
});

// ---------- ataque / regra ----------

test("coexistence (rule): a community-plugins.json synced from another device warns but doesn't block this device", async () => {
	// A lista em .obsidian pode ter vindo de outro aparelho pelo próprio sync: o bloqueio olha só para o
	// que está ligado AQUI (runtime), senão um aparelho poderia parar outro só por sincronizar a lista.
	const a = app(new Set(["gitferry"]), ["gitferry", "vault-sync-git"]);
	assert.equal(originalPluginEnabled(a), false);
	assert.deepEqual(await detectOtherSync(a), ["Vault Sync for Git"]);
});

test("coexistence (rule): GitFerry never reports itself as another sync tool", async () => {
	assert.deepEqual(await detectOtherSync(app(new Set(["gitferry"]), ["gitferry"])), []);
});
