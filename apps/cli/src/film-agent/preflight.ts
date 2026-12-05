// film-tools preflight: every gate check that needs no full render, run on the film's source and on stills rendered at
// the gate's own sample times — in minutes, before the ~30-minute render. A full film render refuses to start unless
// the last preflight passed for the current sources (packages/motion-engine/src/hand/stamp.ts).
//
// Why (hand Uber, 2026-11-30): five full renders; fair use on screen (42 %), a Cyrillic backdrop, a São Paulo phone
// map, a rain of printed prices, near-black cards and a referee below the bar were all found only by the gate on the
// finished film, though none of them needed the film to be seen.
//
// Faithful to the gate by construction: the source checks are the gate's own function (gate.ts:sourceChecks); type and
// foreign script run the gate's own tools/world/type_check.py on frames at exactly the times it samples the film; the
// referee and darkness use the gate's and scene-check's own measures and bars. What preflight cannot see — loudness,
// the mix, the length of the encoded film, motion — the gate still checks, and those are fixed by `film-tools mix`.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, renameSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { ocrBinary } from "@opumia/senses";
import { foreignExcused, sourceChecks, type GateCheck } from "./gate.js";
import { burntShare, darkBar, litShare } from "./scene-check.js";
import { gateTimes, typeLookFrames } from "./blind.js";
import { sampleTimes } from "./sample-times.js";
import { missingAnswers } from "./provenance.js";
import { blocks, noFaults, verdictWord } from "./verdict.js";
import { versionOf } from "./plan.js";
import { pictureStamp, recordStage, sourceStamp } from "../../../../packages/motion-engine/src/hand/stamp.js";

const jread = <T>(f: string, d: T): T => { try { return JSON.parse(readFileSync(f, "utf8")) as T; } catch { return d; } };

/** The film's length before it is rendered: the hand film's src/length.json, else the narration's. */
export function plannedLength(job: string): number {
  const l = jread<{ seconds?: number }>(path.join(job, "src", "length.json"), {});
  if (l.seconds) return l.seconds;
  return jread<{ durationS?: number }>(path.join(job, "timed-script.json"), {}).durationS ?? 0;
}

/** The times type_check.py samples a film at (its default: 60 frames over the first 600 s), so preflight sees those frames. */
export const gateTypeTimes = (lengthS: number, n = 60, seed?: string): number[] => sampleTimes(Math.min(lengthS, 600), n, seed);


/** A share of dark frames the channel's own films show: by definition 5 % of its frames sit under its dark bar. */
export const DARK_SHARE_MAX = 0.08;

/** How far over the type-look bar the stills must sit (stills vs the encoded film differed by ≥ 0.008 on hand Uber). */
export const TYPE_LOOK_MARGIN = 0.02;

export async function preflight(o: { root: string; job: string; channel: string; log?: (s: string) => void }): Promise<{ pass: boolean; checks: GateCheck[]; stamp: string; seconds: number }> {
  const log = o.log ?? (() => {});
  const t0 = Date.now();
  const checks: GateCheck[] = [];
  const add = (id: string, pass: boolean, detail: string) => checks.push({ id, pass, detail });
  const stamp = sourceStamp(o.job);
  const d = plannedLength(o.job);
  if (!d) {
    add("length", false, "no src/length.json or timed-script.json — the film's length is unknown");
    return finish(o, checks, stamp, t0);
  }

  // 0. the scene rules on the source (seconds): a violation stops preflight before any still is rendered (scene-rules.ts)
  { const { sceneRules, rulesDetail } = await import("./scene-rules.js"); const r = sceneRules(o.job); add("scene_rules", r.pass, rulesDetail(r)); if (!r.pass) return finish(o, checks, stamp, t0); }

  // 0b. the story itself: no picture saves a weak one (the same check the gate runs)
  { const { storyCheck } = await import("./story-check.js"), s = storyCheck(o.root, o.job); add("story", s.pass, s.detail); }

  // 1. the gate's own source checks (fair use on screen, credits, no AI, not the channel's, signature object, licences)
  log("  source checks (the gate's own)…");
  checks.push(...(await sourceChecks(o, d)).checks);

  // 2. stills at the gate's sample times, full size (the gate's OCR reads 1920-wide frames)
  // type_check samples 60 times over the first 600 s; type_look 60 over the whole film (2–98 %): both sets, as the gate
  // new moments every run (sample-times.ts): the gate will look at others, so only a film that is right everywhere passes
  const seed = `${Date.now()}`, typeT = gateTypeTimes(d, 60, `${seed}t`), lookT = gateTimes(d, 60, `${seed}l`), picT = lookT.filter((t) => !typeT.includes(t));
  const dir = path.join(o.job, "preflight_stills");
  rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  log(`  rendering ${typeT.length + picT.length} stills…`);
  const r = spawnSync("npx", ["tsx", path.join(o.root, "packages/motion-engine/src/hand/render-film.ts"), o.job, "--stills", [...typeT, ...picT].join(","), "--stills-dir", "preflight_stills", "--scale", "1"], { cwd: o.root, encoding: "utf8", maxBuffer: 1 << 26 });
  const still = (t: number) => path.join(dir, `t${t.toFixed(2)}.jpg`);
  const missing = [...typeT, ...picT].filter((t) => !existsSync(still(t)));
  if (r.status !== 0 || missing.length) {
    const err = `${r.stderr ?? ""}\n${r.stdout ?? ""}`.split("\n").filter((l) => /error|Error|cannot|failed/.test(l)).slice(0, 4).join(" | ").slice(0, 400);
    add("stills", false, `the film did not render at ${missing.length} of ${typeT.length + picT.length} times (${missing.slice(0, 5).join(", ")}${missing.length > 5 ? ", …" : ""} s)${err ? `: ${err}` : ""} — a full render would fail there too`);
    return finish(o, checks, stamp, t0);
  }

  // 3. type and foreign script: the gate's tool on the gate's frames
  log("  type and foreign script (the gate's type_check on its own times)…");
  const py = process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts", "venv", "bin", "python");
  await ocrBinary(o.root);
  const tc = spawnSync(py, ["-I", path.join(o.root, "tools/world/type_check.py"), "--frames", ...typeT.map(still), "--sampled", "--span", String(Math.min(d, 600)), "--json", "--channel", o.channel], { cwd: o.root, encoding: "utf8", maxBuffer: 1 << 26 }).stdout;
  const tj = (() => { try { return JSON.parse(tc.trim().split("\n").filter((l) => l.startsWith("{")).at(-1) ?? "{}") as { verdict?: Record<string, { value: number; limit: number; pass: boolean }>; foreign?: Array<[string, string]> }; } catch { return {}; } })();
  const world = ["WORLD.md", "SCENES.md"].map((f) => path.join(o.job, f)).filter(existsSync).map((f) => readFileSync(f, "utf8")).join("\n");
  const why = world.match(/foreign script\s*[:\-—]\s*(.+)/i)?.[1];
  const at = (f: string) => { const m = /^t([\d.]+)\.jpg$/.exec(path.basename(f)); return m ? `${Number(m[1])} s` : f; };
  // foreign script is looked for on EVERY still (the type sample stops at 600 s; Uber's last 56 s were never seen)
  const allStills = [...typeT, ...picT].map(still);
  const fa = spawnSync(py, ["-I", path.join(o.root, "tools/world/type_check.py"), "--frames", ...allStills, "--json", "--channel", o.channel], { cwd: o.root, encoding: "utf8", maxBuffer: 1 << 26 }).stdout;
  const fx = (() => { try { return (JSON.parse(fa.trim().split("\n").filter((l) => l.startsWith("{")).at(-1) ?? "{}") as { foreign?: Array<[string, string]> }).foreign ?? []; } catch { return tj.foreign ?? []; } })();
  add("foreign_text", fa.trim() !== "" && fx.every(([, t]) => foreignExcused(t, why)), fx.length ? `words in another script at ${fx.slice(0, 4).map(([f, t]) => `${at(f)} "${t}"`).join("; ")}${why ? ` — allowed: ${why.slice(0, 60)}` : " — remove it, or say why in WORLD.md (\"Foreign script: …\")"}` : "no words in a foreign script");
  const tv = tj.verdict ?? {};
  // the gate fails on these three; text on too many frames is printed for the eye (the gate prints it too)
  const typeFails = ["smallBoxed", "sizeSpread", "caps"].filter((k) => tv[k] && !tv[k]!.pass);
  add("type", Object.keys(tv).length > 0 && typeFails.length === 0, Object.entries(tv).map(([k, x]) => `${k} ${x.value} (${x.pass ? "ok" : "OUTSIDE"} ${x.limit})`).join(", ") || "type check did not run");

  // 3a. text in every clip and picture the film draws, at the source (a shot between the sample times is still seen):
  // 3 frames of each clip, each picture whole (hand Uber: a Ukrainian car-radio screen in a stock clip, picked from a
  // thumbnail-sized contact sheet, sat between the gate's sample times)
  {
    const { filmMedia } = await import("./plan.js");
    const adir = path.join(dir, "_assets"); mkdirSync(adir, { recursive: true });
    const frames: string[] = [], from = new Map<string, string>();
    for (const m of filmMedia(o.job)) {
      const src = path.join(o.job, "public", m);
      if (/\.(mp4|mov|webm)$/i.test(m)) {
        const len = Number(spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", src], { encoding: "utf8" }).stdout) || 0;
        for (const k of [0.2, 0.5, 0.8]) {
          const f = path.join(adir, `${path.basename(m).replace(/\.\w+$/, "")}_${k}.jpg`);
          spawnSync("ffmpeg", ["-v", "error", "-y", "-ss", String(len * k), "-i", src, "-frames:v", "1", f]);
          if (existsSync(f)) { frames.push(f); from.set(path.basename(f), `${m} at ${(len * k).toFixed(1)} s`); }
        }
      } else if (/\.(jpe?g|png|webp)$/i.test(m)) { frames.push(src); from.set(path.basename(src), m); }
    }
    const ao = frames.length ? spawnSync(py, ["-I", path.join(o.root, "tools/world/type_check.py"), "--frames", ...frames, "--json", "--channel", o.channel], { cwd: o.root, encoding: "utf8", maxBuffer: 1 << 26 }).stdout : "";
    const af = (() => { try { return (JSON.parse(ao.trim().split("\n").filter((l) => l.startsWith("{")).at(-1) ?? "{}") as { foreign?: Array<[string, string]> }).foreign ?? []; } catch { return []; } })();
    add("asset_text", (frames.length === 0 || ao.trim() !== "") && af.every(([, t]) => foreignExcused(t, why)), af.length ? `${af.length} clip or picture frame(s) carry words in another script: ${af.slice(0, 5).map(([f, t]) => `${from.get(f) ?? f} "${t}"`).join("; ")}${why ? ` — allowed: ${why.slice(0, 60)}` : " — choose another, crop it out, or say why in WORLD.md (\"Foreign script: …\")"}` : `${frames.length} frames of the film's clips and pictures: no words in a foreign script`);
  }

  // 3b. the type look against our earlier films: the gate's measure on its own 60 times
  {
    // rendered stills read a little differently from frames seeked out of the encoded film (hand Uber, 2026-11-30:
    // ≥ 1.906 on stills, 1.898 at the gate), so preflight asks for a margin over the bar before a 35-minute render
    const tl = typeLookFrames(o.root, path.basename(o.job), lookT.map(still), true, versionOf(o.job));
    const near = tl?.nearest?.[0];
    const ok = Boolean(tl && near ? near.distance >= tl.bar + TYPE_LOOK_MARGIN : tl?.pass);
    add("type_look", ok, !tl ? "the type look could not be measured" : `nearest of ours ${near ? `${near.film} at ${near.distance}` : "—"} — needs ≥ ${tl.bar} at the gate, ≥ ${(tl.bar + TYPE_LOOK_MARGIN).toFixed(3)} on stills (they read slightly unlike the encoded film)${ok ? "" : "; set each kind of line the way the channel does, in this film's own world"}`);
  }

  // 4. darkness: the channel's darkest 5 % of frames is its bar (scene-check's own measure)
  const all = [...typeT, ...picT].sort((a, b) => a - b);
  const bar = darkBar(o.root, o.channel);
  const dark = all.filter((t) => litShare(still(t)) < bar);
  { const { voiceSeams } = await import("./voice-seams.js"); const v = voiceSeams(o.root, o.job); add("voice_seams", v.pass, v.detail); }
  { const { voiceTiming } = await import("./voice-seams.js"); const v = voiceTiming(o.root, o.job); add("voice_timing", v.pass, v.detail); }
  // the draft and its mix must be of the current source, or every draft-based check measures a film that no longer exists
  { const { pictureSourceAge, soundSourceAge, stale } = await import("./source-age.js");
    const dr = path.join(o.job, "draft.mp4"), dm = path.join(o.job, "draft_mix.mp4"), cmp = path.join(o.job, "COMPARE.json");
    const old = [stale(dr, pictureSourceAge(o.job)) ? "draft.mp4 is older than the source" : "", existsSync(dm) && (stale(dm, soundSourceAge(o.job)) || (existsSync(dr) && stale(dm, statSync(dr).mtimeMs))) ? "draft_mix.mp4 is older than its picture or sound plan" : "", existsSync(cmp) && existsSync(dm) && stale(cmp, statSync(dm).mtimeMs) ? "COMPARE.json is older than the draft's mix" : ""].filter(Boolean);
    add("current_draft", old.length === 0, old.length ? `${old.join("; ")} — film-tools render --draft, mix, compare, in that order` : "the draft, its mix and the comparison are of the current source"); }
  // the mix's pauses, on the draft's mix (the cheapest mix with the music in it): near-silent pauses a minute against
  // the channel's (pause_depth.py)
  if (existsSync(path.join(o.job, "draft_mix.mp4"))) {
    const py = process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts", "venv", "bin", "python");
    const q = spawnSync(py, ["-I", path.join(o.root, "tools/referee/pause_depth.py"), path.join(o.job, "draft_mix.mp4"), "--json", "--allow", (JSON.parse(existsSync(path.join(o.job, "mix.json")) ? readFileSync(path.join(o.job, "mix.json"), "utf8") : "{}") as { drops?: Array<{ from: number; to: number }> }).drops?.map((d) => `${d.from}-${d.to}`).join(",") ?? ""], { cwd: o.root, encoding: "utf8" });
    try { const v = JSON.parse((q.stdout ?? "").trim().split("\n").at(-1) ?? "") as { pass: boolean; deep_pauses_per_min: number; depth_db: number; band: { deep_pauses_per_min: { p90: number } }; at: number[] };
      add("pauses", v.pass, `${v.deep_pauses_per_min} near-silent pauses a minute in the draft's mix (channel ≤ ${v.band.deep_pauses_per_min.p90.toFixed(1)})${v.pass ? "" : ` at ${v.at.slice(0, 8).join(", ")} s — the bed must carry the narrator's pauses`}`); }
    catch { add("pauses", false, `the mix's pauses could not be measured: ${(q.stderr ?? "").slice(-160)}`); }
  } else add("pauses", false, "no draft mix to measure the pauses on — film-tools render --draft, then film-tools mix");
  // a hand film's footage plan, exact from its source (no render): replays, clips too short, clips with no length
  if (existsSync(path.join(o.job, "src", "Film.tsx")) && existsSync(path.join(o.job, "src", "durs.json"))) {
    const py = process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts", "venv", "bin", "python");
    const q = spawnSync(py, ["-I", path.join(o.root, "tools/referee/footage_plan.py"), o.job, "--json"], { cwd: o.root, encoding: "utf8" });
    try {
      const f = JSON.parse((q.stdout ?? "").trim().split("\n").at(-1) ?? "") as { pass: boolean; uses: number; replays: unknown[][]; short: unknown[][]; no_length: unknown[][]; jumps?: unknown[][] };
      const jumps = f.jumps ?? [];
      add("footage_plan", f.pass, `${f.uses} footage uses: ${f.replays.length} replay(s) within 60 s, ${f.short.length} clip(s) too short for their shot, ${f.no_length.length} with no length, ${jumps.length} jump(s) inside the footage (back-to-back shots of one clip skipping ahead: frames skipped mid-shot)${f.pass ? "" : ` — ${[...f.replays, ...f.short, ...f.no_length, ...jumps].slice(0, 4).map((r) => r.join(" ")).join("; ")}`}`);
    } catch { add("footage_plan", false, `the footage plan could not be read: ${(q.stderr ?? "").slice(-160)}`); }
  }
  add("dark_frames", dark.length / all.length <= DARK_SHARE_MAX, `${dark.length} of ${all.length} frames show almost nothing (under the channel's darkest-5 % bar, ${(bar * 100).toFixed(1)} % lit)${dark.length ? ` at ${dark.slice(0, 10).join(", ")} s` : ""} — at most ${Math.round(DARK_SHARE_MAX * 100)} %`);
  // burnt highlights: frames with over 5 % of the picture pure white (the channel: 2.8 % of its frames; a brightness lift
  // over already-lit footage burnt hand Uber's dashcam to 6–18 %) — on the stills, before any full render
  const burnt = all.filter((t) => burntShare(still(t)) > 0.05);
  add("burnt_frames", burnt.length / all.length <= 0.05, `${burnt.length} of ${all.length} frames have over 5 % of the picture burnt to white${burnt.length ? ` at ${burnt.slice(0, 10).join(", ")} s` : ""} — at most 5 % of frames (the channel: 2.8 %); lift exposure with a curve, never a multiply over lit footage`);

  // 5. the picture referee on the stills (the gate scores the film in stretches; this is the same model and bar)
  try {
    const { refereeConfig, refereeScore } = await import("../referee/score.js");
    if (refereeConfig(path.join(o.root, "data"), o.channel)) {
      log("  picture referee…");
      const v = await refereeScore({ root: o.root, data: path.join(o.root, "data"), reference: path.resolve(o.root, process.env.OPUMIA_REFERENCE_DIR ?? "Reference"), channel: o.channel, stills: all.map(still).map((f) => filmFrame(f)), excludeJob: versionOf(o.job) });
      // the weakest moments by film time (each still is scored on its own)
      const weak = v.stretches.filter((x) => x.file && x.score > 0).sort((a, b) => a.score - b.score).slice(0, 5).map((x) => `${path.basename(x.file!).replace(/^t|\.jpg$/g, "")} s (${x.score.toFixed(2)})`);
      // every still's score, for the fix list (lowest first)
      writeFileSync(path.join(o.job, "PREFLIGHT.referee.json"), JSON.stringify(v.stretches.filter((x) => x.file).map((x) => ({ t: Number(path.basename(x.file!).replace(/^t|\.jpg$/g, "")), score: x.score })).sort((a, b) => a.score - b.score), null, 1));
      add("referee", v.pass, `${v.score} on ${all.length} stills against the channel (bar ${v.bar})${weak.length ? `; weakest: ${weak.join(", ")}` : ""}`);
    }
  } catch (e) { add("referee", false, `the referee could not score the stills: ${(e as Error).message.slice(0, 160)}`); }

  // 5b. where the pictures come from, by the channel's own labels (hand Uber: 53 % generic stock b-roll, the channel's
  //     films at most 31 %; three blind judges named it first)
  try {
    const { sourceMix, stockAtFor } = await import("./source-mix.js");
    const m = await sourceMix({ root: o.root, data: path.join(o.root, "data"), frames: all.map(still), isStock: stockAtFor(o.job, d, (f) => Number(path.basename(f).replace(/^t|\.jpg$/g, ""))) });
    if (m) add("source_mix", m.pass, `${Math.round(m.stockBroll * 100)} % of the stills read as generic stock b-roll (the channel's films at most ${Math.round(m.bar * 100)} %)${m.pass ? "" : `; the stock-looking stills: ${m.stockFrames.slice(0, 12).map((f) => f.replace(/^t|\.jpg$/g, "")).join(", ")} s — build them from film, TV and press of the named people and events, or the subject's own things`}`);
    // the designed beats at the channel's craft: their stills on the referee against the channel's own designed shots
    const scores = (() => { try { return JSON.parse(readFileSync(path.join(o.job, "PREFLIGHT.referee.json"), "utf8")) as Array<{ t: number; score: number }>; } catch { return []; } })();
    const { DESIGNED_BAND } = await import("./source-mix.js");
    const des = m ? scores.filter((x) => m.labels[`t${x.t.toFixed(2)}.jpg`] === "designed").sort((a, b) => a.score - b.score) : [];
    if (des.length >= 5) { const med = des[Math.floor((des.length - 1) / 2)]!.score; add("designed_craft", med >= DESIGNED_BAND.p25, `${des.length} designed stills, median ${med} on the referee (the channel's own designed shots: median ${DESIGNED_BAND.median}, p25 ${DESIGNED_BAND.p25})${med >= DESIGNED_BAND.p25 ? "" : `; the weakest: ${des.slice(0, 8).map((x) => `${x.t} s (${x.score})`).join(", ")} — build them as the twin builds its designed beats: one lit, textured world; hero objects that fill the frame with depth; documents as paper; the brand in a real person's hands`}`); }
  } catch (e) { add("source_mix", false, `the source mix could not be measured: ${(e as Error).message.slice(0, 160)}`); }

  // 5c. the cut, the camera and the sound against the channel (film-tools compare on a draft): what the stills cannot
  //     show (hand Uber: a still camera, a quiet constant bed — 14 measures outside the channel's range)
  {
    const { craftsVerdict, seenInMotion } = await import("./compare-check.js");
    const dr = path.join(o.job, "draft.mp4");
    if (existsSync(dr)) for (const c of seenInMotion(o.root, dr)) add(c.id, c.pass, c.detail);
    else add("transition_pops", false, "no draft to watch the transitions and repeated pictures on — film-tools render --draft");
    const v = craftsVerdict(o.job);
    add("crafts", v.pass, v.detail);
  }

  // 6. the blind check before any full render (hand Uber, 2026-11-30: picked out at 42–50 % only after three
  //    renders) — mocks or stills judged among five of the channel's films, passed
  {
    const { blindRounds } = await import("./blind.js");
    const rs = blindRounds(o.job), ok = rs[0]?.verdict.pass ? rs[0] : undefined;  // the newest verdict: an old pass never outlives a later failure
    add("blind", Boolean(ok), ok ? `passed blind (${ok.mode ?? "mocks"}, ${path.basename(ok.dir)}): ${ok.verdict.why}` : rs[0] ? `the last blind check failed (${path.basename(rs[0].dir)}): ${rs[0].verdict.why} — answer the tells in BLIND.md, then film-tools blind again` : "no blind check yet — mock the beats (or render stills), then film-tools blind [--no-judges]; nothing is rendered in full before the judges cannot pick it out");
  }

  return finish(o, checks, stamp, t0, true);
}

/** What a full preflight must have answered (it stops early on a broken source: that is already a fail). */
/** The still as the film carries it: through the film's own encoder. The referee and its bar were measured on video frames, and
 *  a fresh still reads 0.22 lower than the same moment of the film (48 moments of hand Chinese cars, 2026-12-04: stills 4.75,
 *  the film 4.97, stills through this pipe 4.96). Falls back to the still itself. */
function filmFrame(f: string): string {
  const dir = path.join(path.dirname(f), "as-film"), v = path.join(dir, "frame.mp4"), out = path.join(dir, path.basename(f));
  mkdirSync(dir, { recursive: true });
  const e = spawnSync("ffmpeg", ["-v", "error", "-y", "-i", f, "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2", "-frames:v", "1", "-c:v", "libx264", "-crf", "18", "-pix_fmt", "yuv420p", v]);
  if (e.status !== 0 || spawnSync("ffmpeg", ["-v", "error", "-y", "-i", v, "-frames:v", "1", "-q:v", "2", out]).status !== 0) return f;
  return out;
}

export const PREFLIGHT_REQUIRED = ["scene_rules", "story", "fair_use", "sources", "licences_listed", "no_ai", "sound_licensed", "foreign_text", "type", "asset_text", "type_look", "voice_seams", "voice_timing", "current_draft", "pauses", "dark_frames", "burnt_frames", "referee", "source_mix", "transition_pops", "repeated_pictures", "crafts", "blind"] as const;
function finish(o: { job: string }, checks: GateCheck[], stamp: string, t0: number, whole = false): { pass: boolean; checks: GateCheck[]; stamp: string; seconds: number } {
  if (whole) checks.push(...missingAnswers(checks, PREFLIGHT_REQUIRED));
  const pass = noFaults(checks);
  const seconds = Math.round((Date.now() - t0) / 1000);
  const fails = checks.filter(blocks).map((c) => c.id);
  const json = path.join(o.job, "PREFLIGHT.json");
  writeFileSync(`${json}.tmp`, JSON.stringify({ pass, stamp, picture: pictureStamp(o.job), fails, seconds, at: new Date().toISOString(), checks }, null, 1));
  renameSync(`${json}.tmp`, json);
  recordStage(o.job, { stage: "preflight", pass, fails, seconds, wallS: seconds, checks: Object.fromEntries(checks.map((c) => [c.id, c.pass])) });
  const md = [`# Preflight — ${pass ? "PASS: the full render may start" : "FAIL: fix these before any full render"}`, "", `${checks.length} checks in ${seconds} s, sources ${stamp}. The gate runs the same checks on the finished film, plus loudness, the mix and the encoded length.`, "", "FAIL stops the render; NOTE is a measure off the channel's range: reported, never chased (verdict.ts).", "", ...checks.map((c) => `- **${verdictWord(c)} ${c.id}** — ${c.detail}`), ""].join("\n");
  writeFileSync(path.join(o.job, "PREFLIGHT.md"), md);
  return { pass, checks, stamp, seconds };
}
