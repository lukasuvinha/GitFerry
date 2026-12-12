// Fase 2, T2: segunda trava, no ponto único de gravação (VaultIO). Se um bug no escopo deixar passar
// um caminho de código de plugin, a gravação recusa mesmo assim (defesa em profundidade).
import { test } from "node:test";
import assert from "node:assert/strict";
import { writeBlocked } from "../src/config-guard.ts";
import { VaultIO } from "../src/io.ts";
import { SyncError } from "../src/errors.ts";
import { FakeFS } from "./support/fakes.ts";

const buf = (s: string) => new TextEncoder().encode(s).buffer;

test("write guard: notes, settings and plugin JSON files (incl. conflict copies) may be written", () => {
	for (const p of ["note.md", ".obsidian/app.json", ".obsidian/plugins/dataview/data.json", ".obsidian/plugins/dataview/data (conflict A 2026-12-12 1000).json"]) {
		assert.equal(writeBlocked(p, ".obsidian"), false, p);
	}
});

test("write guard: plugin code and GitFerry's folder are refused, whatever the spelling", () => {
	for (const p of [".obsidian/plugins/x/main.js", ".obsidian/plugins/x/MAIN.JS", ".OBSIDIAN/Plugins/x/main.js", ".obsidian/plugins/x/w.wasm", ".obsidian/plugins/x/sub/a.json", ".obsidian/plugins/x/main.js.", ".obsidian/plugins/gitferry/data.json", ".obsidian/plugins/GITFERRY/x.json"]) {
		assert.equal(writeBlocked(p, ".obsidian"), true, p);
	}
});

test("attack: VaultIO refuses to write or rename into plugin code even if asked directly", async () => {
	const fs = new FakeFS();
	const io = new VaultIO(fs.app());
	await assert.rejects(io.write(".obsidian/plugins/x/main.js", buf("evil()")), (e) => e instanceof SyncError && e.code === "configCodeBlocked");
	assert.equal(fs.files.has(".obsidian/plugins/x/main.js"), false);
	fs.put("Notes/payload.js", "evil()");
	await assert.rejects(io.rename("Notes/payload.js", ".obsidian/plugins/x/main.js"), (e) => e instanceof SyncError && e.code === "configCodeBlocked");
	assert.equal(fs.files.has(".obsidian/plugins/x/main.js"), false);
	await io.write(".obsidian/plugins/x/data.json", buf("{}"));
	assert.equal(fs.text(".obsidian/plugins/x/data.json"), "{}");
});
