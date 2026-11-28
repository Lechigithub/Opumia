// Offline proof of the taste polish (packages/agents/src/thumb-polish.ts) on the thumbnail engine itself: an
// agent-style design of the Eiffel thumbnail is rendered, polished, and the trained taste before/after printed.
//   npx tsx apps/cli/src/dev/thumb-polish-test.ts [job=out/hand-eiffel]
// No paid API is called. Writes out/_polish-test/.
import { copyFile, mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { layoutVariants, polishThumbnail, type PolishSpec } from "@opumia/agents";
import { renderThumbnailScene } from "@opumia/motion-engine";
import { run } from "@opumia/senses";

const root = process.cwd();
const job = process.argv[2] ?? "out/hand-eiffel";
const dir = path.resolve("out/_polish-test");
const pub = path.join(dir, "public");
await mkdir(path.join(pub, "pic"), { recursive: true });
const files = ["paris_sunset_5.jpg", "tophat_cut.png", "eiffel_tower_cut.png", "note100_front.png"];
for (const f of files) await copyFile(path.join(job, "public", "img", f), path.join(pub, "pic", f));
const slots = Object.fromEntries(files.map((f, i) => [String(i), `pic/${f}`]));
const pics = [
  { aspect: 2560 / 1707, face: false, kind: "photo" },
  { aspect: 908 / 994, face: true, kind: "cutout" },
  { aspect: 0.62, face: false, kind: "cutout" },
  { aspect: 2.3, face: false, kind: "cutout" },
];
const el = (o: Record<string, unknown>) => ({ rot: 0, z: 0.5, at: 0, enter: "fade", ...o });
// a typical first draft: the hero mid-size and centred, the towers either side, notes, the turn in words
const spec = {
  shotId: "thumbnail", idea: "the con man who sold the Eiffel Tower twice", backdrop: "world", dim: 0.3,
  camera: { fromScale: 1, toScale: 1, fromX: 0.5, toX: 0.5, fromY: 0.5, toY: 0.5 },
  elements: [
    el({ type: "cutout", slot: 2, x: 0.0, y: 0.08, w: 0.22, shadow: true, glowColor: "#ffc060", glowSize: 0.8 }),
    el({ type: "cutout", slot: 2, x: 0.78, y: 0.08, w: 0.22, shadow: true, glowColor: "#ffc060", glowSize: 0.8 }),
    el({ type: "cutout", slot: 3, x: 0.02, y: 0.7, w: 0.26, rot: 14, shadow: true }),
    el({ type: "cutout", slot: 3, x: 0.72, y: 0.68, w: 0.28, rot: -16, shadow: true }),
    el({ type: "cutout", slot: 1, x: 0.31, y: 0.12, w: 0.38, shadow: true }),
    el({ type: "text", text: "SOLD TWICE", role: "display", x: 0.25, y: 0.02, w: 0.5, size: 0.13, align: "center", color: "text", font: "heavy_sans", letter: "label_box", fill: "#ffffff", boxFill: "#d0021b" }),
  ],
};
const finish = { background: { slot: 0, blur: 3, x: 0.5, y: 0.55 }, vignette: 0.4, grade: { contrast: 1.12, saturation: 1.35, warmth: 0.3 } };
// the same render publish.ts hands the packaging agent: 2× then down with lanczos, unsharp, grain
let fresh = true;
const render = async (s: unknown, out: string) => {
  const big = out.replace(/\.jpg$/, ".2x.png");
  await renderThumbnailScene({ publicDir: pub, spec: s, slots, finish, width: 2560, height: 1440, out: big, fresh, log: () => {} });
  fresh = false;
  await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", big, "-vf", "scale=1280:720:flags=lanczos,unsharp=5:5:0.85:5:5:0,noise=alls=7:allf=t", "-q:v", "2", "-frames:v", "1", "-update", "1", out]);
  await rm(big, { force: true });
};
const base = path.join(dir, "draft.jpg");
await render(spec, base);
console.log(`layouts to try: ${layoutVariants(spec as unknown as PolishSpec, pics).map((v) => v.name).join(" | ")}`);
const t0 = Date.now();
const r = await polishThumbnail({ root, data: path.join(root, "data"), channel: "magnates-media", dir: path.join(dir, "polish"), base, spec: spec as unknown as PolishSpec, pics, render, log: console.log });
if (!r) throw new Error("no taste model");
await copyFile(r.file, path.join(dir, "polished.jpg"));
console.log(`draft ${r.before} → polished ${r.after} in ${Math.round((Date.now() - t0) / 1000)} s: ${r.changed.join("; ") || "unchanged"}`);
console.log(`→ ${path.join(dir, "draft.jpg")}, ${path.join(dir, "polished.jpg")}`);
