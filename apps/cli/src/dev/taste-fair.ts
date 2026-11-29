/**
 * Does the thumbnail taste judge the idea and the finish, or who and what is pictured? Prints, per model:
 *   - its training report and the channel's own thumbnails scored held out (min / p10 / median / max), and how well
 *     their order agrees with the first model's (Spearman);
 *   - probe groups (`label=dir[:regex]`), each as mean score and how many of the channel's held-out thumbnails it beats;
 *   - face swaps (`--swaps <dir>`, files `<target>__<face>.jpg`, made by dev/taste-swaps.ts): for each target
 *     layout, the spread of its score over the faces pasted in, and each face's mean offset from its layout's mean
 *     (a fair measure keeps both small: who is pictured does not decide the score).
 *   OPUMIA_ROOT=… npx tsx apps/cli/src/dev/taste-fair.ts [--swaps out/taste-fair/swaps] [label=dir[:regex] …] -- model.json …
 * No model call; embeddings cached in data/.cache/embed/.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { embedPictures, tasteHeads, type TasteModel } from "@opumia/agents";

const root = process.env.OPUMIA_ROOT ?? process.cwd();
const data = path.join(root, "data");
const argv = process.argv.slice(2);
const sep = argv.indexOf("--");
const pre = sep >= 0 ? argv.slice(0, sep) : argv;
const modelFiles = sep >= 0 ? argv.slice(sep + 1) : [path.join(data, "taste", "magnates-media-thumb.json")];
const si = pre.indexOf("--swaps");
const swapDir = si >= 0 ? pre[si + 1] : undefined;
const groups = pre.filter((_, i) => i !== si && i !== si + 1).map((g) => {
  const [label, rest] = g.split("=") as [string, string];
  const [dir, re] = rest.split(":") as [string, string | undefined];
  const files = readdirSync(dir).filter((f) => /\.(jpe?g|png)$/i.test(f) && (!re || new RegExp(re).test(f))).sort().map((f) => path.join(dir, f));
  return { label, files };
});
const swapFiles = swapDir ? readdirSync(swapDir).filter((f) => f.endsWith(".jpg") && f.includes("__")).sort() : [];
const all = [...groups.flatMap((g) => g.files), ...swapFiles.map((f) => path.join(swapDir!, f))];
const vs = await embedPictures({ root, data, items: all.map((file) => ({ file })) });
const vec = new Map(all.map((f, i) => [f, vs[i]]));
const ms = modelFiles.map((f) => ({ f, m: JSON.parse(readFileSync(f, "utf8")) as TasteModel }));
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const ranks = (xs: number[]) => { const o = xs.map((x, i) => ({ x, i })).sort((a, b) => a.x - b.x); const r = new Array<number>(xs.length); o.forEach((e, k) => (r[e.i] = k)); return r; };
const spearman = (a: number[], b: number[]) => { const ra = ranks(a), rb = ranks(b), ma = mean(ra), mb = mean(rb); let n = 0, da = 0, db = 0; ra.forEach((x, i) => { n += (x - ma) * (rb[i]! - mb); da += (x - ma) ** 2; db += (rb[i]! - mb) ** 2; }); return n / Math.sqrt(da * db); };
const channelHeld = (m: TasteModel) => (m.heldOutReal ?? []).filter((x) => x.id.startsWith(m.channel === "magnates-media" ? "MM-" : "")).sort((a, b) => a.id.localeCompare(b.id));
const base = channelHeld(ms[0]!.m);
for (const { f, m } of ms) {
  const c = m.calibration, held = channelHeld(m), hs = held.map((x) => x.score).sort((a, b) => a - b);
  const q = (p: number) => hs[Math.min(hs.length - 1, Math.floor(hs.length * p))]!;
  const common = held.filter((x) => base.some((b) => b.id === x.id));
  const rho = spearman(common.map((x) => x.score), common.map((x) => base.find((b) => b.id === x.id)!.score));
  console.log(`\n== ${path.basename(f)}  erased ${m.erased?.join("+") ?? "-"}`);
  console.log(`  AUC pro ${m.pro.auc} channel ${m.channelHead.auc} · ours median ${c.ours.median} p90 ${c.ours.p90} · degraded median ${c.degraded.median}`);
  console.log(`  channel held out (n ${hs.length}): min ${q(0)} p10 ${q(0.1)} median ${q(0.5)} max ${hs.at(-1)} · order vs ${path.basename(ms[0]!.f)} ρ ${rho.toFixed(2)}`);
  for (const g of groups) {
    const sc = g.files.flatMap((x) => (vec.get(x) ? [tasteHeads(m, vec.get(x)!).score] : []));
    const beats = sc.map((s) => hs.filter((h) => h < s).length);
    console.log(`  ${g.label.padEnd(22)} n ${String(sc.length).padStart(2)}  mean ${mean(sc).toFixed(1)}  range ${Math.min(...sc).toFixed(1)}–${Math.max(...sc).toFixed(1)}  beats ${Math.round(mean(beats))} of ${hs.length} (best ${Math.max(...beats)})`);
  }
  if (swapFiles.length) {
    const targets = [...new Set(swapFiles.map((x) => x.split("__")[0]!))];
    const faces = [...new Set(swapFiles.map((x) => x.split("__")[1]!.replace(".jpg", "")))].filter((x) => x !== "zzorig");
    const off = new Map(faces.map((x) => [x, [] as number[]]));
    const spreads: number[] = [];
    for (const t of targets) {
      const row = faces.map((fc) => { const v = vec.get(path.join(swapDir!, `${t}__${fc}.jpg`)); return v ? tasteHeads(m, v).score : NaN; });
      const mu = mean(row.filter(Number.isFinite));
      spreads.push(Math.max(...row) - Math.min(...row));
      faces.forEach((fc, k) => off.get(fc)!.push(row[k]! - mu));
    }
    const offs = faces.map((fc) => ({ fc, o: mean(off.get(fc)!) }));
    console.log(`  face swaps: ${targets.length} layouts × ${faces.length} faces · mean spread ${mean(spreads).toFixed(2)} · face offsets ${offs.map((x) => `${x.fc} ${x.o >= 0 ? "+" : ""}${x.o.toFixed(2)}`).join("  ")} · range ${(Math.max(...offs.map((x) => x.o)) - Math.min(...offs.map((x) => x.o))).toFixed(2)}`);
  }
}
