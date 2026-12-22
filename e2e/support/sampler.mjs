// Mede CPU e memória dos processos do Obsidian (Electron: principal e renderizadores) a cada 500 ms,
// lendo /proc. Grava uma linha JSON por amostra: tempo, memória somada (RSS, MB) e CPU (% de um núcleo).
import { readdirSync, readFileSync, appendFileSync } from "node:fs";
const out = process.argv[2];
const HZ = 100;
let prev = new Map();
let prevT = Date.now();
function obsidianPids() {
	const pids = [];
	for (const d of readdirSync("/proc")) {
		if (!/^\d+$/.test(d)) continue;
		try {
			const cmd = readFileSync(`/proc/${d}/cmdline`, "utf8");
			if (/obsidian/i.test(cmd) && !/sampler|wdio|node /.test(cmd.split("\0")[0] + " ")) pids.push(Number(d));
		} catch {}
	}
	return pids;
}
setInterval(() => {
	const now = Date.now();
	const dt = (now - prevT) / 1000;
	let rss = 0;
	let ticks = 0;
	const cur = new Map();
	for (const pid of obsidianPids()) {
		try {
			const stat = readFileSync(`/proc/${pid}/stat`, "utf8").split(") ")[1].split(" ");
			const t = Number(stat[11]) + Number(stat[12]);
			cur.set(pid, t);
			ticks += t - (prev.get(pid) ?? t);
			const m = /VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${pid}/status`, "utf8"));
			if (m) rss += Number(m[1]);
		} catch {}
	}
	prev = cur;
	prevT = now;
	appendFileSync(out, JSON.stringify({ t: now, procs: cur.size, rssMB: Math.round(rss / 1024), cpu: Math.round((ticks / HZ / dt) * 100) }) + "\n");
}, 100);
