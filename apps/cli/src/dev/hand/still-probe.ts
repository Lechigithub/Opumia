// probe: render stills at times into <job>/<dir>, score each on the picture referee, print mean and lows
//   FILM_JOB=out/<job> npx tsx apps/cli/src/dev/hand/still-probe.ts <dir> <t1,t2,…> [--mix]
import { spawnSync } from "node:child_process";
import path from "node:path";
import { existsSync } from "node:fs";
import { refereeScore } from "../../referee/score.js";
const root = process.cwd(), job = path.resolve(process.env.FILM_JOB ?? "out/hand-uber-2");  // run from the repo root; FILM_JOB=out/<job>
const [dir, times] = [process.argv[2]!, process.argv[3]!.split(",").map(Number)];
const r = spawnSync("npx", ["tsx", path.join(root, "packages/motion-engine/src/hand/render-film.ts"), job, "--stills", times.join(","), "--stills-dir", dir, "--scale", "1", "--concurrency", "3"], { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 });
if (r.status) console.log((r.stderr ?? "").slice(-800));
const files = times.map((t) => path.join(job, dir, `t${t.toFixed(2)}.jpg`)).filter(existsSync);
const v = await refereeScore({ root, data: path.join(root, "data"), reference: path.join(root, "Reference"), channel: "magnates-media", stills: files, excludeJob: (JSON.parse((await import("node:fs")).readFileSync(path.join(job, "job.json"), "utf8")) as { versionOf?: string }).versionOf });
const per = v.stretches.filter((x) => x.file).map((x) => [Number(path.basename(x.file!).slice(1, -4)), x.score] as const);
console.log(`${files.length} stills, mean ${(per.reduce((s, x) => s + x[1], 0) / per.length).toFixed(3)}`);
console.log(per.sort((a, b) => a[0] - b[0]).map(([t, s]) => `${t}:${s}`).join(" "));
// --mix: the source mix on the same stills (which read as generic stock b-roll and show media credited as stock)
if (process.argv.includes("--mix")) {
  const { sourceMix, stockAtFor } = await import("../../film-agent/source-mix.js");
  const { plannedLength } = await import("../../film-agent/preflight.js");
  const m = await sourceMix({ root, data: path.join(root, "data"), frames: files, isStock: stockAtFor(job, plannedLength(job), (f) => Number(path.basename(f).replace(/^t|\.jpg$/g, ""))) });
  if (m) console.log(`source mix: ${Math.round(m.stockBroll * 100)} % stock b-roll (bar ${Math.round(m.bar * 100)} %): ${m.stockFrames.map((f) => f.replace(/^t|\.jpg$/g, "")).join(" ")}`);
  if (m) { const des = per.filter(([t]) => m.labels[`t${t.toFixed(2)}.jpg`] === "designed").map(([t, sc]) => [t, sc] as const).sort((x, y) => x[1] - y[1]); if (des.length) console.log(`designed: ${des.length} stills, median ${des[Math.floor((des.length - 1) / 2)]![1]} (bar 4.7); weakest ${des.map(([t, sc]) => `${t}:${sc}`).join(" ")}`); }
}
