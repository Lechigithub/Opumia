// Calibration of the crafts predicted from source (film-agent/craft-predict.ts): every film of ours with a measured
// comparison (out/<job>/COMPARE.json, from film-tools compare on its draft) is predicted again from its source and set
// beside what was measured. A prediction is kept ("source") only where it lands within a quarter of the channel's
// 10–90 % band of the measured value on every film; the rest stay "render only". Reads out/ only, writes nothing there.
//   npx tsx apps/cli/src/dev/craft-predict-calibrate.ts [--ts]     (--ts: print the CALIBRATION table for the code)
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { craftRows, dataRoot } from "../film-agent/craft-predict.js";

const out = path.join(dataRoot(), "out");
type Gap = { key?: string; measure: string; ours: number; channel: { p10?: number | null; p90?: number | null } };
const acc = new Map<string, { errs: number[]; tol: number; films: string[]; lines: string[] }>();
for (const job of existsSync(out) ? readdirSync(out) : []) {
  const dir = path.join(out, job), cmp = path.join(dir, "COMPARE.json");
  if (!existsSync(cmp) || !existsSync(path.join(dir, "src"))) continue;
  const rep = JSON.parse(readFileSync(cmp, "utf8")) as { gaps: Gap[]; video?: string };
  const video = path.join(dir, rep.video ?? "draft.mp4"), film = path.join(dir, "src", "Film.tsx");
  const stale = existsSync(video) && existsSync(film) && statSync(film).mtimeMs > statSync(video).mtimeMs ? ` (source edited ${Math.round((statSync(film).mtimeMs - statSync(video).mtimeMs) / 60000)} min after the measured draft)` : "";
  console.log(`${job}${stale}`);
  for (const r of craftRows(dir).rows) {
    const g = rep.gaps.find((x) => (x.key && x.key === r.key) || x.measure === r.measure);
    if (!g || g.channel.p10 == null || g.channel.p90 == null) continue;
    const tol = 0.25 * (g.channel.p90 - g.channel.p10), err = r.value - g.ours;
    const a = acc.get(r.key) ?? { errs: [], tol, films: [], lines: [] };
    a.errs.push(err); a.films.push(job); a.tol = tol; acc.set(r.key, a);
    console.log(`  ${r.key.padEnd(22)} predicted ${String(r.value).padEnd(9)} measured ${String(g.ours).padEnd(9)} error ${(err >= 0 ? "+" : "") + err.toFixed(3)} (tolerance ${tol.toFixed(3)}) → ${Math.abs(err) <= tol ? "source" : "render only"}`);
  }
}
const table = Object.fromEntries([...acc].map(([k, a]) => { const worst = a.errs.reduce((m, e) => (Math.abs(e) > Math.abs(m) ? e : m), 0); return [k, { status: a.errs.every((e) => Math.abs(e) <= a.tol) ? "source" : "render", err: Number(worst.toFixed(3)), tol: Number(a.tol.toFixed(3)), films: a.films }]; }));
if (process.argv.includes("--ts")) console.log(JSON.stringify(table, null, 0).replace(/\},"/g, '},\n  "'));
