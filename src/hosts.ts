// O único host do GitFerry: GitHub (github.com). Instruções de token e a fábrica do cliente.

import { classicTokenUrl, fineGrainedTokenUrl, GITHUB_API, webBase } from "./auth.ts";
import { t } from "./i18n.ts";
import { SyncError } from "./errors.ts";
import { GitHub } from "./github.ts";
import type { GitHubConfig } from "./github.ts";
import type { Remote } from "./remote.ts";
import type { Provider } from "./types.ts";

export type HostKind = Provider;


export interface HostInfo {
	label: string;
	defaultApi: string;
	tokenSteps(apiBase: string, vault: string): { text: string; link?: { label: string; href: string } }[];
}

export const HOSTS: Record<HostKind, HostInfo> = {
	github: {
		label: "GitHub",
		defaultApi: GITHUB_API,
		tokenSteps: (api, vault) => [
			{ text: t("hs.gh1"), link: { label: t("hs.gh1Link"), href: fineGrainedTokenUrl(api, vault) } },
			{ text: t("hs.gh2") },
			{ text: t("hs.gh3") },
			{ text: t("hs.gh4"), link: { label: t("hs.gh4Link"), href: classicTokenUrl(api) } },
		],
	},
};

/**
 * Cliente do repositório. O `apiBase` vindo da configuração é ignorado de propósito e trocado por
 * github.com: assim nenhum data.json adulterado, link ou valor antigo consegue mandar o token para
 * outro servidor (defesa em profundidade; a configuração nem oferece mais esse campo).
 */
export function makeRemote(kind: HostKind, cfg: () => GitHubConfig): Remote {
	// Nunca cair em outro host: data.json antigo pode citar hosts removidos (GitLab, Gitea, Bitbucket...).
	if (kind !== "github") throw new SyncError("unsupportedHost", { host: String(kind) });
	return new GitHub(() => ({ ...cfg(), apiBase: GITHUB_API }));
}

export { GITHUB_API, webBase };
