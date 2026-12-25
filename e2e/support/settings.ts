// Ajudantes da opção "Onde o painel de status abre" (pedido do Lukas, 2026-12-25). A página "This device
// only" é desenhada com as mesmas definições que o plugin entrega ao Obsidian (getSettingDefinitions), num
// contêiner da janela principal. Motivo: no Obsidian 1.16 do PC as configurações abrem numa janela
// separada do sistema, e no celular a abertura tem animação e tempo próprios; o que se testa aqui é o
// código do plugin (os menus e o que eles guardam), não o hospedeiro do Obsidian. Depois de cada escolha
// a página é redesenhada, como o Obsidian faz quando o plugin pede.
import { browser } from "@wdio/globals";

const HOST = "vsg-e2e-settings";

async function render(): Promise<void> {
	await browser.executeObsidian(({ app, obsidian }, host: string) => {
		let el = document.querySelector<HTMLElement>(`.${host}`);
		if (!el) {
			el = document.body.createDiv({ cls: host });
			el.setCssStyles({ position: "fixed", inset: "0", zIndex: "9999", overflow: "auto", background: "var(--background-primary)", padding: "16px" });
		}
		el.empty();
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		const tab = (app as any).setting.pluginTabs.find((t: { id: string }) => t.id === "gitferry");
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		const defs: any[] = tab.getSettingDefinitions();
		const page = defs.find((d) => d.type === "page" && d.name === "This device only");
		for (const group of page.items)
			for (const it of group.items) {
				if (!it.name) continue;
				const st = new obsidian.Setting(el).setName(it.name);
				if (it.desc) st.setDesc(it.desc);
				it.render(st);
			}
	}, HOST);
	await browser.pause(200);
}

/** Abre a página "This device only" do GitFerry. */
export async function openDeviceSettings(): Promise<void> {
	await render();
}

export async function closeSettings(): Promise<void> {
	await browser.executeObsidian((_o, host: string) => document.querySelector(`.${host}`)?.remove(), HOST);
	await browser.pause(200);
}

export type PlaceMenus = {
	/** Menu principal (janela ou painel): valor e opções (valor=texto). */
	main: { value: string; options: string[] } | null;
	/** Menu do lado, que só existe com o painel. */
	side: { value: string; options: string[] } | null;
	desc: string;
	/** Nomes na página (para entender uma falha). */
	names: string[];
};

/** Os menus da opção como estão na página. */
export async function placeMenus(): Promise<PlaceMenus> {
	return browser.executeObsidian((_o, host: string) => {
		const items = [...document.querySelectorAll<HTMLElement>(`.${host} .setting-item`)];
		const find = (name: string) => items.find((e) => e.querySelector(".setting-item-name")?.textContent === name);
		const read = (name: string) => {
			const sel = find(name)?.querySelector<HTMLSelectElement>("select.dropdown:not(.is-measuring)");
			return sel ? { value: sel.value, options: [...sel.options].map((o) => `${o.value}=${o.text}`) } : null;
		};
		const names = items.map((e) => e.querySelector(".setting-item-name")?.textContent ?? "").filter(Boolean);
		return { main: read("Where the status panel opens"), side: read("Panel side"), desc: find("Where the status panel opens")?.querySelector(".setting-item-description")?.textContent ?? "", names };
	}, HOST);
}

/** Escolhe um valor num dos menus da opção, como a pessoa faria, e redesenha a página. */
export async function pick(menu: "Where the status panel opens" | "Panel side", value: string): Promise<void> {
	for (const it of await browser.$$(`.${HOST} .setting-item`)) {
		const name = await it.$(".setting-item-name");
		if (!(await name.isExisting()) || (await name.getText()) !== menu) continue;
		await it.$("select.dropdown:not(.is-measuring)").selectByAttribute("value", value);
		await browser.pause(700);
		await render();
		return;
	}
	throw new Error(`menu não achado: ${menu} · ${JSON.stringify((await placeMenus()).names)}`);
}

export async function storedPlace(): Promise<unknown> {
	return browser.executeObsidian(({ app }) => app.loadLocalStorage("gitferry:statusTab"));
}

/** Últimas linhas do log do sync que falam do lugar do painel. */
export async function placeLog(): Promise<string[]> {
	return browser.executeObsidian(({ app }) => {
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		const p = (app as any).plugins.plugins.gitferry;
		const lines: string[] = p.logLines ?? [];
		return lines.filter((l) => l.includes("Status panel")).slice(-6);
	});
}
