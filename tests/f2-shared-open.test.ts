// Pastas compartilhadas sem criptografia (021 §1, decisão do Lukas: "existe com aviso de sem criptografia").
// Hoje toda pasta compartilhada vai em texto puro para o repositório dela, mesmo com o cofre cifrado.
// Estes testes cobrem as regras puras por trás do selo e da confirmação ao adicionar ou confirmar:
// quantos arquivos saem do perímetro cifrado, qual aviso mostrar e quando é preciso digitar o nome
// da pasta (repositório público ou de visibilidade desconhecida).
import { test } from "node:test";
import assert from "node:assert/strict";
import { countFilesInFolder, mustTypeFolderName, openFolderWarningKey, typedFolderNameMatches } from "../src/shared-open.ts";

const vault = ["Diario.md", "Work/plan.md", "Work/sub/notes.md", "Work2/other.md", "Projetos/Work/x.md", "work/lower.md", "Work.md"];

// ---------- caminho feliz ----------

test("shared open: counts only the files inside the folder (and its subfolders)", () => {
	assert.equal(countFilesInFolder("Work", vault), 2);
	assert.equal(countFilesInFolder("Projetos/Work", vault), 1);
});

test("shared open: the warning is stronger when the vault itself is encrypted", () => {
	assert.equal(openFolderWarningKey(true), "sh.openWarnEnc");
	assert.equal(openFolderWarningKey(false), "sh.openWarn");
});

test("shared open: a private repository needs no typed confirmation; the exact folder name confirms", () => {
	assert.equal(mustTypeFolderName("private"), false);
	assert.equal(mustTypeFolderName("public"), true);
	assert.equal(typedFolderNameMatches("Work", "Work"), true);
	assert.equal(typedFolderNameMatches("Work", "  Work  "), true, "spaces around are forgiven");
});

// ---------- entradas ruins ----------

test("shared open: a sibling with the same prefix, a nested folder or other case is not counted", () => {
	// "Work2/", "Projetos/Work/", "work/" e "Work.md" não estão dentro de "Work/".
	assert.equal(countFilesInFolder("Work", ["Work2/a.md", "Projetos/Work/b.md", "work/c.md", "Work.md"]), 0);
});

test("shared open: slashes around the folder name do not change the count; an empty name counts nothing", () => {
	assert.equal(countFilesInFolder("/Work/", vault), 2);
	assert.equal(countFilesInFolder("", vault), 0, "an empty folder name must never count the whole vault");
	assert.equal(countFilesInFolder("/", vault), 0);
});

test("shared open: empty or different typed names do not confirm", () => {
	assert.equal(typedFolderNameMatches("Work", ""), false);
	assert.equal(typedFolderNameMatches("", ""), false);
	assert.equal(typedFolderNameMatches("Work", "work"), false, "case matters: it is a different folder");
	assert.equal(typedFolderNameMatches("Work", "Work/"), false);
});

// ---------- ataque ----------

test("shared open: unknown visibility is treated as public (typing required)", () => {
	// Se não deu para ler o repositório, não dá para afirmar que é privado.
	assert.equal(mustTypeFolderName("unknown"), true);
});

test("shared open: invisible characters or look-alike letters do not pass the typed confirmation", () => {
	assert.equal(typedFolderNameMatches("Work", "Wo​rk"), false, "zero-width space");
	assert.equal(typedFolderNameMatches("Work", "Wоrk"), false, "Cyrillic o");
	// A mesma palavra em outra forma Unicode (NFD) é a mesma pasta para o usuário: aceita.
	assert.equal(typedFolderNameMatches("Diário", "Diário"), true);
});
