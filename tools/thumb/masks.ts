// Subject masks for thumbnail measures: `npx tsx tools/thumb/masks.ts <out_dir> <img> …` → <out_dir>/<name>.png per
// image (skipped when already there), one JSON line each. Names come from the caller (tools/referee/thumb_crafts.py).
import { existsSync } from "node:fs";
import path from "node:path";
import { subjectMask } from "../../packages/senses/src/cutout.js";

const [outDir, ...pairs] = process.argv.slice(2);
for (const pair of pairs) {
  const [img, name] = pair.split("::") as [string, string];
  const out = path.join(outDir!, `${name}.png`);
  if (existsSync(out)) { console.log(JSON.stringify({ img, mask: out, cached: true })); continue; }
  try { const r = await subjectMask(img, out, path.join(process.cwd(), "data")); console.log(JSON.stringify({ img, mask: out, coverage: r.coverage })); }
  catch (e) { console.log(JSON.stringify({ img, error: String(e).slice(0, 160) })); }
}
