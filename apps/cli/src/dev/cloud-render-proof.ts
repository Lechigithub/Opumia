// The paid proof of cloud rendering (owner, 2026-12-02: Modal inside the account's free $30 a month): the small synthetic
// film (18 s, third size, 6 chunks) rendered once here in one pass and once with its chunks drawn on Modal; the two must
// match frame for frame (≥ 48 dB, as the local cloud path does), and a re-run must reuse every cloud chunk. The spend guard
// (tools/cloud/modal_render.py) refuses the run if it would pass the run cap or the month's ceiling, and records it.
//   npx tsx apps/cli/src/dev/cloud-render-proof.ts
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { psnr, render, writeFilm } from "./render-cache-test.js";

const ROOT = process.cwd();
{ const { loadKeys } = await import("../keys.js"); loadKeys(ROOT); }
const D = 18 * 24;
const job = mkdtempSync(path.join(tmpdir(), "cloud-proof-"));
const fails: string[] = [];
try {
  writeFilm(job);
  const t0 = Date.now();
  const one = render(job, "--one-pass", "--out", "onepass.mp4");
  if (one.status !== 0) fails.push(`one-pass render failed: ${(one.stderr ?? "").slice(-300)}`);
  const t1 = Date.now();
  const c = render(job, "--cloud", "--out", "cloud.mp4");
  const t2 = Date.now();
  console.log((c.stdout ?? "").split("\n").filter((l) => /estimate|refused|chunk|done|stopped|uploaded/.test(l)).slice(-12).join("\n"));
  if (c.status !== 0) { (await import("node:fs")).writeFileSync(path.join(tmpdir(), "cloud-proof.log"), `${c.stdout}\n---stderr---\n${c.stderr}`); fails.push(`cloud render failed (full log ${path.join(tmpdir(), "cloud-proof.log")}): ${(c.stderr ?? "").slice(-300)}`); }
  else {
    const same = psnr(path.join(job, "onepass.mp4"), path.join(job, "cloud.mp4"));
    const low = same.filter((v) => v < 48);
    console.log(`frames ${same.length}/${D}; PSNR min ${Math.min(...same).toFixed(1)} dB, median ${same.sort((a, b) => a - b)[same.length >> 1]?.toFixed(1)} dB; local one-pass ${((t1 - t0) / 1000).toFixed(0)} s, cloud ${((t2 - t1) / 1000).toFixed(0)} s`);
    if (same.length !== D || low.length) fails.push(`cloud film vs one-pass: ${same.length} frames (want ${D}), ${low.length} under 48 dB`);
    const again = render(job, "--cloud", "--plan");
    if (!/6 chunks, 6 reused, 0 to render/.test(again.stdout)) fails.push(`re-run: ${/scene cache:.*/.exec(again.stdout)?.[0]}`);
  }
} finally {
  if (fails.length) console.log(`kept for inspection: ${job}`);   // the two films, to see what differs
  else rmSync(job, { recursive: true, force: true });
}
for (const f of fails) console.log(`  ! ${f}`);
console.log(fails.length ? `CLOUD PROOF FAILED (${fails.length})` : "cloud proof passed: Modal chunks join to the one-pass film frame for frame");
process.exitCode = fails.length ? 1 : 0;
