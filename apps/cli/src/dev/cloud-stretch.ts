// A stretch of a REAL film drawn on Modal at 4K and compared frame by frame with the master rendered here (paid, owner's
// word first; the spend guard in tools/cloud/modal_render.py applies): the real speed and cost per film second.
//   npx tsx apps/cli/src/dev/cloud-stretch.ts <job> <from-to seconds> [--scale 2]
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { loadKeys } from "../keys.js";

const ROOT = process.cwd();
loadKeys(ROOT);
const job = path.resolve(process.argv[2]!), range = process.argv[3]!;
const scale = process.argv.includes("--scale") ? process.argv[process.argv.indexOf("--scale") + 1]! : "2";
const out = `cloud_part_${range}.mp4`, t0 = Date.now();
const r = spawnSync("npx", ["tsx", path.join(ROOT, "packages/motion-engine/src/hand/render-film.ts"), job, "--cloud", "--range", range, "--scale", scale, "--out", out, "--no-preflight", "cloud proof: a stretch of the gated film"], { cwd: ROOT, stdio: "inherit" });
console.log(`render exit ${r.status}, ${Math.round((Date.now() - t0) / 1000)} s wall`);
if (r.status !== 0) process.exit(1);
const master = path.join(job, "film_16x9_4k.mp4");
if (!existsSync(master)) process.exit(0);
const last = JSON.parse(readFileSync(path.join(job, "render-cache", `last-${path.basename(out, ".mp4")}.json`), "utf8")) as { chunks: Array<{ from: number; to: number }> };
const from = last.chunks[0]!.from, n = last.chunks.at(-1)!.to - from;
const p = spawnSync("ffmpeg", ["-v", "error", "-nostats", "-ss", String(from / 24 - 0.005), "-i", master, "-i", path.join(job, out), "-lavfi", "[0:v]setpts=PTS-STARTPTS,format=yuv420p[a];[1:v]setpts=PTS-STARTPTS,format=yuv420p[b];[a][b]psnr=stats_file=-:shortest=1", "-frames:v", String(n), "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 26 });
const v = [...(p.stdout ?? "").matchAll(/psnr_avg:(\S+)/g)].map((m) => (m[1] === "inf" ? 99 : Number(m[1]))).slice(0, n);
const s = [...v].sort((a, b) => a - b);
console.log(`compared with the master: ${v.length}/${n} frames; PSNR min ${s[0]?.toFixed(1)}, p10 ${s[Math.floor(s.length / 10)]?.toFixed(1)}, median ${s[s.length >> 1]?.toFixed(1)} dB`);
console.log(`lowest frames: ${v.map((x, i) => [x, i] as const).sort((a, b) => a[0] - b[0]).slice(0, 6).map(([x, i]) => `${((from + i) / 24).toFixed(2)} s ${x.toFixed(1)}`).join(", ")}`);
