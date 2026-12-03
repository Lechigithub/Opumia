// The upload master (hand Emma, 2026-11-29): the gated film rendered again at twice the size (16:9 → 3840×2160,
// 9:16 → 2160×3840) in parts (a long film rendered whole crashes the page near the end), the parts joined without
// re-encoding, the gated mix laid under it unchanged, Rec.709 as rendered, web-optimised, then checked.
// Measured on Emma (10:03): about 10 s of render per film second at --concurrency 4 on the owner's Mac, 1.09 GB.
//   film-tools master [--scale 2] [--part 150] [--concurrency 4] [--cloud: drawn on Modal in parallel, paid]   → film_16x9_4k.mp4 / film_9x16_4k.mp4
import { spawnSync } from "node:child_process";
import { existsSync, renameSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { frameOf, filmPath } from "./plan.js";

/** Film-second ranges of `partS` covering the whole film (the renderer clamps the last one to the last frame). */
export function masterParts(seconds: number, partS = 150): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let a = 0; a < seconds; a += partS) out.push([a, Math.min(Math.ceil(seconds), a + partS)]);
  return out;
}

export type Probe = { width: number; height: number; seconds: number; audio: boolean; primaries: string; transfer: string; matrix: string };
export function probe(file: string): Probe | null {
  const r = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration:stream=codec_type,width,height,color_primaries,color_transfer,color_space", "-of", "json", file], { encoding: "utf8" });
  if (r.status !== 0) return null;
  const j = JSON.parse(r.stdout) as { format?: { duration?: string }; streams?: Array<{ codec_type?: string; width?: number; height?: number; color_primaries?: string; color_transfer?: string; color_space?: string }> };
  const v = j.streams?.find((s) => s.codec_type === "video");
  if (!v) return null;
  return { width: v.width ?? 0, height: v.height ?? 0, seconds: Number(j.format?.duration ?? 0), audio: !!j.streams?.some((s) => s.codec_type === "audio"), primaries: v.color_primaries ?? "", transfer: v.color_transfer ?? "", matrix: v.color_space ?? "" };
}

/** Frames in a file's video stream, by counting packets (demux only). A master's length must match the film's frame for
 *  frame: its duration reads off the sound, so a picture 4 frames short still measured 640.5 s (hand Uber: "-shortest"
 *  on a stream copy cut the last 4 frames). */
export function videoFrames(file: string): number {
  const r = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-count_packets", "-show_entries", "stream=nb_read_packets", "-of", "csv=p=0", file], { encoding: "utf8" });
  return Number((r.stdout ?? "").trim()) || 0;
}

/** What is wrong with a master, against the gated film it was made from (empty = ready to upload). */
export function masterProblems(m: Probe, want: { width: number; height: number; seconds: number }): string[] {
  const p: string[] = [];
  if (m.width !== want.width || m.height !== want.height) p.push(`${m.width}×${m.height}, not ${want.width}×${want.height}`);
  if (Math.abs(m.seconds - want.seconds) > 0.1) p.push(`${m.seconds.toFixed(2)} s, the gated film is ${want.seconds.toFixed(2)} s`);
  if (!m.audio) p.push("no sound");
  if (m.primaries !== "bt709" || m.transfer !== "bt709" || m.matrix !== "bt709") p.push(`colour tagged ${m.primaries || "?"}/${m.transfer || "?"}/${m.matrix || "?"}, not bt709 (YouTube may shift the colours)`);
  return p;
}

/** Join rendered parts (in order) without re-encoding, lay the gated film's sound under them. The colour label is the
 *  renderer's own and is never rewritten here: a join that stamped "bt709" over BT.601 pixels made every colour of hand
 *  Uber's posted master slightly wrong and then passed its own check. A part without the label is refused. */
export function joinMaster(o: { job: string; parts: string[]; film: string; out: string }): { ok: boolean; error?: string } {
  const bad = o.parts.filter((f) => probe(f)?.matrix !== "bt709");
  if (bad.length) return { ok: false, error: `${bad.map((f) => path.basename(f)).join(", ")}: not rendered as Rec.709 (an old render) — render again` };
  const list = path.join(o.job, `${path.basename(o.out, ".mp4")}_parts.txt`);
  writeFileSync(list, o.parts.map((f) => `file '${path.resolve(f).replace(/'/g, "'\\''")}'`).join("\n") + "\n");
  const tmp = o.out.replace(/\.mp4$/, ".tmp.mp4");
  const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", list, "-i", o.film, "-map", "0:v", "-map", "1:a", "-c", "copy",
    "-movflags", "+faststart", tmp], { encoding: "utf8" });
  if (r.status !== 0 || !existsSync(tmp)) return { ok: false, error: (r.stderr ?? "").slice(-800) || "ffmpeg failed" };
  renameSync(tmp, o.out);
  return { ok: true };
}

/** Moments (s) where two renders of one film do not show the same picture (12 moments, compared small). */
export function unlikeFilm(a: string, b: string, seconds: number, min = 24): number[] {
  return Array.from({ length: 12 }, (_, i) => Math.round(seconds * (0.04 + (0.92 * i) / 11) * 24) / 24).filter((t) => {
    const ss = (t + 1 / 96).toFixed(4);
    const r = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-ss", ss, "-i", a, "-ss", ss, "-i", b, "-lavfi", "[0:v]setpts=PTS-STARTPTS,scale=480:270,format=gray[x];[1:v]setpts=PTS-STARTPTS,scale=480:270,format=gray[y];[x][y]psnr", "-frames:v", "1", "-f", "null", "-"], { encoding: "utf8" }).stderr ?? "";
    const v = /average:([\d.]+|inf)/.exec(r)?.[1];
    return v !== "inf" && !(Number(v) >= min);
  });
}

export async function runMaster(o: { root: string; job: string; scale?: number; partS?: number; concurrency?: number; cloud?: boolean; log?: (s: string) => void }): Promise<{ ok: boolean; out: string; problems: string[] }> {
  const log = o.log ?? console.log, scale = o.scale ?? 2, fr = frameOf(o.job), film = filmPath(o.job);
  const out = path.join(o.job, fr.film.replace(/\.mp4$/, `_${scale === 2 ? "4k" : `x${scale}`}.mp4`));
  if (!existsSync(film)) return { ok: false, out, problems: [`no ${fr.film} — mix and pass the gate first`] };
  const pic = path.join(o.job, "picture.mp4");
  if (existsSync(pic) && statSync(pic).mtimeMs > statSync(film).mtimeMs + 1000) return { ok: false, out, problems: [`picture.mp4 is newer than ${fr.film} — mix and gate the current picture first`] };
  // only the film that passed the gate, from the source it passed with (audit 2026-12-03: the master re-rendered whatever
  // the source was, and was compared by size and length only)
  { const { gatedProblem } = await import("./provenance.js"), g = gatedProblem(o.job); if (g) return { ok: false, out, problems: [`${g} — film-tools gate first`] }; }
  const base = probe(film);
  if (!base) return { ok: false, out, problems: [`${fr.film} could not be read`] };
  const parts: string[] = [];
  // --cloud: the whole master through the scene cache, its chunks drawn on Modal in parallel (minutes, not ~4 h; paid)
  if (o.cloud) {
    const f = path.join(o.job, `master_${scale}x_cloud.mp4`), t = Date.now();
    const r = spawnSync("npx", ["tsx", path.join(o.root, "packages/motion-engine/src/hand/render-film.ts"), o.job, "--cloud", "--scale", String(scale), "--out", path.basename(f), "--no-preflight", "upload master of the gated film"], { cwd: o.root, encoding: "utf8", stdio: ["ignore", "inherit", "pipe"], maxBuffer: 1 << 26 });
    if (r.status !== 0 || !existsSync(f)) return { ok: false, out, problems: [`cloud render failed: ${(r.stderr ?? "").slice(-600)}`] };
    log(`rendered in the cloud in ${Math.round((Date.now() - t) / 60000)} min`);
    parts.push(f);
  }
  for (const [a, b] of o.cloud ? [] : masterParts(base.seconds, o.partS ?? 150)) {
    const f = path.join(o.job, `master_${scale}x_${a}-${b}.mp4`);
    parts.push(f);
    // a part already rendered is kept, so a stopped master resumes where it was
    if (existsSync(f) && statSync(f).size > 0 && statSync(f).mtimeMs > statSync(film).mtimeMs) { log(`part ${a}–${b} s already rendered`); continue; }
    const t = Date.now();
    const r = spawnSync("npx", ["tsx", path.join(o.root, "packages/motion-engine/src/hand/render-film.ts"), o.job, "--frames", `${a}-${b}`, "--scale", String(scale), "--concurrency", String(o.concurrency ?? 4), "--out", path.basename(f), "--no-preflight", "upload master of the gated film"], { cwd: o.root, encoding: "utf8", maxBuffer: 1 << 26 });
    if (r.status !== 0 || !existsSync(f)) return { ok: false, out, problems: [`part ${a}–${b} s failed: ${(r.stderr ?? "").slice(-600)}`] };
    log(`part ${a}–${b} s rendered in ${Math.round((Date.now() - t) / 60000)} min`);
  }
  const j = joinMaster({ job: o.job, parts, film, out });
  if (!j.ok) return { ok: false, out, problems: [`join failed: ${j.error}`] };
  const m = probe(out);
  const problems = m ? masterProblems(m, { width: fr.w * scale, height: fr.h * scale, seconds: base.seconds }) : ["the master could not be read"];
  const fm = videoFrames(out), ff = videoFrames(film);
  if (fm !== ff) problems.push(`${fm} frames, the gated film has ${ff}`);
  // and it looks like it: the same moments of both, side by side
  const far = unlikeFilm(out, film, base.seconds);
  if (far.length) problems.push(`the picture differs from the gated film at ${far.slice(0, 5).join(", ")} s`);
  return { ok: problems.length === 0, out, problems };
}
