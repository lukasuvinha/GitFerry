// Fase 1 do GitFerry: só GitHub. Configurações antigas (data.json do Vault Sync for Git, links de
// configuração) podem citar hosts que não existem mais; elas devem PAUSAR o sync, nunca cair num código
// removido nem mandar o token para outro servidor. Escrito antes da remoção (TDD).
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_SETTINGS } from "../src/types.ts";
import type { SharedFolder, VaultSyncSettings } from "../src/types.ts";
import { dropRemovedHosts, isKnownProvider, mainSyncBlocked, removedHostNotice, removedHostPending, syncableSharedFolders } from "../src/removed-hosts.ts";
import { GITHUB_API, HOSTS, makeRemote } from "../src/hosts.ts";
import { buildSetupLink, parseSetupPayload } from "../src/setuplink.ts";
import { SharedFolderHost } from "../src/shared.ts";

const OLD_HOSTS = ["gitlab", "gitea", "bitbucket", "gitee", "azure"];
// `undefined` não entra: no data.json (JSON) um campo undefined some, e campo ausente = padrão (github).
const JUNK = ["", "GITHUB", "github ", null, 123, {}, ["github"]];

function loaded(saved: Record<string, unknown>): VaultSyncSettings {
	return Object.assign({}, DEFAULT_SETTINGS, JSON.parse(JSON.stringify(saved))) as VaultSyncSettings;
}
const shared = (provider: unknown, folder = "Team", extra: Record<string, unknown> = {}): SharedFolder =>
	({ id: folder.toLowerCase(), folder, provider, owner: "team", repo: "notes", branch: "main", enabled: true, ...extra }) as SharedFolder;
const cfg = () => ({ token: "t", apiBase: GITHUB_API, owner: "o", repo: "r" });
const linkFor = (p: Record<string, unknown>) => new URL(buildSetupLink(p as never)).searchParams.get("s") ?? "";

// ---------- caminho feliz ----------

test("only github: GitHub is the one host left", () => {
	assert.deepEqual(Object.keys(HOSTS), ["github"]);
	assert.ok(isKnownProvider("github"));
	assert.equal(GITHUB_API, "https://api.github.com");
	assert.equal(makeRemote("github", cfg).kind, "github");
});

test("only github: a GitHub data.json loads untouched and syncs", () => {
	const s = loaded({ provider: "github", owner: "me", repo: "vault", branch: "main", intervalMin: 7 });
	const before = JSON.stringify(s);
	const r = dropRemovedHosts(s);
	assert.deepEqual(r, { main: null, shared: [] });
	assert.equal(JSON.stringify(s), before);
	assert.ok(!mainSyncBlocked(s));
	assert.equal(removedHostNotice(r, s), null);
});

test("only github: a GitHub setup link is accepted", () => {
	assert.equal(parseSetupPayload(linkFor({ v: 1, provider: "github", owner: "me", repo: "vault", branch: "main" }))?.provider, "github");
	const withApi = parseSetupPayload(linkFor({ v: 1, provider: "github", owner: "me", repo: "vault", branch: "main", api: "https://api.github.com" }));
	assert.equal(withApi?.provider, "github", "the github.com API itself is fine");
});

// ---------- entradas ruins ----------

test("only github: every old host and junk value is unknown", () => {
	for (const k of [...OLD_HOSTS, ...JUNK, undefined]) assert.ok(!isKnownProvider(k), JSON.stringify(k));
});

test("only github: makeRemote refuses old hosts instead of falling back", () => {
	for (const k of [...OLD_HOSTS, "nope", ""]) assert.throws(() => makeRemote(k as never, cfg), /Unsupported Git host/, k);
});

test("only github: main repository on an old host pauses sync and keeps what it pointed at", () => {
	for (const provider of [...OLD_HOSTS, ...JUNK]) {
		const s = loaded({ provider, owner: "me", repo: "vault", branch: "master", excludePatterns: "secret/" });
		const r = dropRemovedHosts(s);
		const name = JSON.stringify(provider);
		assert.deepEqual(r.main, { provider: String(provider), owner: "me", repo: "vault", branch: "master" }, name);
		assert.equal(s.provider, "github", name);
		assert.equal(s.owner, "", name);
		assert.equal(s.repo, "", name);
		assert.ok(removedHostPending(s), name);
		assert.ok(mainSyncBlocked(s), name);
		assert.equal(removedHostNotice(r, s), "main", name);
		assert.equal(s.excludePatterns, "secret/", "other settings are kept");
	}
});

test("only github: the pause survives save and reload until a repository is entered", () => {
	const s = loaded({ provider: "gitlab", owner: "group/sub", repo: "vault" });
	dropRemovedHosts(s);
	const again = loaded(s as unknown as Record<string, unknown>);
	const r = dropRemovedHosts(again);
	assert.equal(r.main, null);
	assert.ok(mainSyncBlocked(again));
	assert.equal(removedHostNotice(r, again), "main");
	again.owner = "me";
	assert.ok(mainSyncBlocked(again), "owner alone is not enough");
	again.repo = "vault";
	assert.ok(!mainSyncBlocked(again));
});

test("only github: settings of removed features are dropped from data.json", () => {
	const s = loaded({
		provider: "github",
		owner: "me",
		repo: "vault",
		lfsThresholdMB: 20,
		mirror: { enabled: true, provider: "github", owner: "me", repo: "backup", branch: "main" },
		sharedFolders: [shared("github", "Family", { conflicts: "pr" })],
	});
	dropRemovedHosts(s);
	const raw = s as unknown as Record<string, unknown>;
	assert.ok(!("mirror" in raw), "the backup mirror no longer exists");
	assert.ok(!("lfsThresholdMB" in raw), "Git LFS no longer exists");
	assert.ok(!("conflicts" in s.sharedFolders[0]), "conflicts as pull requests no longer exist: a conflict copy is kept");
	assert.ok(!mainSyncBlocked(s), "the main repository keeps syncing");
});

test("only github: setup links naming an old host or junk are refused", () => {
	for (const provider of [...OLD_HOSTS, ...JUNK]) {
		assert.equal(parseSetupPayload(linkFor({ v: 1, provider, owner: "me", repo: "vault", branch: "main" })), null, JSON.stringify(provider));
	}
});

// ---------- ataque ----------

test("only github (attack): a setup link with another API server is refused, so a token can't follow it", () => {
	for (const api of ["https://evil.example", "https://evil.example/api/v3", "https://api.github.com.evil.example", "http://localhost:8080", "https://gitlab.com/api/v4"]) {
		assert.equal(parseSetupPayload(linkFor({ v: 1, provider: "github", owner: "me", repo: "vault", branch: "main", api })), null, api);
	}
});

test("only github (attack): a tampered apiBase never receives a request or the token", async () => {
	const seen: string[] = [];
	const real = globalThis.fetch;
	globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
		seen.push(String(url) + " " + JSON.stringify(init?.headers ?? {}));
		return new Response(JSON.stringify({ private: true, default_branch: "main", html_url: "", size: 0 }), { status: 200 });
	}) as typeof fetch;
	try {
		const remote = makeRemote("github", () => ({ token: "SECRET-TOKEN", apiBase: "https://evil.example", owner: "me", repo: "vault" }));
		await remote.getRepo().catch(() => null);
	} finally {
		globalThis.fetch = real;
	}
	assert.ok(seen.length > 0, "the request went somewhere");
	for (const s of seen) {
		assert.ok(s.startsWith("https://api.github.com/"), `only github.com: ${s}`);
		assert.ok(!s.includes("evil.example"));
	}
});

test("only github (attack): a shared folder on an old host is skipped, never built", () => {
	const s = loaded({ provider: "github", owner: "me", repo: "vault", sharedFolders: [shared("gitlab", "Team"), shared("github", "Family")] });
	const r = dropRemovedHosts(s);
	assert.deepEqual(r.shared, ["Team"]);
	assert.deepEqual(syncableSharedFolders(s.sharedFolders).map((f) => f.folder), ["Family"]);
	assert.equal(removedHostNotice(r, s), "other");
	const plugin = { blobCacheStore: () => null, sharedToken: () => "", borrowedAuth: () => ({}), getApiBaseFor: () => GITHUB_API, settings: DEFAULT_SETTINGS };
	assert.throws(() => new SharedFolderHost(plugin as never, s.sharedFolders[0]), /Unsupported Git host/);
});
