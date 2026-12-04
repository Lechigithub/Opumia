// The scene-level render cache (packages/motion-engine/src/hand/chunks.ts, render-film.ts) on a synthetic 18 s film
// with a crossfade, a whip and a picture from public/:
//   keys  (no render): an unchanged film keeps every key; a changed scene changes only the chunks it reaches; a changed
//         shared file changes every key; a swapped picture changes only the chunks that show it.
//   render (third size, one small render at a time): the chunked render joins to the one-pass render's length, packet
//         times and pixels frame for frame (and the comparison is sharp enough to see a one-frame slip); after one
//         scene is edited only its chunks are drawn again, and the joined film still matches outside that scene.
// The renders run again only when the code under test changes (data/.cache/render-cache-test.json).
//   npx tsx apps/cli/src/dev/render-cache-test.ts [--force]
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync, renameSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { chunkKeys, chunkPlan, type RenderSettings } from "../../../../packages/motion-engine/src/hand/chunks.js";

const ROOT = process.cwd();
const SECONDS = 18, D = SECONDS * 24;
const SCENES = 6;  // 3 s each; neighbours overlap by 6 frames (a crossfade in, a whip in s04)

const SWATCH = "#00ce5c";   // hand Uber's green: in the wrong colour matrix its 206 plays as 180

/** The swatch as a player shows it: HD video read as Rec.709 whatever its label says. */
export function swatchFails(file: string): string[] {
  const px = spawnSync("ffmpeg", ["-v", "error", "-ss", "1", "-i", file, "-frames:v", "1", "-vf", "scale=in_color_matrix=bt709:in_range=tv:out_range=pc,format=rgb24,crop=1:1:iw-20:20", "-f", "rawvideo", "-"]).stdout;
  const want = [0, 206, 92], got = [...(px ?? [])];
  const label = (spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=color_space", "-of", "csv=p=0", file], { encoding: "utf8" }).stdout ?? "").trim();
  return [...(got.length === 3 && want.every((w, i) => Math.abs(w - got[i]!) <= 6) ? [] : [`${path.basename(file)}: the swatch plays as ${got.join(",")} (want ${want.join(",")})`]), ...(label === "bt709" ? [] : [`${path.basename(file)}: colour label "${label}", not bt709`])];
}

export function writeFilm(job: string): void {
  const w = (f: string, s: string) => { mkdirSync(path.dirname(path.join(job, f)), { recursive: true }); writeFileSync(path.join(job, f), s); };
  w("src/index.ts", `import { registerRoot } from "remotion";\nimport { Root } from "./Root";\nregisterRoot(Root);\n`);
  w("src/length.json", JSON.stringify({ seconds: SECONDS }));
  w("src/Root.tsx", `import React from "react";\nimport { Composition } from "remotion";\nimport { FilmRoot } from "./Film";\nimport length from "./length.json";\nexport const Root: React.FC = () => <Composition id="Film" component={FilmRoot} width={1920} height={1080} fps={24} durationInFrames={Math.round((length as { seconds: number }).seconds * 24)} />;\n`);
  w("src/world.tsx", `import React from "react";\nimport { AbsoluteFill, useCurrentFrame } from "remotion";\nexport const INK = "#ffffff";\n// a frame counter over everything, drawn as binary blocks (no font: a system font renders differently on the Mac and\n// on Modal's Linux, 2026-12-02): a one-frame slip anywhere shows\nexport const Clock: React.FC = () => { const f = useCurrentFrame(); return <AbsoluteFill><div style={{ position: "absolute", left: (f * 29) % 1800, top: 980, width: 90, height: 90, background: INK }} />{Array.from({ length: 10 }, (_, b) => <div key={b} style={{ position: "absolute", left: 40 + b * 60, top: 40, width: 50, height: 50, background: (f >> b) & 1 ? INK : "#000" }} />)}<div style={{ position: "absolute", right: 0, top: 0, width: 180, height: 180, background: "${SWATCH}" }} /></AbsoluteFill>; };\n`);
  const seq = Array.from({ length: SCENES }, (_, i) => { const from = Math.max(0, i * 72 - (i ? 6 : 0)); const dur = (i + 1) * 72 - from; return `    <Sequence from={${from}} durationInFrames={${dur}} name="s0${i + 1}"><S0${i + 1} start={${from}} /></Sequence>`; });
  w("src/Film.tsx", [`import React from "react";`, `import { AbsoluteFill, Sequence } from "remotion";`, ...Array.from({ length: SCENES }, (_, i) => `import S0${i + 1} from "./scenes/s0${i + 1}";`), `import { Clock } from "./world";`, `export const FilmRoot: React.FC = () => (`, `  <AbsoluteFill style={{ background: "#000" }}>`, ...seq, `    <Clock />`, `  </AbsoluteFill>`, `);`, ""].join("\n"));
  for (let i = 1; i <= SCENES; i++) w(`src/scenes/s0${i}.tsx`, scene(i, sceneHue(i)));
  mkdirSync(path.join(job, "public", "img"), { recursive: true });
  spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=640x360:d=1", "-frames:v", "1", path.join(job, "public", "img", "pic.png")]);
}
const sceneHue = (i: number) => i * 55;
function scene(i: number, hue: number): string {
  const enter = i === 1 ? "1" : i === 4 ? "1" : `interpolate(f, [0, 6], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })`;
  const x = i === 4 ? `interpolate(f, [0, 6], [1920, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })` : "0";
  const pic = i === 5 ? `<Img src={staticFile("img/pic.png")} style={{ position: "absolute", left: 600, top: 300, width: 720 }} />` : "";
  return `import React from "react";\nimport { AbsoluteFill, Img, interpolate, staticFile, useCurrentFrame } from "remotion";\nconst S: React.FC<{ start: number }> = ({ start }) => {\n  const f = useCurrentFrame(), g = start + f;\n  return <AbsoluteFill style={{ opacity: ${enter}, transform: \`translateX(\${${x}}px)\`, background: \`hsl(\${(${hue} + g * 7) % 360}, 70%, \${25 + ((g * 11) % 40)}%)\` }}>${pic}<div style={{ position: "absolute", left: 200 + ((g * 13) % 1400), top: 500, width: 120, height: 120, background: "#000" }} /></AbsoluteFill>;\n};\nexport default S;\n`;
}

const SETTINGS: RenderSettings = { width: 1920, height: 1080, fps: 24, durationInFrames: D, scale: 1 / 3, crf: 18, codec: "h264", remotion: "test" };
const CRAFT = path.join(ROOT, "packages", "motion-engine", "src", "remotion");
const keysOf = (job: string) => chunkKeys(job, chunkPlan(readFileSync(path.join(job, "src", "Film.tsx"), "utf8"), D, { minS: 2 }), SETTINGS, { craftDir: CRAFT });
const changed = (a: Array<{ key: string }>, b: Array<{ key: string }>) => a.map((x, i) => (x.key !== b[i]?.key ? i : -1)).filter((i) => i >= 0);

/** The cache key logic, no render. */
export function keyCases(): string[] {
  const fails: string[] = [];
  const job = mkdtempSync(path.join(tmpdir(), "rc-keys-"));
  try {
    writeFilm(job);
    const plan = chunkPlan(readFileSync(path.join(job, "src", "Film.tsx"), "utf8"), D, { minS: 2 });
    if (plan.length !== SCENES || plan.some((c, i) => c.from !== (i ? i * 72 - 6 : 0))) fails.push(`chunks cut at scene starts: got ${plan.map((c) => `${c.from}-${c.to}`).join(" ")}`);
    if (plan.at(-1)!.to !== D || plan.some((c, i) => i && c.from !== plan[i - 1]!.to)) fails.push("chunks must tile the film end to end");
    const k0 = keysOf(job);
    if (changed(k0, keysOf(job)).length) fails.push("an unchanged film changed its keys");
    // a scene edit (s03, frames 138–216 ± 1 s): only the chunks it reaches
    writeFileSync(path.join(job, "src/scenes/s03.tsx"), scene(3, 200));
    const k1 = keysOf(job), c1 = changed(k0, k1);
    if (c1.join() !== "1,2,3") fails.push(`editing s03 changed chunks ${c1.join() || "none"} (want 1,2,3: its own and the two its window ± 1 s reaches)`);
    writeFileSync(path.join(job, "src/scenes/s03.tsx"), scene(3, sceneHue(3)));
    if (changed(k0, keysOf(job)).length) fails.push("undoing the edit did not restore the keys");
    // a swapped picture (s05 shows img/pic.png): only s05's chunks
    const pic = path.join(job, "public/img/pic.png"), t = new Date(Date.now() + 60_000);
    utimesSync(pic, t, t);
    const c2 = changed(k0, keysOf(job));
    if (c2.join() !== "3,4,5") fails.push(`a new img/pic.png changed chunks ${c2.join() || "none"} (want 3,4,5: s05 ± 1 s)`);
    // a table keyed by media path, in shared code: a new row or value redraws only the chunks showing that media
    const world = path.join(job, "src/world.tsx"), w0 = readFileSync(world, "utf8");
    const table = (o: object) => writeFileSync(path.join(job, "src/durs.json"), JSON.stringify(o));
    table({ "img/pic.png": 4, "v/other.mp4": 2 });
    writeFileSync(world, `import DURS from "./durs.json";\n${w0}\nexport const dur = (s: string) => (DURS as Record<string, number>)[s];\n`);
    const kt = keysOf(job);
    table({ "img/pic.png": 5, "v/other.mp4": 2, "v/new.mp4": 3 });
    const c3 = changed(kt, keysOf(job));
    if (c3.join() !== "3,4,5") fails.push(`a new length for img/pic.png in a shared table changed chunks ${c3.join() || "none"} (want 3,4,5)`);
    writeFileSync(world, `${readFileSync(world, "utf8")}export const all = Object.keys(DURS);\n`);
    const kw = keysOf(job); table({ "img/pic.png": 5 });
    if (changed(kw, keysOf(job)).length !== SCENES) fails.push("a table the shared code walks whole must change every chunk");
    writeFileSync(world, w0);
    // a shared file (world.tsx, imported by Film.tsx outside the scene lines): every chunk
    writeFileSync(path.join(job, "src/world.tsx"), readFileSync(path.join(job, "src/world.tsx"), "utf8").replace(`"#ffffff"`, `"#fffff0"`));
    if (changed(k0, keysOf(job)).length !== SCENES) fails.push("a shared file changed must change every chunk's key");
    // the colour check must catch the fault it was made for: BT.601 pixels, unlabelled (and the same with a false label)
    for (const label of ["unknown", "bt709"]) {
      const f = path.join(job, `old-${label}.mp4`);
      spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `color=c=0x${SWATCH.slice(1)}:s=960x540:r=24:d=2,format=rgb24`, "-vf", `scale=out_color_matrix=bt601:out_range=tv,format=yuv420p,setparams=colorspace=${label}`, "-c:v", "libx264", f]);
      if (!swatchFails(f).some((x) => x.includes("swatch plays as 0,1"))) fails.push(`BT.601 pixels labelled "${label}" passed the colour check: ${swatchFails(f).join("; ") || "no fault"}`);
    }
    // the render settings: every chunk
    if (changed(k0, chunkKeys(job, chunkPlan(readFileSync(path.join(job, "src", "Film.tsx"), "utf8"), D, { minS: 2 }), { ...SETTINGS, scale: 1 }, { craftDir: CRAFT })).length !== SCENES) fails.push("a new scale must change every key");
  } finally { rmSync(job, { recursive: true, force: true }); }
  return fails;
}

/** Per-frame PSNR of b against a (streamed; inf = identical). shift skips a's first frames. */
export function psnr(a: string, b: string, shift = 0): number[] {
  const graph = shift ? `[0:v]trim=start_frame=${shift},setpts=PTS-STARTPTS[a];[a][1:v]psnr=stats_file=-` : "[0:v][1:v]psnr=stats_file=-";
  const r = spawnSync("ffmpeg", ["-v", "error", "-nostats", "-i", a, "-i", b, "-lavfi", graph, "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 24 });
  return (r.stdout ?? "").split("\n").filter((l) => l.includes("psnr_avg")).map((l) => { const v = /psnr_avg:(\S+)/.exec(l)![1]!; return v === "inf" ? Infinity : Number(v); });
}
const ptsOf = (f: string) => (spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "packet=pts_time", "-of", "csv=p=0", f], { encoding: "utf8", maxBuffer: 1 << 24 }).stdout ?? "").split("\n").filter(Boolean).map(Number).sort((x, y) => x - y);
export const render = (job: string, ...a: string[]) => spawnSync("npx", ["tsx", path.join(ROOT, "packages/motion-engine/src/hand/render-film.ts"), job, "--draft", "--chunk-s", "2", "--concurrency", "2", "--crf", "1", ...a], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 26 });

/** The renders (third size, one at a time). */
export function renderCases(): string[] {
  const fails: string[] = [];
  const job = mkdtempSync(path.join(tmpdir(), "rc-render-"));
  try {
    writeFilm(job);
    const one = render(job, "--one-pass", "--out", "onepass.mp4");
    if (one.status !== 0) return [`one-pass render failed: ${(one.stderr ?? "").slice(-300)}`];
    const r1 = render(job);
    if (r1.status !== 0) return [`chunked render failed: ${(r1.stderr ?? "").slice(-300)}`];
    if (!/6 chunks, 0 reused, 6 to render/.test(r1.stdout)) fails.push(`first chunked render: ${/scene cache:.*/.exec(r1.stdout)?.[0]}`);
    const a = path.join(job, "onepass.mp4"), b = path.join(job, "draft.mp4");
    fails.push(...swatchFails(a), ...swatchFails(b));
    const pa = ptsOf(a), pb = ptsOf(b);
    if (pa.length !== D || pb.length !== D) fails.push(`frames: one-pass ${pa.length}, chunked ${pb.length} (want ${D})`);
    if (pa.some((t, i) => Math.abs(t - pb[i]!) > 1e-3)) fails.push("the chunked film's frame times differ from the one-pass render's");
    const same = psnr(a, b);
    // at crf 1 two encodes of the same pixels sit far over 48 dB; a wrong frame, a lost crossfade or whip falls under 30
    const low = same.map((v, i) => [i, v] as const).filter(([, v]) => v < 48);
    if (same.length !== D || low.length) fails.push(`chunked vs one-pass: ${low.length} of ${same.length} frames under 48 dB (first ${low.slice(0, 5).map(([i, v]) => `${i}:${v.toFixed(1)}`).join(" ")})`);
    // the comparison must be able to see a one-frame slip, or "matches" means nothing
    const slip = psnr(a, b, 1).filter((v) => v < 30).length;
    if (slip < D * 0.9) fails.push(`a one-frame slip reads as a match on ${D - 1 - slip} frames — the test film is too still`);
    // unchanged: every chunk reused
    const r2 = render(job, "--plan");
    if (!/6 chunks, 6 reused, 0 to render/.test(r2.stdout)) fails.push(`unchanged film: ${/scene cache:.*/.exec(r2.stdout)?.[0]}`);
    // one scene edited: only its chunks drawn, the rest of the film unchanged
    writeFileSync(path.join(job, "src/scenes/s03.tsx"), scene(3, 200));
    const r3 = render(job);
    if (!/6 chunks, 3 reused, 3 to render/.test(r3.stdout)) fails.push(`after editing s03: ${/scene cache:.*/.exec(r3.stdout)?.[0]}`);
    const after = psnr(a, b);
    const s03 = [144, 216];  // s03's own frames (its crossfade in starts at 138)
    const outside = after.map((v, i) => [i, v] as const).filter(([i, v]) => (i < 138 || i >= s03[1]!) && v < 48);
    const inside = after.slice(s03[0], s03[1]).filter((v) => v < 30).length;
    if (after.length !== D) fails.push(`after the edit the film has ${after.length} frames`);
    if (outside.length) fails.push(`after editing s03, ${outside.length} frames outside it changed (first ${outside.slice(0, 5).map(([i]) => i).join(" ")})`);
    if (inside < (s03[1]! - s03[0]!) * 0.9) fails.push(`after editing s03 only ${inside} of its frames show the edit`);
  } finally { rmSync(job, { recursive: true, force: true }); }
  return fails;
}

/** Both; the renders only when the code under test changed since they last passed. */
export async function renderCacheTest(o: { force?: boolean } = {}): Promise<string[]> {
  const fails = keyCases();
  const code = ["packages/motion-engine/src/hand/chunks.ts", "packages/motion-engine/src/hand/render-film.ts", "apps/cli/src/dev/render-cache-test.ts"].map((f) => readFileSync(path.join(ROOT, f))).reduce((h, b) => h.update(b), createHash("sha256")).digest("hex").slice(0, 16);
  const stampFile = path.join(ROOT, "data", ".cache", "render-cache-test.json");
  let last: { code?: string } = {};
  try { last = JSON.parse(readFileSync(stampFile, "utf8")); } catch { /* first run */ }
  if (!o.force && last.code === code) return fails;
  const r = renderCases();
  if (!r.length) { mkdirSync(path.dirname(stampFile), { recursive: true }); writeFileSync(`${stampFile}.tmp`, JSON.stringify({ code, passed: new Date().toISOString() })); renameSync(`${stampFile}.tmp`, stampFile); }
  return [...fails, ...r];
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  const keysOnly = process.argv.includes("--keys");
  const f = keysOnly ? keyCases() : await renderCacheTest({ force: process.argv.includes("--force") });
  console.log(f.length ? f.map((x) => `FAIL ${x}`).join("\n") : "render cache: all cases pass");
  process.exit(f.length ? 1 : 0);
}
void existsSync;
