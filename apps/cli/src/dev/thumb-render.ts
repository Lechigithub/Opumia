// Render a thumbnail from a spec file with the platform's thumbnail renderer (the packaging agent's own: cut-outs with
// retouch, textures, glow and light matching; the channel's lettering; background, pattern, overlays, grade).
//   npx tsx apps/cli/src/dev/thumb-render.ts <spec.json> <out.jpg>
// spec.json: { publicDir, spec: { camera, elements }, finish?, slots: { "<n>": "<path inside publicDir>" } }
// No paid API is called.
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderThumbnailScene } from "@opumia/motion-engine";

const [specFile, out] = process.argv.slice(2);
if (!specFile || !out) throw new Error("usage: thumb-render.ts <spec.json> <out.jpg>");
const j = JSON.parse(readFileSync(specFile, "utf8")) as { publicDir: string; spec: Record<string, unknown>; finish?: Record<string, unknown>; slots: Record<string, string> };
const base = path.dirname(path.resolve(specFile));
await renderThumbnailScene({
  publicDir: path.resolve(base, j.publicDir),
  spec: { shotId: "thumbnail", idea: "thumbnail", backdrop: "world", camera: { fromScale: 1, toScale: 1, fromX: 0.5, toX: 0.5, fromY: 0.5, toY: 0.5 }, ...j.spec } as never,
  finish: j.finish as never,
  slots: j.slots,
  out: path.resolve(out),
  fresh: true,
  log: () => {},
});
console.log(`rendered ${out}`);
