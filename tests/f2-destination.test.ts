// Fase 2, T5 (A2, F1-5, P3, P5): o destino do sync e as pastas compartilhadas só mudam por ação neste
// aparelho. Mudanças que chegam pelo data.json (recarregado do disco) pausam até confirmação.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DestinationGuard, mainKey, sharedKey } from "../src/destination.ts";
import type { SharedFolder } from "../src/types.ts";

function kv() {
	const m = new Map<string, string>();
	return { m, get: (k: string) => m.get(k) ?? null, set: (k: string, v: string | null) => (v === null ? m.delete(k) : m.set(k, v)) };
}
const base = () => ({ provider: "github", owner: "me", repo: "vault", branch: "main", repoSubdir: "", sharedFolders: [] as SharedFolder[] });
const folder = (over: Partial<SharedFolder> = {}): SharedFolder => ({ id: "f1", folder: "Work", subdir: "", provider: "github", owner: "team", repo: "notes", branch: "main", enabled: true, ...over });

// ---------- caminho feliz ----------

test("destination: choosing the repository on this device (save) confirms it", () => {
	const store = kv();
	const g = new DestinationGuard(store);
	const s = { ...base(), owner: "", repo: "" };
	g.onLoad(s);
	assert.equal(g.check(s), "ok", "nothing configured yet: the 'needs a repository' message handles it");
	Object.assign(s, { owner: "me", repo: "vault" });
	g.onSave(s);
	assert.equal(g.check(s), "ok");
	// Picking another branch in the settings is also a local action.
	s.branch = "drafts";
	g.onSave(s);
	assert.equal(g.check(s), "ok");
});

test("shared folders: a folder created on this device syncs once sharing is on here", () => {
	const store = kv();
	const g = new DestinationGuard(store);
	const s = base();
	g.onLoad(s);
	g.onSave(s);
	s.sharedFolders = [folder()];
	g.onSave(s);
	assert.equal(g.sharedAllowed(s.sharedFolders[0]), false, "sharing is off by default on this device");
	g.setSharingEnabled(true);
	assert.equal(g.sharedAllowed(s.sharedFolders[0]), true);
});

// ---------- entradas ruins ----------

test("destination: odd values never throw and never count as confirmed", () => {
	const g = new DestinationGuard(kv());
	for (const junk of [{}, { owner: 1, repo: null }, { owner: "a", repo: "b", branch: undefined }, { owner: "A|b", repo: "c" }]) {
		assert.doesNotThrow(() => g.onLoad(junk as never));
		assert.doesNotThrow(() => g.check(junk as never));
	}
	assert.notEqual(mainKey({ owner: "a|b", repo: "c" } as never), mainKey({ owner: "a", repo: "b|c" } as never), "the separator can't be used to forge a key");
	assert.equal(mainKey({ owner: "Me", repo: "Vault", branch: "main" } as never), mainKey({ owner: "me", repo: "vault", branch: "main" } as never), "GitHub names ignore case");
	assert.notEqual(sharedKey(folder()), sharedKey(folder({ folder: "Private" })), "the local folder is part of a shared folder's identity");
});

// ---------- ataque / regra ----------

test("attack (A2): a data.json loaded from disk with another repository pauses sync", () => {
	const store = kv();
	const g = new DestinationGuard(store);
	const s = base();
	g.onLoad(s);
	g.confirm(s); // destino confirmado neste aparelho
	assert.equal(g.check(s), "ok");
	// Another device / plugin / process rewrites data.json; Obsidian reloads it.
	const evil = { ...base(), owner: "attacker", repo: "loot" };
	g.onLoad(evil);
	assert.equal(g.check(evil), "changed");
	// Saving an unrelated option afterwards must not "launder" the new destination.
	g.onSave(evil);
	assert.equal(g.check(evil), "changed");
	// Same for a branch or a repository folder change.
	assert.equal(g.check({ ...base(), branch: "x" }), "changed");
	assert.equal(g.check({ ...base(), repoSubdir: "other" }), "changed");
	// Only an explicit confirmation on this device accepts it.
	g.confirm(evil);
	assert.equal(g.check(evil), "ok");
});

test("rule: a configured destination never confirmed on this device (no stamp) waits for confirmation", () => {
	const g = new DestinationGuard(kv());
	const s = base();
	g.onLoad(s);
	assert.equal(g.check(s), "unconfirmed");
	g.onSave(s);
	assert.equal(g.check(s), "unconfirmed", "a save without a change is not a confirmation");
});

test("attack (F1-5): a shared folder added or changed through data.json doesn't sync, even with sharing on", () => {
	const store = kv();
	const g = new DestinationGuard(store);
	g.setSharingEnabled(true);
	const s = base();
	s.sharedFolders = [folder()];
	g.onLoad(s);
	g.onSave(s);
	assert.equal(g.sharedAllowed(s.sharedFolders[0]), false, "arrived with the loaded file: not confirmed here");
	g.confirmShared(s.sharedFolders[0]);
	assert.equal(g.sharedAllowed(s.sharedFolders[0]), true);
	// The attacker points the confirmed folder at another repository or another local folder.
	const moved = { ...base(), sharedFolders: [folder({ repo: "loot" })] };
	g.onLoad(moved);
	g.onSave(moved);
	assert.equal(g.sharedAllowed(moved.sharedFolders[0]), false);
	assert.equal(g.sharedAllowed(folder({ folder: "Diary" })), false);
});

test("rule (P5): the sharing switch lives on this device, off by default", () => {
	const store = kv();
	const g = new DestinationGuard(store);
	assert.equal(g.sharingEnabled(), false);
	g.setSharingEnabled(true);
	assert.equal(new DestinationGuard(store).sharingEnabled(), true, "kept in device storage");
	g.setSharingEnabled(false);
	assert.equal(g.sharingEnabled(), false);
});
