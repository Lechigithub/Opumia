// Crafts predicted from the source, before any render (owner, 2026-12-02: "every check that can be done before a
// render"): what tools/referee/crafts.py and compare.py will later measure on the draft — cutting, transitions, words on
// screen, moving layers, sound effects, the bed, the narration — counted from the film's own code (shots and their
// transition props, text components and their `at` times, layers), mix.json and timed-script.json, and set beside the
// channel's bands. Each prediction mirrors its measure's own sampling (words: every 2 s from 1 s, ±4 s sync window,
// pairs 0.25 s apart) so that, where the source decides the measure, the two agree.
//
// A prediction is trusted only where it tracked the measured value on our earlier films (CALIBRATION, made by
// dev/craft-predict-calibrate.ts from out/<job>/COMPARE.json, read only); the rest are "render only" — light, faces,
// palette, the narrator's voice and anything a detector reads off pixels or a separated stem the code cannot see.
//
// Also the caption timing rules (A): an on-screen word that is also spoken appears within 4 s of being said (the
// channel's `words_synced` window), never after its sentence has ended, and two captions never sit in one place at once.
import { existsSync, readFileSync, readdirSync, mkdirSync, writeFileSync, renameSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { loadFilm, handTransitions, sequencesOf, wordsOnly, REPO, type Film, type Scene, type Violation } from "./scene-rules.js";
import { verdictOf, CRAFT_EXEMPT } from "./compare-check.js";

const FPS = 24;
const r3 = (x: number) => Math.round(x * 1000) / 1000;
const jread = <T>(f: string, d: T): T => { try { return JSON.parse(readFileSync(f, "utf8")) as T; } catch { return d; } };
const norm = (w: string) => w.toLowerCase().replace(/[^a-z]/g, "");
const STOP = new Set(["that", "this", "with", "from", "have", "they", "were", "what", "when", "will", "your", "their", "there", "about", "into", "them", "then", "than", "been", "more", "only", "over", "also", "just", "like", "some", "even", "much", "very", "most", "such", "each", "here", "where", "which", "while", "would", "could", "should"]);

/** The repository whose data/ and Reference/ hold the channel's bands (a worktree's own data/ may not). */
export function dataRoot(): string {
  if (existsSync(path.join(REPO, "data", "referee"))) return REPO;
  try { const g = readFileSync(path.join(REPO, ".git"), "utf8"); const m = /gitdir:\s*(.+?)\/\.git\/worktrees\//.exec(g); if (m && existsSync(path.join(m[1]!, "data", "referee"))) return m[1]!; } catch { /* a plain checkout */ }
  return REPO;
}

// ---- the film read as events
export type TextEl = { text: string; words: string[]; at: number; end: number; scene: string; tag: number; comp: string; x?: number; y?: number; moving: boolean };
export type Layer = { at: number; end: number; continuous: boolean; scene: string; comp: string };
export type Shot = { scene: string; a: number; b: number; kind: "hard" | "whip" | "dissolve" | "dip" | "flash" | "shaped" | "wipe" | "glitch"; burn: boolean };
type Tag = { name: string; attrs: string; at: number };

/** JSX tags in a line, attributes read with their braces and quotes balanced (a `=>` or `>` inside braces is not the end). */
export function parseTags(s: string): Tag[] {
  const out: Tag[] = [];
  const re = /<([A-Z]\w*)\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    let i = m.index + m[0].length, depth = 0, q = "";
    for (; i < s.length; i++) {
      const c = s[i]!;
      if (q) { if (c === q && s[i - 1] !== "\\") q = ""; continue; }
      if (c === '"' || c === "'" || c === "`") { q = c; continue; }
      if (c === "{") depth++; else if (c === "}") depth--;
      else if (c === ">" && depth === 0) break;
    }
    out.push({ name: m[1]!, attrs: s.slice(m.index + m[0].length, i), at: m.index });
  }
  return out;
}
const NOT_TEXT = /^(src|bg|pos|color|c|topColor|font|align|map|kind|dir|fit|filter|blend|tint|accent|ink|glow|mode|side|ease|shape|id|name|key|file|seed|path|weight|family)$/;
const pathLike = (v: string) => /\.(png|jpe?g|svg|mp4|webm|mov|webp|gif|mp3|wav)$/i.test(v) || /^(#|rgba?\(|hsla?\(|url\()/.test(v) || /^-?[\d.]+(%|px|deg|s)?$/.test(v) || /^[\d.]+% [\d.]+%$/.test(v);

/** A component's frame motion: continuous (a drift, a float: sin/cos of the frame, or a move over the whole shot). */
function continuous(film: Film, name: string): boolean {
  const c = film.comps.get(name);
  if (!c) return false;
  const body = c.src.lines.slice(c.start, c.end + 1).join("\n");
  return /Math\.(sin|cos)\(\s*\(?\s*(f|frame|t)\b/.test(body) || /interpolate\(\s*(f|frame|t)\s*,\s*\[\s*0\s*,\s*(d|len|durationInFrames|total|dur)\b/.test(body);
}
/** A component switched off in the film's own code (its body starts by returning nothing). */
function drawsNothing(film: Film, name: string): boolean {
  const c = film.comps.get(name);
  return Boolean(c && /^[^{]*\{\s*return null\s*;/.test(c.src.lines.slice(c.start, c.start + 3).join(" ").replace(/^.*?=>\s*/, "")));
}
const BASE = new Set(["S", "Look", "Ground", "Vid", "Pic", "Telly", "Sequence", "AbsoluteFill", "Cut", "Tear", "Burn", "Flash", "Expo", "Grade", "Enter", "DarkPlate", "OffthreadVideo", "Img", "Video"]);

/** Every text element, layer and shot of the film, in film seconds. */
export function filmEvents(film: Film): { texts: TextEl[]; layers: Layer[]; shots: Shot[] } {
  const texts: TextEl[] = [], layers: Layer[] = [], shots: Shot[] = [];
  const sorted = [...film.scenes].sort((x, y) => x.a - y.a);
  const tr = film.kind === "hand" ? handTransitions(film) : null;
  const all = film.srcs.map((s) => s.text).join("\n");
  const autoK = /const k = Math\.round\(a \* 10\) % 3/.test(all) && /tear \?\? \(plain && k === 0/.test(all);
  const hasDefaultAt = (comp: string) => film.comps.get(comp)?.props.get("at");
  let tagN = 0;
  for (const [k, sc] of sorted.entries()) {
    const prev = sorted[k - 1];
    const body = film.kind === "hand" ? sc.body : sc.src.text;
    // the shot and how it comes in
    let pre = 0;
    if (film.kind === "hand" && tr) {
      const p = sc.props, n = (key: string) => Number(new RegExp(`\\b${key}=\\{\\s*(-?\\d+)\\s*\\}`).exec(p)?.[1] ?? 0);
      const plain = !n("g") && !n("xin") && !n("into") && !n("wi") && !/\bhard\b/.test(p);
      const kk = Math.round(sc.a * 10) % 3;
      // the film's own S picks a tear or whip for some plain shots (hand Uber's rule, read only when its S is that code)
      const tear = /\btear=/.test(p) ? n("tear") !== 0 : autoK && plain && kk === 0;
      const whip = n("wi") !== 0 || (autoK && plain && !tear && (kk === 1 || (kk === 2 && Math.round(sc.a) % 2 === 0)));
      const gap = prev ? sc.a - prev.b : sc.a;
      const kind: Shot["kind"] = /<Flash\b/.test(body) ? "flash" : n("g") ? "glitch" : gap > 0.05 || (n("xin") && (!prev || gap > 0.01)) ? "dip" : tear ? "shaped" : whip ? "whip" : n("xin") ? "dissolve" : "hard";
      shots.push({ scene: sc.id, a: sc.a, b: sc.b, kind, burn: /\bburn\b/.test(p) || /<Burn\b/.test(body) });
      pre = n("xin") + (tear ? tr.tearF : 0);
    } else shots.push({ scene: sc.id, a: sc.a, b: sc.b, kind: "hard", burn: /\bBurn|LightLeak|leak/i.test(body) });
    // hand films count `at` in frames from the shot's Sequence start (which a tear or cross-in starts early); agent
    // films in seconds from the scene's start (its lead included)
    const t0 = film.kind === "hand" ? sc.a - pre / FPS : sc.a - sc.lead;
    const unit = film.kind === "hand" ? 1 / FPS : 1;
    // a time written as arithmetic of literals and the film's at(a, t) helper (frames) — evaluated only when nothing
    // else is left in it
    const atOf = (e: string | undefined): number | null => {
      if (!e) return null;
      const x = e.trim().replace(/\bat\(\s*([\d.]+)\s*,\s*([\d.]+)\s*\)/g, (_, a, t) => String(Math.max(0, Math.round((Number(t) - Number(a)) * FPS)) * (film.kind === "hand" ? 1 : 1 / FPS))).replace(/\blead\b/g, String(sc.lead));
      if (!/^[\d.+\-*/() ]+$/.test(x)) return null;
      try { const v = Function(`"use strict"; return (${x});`)() as number; return Number.isFinite(v) ? v * unit : null; } catch { return null; }
    };
    // its words and layers
    for (const tg of parseTags(body)) {
      tagN++;
      if (BASE.has(tg.name) || drawsNothing(film, tg.name)) continue;
      const tagAt = atOf(/\bat=\{([^{}]*(?:\([^)]*\)[^{}]*)*)\}/.exec(tg.attrs)?.[1]) ?? atOf(hasDefaultAt(tg.name) ?? undefined) ?? 0;
      const num = (key: string) => { const v = new RegExp(`\\b${key}=\\{\\s*(-?[\\d.]+)\\s*\\}`).exec(tg.attrs)?.[1] ?? film.comps.get(tg.name)?.props.get(key) ?? undefined; const x = Number(v); return v !== undefined && v !== null && Number.isFinite(x) ? x : undefined; };
      const moving = continuous(film, tg.name);
      const strings: Array<{ text: string; at: number }> = [];
      // words given one by one ({ t: "…", at: N }) enter at their own times
      for (const m of tg.attrs.matchAll(/\{\s*(?:t|text|word|label)\s*:\s*(["'])((?:(?!\1).)+)\1\s*,\s*at\s*:\s*([^,}]+)/g)) strings.push({ text: m[2]!, at: atOf(m[3]) ?? tagAt });
      const rest = tg.attrs.replace(/\{\s*(?:t|text|word|label)\s*:\s*(["'])((?:(?!\1).)+)\1\s*,\s*at\s*:\s*([^,}]+)/g, "");
      for (const m of rest.matchAll(/\b(\w+)\s*=\s*(?:\{\s*)?(["'])((?:(?!\2).)*)\2/g)) if (!NOT_TEXT.test(m[1]!) && !pathLike(m[3]!) && /[A-Za-z]{2}/.test(m[3]!)) strings.push({ text: m[3]!, at: tagAt });
      for (const m of rest.matchAll(/\b(t|text|word|label|title)\s*:\s*(["'])((?:(?!\2).)+)\2/g)) if (!pathLike(m[3]!)) strings.push({ text: m[3]!, at: tagAt });
      const shotEnd = sc.b;
      const hold = atOf(/\bhold=\{([^{}]*(?:\([^)]*\)[^{}]*)*)\}/.exec(tg.attrs)?.[1]) ?? (num("hold") !== undefined ? num("hold")! * unit : undefined);
      for (const s of strings) {
        const at = t0 + s.at, words = s.text.split(/\s+/).map(norm).filter(Boolean);
        if (!words.length) continue;
        texts.push({ text: s.text, words, at, end: hold !== undefined && hold < 900 * unit ? Math.min(shotEnd, at + hold + 6 * unit) : shotEnd, scene: sc.id, tag: tagN, comp: tg.name, x: num("x"), y: num("y"), moving });
      }
      if (!wordsOnly(film, tg.name) || strings.length) layers.push({ at: t0 + tagAt, end: shotEnd, continuous: moving, scene: sc.id, comp: tg.name });
    }
  }
  if (film.kind === "agent") {  // the hand-overs between scenes as the orchestrator wrote them
    const seqs = sequencesOf(film);
    for (const s of shots) { const q = seqs.find((x) => x.name === s.scene), pi = seqs.indexOf(q!) - 1, p = seqs[pi]; if (q && p && p.from + p.dur > q.from) s.kind = "dissolve"; }
  }
  return { texts, layers, shots };
}

// ---- predictions
export type Pred = { key: string; measure: string; group: "cutting" | "crafts" | "sound"; value: number; where: Array<number | string>; why: string };
const pct = (a: number[], p: number) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y), i = (s.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i); return s[lo]! + (s[hi]! - s[lo]!) * (i - lo); };

export function predict(film: Film): Pred[] {
  const L = film.length, mins = L / 60;
  const { texts, layers, shots } = filmEvents(film);
  const out: Pred[] = [];
  const add = (group: Pred["group"], key: string, measure: string, value: number, where: Array<number | string>, why: string) => out.push({ group, key, measure, value: r3(value), where: where.slice(0, 12), why });
  // cutting (compare.py: shot lengths)
  const lens = shots.map((s) => s.b - s.a).filter((x) => x > 0.05);
  const total = lens.reduce((t, x) => t + x, 0);
  add("cutting", "median_shot_s", "median shot length (s)", pct(lens, 0.5), [], "median length of the shots the source cuts (S lines / plan scenes)");
  add("cutting", "cuts_per_min", "cuts a minute", lens.length / mins, [], "shots a minute");
  add("cutting", "long_hold_share", "share of the film in holds of 8 s or more", lens.filter((x) => x >= 8).reduce((t, x) => t + x, 0) / Math.max(1e-6, total), shots.filter((s) => s.b - s.a >= 8).map((s) => s.a), "seconds in shots of 8 s or more over all shot seconds");
  add("cutting", "p90_shot_s", "longest tenth of shots (s)", pct(lens, 0.9), [], "90th percentile of shot length");
  // transitions (crafts.py: transitions, transitions_full)
  const n = Math.max(1, shots.length), by = (k: Shot["kind"]) => shots.filter((s) => s.kind === k);
  add("crafts", "transitions_per_min", "transitions a minute", shots.length / mins, [], "shots a minute (each shot comes in one way)");
  for (const [k, kind] of [["share_hard", "hard"], ["share_whip", "whip"], ["share_dip", "dip"], ["share_flash", "flash"], ["share_dissolve", "dissolve"]] as const) add("crafts", k, `share of ${kind} transitions`, by(kind).length / n, by(kind).map((s) => s.a), `shots coming in by ${kind}, of all shots`);
  add("crafts", "shaped_per_min", "shaped wipes (tears, ink) a minute", by("shaped").length / mins, by("shaped").map((s) => s.a), "tears a minute");
  add("crafts", "wipe_per_min", "wipes a minute", by("wipe").length / mins, by("wipe").map((s) => s.a), "wipes a minute");
  add("crafts", "burn_per_min", "burns and light leaks a minute", shots.filter((s) => s.burn).length / mins, shots.filter((s) => s.burn).map((s) => s.a), "burns and light leaks a minute");
  // words on screen (crafts.py: words_on_screen, text_motion — samples every 2 s from 1 s, a pair 0.25 s apart)
  const ts = jread<{ segments?: Array<{ endS: number; words?: Array<{ word: string; startS: number; endS: number }> }> }>(path.join(film.job, "timed-script.json"), {});
  const spoken = (ts.segments ?? []).flatMap((s) => (s.words ?? []).map((w) => ({ w: norm(w.word), t: w.startS })));
  const on = (t: number) => texts.filter((x) => x.at <= t && t < x.end);
  let has = 0, nWords = 0, synced = 0, tot = 0, withText = 0, moving = 0, entries = 0, grow = 0, nPairs = 0, prev = false;
  const wEntries: number[] = [], wNoSync: string[] = [], wGrow: number[] = [];
  const samples: number[] = []; for (let t = 1; t < L - 1; t += 2) samples.push(t);
  for (const t of samples) {
    const a = on(t).filter((x) => x.words.join("").length >= 3), b = on(t + 0.25).filter((x) => x.words.join("").length >= 3);
    const pres = a.length > 0;
    if (pres && !prev) { entries++; wEntries.push(t); }
    prev = pres;
    if (!pres) continue;
    has++;
    const ws = new Set(a.flatMap((x) => x.words));
    nWords += ws.size;
    for (const w of ws) { if (w.length < 4) continue; tot++; if (spoken.some((s) => s.w === w && Math.abs(s.t - t) <= 4)) synced++; else if (wNoSync.length < 12) wNoSync.push(`${t}:${w}`); }
    if (b.length) {
      withText++; nPairs++;
      const anim = a.concat(b).some((x) => x.at > t - 0.3 && x.at <= t + 0.25);
      if (anim) { grow++; wGrow.push(t); }
      if (anim || a.filter((x) => x.moving).length * 2 > a.length) moving++;
    }
  }
  const S = Math.max(1, samples.length);
  add("crafts", "text_share", "share of frames with words", has / S, [], "samples (every 2 s) with words of ≥ 3 letters drawn by the film's text");
  add("crafts", "screen_words_per_min", "words on screen a minute", nWords / mins, [], "distinct words on screen at each 2 s sample, summed, a minute");
  if (spoken.length) add("crafts", "words_synced", "on-screen words also spoken within 4 s", tot ? synced / tot : 0, wNoSync, "on-screen words of ≥ 4 letters spoken within ±4 s of the sample (where: words not spoken near)");
  add("crafts", "text_entries_per_min", "words entering a minute", entries / mins, wEntries, "samples with words after a sample without, a minute");
  add("crafts", "text_scaling", "share of words animating in", nPairs ? grow / nPairs : 0, wGrow, "samples whose words are entering (at within 0.3 s before to 0.25 s after)");
  add("crafts", "kinetic_text", "share of words that move", withText ? moving / withText : 0, [], "samples whose words enter or sit in a drifting component");
  // moving layers (crafts.py: layers — 6 fps steps where a block moves unlike the whole frame)
  const steps: boolean[] = []; for (let t = 0; t < L; t += 1 / 6) steps.push(layers.some((l) => t >= l.at && t < l.end && (l.continuous || t < l.at + 0.6)));
  const runs: number[] = []; steps.forEach((m, i) => { if (m && !steps[i - 1]) runs.push(r3(i / 6)); });
  add("crafts", "moving_layers_share", "share of time with layers moving over the shot (cut-outs, graphics)", steps.filter(Boolean).length / Math.max(1, steps.length), runs, "time with a drifting layer, or a layer in its first 0.6 s");
  add("crafts", "layer_moves_per_min", "layer moves (gags) a minute", runs.length / mins, runs, "starts of layer motion, a minute");
  // sound (crafts.py: sfx_and_music; compare.py: bed presence, drop-outs) from mix.json
  const mix = jread<{ beds?: Array<{ file: string; from: number; to: number }>; cues?: Array<{ t: number; file: string }>; drops?: Array<{ from: number; to: number }> }>(path.join(film.job, "mix.json"), {});
  const cues = mix.cues ?? [];
  const cls = (f: string) => /whoosh|swoosh|swish|whip/i.test(f) ? "whoosh" : /boom|rumble|sub/i.test(f) ? "boom" : /riser|drone|swell/i.test(f) ? "riser" : /impact|hit|thud|slam|punch/i.test(f) ? "impact" : "other";
  add("sound", "sfx_total_per_min", "sound hits a minute", cues.length / mins, cues.map((c) => c.t), "cues in mix.json a minute");
  for (const k of ["whoosh", "impact", "boom", "riser", "other"]) { const c = cues.filter((x) => cls(path.basename(x.file)) === k); add("sound", `sfx_${k}_per_min`, `${k} hits a minute`, c.length / mins, c.map((x) => x.t), `cues named ${k} a minute`); }
  const beds = [...(mix.beds ?? [])].sort((x, y) => x.from - y.from);
  add("sound", "music_changes_per_min", "music changes a minute", Math.max(0, beds.length - 1) / mins, beds.slice(1).map((b) => b.from), "bed changes a minute");
  add("sound", "drops_per_min", "music drop-outs a minute", (mix.drops ?? []).length / mins, (mix.drops ?? []).map((d) => d.from), "drops in mix.json a minute");
  let present = 0; for (let t = 0; t < L; t += 0.1) if (beds.some((b) => t >= b.from && t < b.to) && !(mix.drops ?? []).some((d) => t >= d.from && t < d.to)) present++;
  add("sound", "bed_presence", "share of time with the bed present", present / Math.max(1, L * 10), (mix.drops ?? []).map((d) => d.from), "time under a bed and outside the drops");
  // the narration (crafts.py: narrator) from the word times
  const words = (ts.segments ?? []).flatMap((s) => s.words ?? []);
  if (words.length) {
    add("crafts", "wpm", "narration words a minute", words.length / mins, [], "words in timed-script.json a minute");
    add("crafts", "sentence_words", "words a sentence", words.length / Math.max(1, (ts.segments ?? []).length), [], "words per segment");
    const gaps = words.slice(1).map((w, i) => w.startS - words[i]!.endS).filter((g) => g > 0.05);
    add("crafts", "pause_p50", "typical pause (s)", pct(gaps, 0.5), [], "median gap between words over 0.05 s");
    add("crafts", "pause_p90", "long pause (s)", pct(gaps, 0.9), [], "90th percentile of the gaps");
    const speak = words.reduce((t, w) => t + (w.endS - w.startS), 0);
    add("sound", "speech_share", "share of time speaking", speak / Math.max(1e-6, L), [], "seconds inside words over the film's length");
  }
  return out;
}

// ---- calibration: predicted vs measured on our films (dev/craft-predict-calibrate.ts writes these numbers)
// tol: a quarter of the channel's 10–90 % band. "source": kept (|predicted − measured| ≤ tol on every calibrated film).
export type Cal = { status: "source" | "render"; err: number; tol: number; films: string[]; note?: string };
// Made 2026-12-02 on the one film with a measured comparison of its current source (hand-uber-2: draft newer than
// Film.tsx). One film is thin: a measure kept here is re-checked each time another film is compared (run the script).
export const CALIBRATION: Record<string, Cal> = {
  median_shot_s: { status: "source", err: -0.067, tol: 0.83, films: ["hand-uber-2"] },
  cuts_per_min: { status: "render", err: 4.308, tol: 2.884, films: ["hand-uber-2"] },
  long_hold_share: { status: "render", err: -0.428, tol: 0.117, films: ["hand-uber-2"] },
  p90_shot_s: { status: "render", err: -8.86, tol: 5.892, films: ["hand-uber-2"] },
  transitions_per_min: { status: "source", err: -1.405, tol: 3, films: ["hand-uber-2"] },
  share_hard: { status: "render", err: -0.195, tol: 0.086, films: ["hand-uber-2"] },
  share_whip: { status: "render", err: 0.386, tol: 0.08, films: ["hand-uber-2"] },
  share_dip: { status: "render", err: -0.099, tol: 0.023, films: ["hand-uber-2"] },
  share_flash: { status: "render", err: -0.37, tol: 0.062, films: ["hand-uber-2"] },
  shaped_per_min: { status: "render", err: -7.586, tol: 3.775, films: ["hand-uber-2"] },
  wipe_per_min: { status: "render", err: -1.592, tol: 0.375, films: ["hand-uber-2"] },
  burn_per_min: { status: "render", err: -1.874, tol: 0.9, films: ["hand-uber-2"] },
  text_share: { status: "render", err: -0.131, tol: 0.07, films: ["hand-uber-2"] },
  screen_words_per_min: { status: "render", err: -79.995, tol: 20.925, films: ["hand-uber-2"] },
  words_synced: { status: "render", err: 0.26, tol: 0.119, films: ["hand-uber-2"] },
  text_entries_per_min: { status: "source", err: 0, tol: 0.6, films: ["hand-uber-2"] },
  text_scaling: { status: "render", err: -0.267, tol: 0.044, films: ["hand-uber-2"] },
  kinetic_text: { status: "source", err: -0.023, tol: 0.086, films: ["hand-uber-2"] },
  moving_layers_share: { status: "render", err: -0.229, tol: 0.026, films: ["hand-uber-2"] },
  layer_moves_per_min: { status: "render", err: -29.405, tol: 2.4, films: ["hand-uber-2"] },
  sfx_total_per_min: { status: "render", err: 11.615, tol: 2.925, films: ["hand-uber-2"] },
  sfx_impact_per_min: { status: "render", err: 6.463, tol: 0.075, films: ["hand-uber-2"] },
  sfx_boom_per_min: { status: "render", err: -0.094, tol: 0.05, films: ["hand-uber-2"] },
  sfx_riser_per_min: { status: "render", err: 0.281, tol: 0.05, films: ["hand-uber-2"] },
  sfx_other_per_min: { status: "render", err: -3.654, tol: 2.8, films: ["hand-uber-2"] },
  music_changes_per_min: { status: "render", err: -8.149, tol: 0.525, films: ["hand-uber-2"] },
  drops_per_min: { status: "render", err: -16.487, tol: 6.987, films: ["hand-uber-2"] },
  bed_presence: { status: "source", err: 0.023, tol: 0.028, films: ["hand-uber-2"] },
  wpm: { status: "source", err: -0.003, tol: 13.525, films: ["hand-uber-2"] },
  sentence_words: { status: "source", err: 0, tol: 0.92, films: ["hand-uber-2"] },
  pause_p50: { status: "source", err: 0, tol: 0.02, films: ["hand-uber-2"] },
  pause_p90: { status: "source", err: 0, tol: 0.072, films: ["hand-uber-2"] },
  speech_share: { status: "render", err: -0.216, tol: 0.012, films: ["hand-uber-2"] },
};

// ---- the channel's bands for every predicted measure
type Band = { p10: number; p50: number; p90: number; n?: number };
export function channelBands(): Record<string, Band> {
  const root = dataRoot(), cache = path.join(root, "data", ".cache", "precheck-bands.json");
  const crafts = path.join(root, "data", "referee", "magnates-media-crafts.json");
  const stamp = existsSync(crafts) ? `${statSync(crafts).mtimeMs}` : "none";
  const c = jread<{ stamp?: string; bands?: Record<string, Band> }>(cache, {});
  if (c.stamp === stamp && c.bands) return c.bands;
  const bands: Record<string, Band> = { ...(jread<{ band?: Record<string, Band> }>(crafts, {}).band ?? {}) };
  // cutting: the channel's films cut by compare.py's own detector, cached by it (data/.cache/compare/cuts-*.json)
  const cd = path.join(root, "data", ".cache", "compare");
  if (existsSync(cd)) {
    const rows = readdirSync(cd).filter((f) => /^cuts-.*\.json$/.test(f)).map((f) => jread<number[]>(path.join(cd, f), [])).filter((L) => L.length > 40).map((L) => {
      const sum = L.reduce((t, x) => t + x, 0);
      return { median_shot_s: pct(L, 0.5), long_hold_share: L.filter((x) => x >= 8).reduce((t, x) => t + x, 0) / sum, cuts_per_min: L.length / (sum / 60), p90_shot_s: pct(L, 0.9) };
    });
    for (const k of ["median_shot_s", "long_hold_share", "cuts_per_min", "p90_shot_s"] as const) { const xs = rows.map((r) => r[k]); if (xs.length) bands[k] = { p10: pct(xs, 0.1), p50: pct(xs, 0.5), p90: pct(xs, 0.9), n: xs.length }; }
  }
  // sound: compare.py's own channel_sound() over the channel's sound.json (JSON only)
  const py = process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts", "venv", "bin", "python");
  const r = spawnSync(py, ["-I", "-c", "import sys,json; sys.path.insert(0,'tools/referee'); import compare\ncs=compare.channel_sound(); print(json.dumps({k: compare.band([c[k] for c in cs]) for k in cs[0]}) if cs else '{}')"], { cwd: root, encoding: "utf8" });
  try { const s = JSON.parse((r.stdout ?? "").trim().split("\n").at(-1) ?? "{}") as Record<string, Band>; for (const [k, v] of Object.entries(s)) bands[k] = v; } catch { /* no sound bands */ }
  try { mkdirSync(path.dirname(cache), { recursive: true }); const tmp = `${cache}.${process.pid}.tmp`; writeFileSync(tmp, JSON.stringify({ stamp, bands })); renameSync(tmp, cache); } catch { /* not cached */ }
  return bands;
}

// ---- caption timing (A)
export function captionRules(film: Film): Violation[] {
  const out: Violation[] = [];
  const ts = jread<{ segments?: Array<{ endS: number; startS: number; words?: Array<{ word: string; startS: number; endS: number }> }> }>(path.join(film.job, "timed-script.json"), {});
  const spoken = (ts.segments ?? []).flatMap((s) => (s.words ?? []).map((w) => ({ w: norm(w.word), t: w.startS, segEnd: s.endS })));
  if (!spoken.length) return out;
  const { texts } = filmEvents(film);
  const sceneAt = (id: string) => film.scenes.find((s) => s.id === id);
  const where = (id: string) => { const sc = sceneAt(id); return sc ? `${sc.src.rel}:${sc.line + 1}` : id; };
  const seen = new Set<number>();
  for (const x of texts) {
    // a caption of the narration: its words of ≥ 4 letters that the narrator says within 30 s of it
    const key = x.words.filter((w) => w.length >= 4 && !STOP.has(w));
    const near = key.map((w) => spoken.filter((s) => s.w === w && Math.abs(s.t - x.at) <= 30).sort((p, q) => Math.abs(p.t - x.at) - Math.abs(q.t - x.at))[0]).filter((s): s is NonNullable<typeof s> => Boolean(s));
    if (!near.length || near.length * 2 < key.length) continue;
    const best = near.sort((p, q) => Math.abs(p.t - x.at) - Math.abs(q.t - x.at))[0]!;
    const d = x.at - best.t;
    if (Math.abs(d) > 4) out.push({ rule: "caption_sync", level: "warn", scene: x.scene, t: r3(x.at), at: where(x.scene), why: `"${x.text.slice(0, 40)}" appears ${r3(Math.abs(d))} s ${d > 0 ? "after" : "before"} "${best.w}" is said (${r3(best.t)} s) — the channel's words sit within 4 s of their line` });
    else if (x.at > best.segEnd + 0.25 && best.t < x.at) out.push({ rule: "caption_late", level: "fail", scene: x.scene, t: r3(x.at), at: where(x.scene), why: `"${x.text.slice(0, 40)}" appears at ${r3(x.at)} s, after its line ended (${r3(best.segEnd)} s)` });
  }
  // two captions in one place at once (different tags, both placed, both on screen)
  const placed = texts.filter((x) => x.y !== undefined);
  for (let i = 0; i < placed.length; i++) for (let j = i + 1; j < placed.length; j++) {
    const p = placed[i]!, q = placed[j]!;
    if (p.tag === q.tag || p.scene !== q.scene || seen.has(q.tag)) continue;
    const from = Math.max(p.at, q.at), to = Math.min(p.end, q.end);
    if (to - from > 0.5 && Math.abs((p.y ?? 0) - (q.y ?? 0)) < 0.06 && Math.abs((p.x ?? 0.5) - (q.x ?? 0.5)) < 0.15) { seen.add(q.tag); out.push({ rule: "caption_overlap", level: "fail", scene: p.scene, t: r3(from), at: where(p.scene), why: `"${p.text.slice(0, 30)}" (${p.comp}) and "${q.text.slice(0, 30)}" (${q.comp}) share one place (y ${p.y}) from ${r3(from)} to ${r3(to)} s` }); }
  }
  return out;
}

// ---- the verdict on the predicted crafts
export type CraftRow = Pred & { band?: Band; outside: boolean; extreme: boolean; status: "source" | "render"; err?: number };
export function craftRows(job: string): { rows: CraftRow[]; film: Film | null } {
  const film = loadFilm(path.resolve(job));
  if (!film || !film.length) return { rows: [], film };
  const bands = channelBands();
  const rows = predict(film).map((p) => {
    const b = bands[p.key], cal = CALIBRATION[p.key];
    const outside = Boolean(b && (p.value < b.p10 || p.value > b.p90));
    const extreme = Boolean(b && (p.value < b.p10 - 0.5 * (b.p90 - b.p10) || p.value > b.p90 + 0.5 * (b.p90 - b.p10)));
    return { ...p, band: b, outside, extreme, status: cal?.status ?? "render", err: cal?.err } as CraftRow;
  });
  return { rows, film };
}
export function craftVerdict(rows: CraftRow[]): { pass: boolean; out: CraftRow[]; allowed: number } {
  const live = rows.filter((r) => r.status === "source" && r.band && !CRAFT_EXEMPT.has(r.measure));
  const allAllowed = jread<{ allowedOutside?: number }>(path.join(dataRoot(), "data", "referee", "magnates-media-crafts.json"), {}).allowedOutside ?? 0;
  // the channel's own films leave `allowedOutside` of their ~54 measures outside the band: the same share of ours
  const allowed = Math.floor((allAllowed * live.length) / 54);
  const v = verdictOf(live.map((r) => ({ craft: r.group, measure: r.measure, ours: r.value, channel: r.band!, outside: r.outside, extreme: r.extreme })), allowed);
  return { pass: v.pass, out: live.filter((r) => r.outside), allowed };
}

// ---- precheck: the rules, the captions and the predicted crafts, together, before the first draft
export type Precheck = { pass: boolean; line: string; rules: import("./scene-rules.js").RulesResult; crafts: CraftRow[]; craftPass: boolean; craftOut: CraftRow[]; allowed: number; ms: number };
export async function precheck(job: string): Promise<Precheck> {
  const t0 = Date.now();
  const { sceneRules } = await import("./scene-rules.js");
  const rules = sceneRules(job);
  const { rows } = craftRows(job);
  const v = craftVerdict(rows);
  const fmt = (r: CraftRow) => `${r.measure}: ${r.value} (channel ${r.band ? `${r.band.p10.toFixed(2)}–${r.band.p90.toFixed(2)}` : "?"})${r.where.length ? ` at ${r.where.slice(0, 5).join(", ")}` : ""}`;
  const fails = rules.violations.filter((x) => x.level === "fail").length;
  const line = `${rules.pass && v.pass ? "PASS" : "FAIL"} precheck: ${fails} rule violation(s); crafts predicted from source ${v.out.length} outside the channel's range (allowed ${v.allowed})${v.out.length ? `: ${v.out.map(fmt).join("; ")}` : ""}`;
  return { pass: rules.pass && v.pass, line, rules, crafts: rows, craftPass: v.pass, craftOut: v.out, allowed: v.allowed, ms: Date.now() - t0 };
}
