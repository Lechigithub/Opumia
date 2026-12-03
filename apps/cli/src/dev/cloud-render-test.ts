// Cloud rendering (tools/cloud/modal_render.py, render-film.ts --cloud) without Modal and without spending:
//   keys   (no render): cloud chunks get keys of their own (a film is never joined from Mac and Linux chunks), the
//          Mac's keys are unchanged; the upload sends only new or changed files of public/.
//   render (--render; one small third-size render pair): the same manifest, bundle, symlinked public/, chunk script
//          and download path, run here (--cloud-local), joins to the one-pass film frame for frame; a re-run reuses all.
// The paid proof on Modal itself (one chunk there against the same chunk here) needs the owner's approval.
//   npx tsx apps/cli/src/dev/cloud-render-test.ts [--render]
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { chunkKeys, chunkPlan, type RenderSettings } from "../../../../packages/motion-engine/src/hand/chunks.js";
import { psnr, render, writeFilm } from "./render-cache-test.js";

const ROOT = process.cwd();
const D = 18 * 24;
const SETTINGS: RenderSettings = { width: 1920, height: 1080, fps: 24, durationInFrames: D, scale: 1 / 3, crf: 18, codec: "h264", remotion: "test" };
const MODAL_PY = process.env.OPUMIA_MODAL_PY ?? path.join(process.env.HOME ?? "", ".opumia", "modal-venv", "bin", "python");

export function cloudKeyCases(): string[] {
  const fails: string[] = [];
  const job = mkdtempSync(path.join(tmpdir(), "cloud-keys-"));
  try {
    writeFilm(job);
    const plan = chunkPlan(readFileSync(path.join(job, "src", "Film.tsx"), "utf8"), D, { minS: 2 });
    const craftDir = path.join(ROOT, "packages", "motion-engine", "src", "remotion");
    const mac = chunkKeys(job, plan, SETTINGS, { craftDir }), mac2 = chunkKeys(job, plan, { ...SETTINGS }, { craftDir });
    const cloud = chunkKeys(job, plan, { ...SETTINGS, host: "modal" }, { craftDir });
    if (mac.some((c, i) => c.key !== mac2[i]!.key)) fails.push("the Mac's chunk keys are not stable");
    const shared = cloud.filter((c, i) => c.key === mac[i]!.key).length;
    if (shared) fails.push(`${shared} cloud chunk(s) share a key with the Mac's — a film could be joined from both`);
  } finally { rmSync(job, { recursive: true, force: true }); }
  // the upload diff: only new or changed (size|mtime) files go up
  const py = `import sys; sys.path.insert(0, "tools/cloud"); import modal_render as M; print(M.changed({"a": "1|1", "b": "2|2", "c": "3|3"}, {"a": "1|1", "b": "2|9"}))`;
  const r = spawnSync(MODAL_PY, ["-I", "-c", py], { cwd: ROOT, encoding: "utf8" });
  if ((r.stdout ?? "").trim() !== "['b', 'c']") fails.push(`upload diff: ${(r.stdout || r.stderr || "").trim().slice(-200)} (want ['b', 'c'])`);
  // the spend guard (owner, 2026-12-02: the account's free $30 a month, never exceeded): a run over its cap and a run
  // that would pass the month's ceiling are refused before anything is sent; a small run is allowed
  const led = path.join(mkdtempSync(path.join(tmpdir(), "modal-spend-")), "spend.json");
  const g = `import sys, json, time; sys.path.insert(0, "tools/cloud"); import modal_render as M; M.LEDGER = ${JSON.stringify(led)}
small = {"chunks": [{"from": 0, "to": 144, "key": "a"}], "scale": 1/3}
big = {"chunks": [{"from": 0, "to": 15373, "key": "a"}], "scale": 2}
a = M.preflight_cost(small)[2] is None; b = M.preflight_cost(big)[2] is not None
json.dump({"runs": [{"month": time.strftime("%Y-%m"), "usd": 29.995}]}, open(M.LEDGER, "w"))
c = M.preflight_cost(small)[2] is not None
print(a, b, c)`;
  const gr = spawnSync(MODAL_PY, ["-I", "-c", g], { cwd: ROOT, encoding: "utf8" });
  if ((gr.stdout ?? "").trim() !== "True True True") fails.push(`spend guard: ${(gr.stdout || gr.stderr || "").trim().slice(-200)} (want a small run allowed, an over-cap run refused, a run past the month's ceiling refused)`);
  return fails;
}

export function cloudRenderCases(): string[] {
  const fails: string[] = [];
  const job = mkdtempSync(path.join(tmpdir(), "cloud-render-"));
  try {
    writeFilm(job);
    const one = render(job, "--one-pass", "--out", "onepass.mp4");
    if (one.status !== 0) return [`one-pass render failed: ${(one.stderr ?? "").slice(-300)}`];
    const c = render(job, "--cloud", "--cloud-local", "--out", "cloud.mp4");
    if (c.status !== 0) return [`cloud (local) render failed: ${(c.stderr ?? "").slice(-400)}`];
    const same = psnr(path.join(job, "onepass.mp4"), path.join(job, "cloud.mp4"));
    const low = same.filter((v) => v < 48).length;
    if (same.length !== D || low) fails.push(`cloud-path film vs one-pass: ${same.length} frames (want ${D}), ${low} under 48 dB`);
    const again = render(job, "--cloud", "--cloud-local", "--plan");
    if (!/6 chunks, 6 reused, 0 to render/.test(again.stdout)) fails.push(`re-run: ${/scene cache:.*/.exec(again.stdout)?.[0]}`);
  } finally { rmSync(job, { recursive: true, force: true }); }
  return fails;
}

if (process.argv[1]?.endsWith("cloud-render-test.ts")) {
  const f = [...cloudKeyCases(), ...(process.argv.includes("--render") ? cloudRenderCases() : [])];
  for (const x of f) console.log(`  ! ${x}`);
  console.log(f.length ? `CLOUD RENDER TEST FAILED (${f.length})` : `cloud render test passed${process.argv.includes("--render") ? " (keys, upload diff, local render path)" : " (keys, upload diff; renders with --render)"}`);
  process.exitCode = f.length ? 1 : 0;
}
