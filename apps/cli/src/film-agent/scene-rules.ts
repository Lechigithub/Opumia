// Scene rules: instant checks on a film's freshly written source — its scene code, plan and mix.json — read
// statically (parsed, never rendered), so a broken scene is refused in seconds, before any render (owner, 2026-12-02:
// "topic to finished film in minutes; no defect may reach a render; films unique, similar only in style").
//
// Every rule constrains correctness only — what breaks on screen or in the ear whatever the film's look — and never
// prescribes a colour, font, layout, transition kind or grade. Each comes from a defect a real film showed (hand Uber,
// 2026-12-01/02) and has a fault-injection case (dev/scene-rules-test.ts: a synthetic scene that breaks it must fail, a
// clean one must pass), run by the regression suite.
//
// Two film conventions are read: hand films (src/Film.tsx, one `<S a={from} b={to} …>…</S>` per shot, plus the local
// components it imports) and agent films (plan.json + src/scenes/<id>.tsx + src/world.tsx, the orchestrator's Film.tsx).
//   film-tools scene-rules [<scene>] [--json]
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync, mkdirSync, renameSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { captionRules } from "./craft-predict.js";
import { HITS_PER_MIN, isHit } from "./levels.js";

export type RuleId = "channel_split" | "brightness_multiply" | "footage_fit" | "black_open" | "transition_length" | "formula_transition" | "effects" | "mix_beds" | "cue_in_word" | "caption_sync" | "caption_late" | "caption_overlap" | "system_font";
export type Violation = { rule: RuleId; level: "fail" | "warn"; scene: string; t?: number; at: string; why: string };
export type RulesResult = { pass: boolean; kind: "hand" | "agent" | "none"; scenes: number; violations: Violation[]; ms: number };

/** What each rule refuses, and the defect it comes from. */
export const RULES: Record<RuleId, string> = {
  channel_split: "colour channels split apart (a filter that keeps R but drops G/B, or tinted copies offset with a screen blend) outside a fast move — hand Uber's 22 glitch transitions (red split from green+blue for 3–5 frames) read to the owner as \"freeze, then jump\"; the channel splits colours only inside a whip, under motion blur",
  brightness_multiply: "exposure lifted by a multiply (CSS brightness() above 1, or a linear transfer whose white lands above 1) over footage — brightness(1.28) clipped everything above 78 % to white and burnt hand Uber's dashcam (6–18 % of the frame); a curve (gamma, feComponentTransfer) lifts mids and keeps white white",
  footage_fit: "a clip used longer than it lasts at 0.85× speed, a moment replayed within 60 s, back-to-back shots of one clip skipping ahead, a looping clip — hand Uber's 25 clips slowed to 0.3–0.8× (the owner saw it \"jump\"), the dashcam jumping back 1.2 s, and the 0.2 s skip at 543.9 s",
  black_open: "a shot opening on black for more than 0.3 s that is not a marked dip (a gap between shots, a fade up from black, words entering late on an empty ground) — hand Uber's dark shots opening on near-black read as dips",
  transition_length: "a transition longer than a shot it joins (it would start before the previous shot or run past the next cut)",
  formula_transition: "a transition chosen by arithmetic on the shot's time (or at random) instead of for the story — hand Uber's tears and whips fell on every third shot by `Math.round(a * 10) % 3`: 35 of its 37 tears were picked that way. Give the shot its own transition where the story turns, and cut the rest",
  effects: "effects the way the channel uses them: each says what on screen it lands with (why), no more hits a minute than its films carry, and no single effect played over and over — hand Uber played one metal hit 52 times in 10 minutes, on figures and cut-outs alike",
  mix_beds: "music that stops where nothing marks it: a gap between beds, beds that only touch (the mix's fades dip them to silence), a bed longer than its file, no bed at the start or end — hand Uber's music gaps at chapter breaks; a silence in the music is a drop in mix.json",
  cue_in_word: "a music edge (a drop starting or ending) inside a spoken word rather than at its onset or in a pause — heard as an edit through the word; effects inside a word are listed, not failed (they ride the cuts, as the channel's do)",
  caption_sync: "an on-screen word that is also spoken appearing more than 4 s from when it is said — the channel's words sit within 4 s of their line (crafts.py words_synced: channel 0.25–0.72 of on-screen words)",
  caption_late: "a caption appearing after the sentence that says it has ended",
  caption_overlap: "two captions on screen at once in one place (same height, near the same x) from different components",
  system_font: "a font family that is not loaded by the film (a system or generic family first: monospace, serif, Arial, Helvetica, Impact…) — it renders in another typeface on Modal's Linux than on the Mac, so a cloud-drawn chunk would not match (2026-12-02: the proof film's \"monospace\" counter, 30–35 dB); load it (Google Fonts, a font file)",
};

const FPS = 24;
const DARK_MAX_S = 0.3;
const jread = <T>(f: string, d: T): T => { try { return JSON.parse(readFileSync(f, "utf8")) as T; } catch { return d; } };
const num = (s: string | undefined): number | null => { if (s === undefined) return null; const v = Number(s.trim()); return Number.isFinite(v) ? v : null; };
const r2 = (x: number) => Math.round(x * 100) / 100;

// ---- the film's sources
export type Src = { file: string; rel: string; lines: string[]; text: string; external: boolean; raw: string[] };
export type Comp = { name: string; src: Src; start: number; end: number; props: Map<string, string | null> };
export type Scene = { id: string; a: number; b: number; src: Src; line: number; props: string; body: string; lead: number };
export type Film = { job: string; root: string; kind: "hand" | "agent"; srcs: Src[]; comps: Map<string, Comp>; scenes: Scene[]; length: number; plan?: AgentPlan };
export type AgentPlan = { scenes: Array<{ id: string; from: number; to: number; lead?: number; enter?: string; seen?: string }> };

/** Code without its comments (line for line, so line numbers hold): a comment that quotes a defect is not the defect. */
export function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " ")).split("\n").map((l) => l.replace(/(^|[^:"'`\\])\/\/.*$/, "$1")).join("\n");
}
const readSrc = (file: string, rel: string, external = false): Src => { const raw = readFileSync(file, "utf8"), text = stripComments(raw); return { file, rel, text, lines: text.split("\n"), external, raw: raw.split("\n") }; };

function localImports(src: Src, dir: string): string[] {
  const out: string[] = [];
  for (const m of src.text.matchAll(/from\s+["'](\.{1,2}\/[^"']+)["']/g)) {
    const base = path.resolve(path.dirname(src.file), m[1]!);
    for (const f of [base, `${base}.tsx`, `${base}.ts`, path.join(base, "index.tsx")]) if (existsSync(f) && statSync(f).isFile() && /\.tsx?$/.test(f) && f.startsWith(dir)) { out.push(f); break; }
  }
  return out;
}

/** Components defined in a source: `const Name: React.FC<…> = ({ a = 1, b }) =>` / `function Name(` (PascalCase). */
function components(src: Src): Comp[] {
  const starts: Array<{ name: string; line: number }> = [];
  src.lines.forEach((l, i) => { const m = /^(?:export\s+)?(?:const|function)\s+([A-Z]\w*)\b/.exec(l); if (m) starts.push({ name: m[1]!, line: i }); });
  return starts.map((s, k) => {
    const end = (starts[k + 1]?.line ?? src.lines.length) - 1;
    const head = src.lines.slice(s.line, Math.min(end + 1, s.line + 3)).join(" ");
    const props = new Map<string, string | null>();
    const d = /=\s*\(\s*\{([^}]*)\}/.exec(head);
    if (d) for (const part of d[1]!.split(",")) { const m = /^\s*(\w+)\s*(?:=\s*([^,]+))?\s*$/.exec(part); if (m) props.set(m[1]!, m[2]?.trim() ?? null); }
    else if (/=\s*\(\s*p\s*\)/.test(head) || /\(p\)\s*=>/.test(head)) props.set("*p", null);  // props read as p.x
    return { name: s.name, src, start: s.line, end, props };
  });
}

/** The repository (this file sits at apps/cli/src/film-agent/). */
export const REPO = process.env.OPUMIA_ROOT ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
export function loadFilm(job: string, root = REPO): Film | null {
  const srcDir = path.join(job, "src");
  const plan = jread<AgentPlan | null>(path.join(job, "plan.json"), null);
  const lengthS = jread<{ seconds?: number }>(path.join(srcDir, "length.json"), {}).seconds ?? jread<{ durationS?: number }>(path.join(job, "timed-script.json"), {}).durationS ?? 0;
  const srcs: Src[] = [];
  const seen = new Set<string>();
  const add = (f: string) => { if (seen.has(f) || !existsSync(f)) return; seen.add(f); const s = readSrc(f, path.relative(job, f)); srcs.push(s); for (const g of localImports(s, srcDir)) add(g); };
  let kind: Film["kind"];
  const scenesDir = path.join(srcDir, "scenes");
  if (plan?.scenes?.length && existsSync(scenesDir)) {
    kind = "agent";
    add(path.join(srcDir, "Film.tsx"));
    for (const f of readdirSync(scenesDir)) if (/\.tsx?$/.test(f)) add(path.join(scenesDir, f));
    if (existsSync(path.join(srcDir, "world.tsx"))) add(path.join(srcDir, "world.tsx"));
  } else if (existsSync(path.join(srcDir, "Film.tsx"))) { kind = "hand"; add(path.join(srcDir, "Film.tsx")); }
  else return null;
  // the shared techniques (@craft) are read for what their components do; a violation is reported where a film uses one
  const craft = path.join(root, "packages/motion-engine/src/remotion/craft.tsx");
  if (existsSync(craft) && srcs.some((s) => s.text.includes("@craft"))) srcs.push(readSrc(craft, "@craft", true));
  const comps = new Map<string, Comp>();
  for (const s of srcs) for (const c of components(s)) if (!comps.has(c.name) || (comps.get(c.name)!.src.external && !s.external)) comps.set(c.name, c);
  const scenes: Scene[] = [];
  if (kind === "hand") {
    const film = srcs[0]!;
    film.lines.forEach((l, i) => {
      const m = /<S a=\{([\d.]+)\} b=\{([\d.]+)\}([^>]*)>(.*)/.exec(l);
      if (m) scenes.push({ id: `@${Number(m[1])}`, a: Number(m[1]), b: Number(m[2]), src: film, line: i, props: m[3]!, body: m[4]!, lead: 0 });
    });
  } else {
    for (const p of plan!.scenes) {
      const s = srcs.find((x) => x.rel === path.join("src", "scenes", `${p.id}.tsx`));
      if (s) scenes.push({ id: p.id, a: p.from, b: p.to, src: s, line: 0, props: "", body: s.text, lead: p.lead ?? 0 });
    }
  }
  return { job, root, kind, srcs, comps, scenes, length: lengthS, plan: plan ?? undefined };
}

// ---- where a piece of code is reached from: the scenes that draw it
type Site = { src: Src; line: number; scene?: Scene; sure: boolean };
const sceneOfLine = (film: Film, src: Src, line: number): Scene | undefined =>
  film.kind === "hand" ? film.scenes.find((s) => s.src === src && s.line === line) : film.scenes.find((s) => s.src === src);
export const enclosing = (film: Film, src: Src, line: number): Comp | undefined => [...film.comps.values()].find((c) => c.src === src && c.start <= line && line <= c.end);

/** The call sites of a component that reach the code, following guard props through wrapping components (a split
 *  drawn only when `g` is set is reached by the shots that pass a non-zero `g`). Unknown expressions count as reached. */
function sitesOf(film: Film, comp: Comp, guards: string[], depth = 0, visited = new Set<string>()): Site[] {
  const key = `${comp.name}|${guards.join(",")}`;
  if (depth > 4 || visited.has(key)) return [];
  visited.add(key);
  const out: Site[] = [];
  const call = new RegExp(`<${comp.name}\\b|\\b${comp.name}\\(`);
  for (const src of film.srcs) {
    if (src.external) continue;
    src.lines.forEach((l, i) => {
      if (!call.test(l) || (src === comp.src && i === comp.start)) return;
      const encl = enclosing(film, src, i);
      if (encl === comp) return;  // a recursive call
      let sure = true; const next: string[] = [];
      for (const g of guards) {
        const m = new RegExp(`\\b${g}=\\{([^}]*)\\}|\\b${g}:\\s*([^,}]+)`).exec(l.slice(l.search(call)));
        const def = comp.props.get(g) ?? null;
        const e = (m?.[1] ?? m?.[2] ?? def ?? "").trim();
        if (!e || /^(0|false|null|undefined)$/.test(e)) { sure = false; next.push("\u0000off"); continue; }
        if (num(e) !== null || e === "true") continue;  // a literal on: reached
        const id = /^(\w+)(?:\s*\|\|.*)?$/.exec(e)?.[1];
        if (id && encl?.props.has(id)) next.push(id); else sure = false;  // passed through, or an expression we cannot read
      }
      if (next.includes("\u0000off")) return;
      const sc = sceneOfLine(film, src, i);
      if (sc) { out.push({ src, line: i, scene: sc, sure }); return; }
      if (encl && !(film.kind === "agent" && film.scenes.some((s) => s.src === src))) { out.push(...sitesOf(film, encl, next, depth + 1, visited)); return; }
      out.push({ src, line: i, sure });  // drawn for the whole film (outside any shot)
    });
  }
  return out;
}

const where = (src: Src, line: number) => `${src.rel}:${line + 1}`;
const tOf = (film: Film, sc?: Scene) => (sc ? r2(film.kind === "agent" ? sc.a - sc.lead : sc.a) : undefined);

// ---- rule: channel split
/** SVG filters in the sources that keep some of R, G, B and drop the others (feColorMatrix rows or transfer functions). */
function isolatingFilters(film: Film): Set<string> {
  const out = new Set<string>();
  for (const s of film.srcs) for (const m of s.text.matchAll(/<filter\b[^>]*\bid=["'{`]+([\w-]+)["'}`]+[^>]*>([\s\S]*?)<\/filter>/g)) {
    const body = m[2]!;
    const zero: boolean[] = [];
    for (const cm of body.matchAll(/<feColorMatrix\b[^>]*type=["']matrix["'][^>]*values=["']([^"']+)["']/g)) {
      const v = cm[1]!.trim().split(/[\s,]+/).map(Number);
      if (v.length === 20) for (let r = 0; r < 3; r++) zero[r] = v.slice(r * 5, r * 5 + 5).every((x) => Math.abs(x) < 1e-6);
    }
    for (const [k, ch] of ["R", "G", "B"].entries()) {
      const f = new RegExp(`<feFunc${ch}\\b([^>]*)>`).exec(body)?.[1];
      if (!f) continue;
      const slope = num(/slope=["']([^"']+)["']/.exec(f)?.[1]), icpt = num(/intercept=["']([^"']+)["']/.exec(f)?.[1]) ?? 0, table = /tableValues=["']([^"']+)["']/.exec(f)?.[1];
      if ((/type=["']linear["']/.test(f) && slope === 0 && icpt === 0) || (/type=["'](table|discrete)["']/.test(f) && table && table.trim().split(/\s+/).every((x) => Number(x) === 0))) zero[k] = true;
    }
    const z = [0, 1, 2].map((r) => zero[r] === true);
    if (z.some(Boolean) && !z.every(Boolean)) out.add(m[1]!);
  }
  return out;
}

function channelSplit(film: Film): Violation[] {
  const iso = isolatingFilters(film), out: Violation[] = [];
  const isoUse = iso.size ? new RegExp(`url\\(#(${[...iso].join("|")})\\)`) : null;
  // a layer of the picture offset sideways and blended as light, in one channel's colour: a split
  const tinted = (l: string) => /mixBlendMode:\s*["'`](screen|lighten|plus-lighter|color-dodge)/.test(l) && /translate/.test(l) && (/hue-rotate\(/.test(l) && /(saturate\(\s*[3-9]|sepia\(\s*1\b)/.test(l));
  const reported = new Set<string>();
  for (const src of film.srcs) src.lines.forEach((l, i) => {
    if (!((isoUse && isoUse.test(l) && /translate|mixBlendMode/.test(l)) || tinted(l))) return;
    if (/blur\(/.test(l)) return;  // inside a fast move, under motion blur: the channel's own split
    const comp = enclosing(film, src, i);
    const sc = src.external ? undefined : sceneOfLine(film, src, i);
    if (sc) { const k = where(src, i); if (!reported.has(k)) { reported.add(k); out.push({ rule: "channel_split", level: "fail", scene: sc.id, t: tOf(film, sc), at: k, why: "colour channels split apart on screen" }); } return; }
    if (!comp) return;
    // the guard the split is drawn under (`if (g && f < g)`): only shots that turn it on reach it
    let guards: string[] = [];
    for (let j = i; j >= comp.start; j--) { const m = /\bif\s*\((.+?)\)\s*\{?\s*$/.exec(src.lines[j]!) ?? /\bif\s*\((.+?)\)\s*(return|\{)/.exec(src.lines[j]!); if (m) { guards = [...new Set([...m[1]!.matchAll(/\b([a-zA-Z_]\w*)\b/g)].map((x) => x[1]!))].filter((x) => comp.props.has(x)); break; } }
    const key = `${comp.name}|${guards.join(",")}`;
    if (reported.has(key)) return;
    reported.add(key);
    const sites = sitesOf(film, comp, guards);
    if (!sites.length && src.external) return;  // a shared technique no shot uses is not the film's
    if (!sites.length) { out.push({ rule: "channel_split", level: "warn", scene: "-", at: where(src, i), why: `${comp.name} can split colour channels${guards.length ? ` when ${guards.join("/")} is set` : ""}; no shot turns it on — dormant (delete it, or use it only inside a fast move under motion blur)` }); return; }
    for (const s of sites) { const k = `${where(s.src, s.line)}|${comp.name}`; if (reported.has(k)) continue; reported.add(k); out.push({ rule: "channel_split", level: "fail", scene: s.scene?.id ?? "film", t: tOf(film, s.scene), at: where(s.src, s.line), why: `${comp.name} splits colour channels (${where(src, i)})${guards.length ? ` — this shot sets ${guards.join("/")}` : ""}${s.sure ? "" : " (its value could not be read: counted as on)"}` }); }
  });
  return out;
}

// ---- rule: brightness multiply
const FOOTAGE = /OffthreadVideo|<Video\b|<Vid\b|\bV\(|<Img\b|<Pic\b|<Photo\b|<Telly\b|DarkPlate|staticFile|\{children\}|\{v\}|src=/;
function brightnessMultiply(film: Film): Violation[] {
  const out: Violation[] = [];
  const seen = new Set<string>();
  const report = (src: Src, i: number, why: string, footage: boolean) => {
    const comp = src.external || film.kind === "hand" ? enclosing(film, src, i) : undefined;
    const sc = sceneOfLine(film, src, i);
    if (sc) { const k = where(src, i); if (seen.has(k)) return; seen.add(k); out.push({ rule: "brightness_multiply", level: footage ? "fail" : "warn", scene: sc.id, t: tOf(film, sc), at: k, why }); return; }
    if (!comp) return;
    const sites = sitesOf(film, comp, []);
    if (!sites.length) return;
    const k = where(src, i); if (seen.has(k)) return; seen.add(k);
    out.push({ rule: "brightness_multiply", level: footage ? "fail" : "warn", scene: sites[0]!.scene?.id ?? "film", t: tOf(film, sites[0]!.scene), at: k, why: `${why} — in ${comp.name}, drawn by ${sites.length} site(s)${sites[0]!.scene ? ` from ${tOf(film, sites[0]!.scene)} s` : ""}` });
  };
  for (const src of film.srcs) src.lines.forEach((l, i) => {
    for (const m of l.matchAll(/brightness\(\s*([^)]*?)\s*\)/g)) {
      const e = m[1]!;
      const v = num(e.replace(/%$/, "")) !== null ? num(e.replace(/%$/, ""))! / (e.endsWith("%") ? 100 : 1) : null;
      if (v !== null) { if (v > 1.001 && !src.external) report(src, i, `brightness(${e}) multiplies every pixel by ${v}: highlights clip to white — lift exposure with a curve (gamma / feComponentTransfer)`, FOOTAGE.test(l) || /filter:/.test(l)); continue; }
      // a value passed in: its default and every literal a call site passes
      const id = /^\$\{\s*(?:p\.)?(\w+)(?:\s*\?\?\s*([\d.]+))?\s*\}$/.exec(e);
      if (!id) continue;
      const comp = enclosing(film, src, i);
      if (!comp) continue;
      const def = num(id[2]) ?? num(comp.props.get(id[1]!) ?? undefined);
      if (def !== null && def > 1.001 && !src.external) report(src, i, `brightness defaults to ${def} (${id[1]}): a multiply over 1 burns highlights`, true);
      const call = new RegExp(`<${comp.name}\\b[^\\n]*?\\b${id[1]}=\\{\\s*([\\d.]+)\\s*\\}`);
      for (const s2 of film.srcs) if (!s2.external) s2.lines.forEach((l2, j) => { const c = call.exec(l2); const n = num(c?.[1]); if (n !== null && n > 1.001) report(s2, j, `${comp.name} ${id[1]}={${n}} becomes brightness(${n}) at ${where(src, i)}: a multiply over 1 burns highlights`, true); });
    }
  });
  // linear transfer functions whose white lands above 1 (slope + intercept), on a filter something uses
  for (const src of film.srcs) if (!src.external) for (const m of src.text.matchAll(/<filter\b[^>]*\bid=["'{`]+([\w-]+)["'}`]+[^>]*>([\s\S]*?)<\/filter>/g)) {
    for (const f of m[2]!.matchAll(/<feFunc[RGB]\b([^>]*type=["']linear["'][^>]*)>/g)) {
      const s = num(/slope=["']([^"']+)["']/.exec(f[1]!)?.[1]) ?? 1, c = num(/intercept=["']([^"']+)["']/.exec(f[1]!)?.[1]) ?? 0;
      if (s + c > 1.02 && film.srcs.some((x) => x.text.includes(`url(#${m[1]})`))) {
        const line = src.text.slice(0, m.index! + m[0].indexOf(f[0])).split("\n").length - 1;
        report(src, line, `filter #${m[1]} maps white to ${r2(s + c)} (slope ${s}, intercept ${c}): a multiply that clips the top of the picture`, true);
      }
    }
  }
  return out;
}

// ---- rule: footage fits its shot (hand films: tools/referee/footage_plan.py, reused; agent films: read here)
const PY = () => process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts", "venv", "bin", "python");
function clipLength(film: Film, rel: string): number | null {
  const durs = jread<Record<string, number>>(path.join(film.job, "src", "durs.json"), {});
  if (durs[rel] !== undefined) return durs[rel]!;
  const f = path.join(film.job, "public", rel);
  if (!existsSync(f)) return null;
  // a header read (ffprobe, read-only, -v error), cached by size|mtime in data/.cache/ (never in the film's folder)
  const st = statSync(f), key = `${f}|${st.size}|${st.mtimeMs}`;
  const cacheF = path.join(film.root, "data", ".cache", "clip-lengths.json");
  const cache = jread<Record<string, number>>(cacheF, {});
  if (cache[key] !== undefined) return cache[key]!;
  const r = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], { encoding: "utf8" });
  const d = num(r.stdout);
  if (d === null) return null;
  cache[key] = d;
  try { mkdirSync(path.dirname(cacheF), { recursive: true }); const tmp = `${cacheF}.${process.pid}.tmp`; writeFileSync(tmp, JSON.stringify(cache)); renameSync(tmp, cacheF); } catch { /* not cached */ }
  return d;
}

function footageFit(film: Film): Violation[] {
  const out: Violation[] = [];
  // a slow rate written into the source plays every frame twice: no shot is "deliberately" slower than 0.85× (hand Uber's
  // 25 slowed clips jumped; the rule used to excuse a rate the source asked for)
  for (const src of film.srcs) if (!src.external) src.lines.forEach((l, i) => {
    for (const m of l.matchAll(/\b(?:playbackRate|rate)(?:=\{|:)\s*(0?\.\d+)\b/g)) if (Number(m[1]) < 0.85 && /V\(|Vid\b|Video|video/.test(l)) { const sc = sceneOfLine(film, src, i); out.push({ rule: "footage_fit", level: "fail", scene: sc?.id ?? "film", ...(sc ? { t: r2(sc.a) } : {}), at: where(src, i), why: `footage slowed to ${m[1]}×: each frame shows more than once and the shot stutters (≥ 0.85×)` }); }
  });
  if (film.kind === "hand") {
    const usesVideo = film.srcs.some((x) => !x.external && /OffthreadVideo|<Video\b/.test(x.text));
    if (!existsSync(path.join(film.job, "src", "durs.json"))) { if (usesVideo) out.push({ rule: "footage_fit", level: "fail", scene: "film", at: "src/durs.json", why: "the clips' lengths are not on record (src/durs.json): nothing can tell whether one runs out and freezes" }); return out; }
    const q = spawnSync(PY(), ["-I", path.join(film.root, "tools/referee/footage_plan.py"), film.job, "--json"], { cwd: film.root, encoding: "utf8" });
    let f: { replays?: unknown[][]; short?: unknown[][]; no_length?: unknown[][]; jumps?: unknown[][] };
    try { f = JSON.parse((q.stdout ?? "").trim().split("\n").at(-1) ?? "") as typeof f; } catch { out.push({ rule: "footage_fit", level: "fail", scene: "film", at: "tools/referee/footage_plan.py", why: `the footage plan could not be read: ${(q.stderr ?? "").slice(-160)}` }); return out; }
    const at = (t: number) => { const sc = film.scenes.find((s) => Math.abs(s.a - t) < 0.01) ?? film.scenes.find((s) => s.a <= t && t < s.b); return { scene: sc?.id ?? "film", t: r2(t), at: sc ? where(sc.src, sc.line) : "src/Film.tsx" }; };
    for (const r of f.replays ?? []) out.push({ rule: "footage_fit", level: "fail", ...at(Number(r[1])), why: `${r[2]} replays ${r[3]} (first shown at ${r[0]} s) — one moment twice within 60 s` });
    for (const r of f.short ?? []) out.push({ rule: "footage_fit", level: "fail", ...at(Number(r[0])), why: `${r[1]} is too short for its shot: it would play at ${r[2]}× (≥ 0.85×) — a longer clip, a later trim or a shorter shot` });
    for (const r of f.no_length ?? []) out.push({ rule: "footage_fit", level: "fail", ...at(Number(r[0])), why: `${r[1]} has no length in src/durs.json — it would freeze on its last frame` });
    for (const r of f.jumps ?? []) out.push({ rule: "footage_fit", level: "fail", ...at(Number(r[0])), why: `${r[1]} ${r[2]} — frames skipped across the cut` });
    return out;
  }
  for (const sc of film.scenes) {
    const shot = sc.b - sc.a + sc.lead;
    const uses: Array<{ clip: string; trim: number; len: number; from: number; line: number }> = [];
    sc.src.lines.forEach((l, i) => {
      const m = /(?:staticFile\(\s*|src=\{?\s*)["'`](v\/[^"'`]+\.(?:mp4|mov|webm))["'`]/.exec(l);
      if (!m || !(/OffthreadVideo|<Video\b|\bvideo\b|DarkPlate|Vid\b|Telly/.test(l))) return;
      if (/\bloop\b/.test(l)) out.push({ rule: "footage_fit", level: "fail", scene: sc.id, t: tOf(film, sc), at: where(sc.src, i), why: `${m[1]} loops: its moment is replayed on screen — a longer clip or another moment` });
      const fr = num(/startFrom=\{\s*([\d.]+)\s*\}/.exec(l)?.[1]);
      const trim = fr !== null ? fr / FPS : num(/\btrim=\{\s*([\d.]+)\s*\}/.exec(l)?.[1]) ?? 0;
      const rate = num(/playbackRate=\{\s*([\d.]+)\s*\}/.exec(l)?.[1]) ?? 1;
      // its own Sequence, if it sits in one on this line; else the whole shot
      const seqF = num(/<Sequence\b[^>]*durationInFrames=\{\s*(\d+)\s*\}/.exec(l)?.[1]), seqFrom = num(/<Sequence\b[^>]*from=\{\s*(\d+)\s*\}/.exec(l)?.[1]) ?? 0;
      const lenS = seqF !== null ? seqF / FPS : num(/\blen=\{\s*([\d.]+)\s*\}/.exec(l)?.[1]) ?? shot;
      const L = clipLength(film, m[1]!);
      if (L === null) { out.push({ rule: "footage_fit", level: "fail", scene: sc.id, t: tOf(film, sc), at: where(sc.src, i), why: `${m[1]} has no length on record (not in public/ nor src/durs.json) — it may freeze on its last frame` }); return; }
      const fit = (L - trim - 0.06) / lenS;
      if (fit < 0.85 * rate - 1e-6 || fit < 0.85 - 1e-6) out.push({ rule: "footage_fit", level: "fail", scene: sc.id, t: tOf(film, sc), at: where(sc.src, i), why: `${m[1]} runs ${r2(L - trim)} s from ${r2(trim)} s but the shot needs ${r2(lenS * Math.max(rate, 0.85))} s: it would freeze or crawl below 0.85× — a longer clip, an earlier trim or a shorter shot` });
      uses.push({ clip: m[1]!, trim, len: lenS * rate, from: seqFrom / FPS, line: i });
    });
    const byStart = [...uses].sort((x, y) => x.from - y.from);
    for (let k = 1; k < byStart.length; k++) {
      const u = byStart[k - 1]!, w = byStart[k]!, stop = u.trim + u.len;
      if (u.clip === w.clip && w.trim > stop && w.trim - stop < 3) out.push({ rule: "footage_fit", level: "fail", scene: sc.id, t: r2(sc.a - sc.lead + w.from), at: where(sc.src, w.line), why: `${w.clip} stops at ${r2(stop)} s of the clip, the next shot starts at ${r2(w.trim)} s — frames skipped across the cut` });
      if (u.clip === w.clip && w.trim < stop && u.trim < w.trim + w.len) out.push({ rule: "footage_fit", level: "fail", scene: sc.id, t: r2(sc.a - sc.lead + w.from), at: where(sc.src, w.line), why: `${w.clip} replays ${r2(w.trim)}–${r2(Math.min(stop, w.trim + w.len))} s of the clip — one moment twice` });
    }
  }
  return out;
}

// ---- rule: black at a shot's open
/** A component that draws only words (nothing behind them): before its words enter, the frame is the film's black. */
export function wordsOnly(film: Film, name: string): boolean {
  const c = film.comps.get(name);
  if (!c) return false;
  const body = c.src.lines.slice(c.start, c.end + 1).join("\n");
  if (/OffthreadVideo|<Video\b|<Img\b|<Vid\b|staticFile|<Ground\b|<Pic\b|<Photo\b|<svg\b|url\(/.test(body)) return false;
  // a non-black ground drawn by the component itself
  for (const m of body.matchAll(/background(?:Color)?:\s*([`"'][^`"']*[`"']|\w[\w.]*)/g)) if (!/^[`"']\s*(#000\b|#000000|black|transparent|none|rgba\(\s*0\s*,\s*0\s*,\s*0)/.test(m[1]!)) return false;
  // children drawn inside it (the picture comes from its caller)
  if (/\{children\}|\{p\.children\}/.test(body)) return false;
  return true;
}
const dipMarked = (s: string) => /\bdip\b|from black|to black|on black/i.test(s);

function blackOpen(film: Film): Violation[] {
  const out: Violation[] = [];
  const add = (sc: Scene, at: string, s: number, why: string) => out.push({ rule: "black_open", level: "fail", scene: sc.id, t: tOf(film, sc), at, why: `${why}: ${r2(s)} s of black at the shot's open (≤ ${DARK_MAX_S} s unless marked as a dip — \`dip\` on the shot, or the plan's enter says "from black")` });
  if (film.kind === "hand") {
    const sorted = [...film.scenes].sort((x, y) => x.a - y.a);
    sorted.forEach((sc, k) => {
      const prev = sorted[k - 1];
      const marked = /\bdip\b/.test(sc.props) || /\/\/.*\bdip\b/i.test(sc.src.raw[sc.line] ?? "");
      if (marked) return;
      const gap = prev ? sc.a - prev.b : sc.a;
      if (gap > DARK_MAX_S) add(sc, where(sc.src, sc.line), gap, prev ? `nothing on screen between ${prev.b} and ${sc.a} s` : `the film starts at ${sc.a} s`);
      const xin = num(/\bxin=\{\s*(\d+)\s*\}/.exec(sc.props)?.[1]);
      if (xin !== null && (!prev || gap > 0.01) && xin / FPS > DARK_MAX_S) add(sc, where(sc.src, sc.line), xin / FPS, "fades up from black (no shot under it)");
      // words alone on the film's black, entering late
      const tags = [...sc.body.matchAll(/<([A-Z]\w*)\b/g)].map((m) => m[1]!);
      if (!tags.length || /\bV\(/.test(sc.body) || !tags.every((t) => wordsOnly(film, t))) return;
      const ats = [...sc.body.matchAll(/\bat(?:=\{|:\s*)\s*([\d.]+)\b/g)].map((m) => Number(m[1])).concat([...sc.body.matchAll(/\bat\(\s*([\d.]+)\s*,\s*([\d.]+)\s*\)/g)].map((m) => Math.max(0, Math.round((Number(m[2]) - Number(m[1])) * FPS))));
      const first = ats.length ? Math.min(...ats) / FPS : 0;
      if (first > DARK_MAX_S) add(sc, where(sc.src, sc.line), first, `only words (${[...new Set(tags)].join(", ")}) on the black ground, the first entering at ${r2(first)} s`);
    });
    return out;
  }
  const seqs = sequencesOf(film);
  for (const sc of film.scenes) {
    const p = film.plan?.scenes.find((x) => x.id === sc.id);
    if (dipMarked(`${p?.enter ?? ""}`) || sc.src.raw.some((l) => /\/\/.*\bdip\b/i.test(l))) continue;
    const k = seqs.findIndex((q) => q.name === sc.id), q = seqs[k], prev = seqs[k - 1];
    const gap = q ? (prev ? q.from - (prev.from + prev.dur) : q.from) / FPS : 0;
    if (gap > DARK_MAX_S) add(sc, q ? where(seqs.src!, q.line) : where(sc.src, 0), gap, prev ? `nothing on screen between ${prev.name} and ${sc.id}` : "the film starts late");
    // a fade up of the whole frame from nothing, longer than the overlap with the shot before
    const timeVar = new Set<string>(), frameVar = new Set<string>();
    for (const m of sc.src.text.matchAll(/const\s+(\w+)\s*=\s*useCurrentFrame\(\)\s*(\/[^;,\n]+)?/g)) (m[2] ? timeVar : frameVar).add(m[1]!);
    sc.src.lines.forEach((l, i) => {
      const m = /const\s+(\w+)\s*=\s*interpolate\(\s*(\w+)\s*,\s*\[\s*0\s*,\s*([\d.]+)\s*\]\s*,\s*\[\s*0\s*,/.exec(l);
      if (!m) return;
      const len = timeVar.has(m[2]!) ? Number(m[3]) : frameVar.has(m[2]!) ? Number(m[3]) / FPS : null;
      if (len === null) return;
      const v = m[1]!, whole = sc.src.lines.some((x) => /AbsoluteFill/.test(x) && new RegExp(`opacity(?::|=\\{)\\s*${v}\\b`).test(x));
      const overlap = prev && q ? (prev.from + prev.dur - q.from) / FPS : 0;
      if (whole && len - Math.max(0, overlap) > DARK_MAX_S) add(sc, where(sc.src, i), len - Math.max(0, overlap), `the whole frame fades up from nothing over ${r2(len)} s, ${r2(Math.max(0, overlap))} s of it over the shot before`);
    });
  }
  return out;
}

// ---- rule: transition length
export type Seq = { name: string; from: number; dur: number; line: number };
export function sequencesOf(film: Film): Seq[] & { src?: Src } {
  const src = film.srcs.find((s) => s.rel === path.join("src", "Film.tsx"));
  const out: Seq[] & { src?: Src } = [];
  if (!src) return out;
  out.src = src;
  src.lines.forEach((l, i) => { const m = /<Sequence\s+from=\{(\d+)\}\s+durationInFrames=\{(\d+)\}[^>]*name="([^"]+)"/.exec(l); if (m) out.push({ name: m[3]!, from: Number(m[1]), dur: Number(m[2]), line: i }); });
  return out;
}

/** A hand film's transition lengths in frames, read from its own shot component (S / Cut): the tear's head start and the
 *  whip's length are the film's constants, never ours. */
export function handTransitions(film: Film) {
  const all = film.srcs.map((s) => s.text).join("\n");
  const tear = num(/\(tr \? (\d+) : 0\)/.exec(all)?.[1]) ?? 10, whip = num(/wi \? interpolate\(f, \[0, (\d+)\]/.exec(all)?.[1]) ?? 8;
  const auto = /tear \?\? \(plain/.test(all);  // plain shots get a tear or a whip on their own
  const hardMarks = /\bhard\?:\s*boolean/.test(all) || film.scenes.some((s) => /\bhard\b/.test(s.props));
  const of = (sc: Scene) => {
    const p = sc.props, n = (k: string) => num(new RegExp(`\\b${k}=\\{\\s*(-?\\d+)\\s*\\}`).exec(p)?.[1]) ?? 0;
    const xin = n("xin"), g = n("g"), into = n("into"), wi = n("wi"), wo = n("wo"), tr = n("tear");
    const plain = !g && !xin && !into && !wi && !/\bhard\b/.test(p);
    // before the cut (a tear or cross-in starts its shot early, over the shot before) and inside it (a whip, a glitch)
    const pre = Math.max(xin, tr ? tear : 0), inside = Math.max(g, wi ? whip : 0);
    const outF = Math.max(wo ? whip : 0, into);
    const autoOn = auto && plain && !/\btear=/.test(p);
    return { pre, inside, outF, autoPre: autoOn ? tear : 0, autoInside: autoOn ? whip : 0 };
  };
  return { of, hardMarks, tearF: tear, whipF: whip };
}

function transitionRules(film: Film): Violation[] {
  const out: Violation[] = [];
  if (film.kind === "hand") {
    const { of } = handTransitions(film);
    const sorted = [...film.scenes].sort((x, y) => x.a - y.a);
    sorted.forEach((sc, k) => {
      const prev = sorted[k - 1], next = sorted[k + 1], at = where(sc.src, sc.line);
      const shotF = Math.round(sc.b * FPS) - Math.round(sc.a * FPS), tr = of(sc);
      const fail = (why: string) => out.push({ rule: "transition_length", level: "fail", scene: sc.id, t: sc.a, at, why });
      if (tr.inside > shotF) fail(`its way in runs ${tr.inside} frames, the shot only ${shotF}`);
      if (prev && tr.pre > Math.round(prev.b * FPS) - Math.round(prev.a * FPS)) fail(`its way in starts ${tr.pre} frames early, longer than the shot before (${Math.round(prev.b * FPS) - Math.round(prev.a * FPS)})`);
      if (tr.outF > shotF) fail(`its way out runs ${tr.outF} frames, the shot only ${shotF}`);
      if (tr.inside + tr.outF > shotF) fail(`its ways in and out (${tr.inside} + ${tr.outF} frames) overlap inside a ${shotF}-frame shot`);
    });
    return out;
  }
  const seqs = sequencesOf(film);
  seqs.forEach((q, k) => {
    const prev = seqs[k - 1];
    if (!prev) return;
    const ov = prev.from + prev.dur - q.from;
    if (ov > Math.min(prev.dur, q.dur)) out.push({ rule: "transition_length", level: "fail", scene: q.name, t: r2(q.from / FPS), at: where(seqs.src!, q.line), why: `${prev.name} and ${q.name} overlap ${ov} frames, longer than a shot they join (${Math.min(prev.dur, q.dur)})` });
  });
  for (const sc of film.scenes) {
    const p = film.plan?.scenes.find((x) => x.id === sc.id), d = num(/(?:dissolve|cross|fade|wipe|whip|push)\w*\s*([\d.]+)/i.exec(p?.enter ?? "")?.[1]);
    if (d !== null && d > sc.b - sc.a) out.push({ rule: "transition_length", level: "fail", scene: sc.id, t: tOf(film, sc), at: "plan.json", why: `its way in (${d} s, "${p?.enter}") is longer than the scene (${r2(sc.b - sc.a)} s)` });
  }
  return out;
}

// ---- rules: the mix (beds, drops, cues)
/** The shortest music drop-out that reads as meant (s). */
export const MIN_DROP = 1;
type Mix = { beds?: Array<{ file: string; from: number; to: number; inS?: number }>; cues?: Array<{ t: number; file: string; why?: string }>; drops?: Array<{ from: number; to: number; why?: string }> };
function mixRules(film: Film): Violation[] {
  const f = path.join(film.job, "mix.json");
  if (!existsSync(f)) return [];
  const mix = jread<Mix>(f, {}), out: Violation[] = [];
  const beds = [...(mix.beds ?? [])].sort((x, y) => x.from - y.from), drops = mix.drops ?? [];
  const L = film.length;
  const covered = (a: number, b: number) => drops.some((d) => d.from <= a + 0.1 && d.to >= b - 0.1);
  const gap = (a: number, b: number, why: string) => { if (b - a > 0.05 && !covered(a, b)) out.push({ rule: "mix_beds", level: "fail", scene: "mix", t: r2(a), at: "mix.json", why: `${why}: no music from ${r2(a)} to ${r2(b)} s (${r2(b - a)} s) and no drop marks it — extend a bed to the next, or mark the silence as a drop` }); };
  // a bed longer than its file runs out (mix.ts does not loop beds)
  const index = jread<{ assets?: Array<{ relPath: string; probe?: { durationS?: number } }> }>(path.join(film.root, "data", "library-index.json"), {});
  const lenOf = new Map((index.assets ?? []).map((a) => [a.relPath, a.probe?.durationS]));
  const ends = beds.map((b) => { const d = lenOf.get(b.file.replace(/^Library\//, "")); const end = d !== undefined && d !== null ? Math.min(b.to, b.from + d - (b.inS ?? 0)) : b.to; if (end < b.to - 0.05) out.push({ rule: "mix_beds", level: "fail", scene: "mix", t: r2(end), at: "mix.json", why: `${path.basename(b.file)} runs out at ${r2(end)} s (its file is ${d} s, entered at ${b.inS ?? 0} s) but is placed to ${b.to} s` }); return end; });
  if (!beds.length) { if (L > 0) gap(0, L, "no bed in the mix"); return out; }
  gap(0, beds[0]!.from, "the film opens before the music");
  let reach = ends[0]!;
  for (let k = 1; k < beds.length; k++) {
    const a = beds[k - 1]!, b = beds[k]!;
    gap(reach, b.from, `between ${path.basename(a.file)} and ${path.basename(b.file)}`);
    // mix.ts fades every bed out over its last 1.2 s and in over its first 0.8 s: beds that only touch dip to silence at
    // the join (overlap 0.3 s → about −10 dB at the middle; hand Uber's joins overlap 0.54–1.2 s)
    const ov = reach - b.from;
    if (ov > -0.05 && ov < 0.3 && !covered(b.from - 0.15, b.from + 0.15)) out.push({ rule: "mix_beds", level: "fail", scene: "mix", t: r2(b.from), at: "mix.json", why: `${path.basename(a.file)} and ${path.basename(b.file)} overlap ${r2(Math.max(0, ov))} s: with the mix's fades the music dips to silence at ${r2(b.from)} s — overlap them ≥ 0.3 s, or mark a drop` });
    reach = Math.max(reach, ends[k]!);
  }
  if (L > 0) gap(reach, L - 0.25, "the music stops before the film ends");
  // a half-second drop-out is heard as a break, not as a pause before a line (owner, 2026-12-04: hand Chinese cars was posted with one at
  // 11:42; being marked had excused it from every check)
  for (const d of drops) if (d.to > d.from && d.to - d.from < MIN_DROP) out.push({ rule: "mix_beds", level: "fail", scene: "mix", t: r2(d.from), at: "mix.json", why: `the music drops out for only ${r2(d.to - d.from)} s at ${r2(d.from)} s: heard as a broken film — ${MIN_DROP} s or more before a line that deserves it, or no drop` });
  for (const d of drops) if (!(d.to > d.from) || d.from < 0 || (L > 0 && d.to > L + 0.5)) out.push({ rule: "mix_beds", level: "fail", scene: "mix", t: r2(d.from), at: "mix.json", why: `drop ${d.from}–${d.to} s is not a span inside the film` });
  // the music's own edges inside spoken words (the times the mix reads: timed-script.json): a drop starting or ending
  // mid-word is an edit heard through the word. Effects are listed, not failed: they ride the picture's cuts, and the
  // channel cuts mid-word too (hand Uber: 37 of 176 effects sat inside a word where their shot cut)
  const ts = jread<{ segments?: Array<{ words?: Array<{ word: string; startS: number; endS: number }> }> }>(path.join(film.job, "timed-script.json"), {});
  const words = (ts.segments ?? []).flatMap((s) => s.words ?? []);
  const inWord = (t: number) => words.find((x) => t > x.startS + 0.12 && t < x.endS - 0.04);
  // (a drop fades in 80 ms — an edit; a bed comes in over 0.8 s — a fade, never an edit, so its entry is not checked)
  const edges: Array<{ t: number; what: string }> = drops.flatMap((d) => [{ t: d.from, what: `the drop at ${d.from}–${d.to} s starts` }, { t: d.to, what: `the drop at ${d.from}–${d.to} s ends` }]);
  for (const e of edges) { const w = inWord(e.t); if (w) out.push({ rule: "cue_in_word", level: "fail", scene: "mix", t: r2(e.t), at: "mix.json", why: `${e.what} inside "${w.word}" (${r2(w.startS)}–${r2(w.endS)} s) — move it to the word's onset or the pause beside it` }); }
  for (const c of mix.cues ?? []) { const w = inWord(c.t); if (w) out.push({ rule: "cue_in_word", level: "warn", scene: "mix", t: c.t, at: "mix.json", why: `${path.basename(c.file)} at ${c.t} s sits inside "${w.word}" (${r2(w.startS)}–${r2(w.endS)} s): fine on a cut, masking if it is loud` }); }
  out.push(...effectRules(mix.cues ?? [], L));
  return out;
}

// ---- rule: effects (hand Uber: one metal hit 52 times, 7 hits a minute, none saying what it lands with)
/** One effect may play this often a minute at most; a short film may play one twice. A judgement from the owner's ear, not a
 *  channel measure: in the channel's finished sound its drums read like repeated effects, so it cannot be counted there. */
export const ONE_EFFECT_PER_MIN = 0.5;
export function effectRules(cues: Array<{ t: number; file: string; why?: string }>, lengthS: number): Violation[] {
  const out: Violation[] = [], min = Math.max(lengthS, 1) / 60;
  const fail = (t: number | undefined, why: string) => out.push({ rule: "effects", level: "fail", scene: "mix", t, at: "mix.json", why });
  const hits = cues.filter((c) => isHit(c.file)), most = Math.max(3, Math.ceil(HITS_PER_MIN * min));
  if (hits.length > most) fail(undefined, `${hits.length} hits, ${r2(hits.length / min)} a minute (the channel's films: median 3.1, at most ${HITS_PER_MIN} in nine of ten) — keep the ${most} that mark the story's turns`);
  const by = new Map<string, number>();
  for (const c of hits) by.set(c.file, (by.get(c.file) ?? 0) + 1);
  const cap = Math.max(2, Math.ceil(ONE_EFFECT_PER_MIN * min));
  for (const [f, n] of by) if (n > cap) fail(undefined, `${path.basename(f)} plays ${n} times (at most ${cap} in a film this long) — the ear learns it and hears only that; use different hits, or none`);
  const bare = cues.filter((c) => !c.why?.trim());
  if (bare.length) fail(bare[0]!.t, `${bare.length} effect(s) without "why" (first at ${bare[0]!.t} s) — say what on screen each lands with; an effect with nothing to land with comes out`);
  return out;
}

// ---- rule: a transition chosen by arithmetic
function formulaTransition(film: Film): Violation[] {
  const out: Violation[] = [];
  for (const c of film.comps.values()) {
    if (c.src.external) continue;
    const picked = new Set<string>();   // values that cycle with the time: const k = Math.round(a * 10) % 3
    for (let i = c.start; i <= c.end; i++) {
      const l = c.src.lines[i] ?? "", m = /\bconst\s+(\w+)\s*=\s*([^;]*)/.exec(l);
      if (!m) continue;
      const cyc = /[\w)\]]\s*%\s*\d|\brandom\(/.test(m[2]!) || [...picked].some((v) => new RegExp(`\\b${v}\\s*===?`).test(m[2]!));
      if (/^(tr|\w*(tear|whip|wipe|transition|glitch|burn)\w*)$/i.test(m[1]!) && cyc) out.push({ rule: "formula_transition", level: "fail", scene: "film", at: where(c.src, i), why: `"${m[1]}" is chosen by a formula, not by the story` });
      else if (/Math\.\w+\([^)]*\)\s*%\s*\d/.test(m[2]!)) picked.add(m[1]!);
    }
  }
  return out;
}

// ---- all rules
const SYSTEM_FONT = /fontFamily\s*[:=]\s*\{?\s*["'`]\s*["']?(monospace|serif|sans-serif|system-ui|ui-sans-serif|ui-serif|ui-monospace|cursive|fantasy|-apple-system|BlinkMacSystemFont|Arial|Helvetica|Helvetica Neue|Impact|Georgia|Times|Times New Roman|Courier|Courier New|Verdana|Tahoma|Trebuchet MS|Menlo|Monaco|SF Pro[^"'`]*|Avenir[^"'`]*|Futura)\b/i;
function systemFont(film: Film): Violation[] {
  const out: Violation[] = [];
  for (const src of film.srcs) {
    if (src.external) continue;
    src.lines.forEach((l, i) => {
      const m = SYSTEM_FONT.exec(l);
      if (m) out.push({ rule: "system_font", level: "fail", scene: sceneOfLine(film, src, i)?.id ?? "film", at: where(src, i), why: `"${m[1]}" is a system font: it renders differently on Modal's Linux than on the Mac — load the face the film uses` });
    });
  }
  return out;
}

const ALL: Array<[RuleId[], (f: Film) => Violation[]]> = [
  [["channel_split"], channelSplit], [["brightness_multiply"], brightnessMultiply], [["footage_fit"], footageFit],
  [["black_open"], blackOpen], [["transition_length"], transitionRules], [["formula_transition"], formulaTransition], [["mix_beds", "cue_in_word", "effects"], mixRules],
  [["caption_sync", "caption_late", "caption_overlap"], captionRules], [["system_font"], systemFont],
];

/** Every rule on the film, or on one scene (`scene`: an agent scene id, or a hand shot's start time / `@<start>`). */
export function sceneRules(job: string, o: { scene?: string; skip?: RuleId[]; root?: string } = {}): RulesResult {
  const t0 = Date.now();
  const film = loadFilm(path.resolve(job), o.root);
  if (!film) return { pass: true, kind: "none", scenes: 0, violations: [], ms: Date.now() - t0 };
  let v: Violation[] = [];
  for (const [ids, fn] of ALL) if (!ids.every((x) => o.skip?.includes(x))) v.push(...fn(film).filter((x) => !o.skip?.includes(x.rule)));
  if (o.scene) {
    const s = o.scene.replace(/^@/, ""), t = num(s);
    const sc = film.scenes.find((x) => x.id === o.scene || x.id === `@${s}`) ?? (t !== null ? film.scenes.find((x) => x.a <= t && t < x.b) : undefined);
    v = v.filter((x) => (sc ? x.scene === sc.id : x.scene === o.scene));
  }
  v.sort((x, y) => (x.level === y.level ? (x.t ?? 1e9) - (y.t ?? 1e9) : x.level === "fail" ? -1 : 1));
  return { pass: !v.some((x) => x.level === "fail"), kind: film.kind, scenes: film.scenes.length, violations: v, ms: Date.now() - t0 };
}

/** One line per violation: rule, scene and time, where in the source, why. */
export function formatRules(r: RulesResult, max = 60): string {
  const fails = r.violations.filter((x) => x.level === "fail"), warns = r.violations.filter((x) => x.level === "warn");
  const head = `${r.pass ? "PASS" : "FAIL"} scene rules (${r.kind} film, ${r.scenes} scenes, ${r.ms} ms): ${fails.length} violation(s), ${warns.length} warning(s)`;
  const lines = r.violations.slice(0, max).map((x) => `  ${x.level === "fail" ? "FAIL" : "warn"} ${x.rule} ${x.scene}${x.t !== undefined ? ` @ ${x.t} s` : ""} ${x.at} — ${x.why}`);
  return [head, ...lines, ...(r.violations.length > max ? [`  … ${r.violations.length - max} more (--json for all)`] : [])].join("\n");
}

/** A short summary for a check line (scene-check, preflight). */
export function rulesDetail(r: RulesResult): string {
  const fails = r.violations.filter((x) => x.level === "fail");
  if (!fails.length) return `no violations (${r.ms} ms)`;
  const by = new Map<string, number>();
  for (const f of fails) by.set(f.rule, (by.get(f.rule) ?? 0) + 1);
  return `${fails.length} violation(s): ${[...by].map(([k, n]) => `${k} ×${n}`).join(", ")} — ${fails.slice(0, 3).map((x) => `${x.scene}${x.t !== undefined ? ` @ ${x.t} s` : ""} ${x.at}: ${x.why}`).join("; ").slice(0, 700)} (film-tools scene-rules for all)`;
}
