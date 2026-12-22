// Issue #7 do original (045): num repositório no formato SHA-256 (ids de 64 caracteres), o GitFerry
// conferia tudo com SHA-1 e acusava "download incompleto"; o sync comparava impressões digitais que
// nunca batem. Decisão aprovada: detectar e RECUSAR com mensagem clara, antes de qualquer envio ou
// exclusão. O suporte completo fica para depois (issue aberta no GitFerry).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { GitHub } from "../src/github.ts";
import { SyncError } from "../src/errors.ts";
import { device } from "./support/fakes.ts";
import type { FakeGitHub } from "./support/fakes.ts";

const SHA256 = "ab".repeat(32);
const SHA1 = "cd".repeat(20);
const isSha256Error = (e: unknown) => e instanceof SyncError && e.code === "sha256Repo";

function scripted(headSha: string) {
	const gh = new GitHub(() => ({ token: "t", apiBase: "https://api.github.com", owner: "o", repo: "r" }));
	const writes: string[] = [];
	const calls = { blobs: 0 };
	Object.assign(gh, {
		request: async (method: string, path: string) => {
			if (method !== "GET") {
				writes.push(`${method} ${path}`);
				return { status: 201, json: { sha: SHA256 }, headers: {} };
			}
			if (path.includes("/git/ref/heads/")) return { status: 200, json: { object: { sha: headSha } }, headers: {} };
			if (path.includes("/contents/")) return { status: 200, json: { type: "file", sha: headSha, size: 8 }, headers: {} };
			if (/\/repos\/o\/r$/.test(path)) return { status: 200, json: { private: true, default_branch: "main", html_url: "x", size: 1 }, headers: {} };
			return { status: 404, json: null, headers: {} };
		},
		getBlob: async () => {
			calls.blobs++;
			return new TextEncoder().encode('{"v":2}\n').buffer;
		},
	});
	return { gh, writes, calls };
}

test("#7: a branch whose commit id has 64 characters is refused with sha256Repo", async () => {
	const { gh } = scripted(SHA256);
	await assert.rejects(gh.getRef("main"), isSha256Error);
});
test("#7: a normal repository (40 characters) is unchanged", async () => {
	const { gh } = scripted(SHA1);
	assert.equal(await gh.getRef("main"), SHA1);
});
test("#7: getFileAt refuses a SHA-256 file with the clear message, not 'incomplete download', and downloads nothing", async () => {
	const { gh, calls } = scripted(SHA256);
	await assert.rejects(gh.getFileAt(".vault-sync/encryption.json", SHA1), isSha256Error);
	assert.equal(calls.blobs, 0);
});
test("#7 bad input: an id of another odd length still fails closed (incomplete download)", async () => {
	const { gh } = scripted("ef".repeat(25));
	await assert.rejects(gh.getFileAt("a.md", SHA1), (e: unknown) => e instanceof SyncError && e.code === "incompleteDownload");
});
test("#7: a commit created in a SHA-256 repository (empty repo case) is refused before the branch moves", async () => {
	const gh = new GitHub(() => ({ token: "t", apiBase: "https://api.github.com", owner: "o", repo: "r" }));
	let moved = false;
	Object.assign(gh, {
		createTree: async () => "t",
		request: async () => ({ status: 201, json: { sha: SHA256 }, headers: {} }),
		getRef: async () => "p",
		updateRef: async () => ((moved = true), true),
	});
	await assert.rejects(gh.commit({ branch: "main", parent: "p", parentTree: "pt", message: "m", upserts: [], deletes: [] }), isSha256Error);
	assert.equal(moved, false);
});
test("#7 attack/business rule: a full sync against a SHA-256 repository writes nothing and deletes nothing", async () => {
	const { gh, writes } = scripted(SHA256);
	const a = device("A", gh as unknown as FakeGitHub);
	a.fs.put("note.md", "secret\n");
	await assert.rejects(a.sync(), isSha256Error);
	assert.deepEqual(writes, [], "no POST/PUT/PATCH/DELETE reached GitHub");
	assert.equal(a.fs.text("note.md"), "secret\n", "nothing local is touched");
});
test("#7: the refusal message names the cause and the way out, in every language", () => {
	const msg = new SyncError("sha256Repo", { host: "GitHub" }).message;
	assert.match(msg, /SHA-256/);
	assert.match(msg, /SHA-1/);
	for (const lang of ["en", "pt", "es", "de", "fr", "ja", "ko", "zh"]) {
		const src = readFileSync(new URL(`../src/locales/${lang}.ts`, import.meta.url), "utf8");
		const line = src.split("\n").find((l) => l.includes('"err.sha256Repo"'));
		assert.ok(line && line.includes("SHA-256") && line.includes("SHA-1"), lang);
	}
});
