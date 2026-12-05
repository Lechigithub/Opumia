// One minute of the film, rendered at draft size with its finished sound, before the rest is built or rendered.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { plannedLength } from "./preflight.js";
import { REVIEW } from "./review.js";

/** Where the sample sits: the middle of the film, at a sentence's start (the opening is judged on its own by everything else). */
export function sampleStart(job: string, length: number): number {
  const want = Math.max(0, Math.min(length - REVIEW.stretchS, length * 0.45));
  try {
    const s = (JSON.parse(readFileSync(path.join(job, "timed-script.json"), "utf8")) as { segments: Array<{ startS: number }> }).segments.map((x) => x.startS).filter((t) => t <= length - Math.min(REVIEW.stretchS, length));
    return Math.max(0, Math.floor((s.sort((a, b) => Math.abs(a - want) - Math.abs(b - want))[0] ?? want) * 24) / 24);
  } catch { return want; }
}
export function renderSample(o: { root: string; job: string; at?: number; log?: (s: string) => void }): { file: string; from: number } | { error: string } {
  const L = plannedLength(o.job);
  if (!L) return { error: "the film's length is unknown (src/length.json or timed-script.json)" };
  const from = o.at ?? sampleStart(o.job, L), to = Math.min(L, from + REVIEW.stretchS), pic = path.join(o.job, "sample_picture.mp4"), out = path.join(o.job, "sample.mp4");
  const run = (bin: string, a: string[]) => spawnSync(bin, a, { cwd: o.root, encoding: "utf8", maxBuffer: 1 << 28, env: { ...process.env, OPUMIA_ROOT: o.root } });
  o.log?.(`  rendering ${from.toFixed(1)}–${to.toFixed(1)} s at draft size…`);
  const r = run("npx", ["tsx", path.join(o.root, "packages/motion-engine/src/hand/render-film.ts"), o.job, "--draft", "--frames", `${from}-${to}`, "--out", "sample_picture.mp4"]);
  if (r.status !== 0 || !existsSync(pic)) return { error: `the sample did not render: ${(r.stderr ?? "").slice(-400)}` };
  // its sound: the film's own mix, cut to the minute (a whole silent picture stands in, so the mix is the real one)
  o.log?.("  mixing its sound…");
  const blank = path.join(o.job, "sample_blank.mp4");
  if (run("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `color=black:s=320x180:r=24:d=${L.toFixed(3)}`, "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", blank]).status !== 0) return { error: "no stand-in picture for the mix" };
  const m = run("npx", ["tsx", path.join(o.root, "apps/cli/src/film-agent/mix.ts"), o.job, "--picture", "sample_blank.mp4", "--out", "sample_mix.mp4"]), mix = path.join(o.job, "sample_mix.mp4");
  if (!existsSync(mix)) return { error: `the sample has no sound — write mix.json first: ${(m.stderr || m.stdout || "").slice(-300)}` };
  const j = run("ffmpeg", ["-v", "error", "-y", "-i", pic, "-ss", from.toFixed(3), "-t", (to - from).toFixed(3), "-i", mix, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "320k", "-shortest", out]);
  return j.status === 0 ? { file: out, from } : { error: `the sample's sound did not join: ${(j.stderr ?? "").slice(-200)}` };
}
