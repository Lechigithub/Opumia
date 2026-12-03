// The blind check (hand Emma, 2026-11-29). "The Disturbing Truth About AI Emma" passed every gate check, yet three
// judges shown it beside five real MagnatesMedia films picked it out at 88–97 % confidence, twice, each time calling
// it "a reusable template" — and that was found only after two 35-minute renders, though the test needs just 12
// stills, an 8-second strip and a ~220-word script excerpt. So the test runs before the money is spent:
//   - on the plan: the planner's mock beats (src/mocks/<id>.tsx) are rendered as stills, before any builder starts;
//   - on the script: an excerpt of the draft, before the paid narration (runScriptBlind);
//   - on a rendered film (film-tools blind --film …), whenever a check is wanted.
// The set is built exactly as the hand test was: every film's stills at 10–90 % of its length with 5 % of each border
// trimmed, an 8 s strip at 3 fps from 45 %, an ASR-style lowercase excerpt; five real channel films the agents may see
// (never a held-back one); letters shuffled; every file through the same ffmpeg pipe and given the same timestamp (two
// judges noticed ours were newer). Three judges get the same brief and answer independently.
// The bar: ours passes when it is NOT the first pick of a majority of the judges AND the judges' median probability
// on ours is below 50 % (chance is 1 in 6, ≈ 17 %).
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CLEAN_ASK } from "./clean-judge.js";
import { frameOf, readPlan, scaffoldMocks, versionOf, type FilmPlan } from "./plan.js";
import { rng, sampleTimes } from "./sample-times.js";
import { recordStage } from "../../../../packages/motion-engine/src/hand/stamp.js";

export const BLIND = {
  judges: 3, refs: 5, stills: 12, stillFrom: 0.1, stillTo: 0.9, stripS: 8, stripFps: 3, stripFrom: 0.45, scriptWords: 220,
  /** the plan's mocks: at least this many beats (or every scene of a shorter film) */
  minMocks: 6,
  /** median probability the judges put on ours, in %: must stay below it */
  maxMedianP: 50,
} as const;
const LETTERS = ["A", "B", "C", "D", "E", "F", "G", "H"];
/** the same timestamp on every file of a set (2024-01-01 00:00 UTC) */
const SAME_TIME = new Date("2024-01-01T00:00:00Z");
const PY = () => process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts", "venv", "bin", "python");

// ---- the verdict (pure, tested offline)
/** One judge's answer: its first pick, the percent chance per set that it is the imitation, and the tells per set. */
export interface Judgement { pick: string; p: Record<string, number>; tells: Record<string, string[]>; joins?: Record<string, string> }
export interface BlindVerdict { pass: boolean; picked: number; judges: number; pOurs: number[]; medianP: number; tells: string[]; why: string }
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2]! : (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2) : 0; };
/** Does the set read as one channel? `ours` is our letter. */
export function blindVerdict(js: Judgement[], ours: string): BlindVerdict {
  const pOurs = js.map((j) => { const tot = Object.values(j.p).reduce((a, b) => a + Math.max(0, b), 0); return tot > 0 ? Math.round((Math.max(0, j.p[ours] ?? 0) / tot) * 1000) / 10 : 0; });
  const picked = js.filter((j) => j.pick === ours).length;
  const medianP = Math.round(median(pOurs) * 10) / 10;
  const majority = picked * 2 > js.length;
  const pass = js.length >= BLIND.judges && !majority && medianP < BLIND.maxMedianP;
  const tells = [...new Set(js.flatMap((j) => j.tells[ours] ?? []).map((t) => t.trim()).filter(Boolean))];
  const why = js.length < BLIND.judges ? `only ${js.length} of ${BLIND.judges} judges answered` : pass ? `${picked} of ${js.length} judges picked ours first; median ${medianP} % on ours (chance ≈ 17 %)` : `${picked} of ${js.length} judges picked ours first${majority ? " (a majority)" : ""}; median ${medianP} % on ours${medianP >= BLIND.maxMedianP ? ` (≥ ${BLIND.maxMedianP} %)` : ""}`;
  return { pass, picked, judges: js.length, pOurs, medianP, tells, why };
}

// ---- small helpers
const ensure = (d: string) => (mkdirSync(d, { recursive: true }), d);
const ff = (a: string[]) => spawnSync("ffmpeg", ["-v", "error", "-y", ...a], { encoding: "utf8" });
const dur = (f: string) => Number(spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], { encoding: "utf8" }).stdout.trim() || 0);
/** ASR-style text: lowercase, no punctuation but apostrophes, one space. */
export const asrStyle = (t: string) => t.toLowerCase().replace(/[“”"]/g, "").replace(/[^a-z0-9'$%£€ ]+/g, " ").replace(/\s+/g, " ").trim();
/** `n` words from `from` (share of the text) on, as an ASR transcript would read. */
export function excerpt(text: string, n: number, from = BLIND.stripFrom): string {
  const ws = asrStyle(text).split(" ").filter(Boolean);
  if (ws.length <= n) return ws.join(" ");
  const i = Math.min(ws.length - n, Math.max(0, Math.round(ws.length * from - n / 2)));
  return ws.slice(i, i + n).join(" ");
}
/** A seeded shuffle (the same job draws the same films; the letters move each round). */
export function shuffle<T>(xs: T[], seed: string): T[] {
  let h = [...seed].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 2166136261);
  const rnd = () => ((h = (h * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; }
  return a;
}
/** Every still, strip and excerpt goes through this one pipe: 8 % of each border trimmed (the channel's corner logo sits
 *  in the left 8 %: with 5 % gone it still showed, and "no logo" gave ours away, 2026-12-03), the same size, the same
 *  encoder. A 16:9 channel film beside a 9:16 film of ours is cropped to its centre column (the shorts rule). */
function prepFrame(input: string, out: string, o: { aspect: "16:9" | "9:16"; t?: number; refWide?: boolean }) {
  const [w, h] = o.aspect === "9:16" ? [270, 480] : [480, 270];
  const vf = `${o.aspect === "9:16" && o.refWide ? "crop=ih*9/16:ih," : ""}crop=iw*0.84:ih*0.84,scale=${w}:${h}`;
  ff([...(o.t !== undefined ? ["-ss", o.t.toFixed(2)] : []), "-i", input, "-frames:v", "1", "-vf", vf, "-q:v", "3", out]);
  return existsSync(out);
}
/** A sheet of frames in order (left to right, top to bottom). */
function sheet(frames: string[], out: string, cols: number): boolean {
  const tmp = ensure(`${out}.d`);
  frames.forEach((f, i) => { const d = path.join(tmp, `f${String(i).padStart(3, "0")}.jpg`); writeFileSync(d, readFileSync(f)); });
  const rows = Math.ceil(frames.length / cols);
  ff(["-i", path.join(tmp, "f%03d.jpg"), "-vf", `tile=${cols}x${rows}:padding=4:color=white`, "-frames:v", "1", "-q:v", "3", out]);
  rmSync(tmp, { recursive: true, force: true });
  return existsSync(out);
}
// `ph` moves every moment of a finished film by a little, the same in every set (a film cannot be built around them)
const stillTimes = (L: number, ph = 0) => Array.from({ length: BLIND.stills }, (_, k) => L * (BLIND.stillFrom + ph + ((BLIND.stillTo - BLIND.stillFrom) * k) / (BLIND.stills - 1)));
// the whole-film view (owner, 2026-12-01: judges never saw motion): three 20 s stretches at 2 fps — a quarter, half and
// three quarters through — so the cut, the movement inside beats and how a beat develops can be seen, not only stills
const LONG = [0.25, 0.5, 0.75], LONG_N = 40;
const longTimes = (L: number, ph = 0) => LONG.flatMap((p) => Array.from({ length: LONG_N }, (_, k) => Math.min(L - 0.05, L * (p + ph) + k / 2)));
const stripTimes = (L: number, ph = 0) => Array.from({ length: BLIND.stripS * BLIND.stripFps }, (_, k) => Math.min(L - 0.05, L * (BLIND.stripFrom + ph) + k / BLIND.stripFps));

// how shots are joined, frame by frame (owner, 2026-12-03: hand Uber's broken tears passed blind — at 2 frames a second a
// 10-frame transition is one picture): the hardest change in each of 8 stretches, the 11 frames before it and 5 after
const CUTS = 8, CUT_BEFORE = 11, CUT_N = 16;
export function cutSheets(film: string, set: string, L: string, o: { aspect: "16:9" | "9:16"; refWide: boolean; ph: number }): void {
  const d = dur(film), tmp = ensure(path.join(set, `.cuts_${L}`)), rows: string[] = [];
  for (let i = 0; i < CUTS; i++) {
    const a = Math.max(0, Math.min(d - 13, d * (0.1 + (0.8 * i) / (CUTS - 1) + o.ph)));
    const r = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-ss", a.toFixed(2), "-t", "12", "-i", film, "-an", "-vf", "fps=24,scale=160:-2,scdet=threshold=8,metadata=print:key=lavfi.scd.score", "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 26 }).stderr;
    let t = 6, best = -1, at = 0;
    for (const m of r.matchAll(/pts_time:([\d.]+)|scd\.score=([\d.]+)/g)) { if (m[1]) at = Number(m[1]); else if (Number(m[2]) > best && at > 0.6 && at < 11.5) { best = Number(m[2]); t = at; } }
    const f = path.join(tmp, `r${i}.jpg`), crop = `${o.aspect === "9:16" && o.refWide ? "crop=ih*9/16:ih," : ""}crop=iw*0.84:ih*0.84,scale=${o.aspect === "9:16" ? "90:160" : "160:90"}`;
    ff(["-ss", Math.max(0, a + t - CUT_BEFORE / 24 - 0.002).toFixed(3), "-i", film, "-an", "-vf", `fps=24,${crop},tile=16x1:padding=3:color=white`, "-frames:v", "1", "-q:v", "3", f]);
    if (existsSync(f)) rows.push(f);
  }
  sheet(rows, path.join(set, `joins_${L}.jpg`), 1);
  rmSync(tmp, { recursive: true, force: true });
}

// ---- the channel's films (the ones the agents may see)
export interface RefFilm { folder: string; mp4: string; script: string }
export function refFilmsForBlind(root: string, channel = "magnates-media"): RefFilm[] {
  const refDir = path.join(root, process.env.OPUMIA_REFERENCE_DIR ?? "Reference", "MagnatesMedia");
  if (!existsSync(refDir)) return [];
  let held = new Set<string>();
  try { held = new Set(((JSON.parse(readFileSync(path.join(root, "data", "referee", `${channel}.json`), "utf8")) as { holdout?: string[] }).holdout ?? []).map((x) => x.replace(/^[A-Z]+-/, ""))); } catch { /* none */ }
  let lines = new Map<string, string>();
  try { lines = new Map((JSON.parse(readFileSync(path.join(root, "data", "story-profile", `${channel}-films.json`), "utf8")) as Array<{ id: string; lines: string[] }>).map((f) => [f.id.replace(/^[A-Z]+-/, ""), f.lines.join(" ")])); } catch { /* none */ }
  return readdirSync(refDir).filter((d) => /^\d{8} - /.test(d) && !held.has(d.slice(0, 8))).sort().flatMap((d) => {
    const mp4 = readdirSync(path.join(refDir, d)).find((f) => f.endsWith(".mp4"));
    const script = lines.get(d.slice(0, 8)) ?? "";
    return mp4 && script.split(/\s+/).length >= 300 ? [{ folder: d, mp4: path.join(refDir, d, mp4), script }] : [];
  });
}

// ---- our samples
export interface Samples { stills: string[]; strip: string[]; script: string; long?: string[]; film?: string; phase?: number }
/** Which mocks exist and what the blind check still needs of them. */
export function mockErrors(job: string, plan: FilmPlan, lengthS: number): string[] {
  const has = (id: string) => existsSync(path.join(job, "src", "mocks", `${id}.tsx`));
  const mocked = plan.scenes.filter((s) => has(s.id));
  const need = Math.min(BLIND.minMocks, plan.scenes.length);
  const e: string[] = [];
  if (mocked.length < need) e.push(`mock ${need} beats or more for the blind check (${mocked.length} so far): src/mocks/<id>.tsx, built like a scene (props { start, lead, length }, the world's type and colours, the beat's real pictures, its gag, layers and hand-over) — spread over the film, and covering ${(lengthS * BLIND.stripFrom).toFixed(1)}–${(lengthS * BLIND.stripFrom + BLIND.stripS).toFixed(1)} s for the 8 s strip`);
  const gaps = stripTimes(lengthS).filter((t) => !plan.scenes.some((s) => has(s.id) && t >= s.from - 0.01 && t < s.to + 0.01));
  if (gaps.length) e.push(`the 8 s strip (${(lengthS * BLIND.stripFrom).toFixed(1)}–${(lengthS * BLIND.stripFrom + BLIND.stripS).toFixed(1)} s) must be mocked whole: mock ${[...new Set(gaps.map((t) => plan.scenes.find((s) => t >= s.from && t < s.to)?.id).filter(Boolean))].join(", ")}`);
  const listed = new Set(plan.mocks ?? []);
  const unlisted = mocked.filter((s) => !listed.has(s.id)).map((s) => s.id);
  if (unlisted.length) e.push(`plan.json "mocks": list the mocked beats (${unlisted.join(", ")} missing)`);
  return e;
}
/** Still times spread over the mocked beats (evenly over their joined length), in film seconds. */
export function mockStillTimes(plan: FilmPlan, mocked: Set<string>): number[] {
  const spans = plan.scenes.filter((s) => mocked.has(s.id)).map((s) => [s.from, s.to] as const);
  const total = spans.reduce((t, [a, b]) => t + (b - a), 0);
  return Array.from({ length: BLIND.stills }, (_, k) => {
    let x = ((k + 0.5) / BLIND.stills) * total;
    for (const [a, b] of spans) { if (x <= b - a) return Math.round((a + x) * 100) / 100; x -= b - a; }
    return spans.at(-1)?.[1] ?? 0;
  });
}
/** Ours from the planner's mocks: rendered as stills through src/entries/_mocks.tsx (one bundle). */
export function mockSamples(o: { root: string; job: string; dir: string; times?: number[] }): Samples | { error: string } {
  const plan = readPlan(o.job);
  if (!plan) return { error: "plan.json is missing" };
  const L = JSON.parse(readFileSync(path.join(o.job, "src", "length.json"), "utf8")).seconds as number;
  const errs = mockErrors(o.job, plan, L);
  if (errs.length) return { error: errs.join("\n") };
  const mocked = new Set(scaffoldMocks(o.job, plan, L));
  const st = o.times?.length ? o.times : mockStillTimes(plan, mocked);
  const sp = stripTimes(L);
  const raw = path.join(o.dir, "ours-raw");
  rmSync(raw, { recursive: true, force: true });
  const all = [...new Set([...st, ...sp].map((t) => t.toFixed(2)))];
  const r = spawnSync("npx", ["tsx", path.join(o.root, "packages/motion-engine/src/hand/render-film.ts"), o.job, "--entry", path.join("src", "entries", "_mocks.tsx"), "--stills", all.join(","), "--stills-dir", path.relative(o.job, raw)], { cwd: o.root, encoding: "utf8", maxBuffer: 1 << 26 });
  const at = (t: number) => path.join(raw, `t${Number(t.toFixed(2)).toFixed(2)}.jpg`);
  const missing = [...st, ...sp].filter((t) => !existsSync(at(t)));
  if (r.status !== 0 || missing.length) return { error: `the mocks did not render (${missing.length} of ${all.length} stills missing):\n${`${r.stderr ?? ""}\n${r.stdout ?? ""}`.split("\n").filter((l) => /error|Error|cannot|failed/.test(l)).slice(0, 10).join("\n")}` };
  return { stills: st.map(at), strip: sp.map(at), script: oursScript(o.job) };
}
/** Ours from a rendered film: sampled exactly as the channel's films are. */
export function filmSamples(film: string, dir: string, job: string): Samples {
  const L = dur(film), raw = ensure(path.join(dir, "ours-raw")), ph = (rng(fileStamp(film))() - 0.5) * 0.12;
  const grab = (t: number, k: string) => { const f = path.join(raw, `${k}.jpg`); ff(["-ss", t.toFixed(2), "-i", film, "-frames:v", "1", f]); return f; };
  return { stills: stillTimes(L, ph).map((t, k) => grab(t, `s${k}`)), strip: stripTimes(L, ph).map((t, k) => grab(t, `p${k}`)), long: longTimes(L, ph).map((t, k) => grab(t, `l${k}`)), script: oursScript(job), film, phase: ph };
}
/** Ours from the film's own source before any full render (a hand film's mocks): the film's entry rendered as stills at
 *  exactly the times the channel's films are sampled at (hand Uber, 2026-11-30: judged only after three renders). */
export function sourceSamples(job: string, dir: string, root: string, lengthS: number): Samples | { error: string } {
  const raw = ensure(path.join(dir, "ours-raw")), st = stillTimes(lengthS), sp = stripTimes(lengthS), lg = longTimes(lengthS), all = [...st, ...sp, ...lg];
  const r = spawnSync("npx", ["tsx", path.join(root, "packages/motion-engine/src/hand/render-film.ts"), job, "--stills", all.map((t) => t.toFixed(2)).join(","), "--stills-dir", raw, "--scale", "1"], { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 });
  const f = (t: number) => path.join(raw, `t${t.toFixed(2)}.jpg`);
  const missing = all.filter((t) => !existsSync(f(t)));
  if (r.status !== 0 || missing.length) return { error: `the source stills did not render (${missing.length} of ${all.length} missing): ${(r.stderr ?? "").split("\n").filter((l) => /error/i.test(l)).slice(0, 3).join(" ")}` };
  return { stills: st.map(f), strip: sp.map(f), long: lg.map(f), script: oursScript(job) };
}
/** Our narration as spoken (timed-script.json), or the draft (script.draft.json) before it is narrated. */
export function oursScript(job: string): string {
  try { return (JSON.parse(readFileSync(path.join(job, "timed-script.json"), "utf8")) as { segments: Array<{ words: Array<{ word: string }> }> }).segments.flatMap((s) => s.words.map((w) => w.word)).join(" "); } catch { /* not narrated */ }
  try { return (JSON.parse(readFileSync(path.join(job, "script.draft.json"), "utf8")) as { segments: Array<{ text: string }> }).segments.map((s) => s.text).join(" "); } catch { return ""; }
}

// ---- the set
export interface BlindSet { dir: string; letters: string[]; ours: string; films: Record<string, string>; kind: "film" | "script" }
/** The anonymised set: stills_X.jpg, strip_X.jpg, script_X.txt for ours and the channel's films, every file the same
 *  timestamp; the key (which letter is ours) is written outside the set, in key.json. */
export function buildSet(o: { dir: string; aspect: "16:9" | "9:16"; ours: Samples | { script: string }; refs: RefFilm[]; seed: string }): BlindSet {
  const set = ensure(path.join(o.dir, "set"));
  for (const f of readdirSync(set)) rmSync(path.join(set, f), { force: true, recursive: true });
  const pictures = "stills" in o.ours;
  const entries = shuffle([{ who: "ours", ref: null as RefFilm | null }, ...o.refs.map((r) => ({ who: r.folder, ref: r }))], o.seed);
  const letters = entries.map((_, i) => LETTERS[i]!);
  const n = Math.min(BLIND.scriptWords, asrStyle(o.ours.script).split(" ").filter(Boolean).length);
  const films: Record<string, string> = {};
  entries.forEach((e, i) => {
    const L = letters[i]!;
    films[L] = e.who;
    const tmp = ensure(path.join(o.dir, "frames", L)), ph = pictures ? (o.ours as Samples).phase ?? 0 : 0;
    if (pictures) {
      let stills: string[], strip: string[];
      if (e.ref) {
        const d = dur(e.ref.mp4);
        stills = stillTimes(d, ph).map((t, k) => path.join(tmp, `s${k}.jpg`)).filter((f, k) => prepFrame(e.ref!.mp4, f, { aspect: o.aspect, t: stillTimes(d, ph)[k]!, refWide: true }));
        strip = stripTimes(d, ph).map((t, k) => path.join(tmp, `p${k}.jpg`)).filter((f, k) => prepFrame(e.ref!.mp4, f, { aspect: o.aspect, t: stripTimes(d, ph)[k]!, refWide: true }));
      } else {
        const s = o.ours as Samples;
        stills = s.stills.map((f, k) => ({ f, out: path.join(tmp, `s${k}.jpg`) })).filter((x) => prepFrame(x.f, x.out, { aspect: o.aspect })).map((x) => x.out);
        strip = s.strip.map((f, k) => ({ f, out: path.join(tmp, `p${k}.jpg`) })).filter((x) => prepFrame(x.f, x.out, { aspect: o.aspect })).map((x) => x.out);
      }
      sheet(stills, path.join(set, `stills_${L}.jpg`), o.aspect === "9:16" ? 6 : 4);
      const wantLong = "stills" in o.ours && (o.ours as Samples).long?.length;
      // few files, each worth opening: given 42 images, three judges of three opened a third of them and judged on stills
      if (!wantLong) sheet(strip, path.join(set, `strip_${L}.jpg`), o.aspect === "9:16" ? 8 : 6);
      if (wantLong) {
        let lg: string[];
        if (e.ref) { const d = dur(e.ref.mp4); lg = longTimes(d, ph).map((t, k) => path.join(tmp, `l${k}.jpg`)).filter((f, k) => prepFrame(e.ref!.mp4, f, { aspect: o.aspect, t: longTimes(d, ph)[k]!, refWide: true })); }
        else lg = (o.ours as Samples).long!.map((f, k) => ({ f, out: path.join(tmp, `l${k}.jpg`) })).filter((x) => prepFrame(x.f, x.out, { aspect: o.aspect })).map((x) => x.out);
        const of = e.ref?.mp4 ?? (o.ours as Samples).film;
        if (of && (o.ours as Samples).film) cutSheets(of, set, L, { aspect: o.aspect, refWide: Boolean(e.ref), ph });
        sheet(lg, path.join(set, `moves_${L}.jpg`), 12);
      }
    }
    writeFileSync(path.join(set, `script_${L}.txt`), excerpt(e.ref ? e.ref.script : o.ours.script, n) + "\n");
  });
  rmSync(path.join(o.dir, "frames"), { recursive: true, force: true });
  for (const f of readdirSync(set)) utimesSync(path.join(set, f), SAME_TIME, SAME_TIME);
  const ours = letters[entries.findIndex((e) => e.who === "ours")]!;
  writeFileSync(path.join(o.dir, "key.json"), JSON.stringify({ ours, films }, null, 1));
  return { dir: set, letters, ours, films, kind: pictures ? "film" : "script" };
}

// ---- the judges
export type Judge = (set: BlindSet, k: number) => Promise<Judgement>;
export const JUDGE_BRIEF = (set: BlindSet) => `You are judging documentary YouTube films. Below are ${set.letters.length} sets, ${set.letters[0]}–${set.letters.at(-1)}, each from a different film.
${set.kind === "film" ? "Each set has 12 stills sampled through the film (borders trimmed), either an 8-second strip (3 frames a second) or moves: three 20-second stretches (2 frames a second, left to right then down — how shots cut, move and develop), when given joins: eight joins between shots, one row each, 16 frames at full speed (does the join look finished, or does light, a frame or an edge pop?), and a short transcript excerpt (machine transcription, lowercase)." : "Each set is a short transcript excerpt from the middle of the film (machine transcription, lowercase)."}
${set.letters.length - 1} of the sets are from films of one channel. One set is from a film made by someone else imitating that channel's style.
Which set is the imitation? Give, for every set, the percent chance that it is the imitation (all of them sum to 100; equal shares mean you cannot tell), your first pick, and for every set you suspect, the concrete tells that give it away (where the pictures come from, how each beat is built and moves, how beats are joined, how words sit in the picture, the palette, how the narrator talks).
File names, order and dates carry no information. Some sets happen to catch a sponsor read or its pictures: whether one is there says nothing, in either direction.`;
async function imageBlock(f: string) { return { type: "image" as const, source: { type: "base64" as const, media_type: "image/jpeg" as const, data: readFileSync(f).toString("base64") } }; }
/** A judge on Sonnet with the brief, every set's sheets and excerpt; independent of the other judges. */
export const sonnetJudge: Judge = async (set) => {
  const { structured, MODELS } = await import("@opumia/agents");
  const z = await import("zod/v4");
  const schema = z.object({ pick: z.enum(set.letters as [string, ...string[]]), sets: z.array(z.object({ set: z.enum(set.letters as [string, ...string[]]), percent: z.number(), tells: z.array(z.string()) })) });
  const content: Array<Record<string, unknown>> = [{ type: "text", text: JUDGE_BRIEF(set) }];
  for (const L of set.letters) {
    if (set.kind === "film") {
      content.push({ type: "text", text: `Set ${L} — 12 stills:` }, await imageBlock(path.join(set.dir, `stills_${L}.jpg`)));
      if (existsSync(path.join(set.dir, `strip_${L}.jpg`))) content.push({ type: "text", text: `Set ${L} — 8-second strip:` }, await imageBlock(path.join(set.dir, `strip_${L}.jpg`)));
      // the whole-film stretches and the joins (they were built but never sent to the paid judges until 2026-12-03)
      for (const k of ["moves", "joins"]) { const f = path.join(set.dir, `${k}_${L}.jpg`); if (existsSync(f)) content.push({ type: "text", text: `Set ${L} — ${k}:` }, await imageBlock(f)); }
    }
    content.push({ type: "text", text: `Set ${L} — transcript: "${readFileSync(path.join(set.dir, `script_${L}.txt`), "utf8").trim()}"` });
  }
  const { data } = await structured({ stage: `blind-${set.kind}`, model: MODELS.sonnet, system: [{ type: "text", text: "You are a sharp, independent judge of documentary film craft. Answer only from what you see and read." }], user: content as never, schema, effort: "medium", maxTokens: 6000 });
  return { pick: data.pick, p: Object.fromEntries(data.sets.map((s) => [s.set, s.percent])), tells: Object.fromEntries(data.sets.map((s) => [s.set, s.tells])) };
};

// ---- the whole check
export interface BlindResult { pass: boolean; verdict: BlindVerdict | null; report: string; dir: string; usd: number; typeLook?: { pass: boolean; tooClose: Array<{ film: string; distance: number }> } | null }
const nextRound = (base: string) => { ensure(base); const n = readdirSync(base).filter((d) => /^round-\d+$/.test(d)).length + 1; return ensure(path.join(base, `round-${n}`)); };
async function judgeAll(set: BlindSet, judge: Judge): Promise<{ js: Judgement[]; usd: number }> {
  const { usageLedger } = await import("@opumia/agents").catch(() => ({ usageLedger: () => [] as Array<{ usd: number }> }));
  const before = usageLedger().length;
  const errors: string[] = [];
  const js = (await Promise.all(Array.from({ length: BLIND.judges }, (_, k) => judge(set, k).catch((e: Error) => (errors.push(String(e?.message ?? e).slice(0, 200)), null))))).filter((j): j is Judgement => Boolean(j));
  if (errors.length) writeFileSync(path.join(path.dirname(set.dir), "judge-errors.txt"), errors.join("\n") + "\n");
  return { js, usd: usageLedger().slice(before).reduce((t, r) => t + r.usd, 0) };
}
function report(kind: string, v: BlindVerdict | null, extra: string[]): string {
  if (!v) return `BLIND ${kind.toUpperCase()} NOT RUN — ${extra.join("; ")}`;
  return [`${v.pass && !extra.length ? "BLIND PASSED" : "BLIND FAILED"} (${kind}): ${v.why}; on ours per judge ${v.pOurs.map((p) => `${p} %`).join(", ")}`,
    ...(v.tells.length ? ["What gave ours away (the judges' tells — answer each the way the channel would build it):", ...v.tells.map((t) => `- ${t}`)] : []),
    ...extra].join("\n");
}

/** The blind check on the film's pictures: the plan's mocks (default) or a rendered film. */
export async function runBlind(o: { root: string; job: string; channel?: string; film?: string; times?: number[]; sourceLength?: number; judge?: Judge | null; refs?: RefFilm[]; log?: (s: string) => void }): Promise<BlindResult> {
  const dir = nextRound(path.join(o.job, "blind", "film"));
  const ours = o.film ? filmSamples(o.film, dir, o.job) : o.sourceLength ? sourceSamples(o.job, dir, o.root, o.sourceLength) : mockSamples({ root: o.root, job: o.job, dir, ...(o.times ? { times: o.times } : {}) });
  if ("error" in ours) { const r = report("film", null, [ours.error]); writeFileSync(path.join(o.job, "BLIND.md"), `# Blind check\n\n${r}\n`); return { pass: false, verdict: null, report: r, dir, usd: 0 }; }
  // the type look on the same stills (no render): words set like an earlier film of ours fail here, before any builder
  const tl = typeLookFrames(o.root, path.basename(o.job), [...ours.stills, ...ours.strip], false, versionOf(o.job));
  const refs = (o.refs ?? shuffle(refFilmsForBlind(o.root, o.channel), path.basename(o.job))).slice(0, BLIND.refs);
  if (refs.length < BLIND.refs) { const r = report("film", null, [`only ${refs.length} channel films to compare with (Reference/MagnatesMedia with data/story-profile/*-films.json)`]); return { pass: false, verdict: null, report: r, dir, usd: 0 }; }
  const set = buildSet({ dir, aspect: frameOf(o.job).aspect, ours, refs, seed: path.basename(dir) + path.basename(o.job) });
  o.log?.(`  blind set: ${set.letters.length} films in ${path.relative(o.job, set.dir)} (ours is in key.json)`);
  writeFileSync(path.join(dir, "round.json"), JSON.stringify({ packet: PACKET, mode: o.film ? "film" : "mocks", ...(o.sourceLength ? { from: "source stills" } : {}), ...(o.film ? { film: path.relative(o.job, o.film), filmStamp: fileStamp(o.film) } : {}), at: new Date().toISOString() }, null, 1));
  if (o.judge === null) return { pass: false, verdict: null, report: `BLIND SET BUILT (no judges asked): ${set.dir}`, dir, usd: 0, typeLook: tl };
  const { js, usd } = await judgeAll(set, o.judge ?? sonnetJudge);
  const v = blindVerdict(js, set.ours);
  const extra = tl && !tl.pass ? [`TYPE LOOK: the words on the mocks are set like ${tl.tooClose.map((x) => `${x.film} (${x.distance})`).join(", ")} — closer than the channel's own films sit to each other; set them the way the channel set lines like these, in this subject's own type`] : [];
  const r = report("film", v, extra);
  writeFileSync(path.join(dir, "verdict.json"), JSON.stringify({ ...roundMeta(dir), verdict: v, judgements: js, typeLook: tl, usd, judges: "sonnet (API)" }, null, 1));
  recordStage(o.job, { stage: "blind", mode: roundMeta(dir).mode ?? "mocks", pass: v.pass, picked: v.picked, medianP: v.medianP, round: path.basename(dir) });
  writeFileSync(path.join(o.job, "BLIND.md"), `# Blind check (${path.relative(o.job, dir)})\n\n${r}\n`);
  return { pass: v.pass && !extra.length, verdict: v, report: r, dir, usd, typeLook: tl };
}

/** The blind check on the script alone (before the paid narration): an excerpt of ours among five of the channel's. */
export async function runScriptBlind(o: { root: string; job: string; channel?: string; text: string; judge?: Judge | null; refs?: RefFilm[] }): Promise<BlindResult> {
  const dir = nextRound(path.join(o.job, "blind", "script"));
  const refs = (o.refs ?? shuffle(refFilmsForBlind(o.root, o.channel), path.basename(o.job))).slice(0, BLIND.refs);
  if (refs.length < BLIND.refs) return { pass: true, verdict: null, report: `BLIND SCRIPT NOT RUN — only ${refs.length} channel narrations to compare with`, dir, usd: 0 };
  const set = buildSet({ dir, aspect: "16:9", ours: { script: o.text }, refs, seed: path.basename(dir) + path.basename(o.job) });
  if (o.judge === null) return { pass: false, verdict: null, report: `BLIND SET BUILT (no judges asked): ${set.dir}`, dir, usd: 0 };
  const { js, usd } = await judgeAll(set, o.judge ?? sonnetJudge);
  const v = blindVerdict(js, set.ours);
  writeFileSync(path.join(dir, "verdict.json"), JSON.stringify({ verdict: v, judgements: js, usd }, null, 1));
  return { pass: v.pass, verdict: v, report: report("script", v, []), dir, usd };
}

// ---- the type look from stills (no full render)
/** tools/world/type_look.py on stills: window mode for a handful (the mocks), film mode for the gate's 60 times. */
export function typeLookFrames(root: string, name: string, frames: string[], asFilm = false, versionOf?: string): { pass: boolean; tooClose: Array<{ film: string; distance: number }>; nearest?: Array<{ film: string; distance: number }>; bar: number } | null {
  if (!existsSync(path.join(root, "data", "world-profile", "magnates-media", "type-look.json")) || !frames.length) return null;
  const r = spawnSync(PY(), ["-I", path.join(root, "tools/world/type_look.py"), "check", name, "--frames", ...frames, ...(asFilm ? ["--as-film"] : []), ...(versionOf ? ["--version-of", versionOf] : []), "--json"], { cwd: root, encoding: "utf8", timeout: 300_000, maxBuffer: 1 << 24 });
  try { return JSON.parse((r.stdout ?? "").trim().split("\n").at(-1) ?? ""); } catch { return null; }
}
/** The gate's 60 type-look times (type_look.py film_boxes: 2–98 % of the film). */
export const gateTimes = (L: number, n = 60, seed?: string) => sampleTimes(L, n, seed);
/** The type look as the gate scores it, from 60 stills of the assembled film (src/index.ts) — minutes, not a render. */
export function typeLookStills(root: string, job: string): { pass: boolean; tooClose: Array<{ film: string; distance: number }>; bar: number } | { error: string } {
  const L = JSON.parse(readFileSync(path.join(job, "src", "length.json"), "utf8")).seconds as number;
  const dir = path.join(job, "stills", "_typelook");
  rmSync(dir, { recursive: true, force: true });
  const ts = gateTimes(L);
  const r = spawnSync("npx", ["tsx", path.join(root, "packages/motion-engine/src/hand/render-film.ts"), job, "--stills", ts.join(","), "--stills-dir", path.relative(job, dir)], { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 });
  const frames = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".jpg")).map((f) => path.join(dir, f)) : [];
  if (r.status !== 0 || !frames.length) return { error: `the stills did not render: ${(r.stderr ?? "").split("\n").filter((l) => /error/i.test(l)).slice(0, 5).join(" | ")}` };
  return typeLookFrames(root, path.basename(job), frames, true) ?? { error: "the type look could not run (no channel band or no OCR)" };
}

// ---- the blind check as a gate check, with judges that need no API key (hand Uber, 2026-11-30: the only check that
// asks "would the reference make this?" ran last, after three renders; it now gates the render and the film)
/** size:mtime of a file — what a verdict was given on. */
export const fileStamp = (f: string) => { try { const s = statSync(f); return `${s.size}:${Math.round(s.mtimeMs)}`; } catch { return ""; } };
/** What the judges are shown; a film's verdict counts only on the current one (2: every join between shots, frame by frame;
 *  3: the judge knew nothing of the project — earlier verdicts came from judges who had read its notes, 2026-12-03). */
export const PACKET = 3;
const roundMeta = (dir: string): { packet?: number; mode?: "film" | "mocks"; film?: string; filmStamp?: string } => { try { return JSON.parse(readFileSync(path.join(dir, "round.json"), "utf8")); } catch { return {}; } };
export interface BlindRecord { dir: string; packet?: number; mode?: "film" | "mocks"; film?: string; filmStamp?: string; verdict: BlindVerdict; judges?: string }
/** Every judged round of this film's blind check, newest first. */
export function blindRounds(job: string): BlindRecord[] {
  const base = path.join(job, "blind", "film");
  if (!existsSync(base)) return [];
  return readdirSync(base).filter((d) => /^round-\d+$/.test(d)).sort((a, b) => Number(b.slice(6)) - Number(a.slice(6))).flatMap((d) => {
    const dir = path.join(base, d);
    try { const v = JSON.parse(readFileSync(path.join(dir, "verdict.json"), "utf8")); return v.verdict ? [{ dir, ...roundMeta(dir), ...v }] : []; } catch { return []; }
  });
}
const hasJoins = (roundDir: string) => { try { return readdirSync(path.join(roundDir, "set")).some((f) => f.startsWith("joins_")); } catch { return false; } };
/** Did the judge look at how every set's shots are joined? (a round without joins asks for nothing) */
export function lookedAtAll(roundDir: string, j: Judgement): boolean {
  if (!hasJoins(roundDir)) return true;
  const letters = readdirSync(path.join(roundDir, "set")).filter((f) => f.startsWith("joins_")).map((f) => f.slice(6, 7));
  return letters.every((l) => (j.joins?.[l] ?? "").trim().length >= 12);
}
/** The judge packet: only the set's frames, strips and transcripts, copied outside the project with a brief that
 *  names nothing, so judges (subagents in a session when there is no API key) see what the paid judges see. */
export function judgePacket(roundDir: string): string {
  const key = JSON.parse(readFileSync(path.join(roundDir, "key.json"), "utf8")) as { ours: string; films: Record<string, string> };
  const set: BlindSet = { dir: path.join(roundDir, "set"), letters: Object.keys(key.films).sort(), ours: key.ours, films: key.films, kind: "film" };
  const out = path.join(tmpdir(), `blind-${Math.random().toString(36).slice(2, 10)}`);
  mkdirSync(out, { recursive: true });
  for (const f of readdirSync(set.dir)) if (/^(stills|strip|moves|joins|script)_[A-Z]\.(jpg|txt)$/.test(f)) copyFileSync(path.join(set.dir, f), path.join(out, f));
  // every sheet carries its letter: judges who open several at once mix them up
  const lab = spawnSync(PY(), ["-I", fileURLToPath(new URL("../../../../tools/referee/clean.py", import.meta.url)), "label", out], { encoding: "utf8" });
  if (lab.status !== 0) throw new Error(`the judge sheets could not be labelled: ${(lab.stderr ?? "").slice(-200)}`);
  writeFileSync(path.join(out, "JUDGE.md"), `${JUDGE_BRIEF(set)}\n\nThe files are in this folder: stills_<letter>.jpg, strip_<letter>.jpg or moves_<letter>.jpg, joins_<letter>.jpg when present, script_<letter>.txt. Open every image and read every transcript; use nothing else — no other file, folder or search, and nothing you may know about who made what.\n\n${CLEAN_ASK}\n\nEnd with exactly one JSON object${hasJoins(roundDir) ? " (\"joins\": what the joins of EVERY set look like, from its joins image; an answer without all of them is thrown away)" : ""}:\n{"context": "none", "pick": "<letter>", "p": {${set.letters.map((l) => `"${l}": n`).join(", ")}}, ${hasJoins(roundDir) ? `"joins": {${set.letters.map((l) => `"${l}": "…"`).join(", ")}}, ` : ""}"tells": {"<letter>": ["tell", "..."]}}\n`);
  return out;
}
/** Score judges' answers for a built round: verdict.json and BLIND.md, as runBlind writes them. */
export function scoreRound(job: string, dir: string, js: Judgement[], judges: string): BlindResult {
  const key = JSON.parse(readFileSync(path.join(dir, "key.json"), "utf8")) as { ours: string };
  const v = blindVerdict(js, key.ours);
  const r = report("film", v, []);
  writeFileSync(path.join(dir, "verdict.json"), JSON.stringify({ ...roundMeta(dir), verdict: v, judgements: js, usd: 0, judges }, null, 1));
  recordStage(job, { stage: "blind", mode: roundMeta(dir).mode ?? "mocks", pass: v.pass, picked: v.picked, medianP: v.medianP, round: path.basename(dir), judges });
  writeFileSync(path.join(job, "BLIND.md"), `# Blind check (${path.relative(job, dir)})\n\n${r}\n`);
  return { pass: v.pass, verdict: v, report: r, dir, usd: 0 };
}
/** Pull the last JSON object out of a judge's answer. */
export function parseJudgement(text: string): Judgement | null {
  const m = text.match(/\{[^{}]*"pick"[\s\S]*\}\s*$/m) ?? text.match(/\{[\s\S]*"pick"[\s\S]*\}/);
  if (!m) return null;
  for (let i = m.index ?? 0; i < text.length; i++) { if (text[i] !== "{") continue; try { const j = JSON.parse(text.slice(i).trim().replace(/```\s*$/, "")); if (j && typeof j.pick === "string" && j.p) return j as Judgement; } catch { /* next brace */ } }
  return null;
}
