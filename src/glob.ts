// gitignore-style pattern matching. Supports *, **, ?, trailing "/" for folders, leading "/" to anchor
// at the vault root, "!" to re-include (the last matching pattern wins), "\!" and "\#" for literal
// characters, and "#" comments. Brackets are literal (folder names like "Team [Acme]" are common), so
// there are no [abc] character classes. Pure module.

function toRegexBody(p: string): string {
	let out = "";
	for (let i = 0; i < p.length; i++) {
		const c = p[i];
		if (c === "*") {
			if (p[i + 1] === "*") {
				if (p[i + 2] === "/") {
					out += "(?:.*/)?";
					i += 2;
				} else {
					out += ".*";
					i += 1;
				}
			} else {
				out += "[^/]*";
			}
		} else if (c === "?") {
			out += "[^/]";
		} else if (c === "\\" && i + 1 < p.length) {
			const next = p[++i];
			out += /[\\^$+.()|{}[\]*?]/.test(next) ? "\\" + next : next;
		} else if ("\\^$+.()|{}[]".includes(c)) {
			out += "\\" + c;
		} else {
			out += c;
		}
	}
	return out;
}

const SLASH = 47;
/** Peças do comparador linear; um número >= 0 é um caractere literal (código UTF-16, como na regex). */
const ONE = -1; // ?    um caractere, menos "/"
const STAR = -2; // *    qualquer trecho sem "/"
const GLOB = -3; // **   qualquer trecho
const DIRS = -4; // **/  nenhuma ou várias pastas

function tokens(p: string): number[] {
	const out: number[] = [];
	for (let i = 0; i < p.length; i++) {
		if (p[i] === "*") {
			if (p[i + 1] !== "*") out.push(STAR);
			else if (p[i + 2] === "/") {
				out.push(DIRS);
				i += 2;
			} else {
				out.push(GLOB);
				i += 1;
			}
		} else if (p[i] === "?") out.push(ONE);
		else {
			if (p[i] === "\\" && i + 1 < p.length) i++;
			out.push(p.charCodeAt(i));
		}
	}
	return out;
}

/** O maior trecho literal do padrão: um caminho sem ele nunca casa, e procurar um texto é quase de graça. */
function longestLiteral(toks: number[]): string {
	let best = "";
	let cur = "";
	for (const k of toks) {
		cur = k >= 0 ? cur + String.fromCharCode(k) : "";
		if (cur.length > best.length) best = cur;
	}
	return best;
}

/**
 * EXT-10: compara sem voltar atrás. Uma regex com vários curingas tenta todas as combinações de onde cada
 * um termina, e um padrão curto num .gitignore vindo do repositório travava o app. Aqui o caminho é lido
 * uma vez, guardando o conjunto de posições do padrão ainda possíveis: custo = tamanho do caminho x do padrão.
 */
function linearMatcher(p: string, anchored: boolean): (path: string) => boolean {
	const toks = tokens(p);
	const m = toks.length;
	const literal = longestLiteral(toks);
	// 0 = impossível; 1 = no meio de um "**/"; 2 = chegou agora (curingas podem ser vazios: segue adiante).
	let cur = new Uint8Array(m + 1);
	let next = new Uint8Array(m + 1);
	const enter = (set: Uint8Array, at: number) => {
		for (let i = at; set[i] !== 2; i++) {
			set[i] = 2;
			if (i === m || toks[i] > STAR) return;
		}
	};
	return (path: string) => {
		if (literal && !path.includes(literal)) return false;
		cur.fill(0);
		enter(cur, 0);
		for (let n = 0; n < path.length; n++) {
			const c = path.charCodeAt(n);
			// O padrão inteiro casou com uma pasta: tudo dentro dela também casa.
			if (c === SLASH && cur[m]) return true;
			// Limpar à mão: para vetores tão curtos, chamar fill() a cada caractere custa mais que o resto.
			for (let i = 0; i <= m; i++) next[i] = 0;
			for (let i = 0; i < m; i++) {
				if (!cur[i]) continue;
				const k = toks[i];
				if (k >= 0) {
					if (k === c) enter(next, i + 1);
				} else if (k === ONE) {
					if (c !== SLASH) enter(next, i + 1);
				} else if (k === STAR) {
					if (c !== SLASH) enter(next, i);
				} else if (k === GLOB) enter(next, i);
				else {
					if (!next[i]) next[i] = 1;
					if (c === SLASH) enter(next, i + 1);
				}
			}
			// Sem "/" no padrão, ele pode começar em qualquer pasta.
			if (!anchored && c === SLASH) enter(next, 0);
			[cur, next] = [next, cur];
		}
		return cur[m] !== 0;
	};
}

/** Quantos curingas de tamanho variável o padrão tem. Com um só, a regex é rápida e segura. */
const loops = (p: string) => tokens(p).filter((k) => k <= STAR).length;

export function compileGlobs(lines: string[]): (path: string) => boolean {
	const rules: { test: (path: string) => boolean; negate: boolean }[] = [];
	for (const raw of lines) {
		let p = raw.trim();
		if (!p || p.startsWith("#")) continue;
		const negate = p.startsWith("!");
		if (negate) p = p.slice(1);
		else if (p.startsWith("\\!") || p.startsWith("\\#")) p = p.slice(1);
		if (p.endsWith("/")) p = p.slice(0, -1);
		const anchored = p.startsWith("/") || p.includes("/");
		if (p.startsWith("/")) p = p.slice(1);
		if (!p) continue;
		if (loops(p) > 1) {
			rules.push({ test: linearMatcher(p, anchored), negate });
			continue;
		}
		const body = toRegexBody(p);
		const re = new RegExp(anchored ? `^${body}(?:/.*)?$` : `(?:^|.*/)${body}(?:/.*)?$`);
		rules.push({ test: (path) => re.test(path), negate });
	}
	if (!rules.some((r) => r.negate)) return (path: string) => rules.some((r) => r.test(path));
	return (path: string) => {
		let hit = false;
		for (const r of rules) if (r.test(path)) hit = !r.negate;
		return hit;
	};
}

/** Tamanho máximo das regras de todos os .gitignore do vault, somadas (sem comentários nem linhas vazias). */
export const MAX_GITIGNORE_CHARS = 128 * 1024;

/** True quando as regras juntas são grandes demais: mesmo comparando rápido, milhares de regras travam. */
export function gitignoreTooLarge(lines: string[]): boolean {
	let n = 0;
	for (const l of lines) {
		const s = l.trim();
		if (s && !s.startsWith("#")) n += s.length + 1;
	}
	return n > MAX_GITIGNORE_CHARS;
}

/**
 * Rewrites the lines of a .gitignore found in folder `dir` so they only apply inside it, as git does:
 * a pattern with a slash (other than a trailing one) is relative to that folder, one without matches
 * at any depth below it. Comments and blank lines are dropped; "!" re-includes are kept.
 */
export function scopeGitignore(dir: string, lines: string[]): string[] {
	const base = dir.replace(/^\/+|\/+$/g, "");
	if (!base) return lines;
	const out: string[] = [];
	for (const raw of lines) {
		const line = raw.trim();
		if (!line || line.startsWith("#")) continue;
		const neg = line.startsWith("!") ? "!" : "";
		let p = neg ? line.slice(1) : line;
		if (p.startsWith("\\!") || p.startsWith("\\#")) p = p.slice(1);
		const anchored = p.replace(/\/+$/, "").includes("/");
		out.push(anchored ? `${neg}/${base}/${p.replace(/^\/+/, "")}` : `${neg}/${base}/**/${p}`);
	}
	return out;
}
