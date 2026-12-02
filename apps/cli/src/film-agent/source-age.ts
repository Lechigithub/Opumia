// The newest change to what a draft is made of: the film's source (src/, its public media) and its sound plan. A draft,
// mix or comparison older than this measures a film that no longer exists (hand Uber, 2026-12-01: a render failed
// silently in a chain and the mix, comparison and preflight all measured the previous draft).
import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

function newest(dir: string, depth = 3): number {
  if (!existsSync(dir) || depth < 0) return 0;
  let t = 0;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) t = Math.max(t, newest(p, depth - 1));
    else if (/\.(tsx?|json|png|jpe?g|svg|webp|mp4|mov)$/i.test(e.name)) t = Math.max(t, statSync(p).mtimeMs);
  }
  return t;
}
/** The picture's source: src/ and public/. */
export const pictureSourceAge = (job: string) => Math.max(newest(path.join(job, "src")), newest(path.join(job, "public")));
/** The sound's source: mix.json, the timed script and the narration it names. */
export function soundSourceAge(job: string): number {
  const fs = ["mix.json", "timed-script.json"].map((f) => path.join(job, f)).filter(existsSync).map((f) => statSync(f).mtimeMs);
  return Math.max(0, ...fs);
}
/** Is this file older than the source it was made from? (1 s slack for file systems.) */
export const stale = (file: string, sourceMs: number) => existsSync(file) && statSync(file).mtimeMs + 1000 < sourceMs;
