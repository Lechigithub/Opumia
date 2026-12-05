// Render a hand-made Remotion film project (its own entry, its own public folder), silent.
//   npx tsx packages/motion-engine/src/hand/render-film.ts <job-dir> [--frames a-b | --stills t1,t2,… | --sheet from-to]
//   <job-dir>/src/index.ts is the entry, <job-dir>/public the media; writes <job-dir>/picture.mp4 or <job-dir>/stills/*.jpg
//   --entry src/entries/s03.ts   render one scene's own entry (the film agent's scene builders: a broken scene never
//                                breaks another's render); --offset S: film time of the entry's frame 0 (stills and
//                                frames are given in film seconds); --stills-dir, --out, --scale for where and how big
//   a whole film (picture.mp4, or draft.mp4 with --draft) renders through the scene cache (chunks.ts, <job>/render-cache/):
//   only chunks whose sources changed are drawn, the rest reused, all joined by stream copy. --plan: say which chunks
//   would be drawn and stop; --fresh: draw every chunk; --one-pass: the old single render; --chunk-s N: shortest chunk
//   (default 8 s); --concurrency ≤ 3; --cloud: draw the missing chunks on Modal in parallel (paid, the owner's word first;
//   --cloud-local runs the same flow here, for the offline test); --range a-b (with --cloud or the cache): only the chunks
//   that overlap those film seconds, joined to --out (a part: --frames renders here in one pass and ignores --cloud)
import path from "node:path";
import { existsSync, readdirSync, readFileSync, renameSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { bundle } from "@remotion/bundler";
import { openBrowser, renderMedia, renderStill, selectComposition } from "@remotion/renderer";
// --crf: the encoder quality (18 = the platform; the cache test renders at 1 to compare pixels, not encoder noise)
const CRF = Number(process.argv.includes("--crf") ? process.argv[process.argv.indexOf("--crf") + 1] : 18);
// Rec.709 pixels with a Rec.709 label. Remotion's default writes BT.601 pixels with no matrix label, which players read as
// 709 for HD: every strong colour came out shifted (hand Uber 2026-12-02: a designed green of 206 played as 180)
const COLOR = "bt709" as const;
const here = path.dirname(new URL(import.meta.url).pathname);
const job = path.resolve(process.argv[2]!);
const arg = (k: string) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : undefined);
const offset = Number(arg("--offset") ?? 0);
// a full film render (not stills, not one scene's or the mocks' own entry) needs a passing preflight of these sources
// --draft: a half-size render (960 px wide: the size crafts.py reads every frame at) to measure the cut, the camera, the
// words and the sound against the channel (film-tools compare). A third-size draft read 140 words on screen a minute where
// the finished film reads 213 — the reader misses small words in an upscaled 640 px frame (hand Uber 2026-12-02: preflight
// passed, the gate failed at 209 against the channel's 156)
// before the real render — never delivered, so it needs no preflight
const draft = process.argv.includes("--draft");
export const DRAFT_SCALE = 0.5;   // ≥ 960 px wide: crafts.py reads frames at 960
if (!arg("--stills") && !arg("--entry") && !draft && !process.argv.includes("--plan")) {
  const { preflightBlock } = await import("./stamp.js");
  const block = preflightBlock(job), skip = arg("--no-preflight");
  if (block && !skip) { console.error(`render refused: ${block}\n(to render anyway, say why: --no-preflight "<reason>")`); process.exit(3); }
  if (block && skip) { const { appendFileSync } = await import("node:fs"); appendFileSync(path.join(job, "PREFLIGHT_SKIPPED.log"), `${new Date().toISOString()} ${skip} — ${block}\n`); console.log(`preflight skipped: ${skip}`); }
}
// a whole-film draft is for looking at a finished idea, not for tuning: hand Chinese cars took 18 (owner, 2026-12-04). One, one for
// each round of fixes, one for a fault found late; anything more says why
if (draft && !arg("--stills") && !arg("--entry") && !arg("--frames") && !arg("--range") && !process.argv.includes("--plan")) {
  const { draftBlock } = await import("./stamp.js"), b = draftBlock(job);
  if (b && !arg("--more")) { console.error(`draft refused: ${b}\n(for a fault found late, say which: --more "<the fault>")`); process.exit(3); }
}
// what this render draws, taken before it starts: an edit made while it runs must not be counted as drawn
const { pictureStamp, fileId } = await import("./stamp.js");
const drawnFrom = pictureStamp(job);
const url = await bundle({
  entryPoint: path.join(job, arg("--entry") ?? path.join("src", "index.ts")), publicDir: path.join(job, "public"), symlinkPublicDir: true, onProgress: () => {},
  webpackOverride: (cfg) => ({ ...cfg, resolve: { ...(cfg.resolve ?? {}), modules: [...((cfg.resolve?.modules as string[]) ?? ["node_modules"]), path.join(here, "..", "..", "node_modules"), path.join(here, "..", "..", "..", "..", "node_modules")], alias: { ...((cfg.resolve?.alias as Record<string, string>) ?? {}), "@craft": path.join(here, "..", "remotion", "craft.tsx"), "@craft3d": path.join(here, "..", "remotion", "solid.tsx") } } }),
});
const comp = await selectComposition({ serveUrl: url, id: "Film" });
const stills = arg("--stills");
if (stills) {
  const dir = path.resolve(job, arg("--stills-dir") ?? "stills");
  await mkdir(dir, { recursive: true });
  for (const s of stills.split(",")) {
    const frame = Math.max(0, Math.min(comp.durationInFrames - 1, Math.round((Number(s) - offset) * comp.fps)));
    const out = path.join(dir, `t${Number(s).toFixed(2)}.jpg`);
    await renderStill({ composition: comp, serveUrl: url, output: out, frame, imageFormat: "jpeg", jpegQuality: 85, scale: Number(arg("--scale") ?? 0.5) });
    console.log(out);
  }
} else {
  const fr = arg("--frames")?.split("-").map(Number) as [number, number] | undefined;
  if (fr && process.argv.includes("--cloud")) { console.error("--frames renders here in one pass and would ignore --cloud: use --range a-b"); process.exit(2); }
  const part = arg("--range");
  if (part && !arg("--out")) { console.error("--range writes a part of the film: name it with --out"); process.exit(2); }
  const out = path.join(job, arg("--out") ?? (draft ? "draft.mp4" : fr ? `picture_${fr[0]}-${fr[1]}.mp4` : "picture.mp4"));
  const last = comp.durationInFrames - 1;
  // one heavy job at a time on a 16 GB Mac: never more than 3 render tabs (a 4-worker build caused a kernel panic)
  const concurrency = Math.max(1, Math.min(3, Number(arg("--concurrency") ?? 3)));
  const scale = Number(arg("--scale") ?? (draft ? DRAFT_SCALE : 1));
  const t0 = Date.now();
  // a whole film renders through the scene cache (chunks.ts): only the chunks whose sources changed are drawn again
  const chunked = !fr && !arg("--entry") && !process.argv.includes("--one-pass");
  let cache: Awaited<ReturnType<typeof renderChunked>> | null = null;
  if (chunked) cache = await renderChunked(out, scale, concurrency);
  else {
    await renderMedia({ composition: comp, serveUrl: url, codec: "h264", colorSpace: COLOR, outputLocation: out, crf: CRF, muted: true, concurrency, scale, frameRange: fr ? [Math.max(0, Math.round((fr[0] - offset) * comp.fps)), Math.min(last, Math.round((fr[1] - offset) * comp.fps) - 1)] : undefined, onProgress: ({ progress }) => { if (Math.round(progress * 100) % 20 === 0) process.stdout.write(`\r  render ${Math.round(progress * 100)}%`); } });
    console.log("\n" + out);
  }
  // the film's own picture, whole and full size, says which source it is (film-agent/provenance.ts)
  if (path.basename(out) === "picture.mp4" && !arg("--entry") && !fr && !part && !draft && scale === 1 && !process.argv.includes("--plan")) writeFileSync(path.join(job, "picture.stamp.json"), JSON.stringify({ source: drawnFrom, picture: fileId(out), at: new Date().toISOString() }, null, 1));
  if (!arg("--entry") && !process.argv.includes("--plan")) (await import("./stamp.js")).recordStage(job, { stage: draft ? "draft" : "render", kind: draft ? "draft" : fr || part ? "part" : "full", frames: fr ? `${fr[0]}-${fr[1]}` : part ?? "all", seconds: Math.round(fr ? fr[1] - fr[0] : comp.durationInFrames / comp.fps), wallS: Math.round((Date.now() - t0) / 1000), ...(cache ? { chunks: cache.chunks, rerendered: cache.rendered, reused: cache.reused } : {}), preflightSkipped: Boolean(arg("--no-preflight")) });
}

/** The whole film through the scene cache: plan the chunks, key them, draw the missing ones over their frame range of
 *  the whole composition, join them by stream copy. --plan prints what would be drawn and stops; --fresh draws all. */
async function renderChunked(out: string, scale: number, concurrency: number): Promise<{ chunks: number; rendered: number; reused: number }> {
  const { chunkPlan, chunkKeys } = await import("./chunks.js");
  const filmFile = path.join(job, "src", "Film.tsx");
  const chunks = chunkPlan(existsSync(filmFile) ? readFileSync(filmFile, "utf8") : "", comp.durationInFrames, { minS: Number(arg("--chunk-s") ?? 8) });
  const remotionVersion = (JSON.parse(readFileSync(path.join(here, "..", "..", "node_modules", "remotion", "package.json"), "utf8")) as { version: string }).version;
  // --cloud: the missing chunks are drawn on Modal (tools/cloud/modal_render.py), in parallel; a paid run, on the owner's
  // word. Linux Chrome may draw a hair differently from the Mac's, so cloud chunks get keys of their own and a film is
  // never joined from both
  const cloud = process.argv.includes("--cloud");
  const range = arg("--range")?.split("-").map((v) => Number(v) * comp.fps) as [number, number] | undefined;
  const keyed = chunkKeys(job, chunks, { width: comp.width, height: comp.height, fps: comp.fps, durationInFrames: comp.durationInFrames, scale, crf: CRF, codec: "h264", colorSpace: COLOR, remotion: remotionVersion, ...(cloud ? { host: "modal" } : {}) }, { craftDir: path.join(here, "..", "remotion") }).filter((c) => !range || (c.from < range[1] && c.to > range[0]));
  if (!keyed.length) throw new Error(`--range ${arg("--range")}: no chunk of the film there`);
  const dir = path.join(job, "render-cache");
  await mkdir(dir, { recursive: true });
  const file = (k: string) => path.join(dir, `${k}.mp4`);
  const fresh = process.argv.includes("--fresh");
  const todo = keyed.filter((c) => fresh || !existsSync(file(c.key)) || packets(file(c.key)) !== c.to - c.from);
  console.log(`scene cache: ${keyed.length} chunks, ${keyed.length - todo.length} reused, ${todo.length} to render${todo.length ? ` (${todo.map((c) => `${(c.from / comp.fps).toFixed(1)}–${(c.to / comp.fps).toFixed(1)} s`).join(", ")})` : ""}`);
  if (process.argv.includes("--plan")) return { chunks: keyed.length, rendered: todo.length, reused: keyed.length - todo.length };
  if (todo.length && cloud) {
    const manifest = path.join(dir, `cloud-${process.pid}.json`);
    writeFileSync(manifest, JSON.stringify({ job: path.basename(job), bundle: url, public: path.join(job, "public"), chunks: todo.map((c) => ({ from: c.from, to: c.to, key: c.key, files: c.files })), scale, crf: CRF, concurrency: Number(arg("--cloud-tabs") ?? 4), remotion: remotionVersion, out_dir: dir }));
    const py = process.env.OPUMIA_MODAL_PY ?? path.join(process.env.HOME ?? "", ".opumia", "modal-venv", "bin", "python");
    const r = spawnSync(py, ["-I", path.join(here, "..", "..", "..", "..", "tools", "cloud", "modal_render.py"), manifest, ...(process.argv.includes("--cloud-local") ? ["--local"] : [])], { stdio: ["ignore", "inherit", "inherit"] });
    await rm(manifest, { force: true });
    // every chunk that came back is checked and kept (a re-run resumes); a missing or short one fails the render
    const bad: string[] = [];
    for (const c of todo) {
      const part = path.join(dir, `${c.key}.part.mp4`);
      const n = existsSync(part) ? packets(part) : 0;
      if (n === c.to - c.from) renameSync(part, file(c.key)); else { await rm(part, { force: true }); bad.push(`${c.from}-${c.to} (${n} frames)`); }
    }
    if (bad.length || r.status !== 0) throw new Error(`cloud render: ${bad.length} chunk(s) missing or short: ${bad.slice(0, 5).join(", ")}${r.status ? ` (exit ${r.status})` : ""}`);
  } else if (todo.length) {
    // the device scale as renderMedia sets it for its own browser (without it a third-size chunk draws other pixels)
    // a fresh browser every 8 chunks: one browser for every chunk grew until Chrome crashed ("Page crashed!") after
    // 42 of 62 chunks with swap at 3.4 GB (hand Uber 2026-12-02); finished chunks are kept, so a re-run resumes
    let browser = await openBrowser("chrome", { forceDeviceScaleFactor: scale }), used = 0;
    try {
      const total = todo.reduce((a, c) => a + c.to - c.from, 0);
      let done = 0;
      for (const c of todo) {
        if (used++ >= 8) { await browser.close({ silent: true }).catch(() => {}); browser = await openBrowser("chrome", { forceDeviceScaleFactor: scale }); used = 1; }
        const part = path.join(dir, `${c.key}.part.mp4`);
        await renderMedia({ composition: comp, serveUrl: url, codec: "h264", colorSpace: COLOR, outputLocation: part, crf: CRF, muted: true, concurrency, scale, puppeteerInstance: browser, frameRange: [c.from, c.to - 1], onProgress: ({ renderedFrames }) => { const p = Math.round(((done + renderedFrames) / total) * 100); if (p % 10 === 0) process.stdout.write(`\r  render ${p}%`); } });
        const n = packets(part);
        if (n !== c.to - c.from) { await rm(part, { force: true }); throw new Error(`chunk ${c.from}-${c.to} came out with ${n} frames, not ${c.to - c.from}`); }
        renameSync(part, file(c.key));
        done += c.to - c.from;
      }
    } finally { await browser.close({ silent: true }).catch(() => {}); }
  }
  // join: same encoder settings and a keyframe at every chunk start (each chunk is its own stream), so a stream copy
  const now = new Date();
  for (const c of keyed) utimesSync(file(c.key), now, now);
  const list = path.join(dir, `join-${process.pid}.txt`);
  writeFileSync(list, keyed.map((c) => `file '${file(c.key).replace(/'/g, "'\\''")}'`).join("\n") + "\n");
  const tmp = `${out}.join.mp4`;
  const j = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", list, "-c", "copy", "-movflags", "+faststart", tmp], { encoding: "utf8" });
  await rm(list, { force: true });
  if (j.status !== 0) throw new Error(`join failed: ${(j.stderr ?? "").slice(-400)}`);
  const n = packets(tmp);
  const want = range ? keyed.reduce((a, c) => a + c.to - c.from, 0) : comp.durationInFrames;
  if (n !== want) { await rm(tmp, { force: true }); throw new Error(`the joined ${range ? "part" : "film"} has ${n} frames, not ${want}`); }
  renameSync(tmp, out);
  // keep what this render used and anything touched in the last two days (an undone edit finds its chunk again)
  const keep = new Set(keyed.map((c) => `${c.key}.mp4`));
  for (const f of readdirSync(dir)) if (f.endsWith(".mp4") && !keep.has(f) && Date.now() - statSync(path.join(dir, f)).mtimeMs > 2 * 86400e3) await rm(path.join(dir, f), { force: true });
  writeFileSync(path.join(dir, `last-${path.basename(out, ".mp4")}.json`), JSON.stringify({ at: now.toISOString(), out: path.basename(out), scale, chunks: keyed.map((c) => ({ from: c.from, to: c.to, key: c.key, rendered: todo.includes(c) })) }, null, 1));
  console.log("\n" + out);
  return { chunks: keyed.length, rendered: todo.length, reused: keyed.length - todo.length };
}
/** Frames in a file's video stream, by counting packets (demux only, nothing decoded). */
function packets(f: string): number {
  const r = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-count_packets", "-show_entries", "stream=nb_read_packets", "-of", "csv=p=0", f], { encoding: "utf8" });
  return Number((r.stdout ?? "").trim()) || 0;
}
// the bundle links public/ (no copy of every clip per render) and is removed once rendered
if (path.isAbsolute(url) && path.resolve(url).startsWith(path.resolve(tmpdir()))) await rm(url, { recursive: true, force: true }).catch(() => {});
