// Nomes dos eventos que o GitFerry emite no workspace do Obsidian (outros plugins podem escutar).
// Módulo puro: os testes conferem que os nomes seguem o id do plugin.

export const SYNC_START_EVENT = "gitferry:sync-start";
export const SYNC_DONE_EVENT = "gitferry:sync-done";
