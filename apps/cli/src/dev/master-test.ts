// The upload master (hand Emma, 2026-11-29): the 4K master was built by hand (a shell script: parts at 2×, concat,
// the 1080p mix laid under, Rec.709 in the bitstream). film-tools master must cover the whole film in parts, join them
// with the gated sound, tag the colour, refuse a stale mix, and its check must catch a wrong size, a length drift,
// missing sound and untagged colour, and the join must keep every frame. Offline, ffmpeg only.
//   npx tsx apps/cli/src/dev/master-test.ts
import { spawnSync } from "node:child_process";
import { mkdtempSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { joinMaster, masterParts, masterProblems, probe, runMaster, videoFrames } from "../film-agent/master.js";

export async function masterTest(): Promise<string[]> {
  const bad: string[] = [];
  const parts = masterParts(603.125);
  if (parts.length !== 5 || parts[0]![0] !== 0 || parts[4]![1] < 603.125 || parts.some((p, i) => i > 0 && p[0] !== parts[i - 1]![1])) bad.push(`parts do not cover the film end to end: ${JSON.stringify(parts)}`);

  const dir = mkdtempSync(path.join(tmpdir(), "master-"));
  const ff = (a: string[]) => spawnSync("ffmpeg", ["-v", "error", "-y", ...a], { encoding: "utf8" }).status === 0;
  const p1 = path.join(dir, "p1.mp4"), p2 = path.join(dir, "p2.mp4"), film = path.join(dir, "film_16x9.mp4"), out = path.join(dir, "film_16x9_4k.mp4");
  const part = (f: string, c: string, tag = ["-vf", "setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709"]) => ff(["-f", "lavfi", "-i", `color=c=${c}:s=64x36:r=24:d=1`, ...tag, "-c:v", "libx264", "-pix_fmt", "yuv420p", f]);
  if (!part(p1, "red") || !part(p2, "blue") || !ff(["-f", "lavfi", "-i", "color=c=black:s=32x18:r=24:d=2", "-f", "lavfi", "-i", "sine=frequency=440:duration=1.9", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", film])) return ["ffmpeg could not make the test clips"];

  const j = joinMaster({ job: dir, parts: [p1, p2], film, out });
  const m = j.ok ? probe(out) : null;
  if (!m) bad.push(`join failed: ${j.error ?? "unreadable"}`);
  else {
    const want = { width: 64, height: 36, seconds: 2 };
    const pr = masterProblems(m, want);
    if (pr.length) bad.push(`a good master was refused: ${pr.join("; ")}`);
    if (!masterProblems(m, { ...want, width: 128, height: 72 }).some((x) => x.includes("not 128×72"))) bad.push("a wrong size was not caught");
    if (!masterProblems(m, { ...want, seconds: 2.5 }).some((x) => x.includes("gated film"))) bad.push("a length drift was not caught");
    if (!masterProblems({ ...m, audio: false }, want).includes("no sound")) bad.push("missing sound was not caught");
    // the sound ends a fraction before the picture (as a real mix does): the join must keep every frame (hand Uber's
    // master lost its last 4 frames to "-shortest" on a stream copy, and its length still read right off the sound)
    if (videoFrames(out) !== 48) bad.push(`the joined master has ${videoFrames(out)} frames, not the parts' 48`);
    const old = path.join(dir, "old.mp4");
    part(old, "red", []);
    // the join must refuse an unlabelled part, never stamp a label over it (hand Uber's master, 2026-12-02)
    if (joinMaster({ job: dir, parts: [old, p2], film, out: path.join(dir, "bad.mp4") }).ok) bad.push("a part not rendered as Rec.709 was joined");
    const raw = probe(old);
    if (!raw || !masterProblems(raw, want).some((x) => x.includes("bt709"))) bad.push("untagged colour was not caught");
  }

  // a picture rendered after the mix: the master must refuse (it would put the old sound under a new picture)
  writeFileSync(path.join(dir, "picture.mp4"), "x");
  const later = new Date(Date.now() + 60_000);
  utimesSync(path.join(dir, "picture.mp4"), later, later);
  const r = await runMaster({ root: process.cwd(), job: dir, log: () => {} });
  if (r.ok || !r.problems.some((x) => x.includes("newer than"))) bad.push("a master of a stale mix was not refused");
  return bad;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const bad = await masterTest();
  console.log(bad.length ? `FAIL\n${bad.join("\n")}` : "master: all checks pass");
  process.exitCode = bad.length ? 1 : 0;
}
