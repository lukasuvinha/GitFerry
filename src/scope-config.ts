// What parts of the settings folder ({config}, usually .obsidian) are synced. Turned into exclude
// patterns that run before the user's own patterns, so the user's excludes always win. Pure module.
//
// Código de plugin (main.js, manifest.json, styles.css e qualquer outro arquivo de uma pasta de
// plugin) nunca sincroniza, nem a pasta do GitFerry: isso é regra fixa em config-guard.ts, não opção
// daqui. O data.json de plugins só sincroniza com criptografia (também em config-guard.ts).

/** Por plugin: sincronizar as configurações (data.json) ou nada. */
export type PluginSyncMode = "settings" | "none";

export interface ConfigSync {
	/** appearance.json and themes/ */
	appearance: boolean;
	/** CSS snippets (snippets/) */
	snippets: boolean;
	/** hotkeys.json */
	hotkeys: boolean;
	/** Other top-level settings: app.json, core-plugins.json, graph.json, … */
	core: boolean;
	/** community-plugins.json: which community plugins are turned on */
	pluginList: boolean;
	/** Plugin settings: data.json (only with encryption, see config-guard.ts) */
	pluginSettings: boolean;
	/** Per-plugin overrides by plugin id (folder name). */
	plugins: Record<string, PluginSyncMode>;
}

export const DEFAULT_CONFIG_SYNC: ConfigSync = {
	appearance: true,
	snippets: true,
	hotkeys: true,
	core: true,
	pluginList: true,
	pluginSettings: true,
	plugins: {},
};

const BOOL_KEYS = ["appearance", "snippets", "hotkeys", "core", "pluginList", "pluginSettings"] as const;

/**
 * Fills in missing fields (older data.json, a setup link, another version) and keeps only known ones:
 * valores antigos como pluginCode/installFromReleases somem. Modos antigos por plugin: "all" vira
 * "settings" (o código não sincroniza mais) e "code" vira "none".
 */
export function normalizeConfigSync(input: object | undefined): ConfigSync {
	const c = input as Partial<Record<string, unknown>> | undefined;
	const out: ConfigSync = { ...DEFAULT_CONFIG_SYNC, plugins: {} };
	for (const k of BOOL_KEYS) if (typeof c?.[k] === "boolean") out[k] = c[k];
	const plugins = c?.plugins && typeof c.plugins === "object" ? (c.plugins as Record<string, unknown>) : {};
	for (const [id, mode] of Object.entries(plugins)) {
		if (!/^[\w.-]+$/.test(id)) continue;
		if (mode === "settings" || mode === "all") out.plugins[id] = "settings";
		else if (mode === "none" || mode === "code") out.plugins[id] = "none";
	}
	return out;
}

/** Exclude patterns ({config} placeholder, anchored) for the parts of the settings folder that stay local. */
export function configPatterns(input: Partial<ConfigSync> | undefined): string[] {
	const c = normalizeConfigSync(input);
	const out: string[] = [];
	const cfg = (p: string) => `/{config}/${p}`;
	if (!c.core) {
		// Every top-level settings file, then bring back the ones that have their own switch.
		out.push(cfg("*.json"));
		if (c.appearance) out.push("!" + cfg("appearance.json"));
		if (c.hotkeys) out.push("!" + cfg("hotkeys.json"));
		if (c.pluginList) out.push("!" + cfg("community-plugins.json"));
	}
	if (!c.appearance) out.push(cfg("appearance.json"), cfg("themes/"));
	if (!c.snippets) out.push(cfg("snippets/"));
	if (!c.hotkeys) out.push(cfg("hotkeys.json"));
	if (!c.pluginList) out.push(cfg("community-plugins.json"));
	if (!c.pluginSettings) out.push(cfg("plugins/*/data.json"));
	// Per-plugin choices come last among these, so they override the switches above.
	for (const [id, mode] of Object.entries(c.plugins).sort(([a], [b]) => a.localeCompare(b))) {
		out.push((mode === "settings" ? "!" : "") + cfg(`plugins/${id}/data.json`));
	}
	return out;
}
