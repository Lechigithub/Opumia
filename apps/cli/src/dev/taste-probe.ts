/**
 * Probe the thumbnail taste model with labelled pictures it never saw: prints score, pro and channel heads per picture
 * and the mean per category (the file name's part before "__", e.g. `vid_dark__emma_calm.jpg` → `vid_dark`).
 *   npx tsx apps/cli/src/dev/taste-probe.ts <dir> [model.json …]      (default: data/taste/<channel>-thumb.json)
 * No model call; embeddings are cached in data/.cache/embed/.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { embedPictures, tasteHeads, type TasteModel } from "@opumia/agents";

const root = process.env.OPUMIA_ROOT ?? process.cwd();
const data = path.join(root, "data");
const [dir, ...models] = process.argv.slice(2);
if (!dir) throw new Error("taste-probe <dir> [model.json …]");
const files = readdirSync(dir).filter((f) => /\.(jpe?g|png)$/i.test(f)).sort();
const ms = (models.length ? models : [path.join(data, "taste", "magnates-media-thumb.json")]).map((f) => ({ f, m: JSON.parse(readFileSync(f, "utf8")) as TasteModel }));
const vs = await embedPictures({ root, data, items: files.map((f) => ({ file: path.join(dir, f) })) });
const cat = (f: string) => (f.includes("__") ? f.split("__")[0]! : "-");
const r1 = (x: number) => x.toFixed(1).padStart(4);
console.log(`${"picture".padEnd(44)} ${ms.map((_, i) => `m${i} score  pro   ch `).join(" | ")}`);
const acc = new Map<string, number[][]>();
files.forEach((f, i) => {
  const v = vs[i];
  if (!v) return;
  const row = ms.map(({ m }) => tasteHeads(m, v));
  console.log(`${f.slice(0, 44).padEnd(44)} ${row.map((h) => `${r1(h.score)}  ${h.pro.toFixed(2)}  ${h.channel.toFixed(2)}`).join(" | ")}`);
  const a = acc.get(cat(f)) ?? acc.set(cat(f), ms.map(() => [])).get(cat(f))!;
  row.forEach((h, k) => a[k]!.push(h.score));
});
console.log("\nmean per category:");
for (const [c, a] of [...acc].sort()) console.log(`  ${c.padEnd(16)} n ${String(a[0]!.length).padStart(2)}  ${a.map((xs, k) => `m${k} ${r1(xs.reduce((s, x) => s + x, 0) / xs.length)}`).join("  ")}`);
ms.forEach(({ f }, k) => console.log(`m${k} = ${f}`));
