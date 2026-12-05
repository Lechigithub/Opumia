// The parallel film agent's shared plan and the Remotion scaffold built from it (code, no model).
// plan.json is written by the planner; every scene is then built by its own builder in src/scenes/<id>.tsx, rendered
// through its own entry (src/entries/<id>.tsx), so builders work at the same time and one broken scene never breaks
// another's render. src/Film.tsx is generated: each scene in a <Sequence> that starts `lead` seconds before its first
// word (it enters over the outgoing scene, which keeps playing under it) — later scenes sit on top.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";

export const FPS = 24;
/** The film's frame (job.json aspect: 16:9 → 1920×1080, 9:16 → 1080×1920) and its file name. */
export function frameOf(job: string): { w: number; h: number; aspect: "16:9" | "9:16"; film: string } {
  let aspect: "16:9" | "9:16" = "16:9";
  try { aspect = (JSON.parse(readFileSync(path.join(job, "job.json"), "utf8")) as { aspect?: string }).aspect === "9:16" ? "9:16" : "16:9"; } catch { /* default */ }
  return aspect === "9:16" ? { w: 1080, h: 1920, aspect, film: "film_9x16.mp4" } : { w: 1920, h: 1080, aspect, film: "film_16x9.mp4" };
}
/** The finished film's path in a workspace. */
export const filmPath = (job: string) => path.join(job, frameOf(job).film);
/** A 9:16 film's cover (packaging writes it; mix.ts makes it frame one; the gate checks it is there). */
export const coverPath = (job: string): string | null => ["cover_9x16.jpg", "cover_9x16.png"].map((f) => path.join(job, f)).find((f) => existsSync(f)) ?? null;
export interface ScenePlan {
  id: string; from: number; to: number; lead?: number;
  words: string; idea: string; seen: string;
  camera?: string; onScreen?: string; enter?: string; sound?: string;
  pictures?: Array<{ need: string; how?: string }>;
  /** the real people, companies, places it names (for searches, the face check and the thumbnail) */
  entities?: Array<{ name: string; type: "person" | "company" | "place" | "landmark" | "event" | "product" }>;
  /** the year the line is about (the period check dates footage against it) */
  year?: number;
  /** a story turn, or the film's biggest line (the sound draft puts a riser, hit or drop-out there) */
  mark?: "turn" | "biggest" | "chapter";
  /** exposure of the scene's pictures (never its words): the twin film's brightness for this part over its brightest
   *  part (`film-tools ref beats`); 1 = as shot. The channel darkens later chapters (hand Eiffel twin: 0.32 → 0.19). */
  expo?: number;
  // ---- how the beat is built, each taken from how the channel built that kind of beat (hand Emma, 2026-11-29: three
  // blind judges picked our film out of five channel films at 88–97 % — generic stock and screenshots, caption lockups
  // instead of gags, a house colour, slow pushes on stills, plain cuts; see docs/HAND-FILMS-2.md)
  /** where the beat's picture comes from: film, TV, a real advert or press first; stock only where the channel used
   *  stock under that kind of line (its `ref` shot is stock) */
  source?: { kind: SourceKind; what: string };
  /** the channel shot this beat is built like, "<YYYYMMDD> <seconds>" (a reference film's date, from `film-tools ref
   *  similar` / `ref technique`) — never one of our films */
  ref?: string;
  /** the beat's visual gag made of real cut-outs (a coffin with a halo for "1996", a fist of cash grabbing a logo), or
   *  `none` with why (the beat plays clean, as the channel's ref shot does) */
  gag?: { idea: string; cutouts: string[] } | { none: string };
  /** what moves inside the beat, back to front: each layer and its own move */
  layers?: Array<{ what: string; move: string }>;
  /** how the beat takes over from the one before (a cut, a whip, a shaped wipe, an ink splatter, a burn…) */
  transition?: { kind: string; ref?: string };
}
export const SOURCE_KINDS = ["film", "tv", "advert", "press", "archive", "document", "photo", "screenshot", "stock", "designed"] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];
export interface FilmPlan {
  title?: string; world: string; signatureObject: string; scenes: ScenePlan[];
  /** the world's colours and typefaces (also handed to the thumbnail); `from` names the subject's own things they are
   *  taken from (its brand, its product, its documents — Chanel's pink monogram, Hugo Boss gold), never a house look */
  palette?: { primary?: string; accent?: string; surface?: string; text?: string; from?: string };
  fonts?: { display?: string; body?: string; from?: string };
  /** the scenes the planner mocked in src/mocks/<id>.tsx for the blind check before any builder starts */
  mocks?: string[];
}

/** Run tasks with at most n at once. */
export async function pool<T, R>(items: T[], n: number, f: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.max(1, Math.min(n, items.length)) }, async () => { for (let i = next++; i < items.length; i = next++) out[i] = await f(items[i]!); }));
  return out;
}

/** Media paths in a piece of code: staticFile("…") and any literal path into public/ (v/, img/, a/) passed as a prop
 *  (src="v/clip.mp4"). Juicero rebuild, 2026-11-26: clips passed as props were invisible to the fair-use count. */
export function mediaRefs(code: string): string[] {
  const out = new Set<string>();
  for (const m of code.matchAll(/staticFile\(\s*[`"']([^`"'$]+)[`"']/g)) out.add(m[1]!);
  for (const m of code.matchAll(/[`"']((?:v|img|a)\/[^`"'$\s]+\.(?:mp4|mov|webm|jpe?g|png|webp|mp3|wav))[`"']/gi)) out.add(m[1]!);
  return [...out];
}
/** Every staticFile the film's code draws (src/, generated entries excluded): what is actually on screen. */
export function filmMedia(job: string): Set<string> {
  const out = new Set<string>();
  const walk = (d: string) => { if (!existsSync(d)) return; for (const f of readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) { if (f.name !== "entries") walk(p); } else if (/\.(tsx?|jsx?)$/.test(f.name) && !/\.(v\d+|bak|old)\.(tsx?|jsx?)$/.test(f.name)) for (const m of mediaRefs(readFileSync(p, "utf8"))) out.add(m); } };  // backups (Film.v1.tsx) are not the film
  walk(path.join(job, "src"));
  // a file named in the code without its folder or extension (a helper builds the path: V("r_clip") → v/r_clip.mp4)
  // is on screen too — otherwise the fair-use share and the credit checks miss it (hand Emma, 2026-11-28: 0 clips
  // counted where 34 were drawn)
  const text: string[] = [];
  const read = (d: string) => { if (!existsSync(d)) return; for (const f of readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) { if (f.name !== "entries") read(p); } else if (/\.(tsx?|jsx?)$/.test(f.name) && !/\.(v\d+|bak|old)\.(tsx?|jsx?)$/.test(f.name)) text.push(readFileSync(p, "utf8")); } };
  read(path.join(job, "src"));
  const src = text.join("\n");
  for (const dir of ["v", "img"]) {
    const d = path.join(job, "public", dir);
    if (!existsSync(d)) continue;
    for (const f of readdirSync(d)) {
      const stem = f.replace(/\.\w+$/, "");
      if (stem.length >= 3 && new RegExp(`["'\`/]${stem.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["'\`.]`).test(src)) out.add(`${dir}/${f}`);
    }
  }
  return out;
}

/**
 * Seconds each fair-use clip is ON SCREEN, from the film's source (hand Uber, 2026-11-30: the ledger counted each 4 s
 * clip file once — 24 % — while reused and slowed clips were on screen 41.8 % of the runtime). Agent films: each
 * scene's window shared among the media files the scene draws. Hand films: each `<S a={…} b={…}>` shot line shared
 * among the media it draws. `files` are the ledger's public paths (v/x.mp4); the result maps each to its seconds.
 */
export function screenSeconds(job: string, files: string[], lengthS: number): Map<string, number> {
  const out = new Map<string, number>(files.map((f) => [f, 0]));
  const stems = files.map((f) => ({ f, re: new RegExp(`["'\`/]${path.basename(f).replace(/\.\w+$/, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["'\`.]`) }));
  const media = (code: string) => { const m = code.match(/["'`/](?:v|img)\/[\w.-]+|V\("[\w-]+"|src="[\w./-]+"/g); return Math.max(1, new Set(m ?? []).size); };
  const share = (code: string, seconds: number) => {
    const hit = stems.filter((s) => s.re.test(code));
    if (!hit.length || seconds <= 0) return;
    const each = seconds / Math.max(hit.length, media(code));
    for (const h of hit) out.set(h.f, (out.get(h.f) ?? 0) + each);
  };
  const plan = readPlan(job);
  if (plan?.scenes?.length) {
    plan.scenes.forEach((s, i) => {
      const f = path.join(job, "src", "scenes", `${s.id}.tsx`);
      if (existsSync(f)) share(readFileSync(f, "utf8"), sceneWindow(plan, i, lengthS).frames / 24);
    });
    return out;
  }
  const walk = (d: string) => { if (!existsSync(d)) return; for (const e of readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) { if (e.name !== "entries" && e.name !== "mocks") walk(p); } else if (/\.tsx$/.test(e.name) && !/\.(v\d+|bak|old)\.tsx$/.test(e.name)) for (const line of readFileSync(p, "utf8").split("\n")) { const m = /<S\b[^>]*\ba=\{([\d.]+)\}[^>]*\bb=\{([\d.]+)\}/.exec(line); if (m) share(line, Number(m[2]) - Number(m[1])); } } };
  walk(path.join(job, "src"));
  return out;
}

/** The film this job rebuilds (job.json "versionOf"): checks that compare against our earlier films leave it out, and
 *  the referee scores without it in its training (hand Uber's rebuild shares its real footage; in-sample it scored low). */
export function versionOf(job: string): string | undefined {
  try { return (JSON.parse(readFileSync(path.join(job, "job.json"), "utf8")) as { versionOf?: string }).versionOf || undefined; } catch { return undefined; }
}

/** What media is on screen at a film time: the files in public/ (v/, img/) the scene or <S> line at that time names.
 *  The source mix counts a frame as stock only when it shows stock (hand Uber, 2026-11-30: real dashcam and press
 *  footage of drivers in cars read as stock b-roll to the nearest-shot labels). */
/** The film's beats in time order — agent scenes or a hand film's <S> lines — with the media each names. */
export function beatsOf(job: string, lengthS: number): Array<{ a: number; b: number; media: string[] }> {
  const files: string[] = [];
  for (const sub of ["v", "img"]) { const d = path.join(job, "public", sub); if (existsSync(d)) for (const f of readdirSync(d)) files.push(`${sub}/${f}`); }
  const stems = files.map((f) => ({ f, re: new RegExp(`["'\`/]${path.basename(f).replace(/\.\w+$/, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["'\`.]`) }));
  const hits = (code: string) => stems.filter((x) => x.re.test(code)).map((x) => x.f);
  const spans: Array<{ a: number; b: number; media: string[] }> = [];
  const plan = readPlan(job);
  if (plan?.scenes?.length) plan.scenes.forEach((sc, i) => { const f = path.join(job, "src", "scenes", `${sc.id}.tsx`); if (!existsSync(f)) return; const w = sceneWindow(plan, i, lengthS); spans.push({ a: w.startS, b: w.startS + w.frames / FPS, media: hits(readFileSync(f, "utf8")) }); });
  else {
    const walk = (d: string) => { if (!existsSync(d)) return; for (const e of readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) { if (e.name !== "entries" && e.name !== "mocks") walk(p); } else if (/\.tsx$/.test(e.name) && !/\.(v\d+|bak|old)\.tsx$/.test(e.name)) for (const line of readFileSync(p, "utf8").split("\n")) { const m = /<S\b[^>]*\ba=\{([\d.]+)\}[^>]*\bb=\{([\d.]+)\}/.exec(line); if (m) spans.push({ a: Number(m[1]), b: Number(m[2]), media: hits(line) }); } } };
    walk(path.join(job, "src"));
  }
  return spans.sort((x, y) => x.a - y.a);
}
export function mediaAt(job: string, lengthS: number): (t: number) => string[] {
  const spans = beatsOf(job, lengthS);
  return (t) => spans.filter((x) => t >= x.a && t < x.b).flatMap((x) => x.media);
}

export const STUB = "// STUB — this scene has not been built yet";
const lead = (s: ScenePlan | undefined) => Math.max(0, Math.min(1.5, s?.lead ?? 0.5));
/** Where scene i sits in the film: it starts `lead` before its words and runs until the next scene's entrance ends. */
export function sceneWindow(plan: FilmPlan, i: number, lengthS: number): { startS: number; frames: number; fromFrame: number } {
  const s = plan.scenes[i]!, next = plan.scenes[i + 1];
  const startS = Math.max(0, s.from - (i === 0 ? 0 : lead(s)));
  const endS = Math.min(lengthS, next ? next.from : lengthS);
  const fromFrame = Math.round(startS * FPS);
  return { startS, fromFrame, frames: Math.max(1, Math.round(endS * FPS) - fromFrame) };
}

export function readPlan(job: string): FilmPlan | null {
  try { return JSON.parse(readFileSync(path.join(job, "plan.json"), "utf8")) as FilmPlan; } catch { return null; }
}

/**
 * The signature object is a real thing from the story, filmed or photographed — never a graphic the film draws
 * (agent Juicero, 2026-11-27: "the press gauge — a force dial" drawn in code returned in six scenes; the viewer QA
 * called it templated and those scenes scored lowest on the referee). Returns why it is refused, or null.
 */
export function drawnObject(so: string): string | null {
  const t = so.toLowerCase();
  const drawn = /\b(drawn|in code|animated|vector|graphic|icon|ui|hud|dashboard|readout|diagram|chart|infographic|progress bar|motion graphic)\b/.exec(t)?.[1];
  if (drawn) return `"${drawn}": the signature object is a real thing from this story that the camera saw (a product, a document, a place, a prop in real footage or a real photo), not something the film draws`;
  const component = /<([A-Z]\w*)\s*\/?>/.exec(so)?.[1];
  if (component) return `"<${component}>": a component the film draws — the signature object is a real thing from this story that the camera saw`;
  const instrument = /\b(dial|gauge|meter|timer|counter|clock|needle|scoreboard|ticker)\b/.exec(t)?.[1];
  if (instrument && !/\b(footage|filmed|photo|photograph|photographed|clip|archive|news)\b/.test(t)) return `"${instrument}": an instrument reads as a drawn device unless it is the real one on film — name the real thing and where its picture comes from (footage, photo), or choose another`;
  return null;
}

/**
 * A search for a person performing or reacting to the line, the channel's most common shot (a performed actor, lit
 * low-key, under a big caption). Search test, 2026-11-27: queries like "man counting money desk lamp" found 7 of 155
 * candidates at the channel's level (4 fitting their line); objects and places ("sports car night garage") 1 of 157;
 * the agents' mood searches ("dark moody single light bulb") found dark pictures that fit nothing.
 */
export const PERSON = /\b(man|men|woman|women|person|people|hands?|fingers|worker|workers|businessman|businessmen|businesswoman|investors?|executives?|crowd|faces?|customers?|engineers?|founder|boss|salesman|employees?|couple|family|child|kid|actors?|reporters?|audience|speaker|presenter|chef|banker|lawyer|judge|guy|girl|boy|he|she)\b/i;
const REAL_HINT = /\b(press|news|clip|screenshot|film scene|movie)\b/i;
/** A scene with no real material must plan at least one stock or films search for a person acting out the line. */
export function needsPerformedSearch(s: ScenePlan): boolean {
  const hows = (s.pictures ?? []).map((p) => p.how ?? "");
  if (hows.some((h) => REAL_HINT.test(h))) return false;
  const searches = hows.flatMap((h) => h.split(/\s+\/\s+|;\s*/)).map((h) => /^\s*(stock|films?)\s*:\s*(.+)$/i.exec(h)?.[2] ?? "").filter(Boolean);
  return !searches.some((q) => PERSON.test(q));
}

// ---- how each beat is built (hand Emma blind tests, 2026-11-29). Measured on the channel (data/technique-inventory,
// 160 stretches): a film clip or reenactment in 41 % of stretches, visuals built on the narration's own words (the
// gag) in 26 %; hand-overs (data/reference-index/shots.jsonl, labelled shots): hard cut 66 %, then other shaped
// hand-overs 11 %, whip 5 %, flash 5 %, dissolve 3 % — the channel's commonest hand-over never carries every beat.
const STILL_KINDS = new Set<SourceKind>(["photo", "document", "screenshot", "designed", "archive"]);
const DRAWN_CUTOUT = /\b(icon|vector|clip ?art|emoji|drawn|illustrat\w*|cartoon|svg shape|graphic)\b/i;
const PUSH_ONLY = /\b(push(es|ing)?[- ]?in|zoom(s|ing)?[- ]?in|ken burns|slow push|slow zoom|creep(s|ing)? in)\b/i;
/** a hand-over's family, for the variety check ("hard cut" and "cut on the word" are one kind) */
export const transitionKind = (k: string) => {
  const t = k.toLowerCase();
  return /\bcut\b/.test(t) ? "cut" : /whip|swipe|motion blur/.test(t) ? "whip" : /ink|splat|paint/.test(t) ? "ink" : /burn|fire|film burn/.test(t) ? "burn" : /flash/.test(t) ? "flash" : /dissolve|cross ?fade/.test(t) ? "dissolve" : /dip|fade/.test(t) ? "fade" : /wipe|shape|mask|reveal/.test(t) ? "wipe" : t.split(/\W+/).filter(Boolean)[0] ?? "";
};
/** The share of beats one hand-over may take (the channel's commonest, the hard cut, is 66 % of its labelled shots). */
export const TRANSITION_MAX_SHARE = 0.8;
/** The most of a film's hand-overs that may be whips: the channel's own top film (share of whip transitions, p90 over its films,
 *  `data/referee/magnates-media-crafts.json`; 0.37 when unbuilt). Hand Chinese cars whipped into 41 of 67 shots (52 % in its body, the
 *  channel's 8–22 %): a lurch into every other picture, though its pace was the channel's — it felt rushed (owner, 2026-12-05). */
export function whipMaxShare(): number {
  try { return (JSON.parse(readFileSync(path.join(process.env.OPUMIA_ROOT ?? process.cwd(), "data/referee/magnates-media-crafts.json"), "utf8")) as { band: Record<string, { p90: number }> }).band["share_whip"]?.p90 ?? 0.37; }
  catch { return 0.37; }
}
/** Beats built on the narration's own words as a gag of real cut-outs: at least this share (the channel: 26 % of stretches). */
export const GAG_MIN_SHARE = 0.25;
const GENERIC_LOOK = /^(?:\s*(?:a|an|the|dark|moody|cinematic|documentary|noir|neutral|classic|modern|bold|clean|minimal|warm|cold|cool|gritty|premium|elegant|corporate|news|house|our|film|look|style|palette|colou?rs?|tones?|grade|and|with|,|-))+\s*$/i;

/** What is wrong with how the plan's beats are built (part of validatePlan). */
export function beatErrors(plan: FilmPlan): string[] {
  const e: string[] = [];
  const sc = plan.scenes ?? [];
  const named = [plan.signatureObject, plan.title ?? "", ...sc.flatMap((s) => (s.entities ?? []).map((x) => x.name))].join(" ").toLowerCase().match(/[a-z0-9]{4,}/g) ?? [];
  for (const [k, what] of [["palette", plan.palette?.from], ["fonts", plan.fonts?.from]] as const) {
    if (!what?.trim()) e.push(`${k}.from: name the subject's own thing the film's ${k === "palette" ? "colours" : "type"} are taken from (its brand, product, packaging, documents — the channel's Chanel film is Chanel's pink monogram, its Hugo Boss film Boss gold), never a house look`);
    else if (GENERIC_LOOK.test(what)) e.push(`${k}.from "${what}": a mood, not the subject's own thing — name the brand, product, packaging or document it comes from`);
    else if (named.length && !named.some((w) => what.toLowerCase().includes(w))) e.push(`${k}.from "${what}": it names nothing of this story (its people, company, products or signature object) — take it from the subject's own things`);
  }
  let gags = 0;
  const kinds = new Map<string, number>();
  for (const [i, s] of sc.entries()) {
    const n = `scene ${s.id ?? i + 1}`;
    if (!s.source || !SOURCE_KINDS.includes(s.source.kind) || !s.source.what?.trim()) e.push(`${n}: "source" { kind: ${SOURCE_KINDS.join("|")}, what } — where its picture comes from: a film, TV, real advert or press clip first`);
    else if (s.source.kind === "stock" && !(s.pictures ?? []).some((p) => /\b(film scene|films?|press|clip|tv|advert|commercial)\s*:/i.test(p.how ?? ""))) e.push(`${n}: stock is planned but no film, TV, advert or press search was — the channel shows lines like this with film and TV clips first; add a "film scene: …" or "press: …" search to pictures[].how`);
    if (!/^\d{8}\b.*?\d+(?:\.\d+)?\s*s?\s*$/.test(s.ref ?? "")) e.push(`${n}: "ref": the channel shot this beat is built like, "<YYYYMMDD> <seconds>" (from film-tools ref similar / ref technique)`);
    const g = s.gag;
    if (!g) e.push(`${n}: "gag": the beat's visual gag made of real cut-outs ({ idea, cutouts: [...] }) or { none: "why — it plays clean, as the channel's ref shot does" }`);
    else if ("none" in g) { if (!g.none?.trim()) e.push(`${n}: gag.none: say why the beat plays clean`); }
    else if (!g.idea?.trim() || !g.cutouts?.length) e.push(`${n}: gag: an idea and the real cut-outs it is built from`);
    else {
      const drawn = g.cutouts.find((c) => DRAWN_CUTOUT.test(c));
      if (drawn) e.push(`${n}: gag cut-out "${drawn}": a gag is built from real things cut out of real pictures (film-tools cutout), never icons or drawings`);
      else gags++;
    }
    const L = s.layers ?? [];
    if (!L.length || L.some((l) => !l.what?.trim() || !l.move?.trim())) e.push(`${n}: "layers": what moves inside the beat, back to front, each with its own move`);
    else if (s.source && STILL_KINDS.has(s.source.kind)) {
      if (L.length < 2) e.push(`${n}: a ${s.source.kind} beat with one layer — the channel moves several layers inside a beat built on stills (a cut-out over its plate, words, a texture), not one push on a still`);
      else if (L.every((l) => PUSH_ONLY.test(l.move))) e.push(`${n}: every layer pushes in — the channel moves layers against each other (pulls out as often as it pushes in, drifts, slides, drops in)`);
    }
    if (!s.transition?.kind?.trim()) e.push(`${n}: "transition": how it takes over from the beat before (cut, whip, shaped wipe, ink splatter, burn, flash…), from the channel's ref`);
    else { const k = transitionKind(s.transition.kind); kinds.set(k, (kinds.get(k) ?? 0) + 1); }
  }
  if (sc.length >= 5) {
    const top = [...kinds].sort((a, b) => b[1] - a[1])[0];
    if (top && top[1] / sc.length > TRANSITION_MAX_SHARE) e.push(`transitions: "${top[0]}" hands over ${top[1]} of ${sc.length} beats — the channel's commonest hand-over (the hard cut) is 66 % of its shots; join beats the way its ref shots are joined (mostly cuts on the word, then shaped wipes, ink, burns, flashes, the odd whip)`);
    const whips = kinds.get("whip") ?? 0, wmax = whipMaxShare();
    if (whips / sc.length > wmax) e.push(`transitions: ${whips} of ${sc.length} beats whip in (${Math.round((whips / sc.length) * 100)} %) — the channel's busiest film whips into ${Math.round(wmax * 100)} % of its shots, its typical film 17 %; a whip is a lurch, kept for a turn or a jump in place or time — cut on the word instead, and let the shot's own movement carry into the next`);
    if (gags / sc.length < GAG_MIN_SHARE) e.push(`gags: ${gags} of ${sc.length} beats carry a visual gag of real cut-outs — the channel builds a picture on the line's own words in about a quarter of its stretches or more (a coffin with a halo for "1996", a hand drawing the mascot); plan at least ${Math.ceil(sc.length * GAG_MIN_SHARE)}`);
  }
  return e;
}

/** One labelled shot of the channel (data/reference-index/shots.jsonl). */
export interface RefShot { film: string; t0: number; t1: number; picture: string }
/** The channel's labelled shots by film date, held-back films left out (they are never shown to an agent). */
export function loadRefShots(root: string, channel = "magnates-media"): Map<string, RefShot[]> | null {
  const f = path.join(root, "data", "reference-index", "shots.jsonl");
  if (!existsSync(f)) return null;
  let held = new Set<string>();
  try { held = new Set(((JSON.parse(readFileSync(path.join(root, "data", "referee", `${channel}.json`), "utf8")) as { holdout?: string[] }).holdout ?? []).map((x) => x.replace(/^[A-Z]+-/, ""))); } catch { /* none */ }
  const out = new Map<string, RefShot[]>();
  for (const l of readFileSync(f, "utf8").split("\n")) {
    if (!l.includes(`"channel":"${channel}"`)) continue;
    try {
      const s = JSON.parse(l) as RefShot;
      const d = s.film.replace(/^[A-Z]+-/, "");
      if (!held.has(d)) (out.get(d) ?? out.set(d, []).get(d)!).push({ film: d, t0: s.t0, t1: s.t1, picture: s.picture });
    } catch { /* skip */ }
  }
  return out;
}
/** Every beat's `ref` must be a real shot of a channel film the agents may see, and a stock beat's ref must be a shot
 *  the channel itself filled with stock (stock only where the channel uses stock). */
export function refErrors(plan: FilmPlan, shots: Map<string, RefShot[]> | null): string[] {
  if (!shots) return [];
  const e: string[] = [];
  for (const s of plan.scenes ?? []) {
    const m = /^(\d{8})\b.*?(\d+(?:\.\d+)?)\s*s?\s*$/.exec(s.ref ?? "");
    if (!m) continue;
    const film = shots.get(m[1]!), t = Number(m[2]);
    if (!film) { e.push(`scene ${s.id}: ref "${s.ref}" — no channel film of ${m[1]} the agents may see (film-tools ref list)`); continue; }
    const near = film.filter((x) => t >= x.t0 - 4 && t <= x.t1 + 4);
    if (!near.length) { e.push(`scene ${s.id}: ref "${s.ref}" — no shot of that film near ${t} s`); continue; }
    if (s.source?.kind === "stock" && !near.some((x) => /^stock/.test(x.picture))) e.push(`scene ${s.id}: stock, but the channel's shot at ${s.ref} is ${[...new Set(near.map((x) => x.picture))].join("/")} — stock only where the channel itself used stock for that kind of line; find the film, TV, advert or press clip it would use`);
  }
  return e;
}

/** What is wrong with a plan (empty = usable). lengthS is the film (narration + title); narrationS the voice alone. */
export function validatePlan(plan: FilmPlan | null, lengthS: number, narrationS: number, job?: string): string[] {
  if (!plan) return ["plan.json is missing or not valid JSON"];
  const e: string[] = [];
  if (!plan.world?.trim()) e.push("world: describe the film's world (grade, type, texture, devices)");
  for (const sc of plan.scenes ?? []) if (sc.expo !== undefined && !(sc.expo >= 0.4 && sc.expo <= 1.2)) e.push(`${sc.id}: expo ${sc.expo} — exposure of its pictures, 0.4–1.2 (1 = as shot)`);
  if (!plan.signatureObject?.trim()) e.push("signatureObject: one real thing this story owns, returning 2–3 times");
  else { const d = drawnObject(plan.signatureObject); if (d) e.push(`signatureObject: ${d}`); }
  const sc = plan.scenes ?? [];
  const lo = Math.ceil(lengthS / 9), hi = Math.ceil(lengthS / 2.5);
  if (sc.length < lo || sc.length > hi) e.push(`scenes: ${sc.length} — a ${Math.round(lengthS)} s film has ${lo}–${hi} (a scene per idea, 2.5–9 s)`);
  const ids = new Set<string>();
  sc.forEach((s, i) => {
    const n = `scene ${s.id ?? i + 1}`;
    if (!/^s\d{2}$/.test(s.id ?? "")) e.push(`${n}: id must be s01, s02, …`);
    if (ids.has(s.id)) e.push(`${n}: id used twice`);
    ids.add(s.id);
    if (!(s.to > s.from)) e.push(`${n}: to must be after from`);
    if (s.to - s.from > 12) e.push(`${n}: ${(s.to - s.from).toFixed(1)} s — split it (≤ 12 s)`);
    if (s.to - s.from < 1.2) e.push(`${n}: ${(s.to - s.from).toFixed(1)} s — too short to read (≥ 1.2 s)`);
    for (const k of ["idea", "seen"] as const) if (!s[k]?.trim()) e.push(`${n}: "${k}" is empty`);
    if (typeof s.words !== "string") e.push(`${n}: "words" (the narration over it, "" for the title)`);
    const prev = sc[i - 1];
    if (i === 0 && Math.abs(s.from) > 0.05) e.push(`${n}: the first scene starts at 0`);
    if (prev && Math.abs(prev.to - s.from) > 0.05) e.push(`${n}: starts at ${s.from} but ${prev.id} ends at ${prev.to} — scenes must touch`);
    if (needsPerformedSearch(s)) e.push(`${n}: no real material and no search for a person acting out the line — add to pictures[].how a "stock: …" search for a person performing or reacting to it ("man counting money desk lamp", "man staring at machine dark room"): the channel's most common shot; objects, places and moods rarely read like it`);
  });
  e.push(...beatErrors(plan));
  const last = sc.at(-1);
  if (last && (last.to < narrationS - 0.05 || last.to > lengthS + 0.1)) e.push(`the last scene must end at ${lengthS.toFixed(2)} s (the film's length), not ${last.to}`);
  // a long film's chapters (the script's segments carry them): each chapter opens on a scene marked "chapter" (the
  // channel's chapter card, measured ≈ every 3 min), starting within 1 s of the chapter's first word
  if (job) {
    const ts = (() => { try { return JSON.parse(readFileSync(path.join(job, "timed-script.json"), "utf8")) as { segments?: Array<{ startS: number; chapter?: string }> }; } catch { return {}; } })();
    let prevCh: string | undefined;
    for (const sg of ts.segments ?? []) {
      if (sg.chapter && sg.chapter !== prevCh && prevCh !== undefined && !sc.some((s) => s.mark === "chapter" && Math.abs(s.from - sg.startS) <= 1)) e.push(`chapter "${sg.chapter}" starts at ${sg.startS.toFixed(1)} s: open it on a scene marked "chapter" (from within 1 s of it) — the channel's chapter card`);
      if (sg.chapter) prevCh = sg.chapter;
    }
  }
  if (job && !existsSync(path.join(job, "src", "world.tsx"))) e.push("src/world.tsx is missing: the film's world as code (colours, type, the grade, the signature object) that every scene imports");
  return e;
}

const write = (f: string, s: string) => { mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, s); };
/** Write the stubs, the per-scene entries, the world check entry and the generated Film.tsx. Never touches a built scene. */
export function scaffold(job: string, plan: FilmPlan, lengthS: number): void {
  const src = path.join(job, "src"), fr = frameOf(job);
  for (const [i, s] of plan.scenes.entries()) {
    const f = path.join(src, "scenes", `${s.id}.tsx`);
    if (!existsSync(f)) write(f, `${STUB}\nimport React from "react";\nimport { AbsoluteFill } from "remotion";\nexport type SceneProps = { start: number; lead: number; length: number };\nconst Scene: React.FC<SceneProps> = () => <AbsoluteFill style={{ background: "#050505" }} />;\nexport default Scene;\n`);
    const w = sceneWindow(plan, i, lengthS);
    const props = `{ start: ${s.from}, lead: ${(s.from - w.startS).toFixed(3)}, length: ${(s.to - s.from).toFixed(3)} }`;
    write(path.join(src, "entries", `${s.id}.tsx`), `// generated: scene ${s.id} alone (film time ${w.startS.toFixed(2)}–${(w.startS + w.frames / FPS).toFixed(2)} s)\nimport React from "react";\nimport { Composition, registerRoot } from "remotion";\nimport Scene from "../scenes/${s.id}";\nconst Root: React.FC = () => <Composition id="Film" component={() => <Scene {...${props}} />} width={${fr.w}} height={${fr.h}} fps={${FPS}} durationInFrames={${w.frames}} />;\nregisterRoot(Root);\n`);
  }
  write(path.join(src, "entries", "_world.tsx"), `// generated: checks that src/world.tsx compiles\nimport React from "react";\nimport { AbsoluteFill, Composition, registerRoot } from "remotion";\nimport * as World from "../world";\nconst Root: React.FC = () => <Composition id="Film" component={() => <AbsoluteFill style={{ background: "#000" }} data-world={Object.keys(World).length} />} width={${fr.w}} height={${fr.h}} fps={${FPS}} durationInFrames={1} />;\nregisterRoot(Root);\n`);
  const imports = plan.scenes.map((s) => `import ${s.id.toUpperCase()} from "./scenes/${s.id}";`).join("\n");
  const seqs = plan.scenes.map((s, i) => {
    const w = sceneWindow(plan, i, lengthS);
    return `    <Sequence from={${w.fromFrame}} durationInFrames={${w.frames}} name="${s.id}"><${s.id.toUpperCase()} start={${s.from}} lead={${(s.from - w.startS).toFixed(3)}} length={${(s.to - s.from).toFixed(3)}} /></Sequence>`;
  }).join("\n");
  write(path.join(src, "Film.tsx"), `// generated from plan.json by the film agent's orchestrator — edit the scenes, not this file\nimport React from "react";\nimport { AbsoluteFill, Sequence } from "remotion";\n${imports}\nexport const FilmRoot: React.FC = () => (\n  <AbsoluteFill style={{ background: "#000" }}>\n${seqs}\n  </AbsoluteFill>\n);\n`);
}

/** The planner's mock beats (src/mocks/<id>.tsx, the same props as a scene) mounted where their scenes sit in the film,
 *  black elsewhere: src/entries/_mocks.tsx, rendered as stills in one bundle for the blind check. Returns the mocked ids. */
export function scaffoldMocks(job: string, plan: FilmPlan, lengthS: number): string[] {
  const src = path.join(job, "src"), fr = frameOf(job);
  const ids = plan.scenes.map((s, i) => ({ s, i })).filter(({ s }) => existsSync(path.join(src, "mocks", `${s.id}.tsx`)));
  const imports = ids.map(({ s }) => `import M_${s.id.toUpperCase()} from "../mocks/${s.id}";`).join("\n");
  const seqs = ids.map(({ s, i }) => { const w = sceneWindow(plan, i, lengthS); return `    <Sequence from={${w.fromFrame}} durationInFrames={${w.frames}} name="mock ${s.id}"><M_${s.id.toUpperCase()} start={${s.from}} lead={${(s.from - w.startS).toFixed(3)}} length={${(s.to - s.from).toFixed(3)}} /></Sequence>`; }).join("\n");
  write(path.join(src, "entries", "_mocks.tsx"), `// generated: the planner's mock beats where their scenes sit, black elsewhere (the blind check renders stills of it)\nimport React from "react";\nimport { AbsoluteFill, Composition, Sequence, registerRoot } from "remotion";\n${imports}\nconst Mocks: React.FC = () => (\n  <AbsoluteFill style={{ background: "#000" }}>\n${seqs}\n  </AbsoluteFill>\n);\nconst Root: React.FC = () => <Composition id="Film" component={Mocks} width={${fr.w}} height={${fr.h}} fps={${FPS}} durationInFrames={${Math.max(1, Math.round(lengthS * FPS))}} />;\nregisterRoot(Root);\n`);
  return ids.map(({ s }) => s.id);
}

/** The brief a builder gets: its scene, its neighbours, where it sits. */
export function sceneBrief(plan: FilmPlan, i: number, lengthS: number): string {
  const s = plan.scenes[i]!, w = sceneWindow(plan, i, lengthS);
  const show = (x: ScenePlan | undefined, label: string) => x ? `${label} ${x.id} (${x.from}–${x.to} s): ${x.idea} — seen: ${x.seen}${x.enter ? ` — enters: ${x.enter}` : ""}` : `${label}: none`;
  return [
    `Your scene: ${s.id}, words ${s.from}–${s.to} s of the film. Your component is mounted from ${w.startS.toFixed(2)} s (that is its frame 0) for ${(w.frames / FPS).toFixed(2)} s: it receives props { start, lead, length } — its first word lands at frame round(lead × 24); after length + lead seconds the next scene enters over you while you keep playing.`,
    `Words: "${s.words}"`, `Idea: ${s.idea}`, `Seen: ${s.seen}`,
    s.camera ? `Camera: ${s.camera}` : "", s.onScreen ? `On screen: ${s.onScreen}` : "", s.enter ? `Enters: ${s.enter}` : "", s.sound ? `Sound (the finisher mixes it): ${s.sound}` : "",
    s.source ? `Source: ${s.source.kind} — ${s.source.what}` : "", s.ref ? `Built like the channel's shot at ${s.ref} (film-tools ref watch "${s.ref.slice(0, 8)}" … to see it move)` : "",
    s.gag ? ("none" in s.gag ? `Gag: none — ${s.gag.none}` : `Gag: ${s.gag.idea} — real cut-outs: ${s.gag.cutouts.join(", ")} (film-tools cutout)`) : "",
    s.layers?.length ? `Layers (back to front):\n${s.layers.map((l) => `  - ${l.what}: ${l.move}`).join("\n")}` : "",
    s.transition ? `Takes over from the beat before with: ${s.transition.kind}${s.transition.ref ? ` (as the channel at ${s.transition.ref})` : ""}` : "",
    (plan.mocks ?? []).includes(s.id) ? `The planner mocked this beat in src/mocks/${s.id}.tsx and the blind judges could not tell it from the channel: build from it (bring its media in under your own names).` : "",
    s.pictures?.length ? `Pictures it needs:\n${s.pictures.map((p) => `  - ${p.need}${p.how ? ` (${p.how})` : ""}`).join("\n")}` : "",
    show(plan.scenes[i - 1], "Before you:"), show(plan.scenes[i + 1], "After you:"),
  ].filter(Boolean).join("\n");
}
