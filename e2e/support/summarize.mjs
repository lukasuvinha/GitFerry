// Junta as amostras de recursos com as marcas de início e fim de cada teste e imprime um resumo.
import { readFileSync, existsSync } from "node:fs";
const [res, marks] = process.argv.slice(2);
const lines = (f) => (existsSync(f) ? readFileSync(f, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
const samples = lines(res).filter((s) => s.procs > 0);
const ms = lines(marks);
const stats = (xs) => {
	if (!xs.length) return "sem amostras";
	const r = xs.map((s) => s.rssMB);
	const c = xs.map((s) => s.cpu);
	const avg = (a) => Math.round(a.reduce((x, y) => x + y, 0) / a.length);
	return `memória média ${avg(r)} MB, pico ${Math.max(...r)} MB | CPU média ${avg(c)}%, pico ${Math.max(...c)}% (${xs.length} amostras)`;
};
console.log(`GERAL: ${stats(samples)}`);
for (const m of ms.filter((x) => x.end)) console.log(`${m.name}: ${stats(samples.filter((s) => s.t >= m.start && s.t <= m.end))} | ${m.end - m.start} ms`);
