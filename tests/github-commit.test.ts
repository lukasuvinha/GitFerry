import { test } from "node:test";
import assert from "node:assert/strict";
import { GitHub } from "../src/github.ts";
import { NotFastForward } from "../src/remote.ts";

const enc = new TextEncoder();
function client(ffOk = true) {
	const gh = new GitHub(() => ({ token: "t", apiBase: "https://api.github.com", owner: "o", repo: "r" }));
	const calls = { trees: [] as any[][], blobs: 0, commits: 0 };
	let n = 0;
	Object.assign(gh, {
		createTree: async (_base: string, entries: any[]) => (calls.trees.push(entries), `t${n++}`),
		createBlob: async () => (calls.blobs++, `b${n++}`),
		createCommit: async () => (calls.commits++, `c${n++}`),
		updateRef: async () => ffOk,
		getRef: async () => "p",
	});
	return { gh, calls };
}

test("GitHub.commit: inline text, blobs for binary, chained tree chunks, one commit", async () => {
	const { gh, calls } = client();
	const upserts = Array.from({ length: 900 }, (_, i) => ({
		path: `n${i}.md`,
		mode: "100644",
		load: async () => enc.encode(`note ${i}\n`).buffer as ArrayBuffer,
		text: (b: ArrayBuffer) => new TextDecoder().decode(b),
	}));
	upserts.push({ path: "img.png", mode: "100644", load: async () => new Uint8Array([0, 1, 2]).buffer as ArrayBuffer, text: () => null as unknown as string });
	const res = await gh.commit({ branch: "main", parent: "p", parentTree: "pt", message: "m", upserts, deletes: ["old.md"] });
	assert.equal(res.fastForward, true);
	assert.equal(calls.commits, 1);
	assert.equal(calls.blobs, 1, "only the binary needs a blob call");
	assert.ok(calls.trees.length >= 3, "chunked");
	const all = calls.trees.flat();
	assert.equal(all.filter((e) => e.content).length, 900);
	assert.ok(all.some((e) => e.path === "old.md" && e.sha === null));
});

test("GitHub.commit: reuses known blob shas and reports non-fast-forward", async () => {
	const { gh, calls } = client(false);
	await assert.rejects(
		() => gh.commit({ branch: "main", parent: "p", parentTree: "pt", message: "m", upserts: [{ path: "a", mode: "100644", sha: "abc", load: async () => { throw new Error("should not load"); } }], deletes: [] }),
		(e) => e instanceof NotFastForward,
	);
	assert.deepEqual(calls.trees[0], [{ path: "a", mode: "100644", type: "blob", sha: "abc" }]);
});

// Commit fantasma (issue #2): o cliente real avisa o motor com o sha do commit novo DEPOIS de criá-lo e
// ANTES de mover o branch, para o motor gravar o registro pendente. Se o aviso falha, o branch não se move.
test("GitHub.commit: beforeMove gets the new commit after it is created and before the branch is moved", async () => {
	const { gh } = client();
	const order: string[] = [];
	Object.assign(gh, {
		createCommit: async () => (order.push("createCommit"), "c-new"),
		getRef: async () => (order.push("getRef"), "p"),
		updateRef: async (_b: string, sha: string) => (order.push(`updateRef ${sha}`), true),
	});
	await gh.commit({ branch: "main", parent: "p", parentTree: "pt", message: "m", upserts: [], deletes: ["x"], beforeMove: async (sha: string) => void order.push(`beforeMove ${sha}`) });
	assert.deepEqual(order, ["createCommit", "getRef", "beforeMove c-new", "updateRef c-new"]);
});

test("GitHub.commit: when beforeMove fails, the branch is not moved", async () => {
	const { gh } = client();
	let moved = false;
	Object.assign(gh, { updateRef: async () => ((moved = true), true) });
	await assert.rejects(
		() => gh.commit({ branch: "main", parent: "p", parentTree: "pt", message: "m", upserts: [], deletes: ["x"], beforeMove: async () => { throw new Error("disk full"); } }),
		/disk full/,
	);
	assert.equal(moved, false);
});
