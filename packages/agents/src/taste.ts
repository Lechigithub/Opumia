/**
 * Trained taste: small classifiers learned from the reference on SigLIP 2 embeddings (reference-index.ts). No model
 * call at scoring time — a dot product — and the same answer every time.
 *
 * Two heads per kind (thumbnail, shot):
 *   pro      the reference's real work (all five channels) vs our renders and known-bad versions of real pictures
 *            (soft/upscaled, blurred, flat, one-colour tint, pasted on an empty stage, heavy JPEG). "Would this pass as
 *            professionally made?"
 *   channel  the target channel's real work vs the other channels' real work. "Is it this channel's look?"
 * score = 10 × √(pro × channel). Measured on held-out groups (whole films / whole jobs never seen in training):
 * AUC per head and where our own work sits — written with the weights to data/taste/<channel>-<kind>.json.
 *
 * Limits (honest): a head can learn subject matter instead of craft (our films are about few topics; the channel has
 * 37 thumbnails). For thumbs, who is pictured is projected out of both heads and what it is about out of the channel
 * head (ERASE); the degraded negatives and the grouped hold-out limit the rest. It measures distance to the reference,
 * not "better than" it, and a picture made from a channel thumbnail scores like that thumbnail (memorised).
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ChannelId } from "@opumia/contracts";
import { DIM, embedPictures, loadReferenceIndex, nearest, row, type EmbedItem } from "./reference-index.js";

export type TasteKind = "thumb" | "shot";
export const DEGRADES = ["soft", "blur", "flat", "mono_tint", "pasted", "jpeg"] as const;

interface Head { w: number[]; b: number; auc: number; n: { pos: number; neg: number } }
export interface TasteModel {
  schemaVersion: 1;
  channel: ChannelId;
  kind: TasteKind;
  pro: Head;
  channelHead: Head;
  /** Held-out: our own work's scores and the real channel's scores (median, p10, p90 of the 0–10 score). */
  calibration: { ours: { median: number; p90: number; n: number }; real: { median: number; p10: number; n: number }; degraded: { median: number; n: number } };
  /** Subject axes / content groups projected out before fitting both heads; their weights carry no component along them. */
  erased?: string[];
  /** The channel head's full list (erased + more) when it differs. */
  erasedChannel?: string[];
  /** The target channel's real work, each scored by a model that never saw its group (grouped folds). */
  heldOutReal?: Array<{ id: string; score: number }>;
  trainedAt: string;
}

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));

/** L2-regularised logistic regression, class-balanced, full-batch gradient descent with momentum. */
function fit(X: Float32Array[], y: number[], o: { lambda?: number; iters?: number } = {}): { w: Float64Array; b: number } {
  const lambda = o.lambda ?? 1e-3;
  const iters = o.iters ?? 400;
  const n = X.length;
  const pos = y.filter((v) => v === 1).length;
  const wPos = n / (2 * Math.max(1, pos));
  const wNeg = n / (2 * Math.max(1, n - pos));
  const w = new Float64Array(DIM);
  const vW = new Float64Array(DIM);
  let b = 0, vB = 0;
  const lr = 2.0;
  for (let it = 0; it < iters; it++) {
    const g = new Float64Array(DIM);
    let gb = 0;
    for (let i = 0; i < n; i++) {
      const x = X[i]!;
      let z = b;
      for (let d = 0; d < DIM; d++) z += w[d]! * x[d]!;
      const e = (sigmoid(z) - y[i]!) * (y[i] ? wPos : wNeg);
      for (let d = 0; d < DIM; d++) g[d]! += e * x[d]!;
      gb += e;
    }
    for (let d = 0; d < DIM; d++) {
      vW[d] = 0.9 * vW[d]! - lr * (g[d]! / n + lambda * w[d]!);
      w[d]! += vW[d]!;
    }
    vB = 0.9 * vB - lr * (gb / n);
    b += vB;
  }
  return { w, b };
}

const predict = (m: { w: ArrayLike<number>; b: number }, x: Float32Array) => {
  let z = m.b;
  for (let d = 0; d < DIM; d++) z += m.w[d]! * x[d]!;
  return sigmoid(z);
};

function auc(scores: number[], y: number[]): number {
  const p = scores.map((s, i) => ({ s, y: y[i]! })).sort((a, b) => a.s - b.s);
  let rank = 0, sumPos = 0, nPos = 0;
  for (const it of p) {
    rank++;
    if (it.y) { sumPos += rank; nPos++; }
  }
  const nNeg = p.length - nPos;
  return nPos && nNeg ? (sumPos - (nPos * (nPos + 1)) / 2) / (nPos * nNeg) : 0.5;
}

interface Sample { x: Float32Array; y: number; group: string; tag: "real" | "ours" | "degraded" | "other" }

/** Grouped k-fold: held-out predictions for every sample (no group is ever in its own training fold). */
function heldOut(samples: Sample[], k = 5, lambda?: number): number[] {
  const groups = [...new Set(samples.map((s) => s.group))].sort();
  const fold = new Map(groups.map((g, i) => [g, i % k]));
  const out = new Array<number>(samples.length).fill(0.5);
  for (let f = 0; f < k; f++) {
    const tr = samples.filter((s) => fold.get(s.group) !== f);
    if (!tr.some((s) => s.y) || !tr.some((s) => !s.y)) continue;
    const m = fit(tr.map((s) => s.x), tr.map((s) => s.y), lambda === undefined ? {} : { lambda });
    samples.forEach((s, i) => {
      if (fold.get(s.group) === f) out[i] = predict(m, s.x);
    });
  }
  return out;
}

const pct = (xs: number[], p: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? Math.round(s[Math.min(s.length - 1, Math.round((s.length - 1) * p))]! * 10) / 10 : 0;
};

function seeded(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

/** Our own work found in out/: thumbnail renders, or scene preview stills and frames of rendered films. */
function mp4Seconds(f: string): number { const r = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], { encoding: "utf8" }); return Number(r.stdout) || 60; }
export function ourWork(root: string, kind: TasteKind, excludeJobs: string[] = []): Array<{ file: string; t?: number; group: string }> {
  const outDir = path.join(root, "out");
  if (!existsSync(outDir)) return [];
  const res: Array<{ file: string; t?: number; group: string }> = [];
  for (const job of readdirSync(outDir)) {
    if (excludeJobs.includes(job)) continue;
    const jd = path.join(outDir, job);
    if (!statSync(jd).isDirectory()) continue;
    if (kind === "thumb") {
      for (const f of readdirSync(jd)) if (/^thumbnail(\.r\d+)?\.jpg$/.test(f)) res.push({ file: path.join(jd, f), group: `ours:${job}` });
      const td = path.join(jd, "thumbs");
      if (existsSync(td)) for (const f of readdirSync(td)) if (/^r\d+\.jpg$/.test(f)) res.push({ file: path.join(td, f), group: `ours:${job}` });
    } else {
      for (const sub of ["previews", "previews_agent", "previews_final"]) {
        const d = path.join(jd, sub);
        if (existsSync(d)) for (const f of readdirSync(d).sort()) if (/\.(jpg|png)$/.test(f) && !/sheet/.test(f)) res.push({ file: path.join(d, f), group: `ours:${job}` });
      }
      // a film blind judges picked out is a negative across its whole length, not only its first minute (hand Uber,
      // 2026-11-30: the referee rewarded the stock middle the judges named as the tell)
      const failedBlind = (() => { const b = path.join(jd, "blind", "film"); if (!existsSync(b)) return false; return readdirSync(b).some((r) => { try { const v = JSON.parse(readFileSync(path.join(b, r, "verdict.json"), "utf8")); return v.mode === "film" && v.verdict && v.verdict.pass === false; } catch { return false; } }); })();
      const whole = failedBlind ? ["film_16x9.mp4", "film_9x16.mp4"].find((f) => existsSync(path.join(jd, f))) : undefined;
      if (whole) { const d = mp4Seconds(path.join(jd, whole)); for (let t = 3; t < d - 2; t += 6) res.push({ file: path.join(jd, whole), t, group: `ours:${job}` }); }
      else for (const f of readdirSync(jd)) if (/\.mp4$/.test(f)) for (let t = 3; t < 60; t += 4) res.push({ file: path.join(jd, f), t, group: `ours:${job}` });
    }
  }
  return res;
}

/**
 * Subject axes: who is pictured, which is never craft. With only 154 real thumbnails (MagnatesMedia's 37 mostly men;
 * women's faces mostly on Moon and Logically Answered; our own past thumbnails ~40 near-copies of one woman), a linear
 * head on 1152 dimensions learned "a woman's face = not this channel / ours": the AI Emma build laid out 1:1 like the
 * channel's Nestlé thumbnail scored 3.4, a lone woman on a plain background ~1.6 against a man's ~2.9 (2026-11-29).
 * Each axis is a direction in picture space: SigLIP's text tower labels the reference's 68k shots that show a person,
 * and the axis is the mean of the most "A" minus the most "B" (pictures, not text, so it sits where the pictures are).
 * Projected out of every embedding before a thumb head is fitted, so the head cannot use it.
 */
export const SUBJECT_AXES: Record<string, [string[], string[]]> = {
  gender: [["a photo of a woman", "a portrait of a woman", "a close-up of a woman's face"], ["a photo of a man", "a portrait of a man", "a close-up of a man's face"]],
  skin: [["a portrait of a Black person", "a photo of a person with dark skin"], ["a portrait of a white person", "a photo of a person with light skin"]],
  age: [["a portrait of a young person", "a photo of a young adult"], ["a portrait of an old person", "a photo of an elderly person"]],
};
const PERSON = ["a photo of a person", "a portrait of a person's face"];

/** Text embeddings of prompt groups (tools/taste/concepts.py, local model), cached in data/.cache/taste/. */
export async function conceptVectors(data: string, concepts: Record<string, string[]>): Promise<Record<string, Float32Array>> {
  const { createHash } = await import("node:crypto");
  const { spawnSync } = await import("node:child_process");
  const { embedPython } = await import("@opumia/ingest");
  const key = createHash("sha1").update(JSON.stringify(concepts)).digest("hex").slice(0, 16);
  const file = path.join(data, ".cache", "taste", `concepts-${key}.json`);
  let raw = await readFile(file, "utf8").then((t) => JSON.parse(t) as Record<string, number[]>, () => null);
  if (!raw) {
    const script = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../../../tools/taste/concepts.py");
    const r = spawnSync(embedPython(), ["-I", script], { input: JSON.stringify({ concepts }), encoding: "utf8", maxBuffer: 64 << 20 });
    if (r.status !== 0) throw new Error(`concepts.py failed: ${(r.stderr ?? "").slice(-400)}`);
    raw = JSON.parse(r.stdout) as Record<string, number[]>;
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(`${file}.tmp`, JSON.stringify(raw));
    await rename(`${file}.tmp`, file);
  }
  return Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, Float32Array.from(v)]));
}

/** The subject axes in picture space, orthonormal (Gram–Schmidt in SUBJECT_AXES order). */
export async function subjectAxes(data: string): Promise<Array<{ name: string; u: Float32Array }>> {
  const ix = await loadReferenceIndex(data);
  if (!ix) throw new Error("no reference index");
  const concepts: Record<string, string[]> = { person: PERSON };
  for (const [n, [a, b]] of Object.entries(SUBJECT_AXES)) { concepts[`${n}:a`] = a; concepts[`${n}:b`] = b; }
  const t = await conceptVectors(data, concepts);
  const dotv = (x: ArrayLike<number>, y: ArrayLike<number>) => { let s = 0; for (let d = 0; d < DIM; d++) s += x[d]! * y[d]!; return s; };
  const rows: number[] = [];
  for (let i = 0; i < ix.shotOk.length; i++) if (ix.shotOk[i]) rows.push(i);
  const pv = rows.map((i) => dotv(row(ix.shotVec, i), t.person!));
  const pCut = [...pv].sort((a, b) => b - a)[Math.floor(pv.length * 0.3)]!;
  const people = rows.filter((_, k) => pv[k]! >= pCut);
  const out: Array<{ name: string; u: Float32Array }> = [];
  for (const n of Object.keys(SUBJECT_AXES)) {
    const diff = people.map((i) => ({ i, d: dotv(row(ix.shotVec, i), t[`${n}:a`]!) - dotv(row(ix.shotVec, i), t[`${n}:b`]!) })).sort((a, b) => a.d - b.d);
    const q = Math.floor(diff.length * 0.15);
    const u = new Float64Array(DIM);
    for (const { i } of diff.slice(-q)) { const r = row(ix.shotVec, i); for (let d = 0; d < DIM; d++) u[d]! += r[d]! / q; }
    for (const { i } of diff.slice(0, q)) { const r = row(ix.shotVec, i); for (let d = 0; d < DIM; d++) u[d]! -= r[d]! / q; }
    for (const p of out) { const c = dotv(u, p.u); for (let d = 0; d < DIM; d++) u[d]! -= c * p.u[d]!; }
    const norm = Math.sqrt(dotv(u, u));
    out.push({ name: n, u: Float32Array.from(u, (v) => v / norm) });
  }
  return out;
}

/**
 * Content: who is pictured and what the story is about — never how the thumbnail is made. Three subject axes were not
 * enough (2026-11-29): every Emma thumbnail, AI or real, scored 2.5–5.4 whatever its idea or finish, and pasting other
 * faces over hers barely moved it (owner's chosen thumbnail 3.0–4.3 with nine different faces) — the channel head read
 * her topic (AI, phones, servers, a toy shelf) as "Moon / Logically Answered", because MagnatesMedia's 37 thumbnails
 * never covered it. Any topic is open to us, so the channel head must judge the channel's craft on any topic.
 * `who`: each prompt against the mean of shots showing a person; `what`: each prompt against the mean of all shots.
 * Expressions, logos, products-as-hero, arrows, text, glow, grade and layout are craft and are deliberately absent.
 */
export const CONTENT_CONCEPTS: { who: Record<string, string[]>; what: Record<string, string[]> } = {
  who: {
    woman: ["a photo of a woman"], man: ["a photo of a man"], girl: ["a photo of a girl"], boy: ["a photo of a boy"],
    baby: ["a photo of a baby"], teen: ["a photo of a teenager"], young: ["a photo of a young adult"],
    middle: ["a photo of a middle-aged person"], old: ["a photo of an elderly person"],
    black: ["a photo of a Black person"], white: ["a photo of a white person"], eastAsian: ["a photo of an East Asian person"],
    southAsian: ["a photo of a South Asian person"], latino: ["a photo of a Latino person"], arab: ["a photo of a Middle Eastern person"],
    darkSkin: ["a person with dark skin"], lightSkin: ["a person with light skin"],
    braids: ["a person with braided hair"], curly: ["a person with curly hair"], straight: ["a person with long straight hair"],
    bald: ["a bald person"], blonde: ["a person with blonde hair"], grey: ["a person with grey hair"], redHair: ["a person with red hair"],
    beard: ["a man with a beard"], moustache: ["a man with a moustache"], glasses: ["a person wearing glasses"],
    earrings: ["a woman wearing earrings"], headscarf: ["a woman wearing a headscarf"], makeup: ["a woman wearing makeup"],
    suit: ["a person wearing a suit"], casual: ["a person wearing a t-shirt"], uniform: ["a person in a uniform"], hat: ["a person wearing a hat"],
  },
  what: {
    ai: ["artificial intelligence"], robot: ["a robot"], phone: ["a smartphone"], videoCall: ["a video call on a phone screen"],
    laptop: ["a laptop computer"], screen: ["a computer screen"], servers: ["a server room in a data centre"], circuit: ["a circuit board"],
    socialMedia: ["a social media app"], code: ["computer code on a screen"], vr: ["a virtual reality headset"], startup: ["a tech startup office"],
    money: ["a pile of banknotes"], coins: ["gold coins"], chart: ["a stock market chart"], bank: ["a bank"], crypto: ["cryptocurrency"],
    burger: ["a hamburger"], pizza: ["a pizza"], chicken: ["fried chicken"], chocolate: ["chocolate"], coffee: ["a cup of coffee"],
    soda: ["a can of soda"], formula: ["a tin of baby formula"], medicine: ["a bottle of medicine"], pills: ["pills"],
    handbag: ["a luxury handbag"], fashion: ["a fashion show"], perfume: ["a bottle of perfume"], sneakers: ["sneakers"],
    toy: ["a toy in its packaging"], bricks: ["toy building bricks"], doll: ["a doll"], shelf: ["a supermarket shelf"], store: ["a shop interior"],
    car: ["a car"], motorbike: ["a motorcycle"], plane: ["an airplane"], ship: ["a ship"], train: ["a train"], rocket: ["a rocket launch"],
    city: ["a city skyline at night"], factory: ["a factory"], office: ["an office"], mansion: ["a mansion"], landmark: ["a famous landmark"],
    soldiers: ["soldiers"], tank: ["a tank"], war: ["a war zone"], politician: ["a politician giving a speech"], flag: ["a national flag"],
    court: ["a courtroom"], prison: ["a prison"], police: ["police officers"], hospital: ["a hospital"], drugs: ["illegal drugs"],
    cigarettes: ["cigarettes"], alcohol: ["a bottle of alcohol"], nature: ["a forest"], ocean: ["the ocean"], desert: ["a desert"],
    sport: ["a sports game"], game: ["a video game"], concert: ["a music concert"], cinema: ["a movie theatre"], animal: ["an animal"],
    oil: ["an oil rig"], farm: ["a farm"], school: ["a classroom"], church: ["a church"], home: ["a living room at home"],
  },
};

/** A generic vocabulary of things and places (COCO objects, Places-like scenes) added to the `what` group: "what is
 *  pictured" without our choosing which topics matter. No effects, light, text or marks (those are craft). */
export const OBJECT_WORDS = [
  "bicycle", "bus", "truck", "boat", "traffic light", "fire hydrant", "stop sign", "bench", "bird", "cat", "dog",
  "horse", "sheep", "cow", "elephant", "bear", "zebra", "giraffe", "backpack", "umbrella", "tie", "suitcase",
  "frisbee", "skis", "snowboard", "kite", "baseball bat", "skateboard", "surfboard", "tennis racket", "wine glass",
  "cup", "fork", "knife", "spoon", "bowl", "banana", "apple", "sandwich", "orange", "broccoli", "carrot", "hot dog",
  "donut", "cake", "chair", "couch", "potted plant", "bed", "dining table", "toilet", "television", "computer mouse",
  "remote control", "keyboard", "microwave", "oven", "toaster", "sink", "refrigerator", "book", "clock", "vase",
  "scissors", "teddy bear", "hair drier", "toothbrush",
];
export const PLACE_WORDS = [
  "airport runway", "bakery", "bathroom", "bedroom", "bridge", "beach", "campus", "canyon", "casino", "castle",
  "cliff", "construction site", "corridor", "cottage", "crosswalk", "dam", "dock", "field", "fountain", "garage",
  "gas station", "glacier", "golf course", "greenhouse", "gym", "harbour", "highway", "hotel lobby", "ice rink", "island",
  "jungle", "kitchen", "laboratory", "lake", "library", "lighthouse", "market", "mine", "mountain", "museum",
  "nightclub", "park", "parking lot", "pier", "playground", "port", "power plant", "railway station", "restaurant",
  "river", "road", "ruins", "shopping mall", "skyscraper", "slum", "stadium", "street", "subway", "swimming pool",
  "temple", "tower", "valley", "vineyard", "volcano", "warehouse", "waterfall", "wheat field",
];

export type ContentGroup = "who" | "what";
/** The content axes in picture space (CONTENT_CONCEPTS, and OBJECT_WORDS / PLACE_WORDS in `what`), orthonormal. Each
 *  is the mean of the reference shots most like its prompt minus the mean of its base (people for `who`, all shots for
 *  `what`); a direction mostly spanned by earlier ones is skipped (residual under `keep` of its length), so
 *  near-synonyms add no random dimensions. */
export async function contentAxes(data: string, groups: ContentGroup[] = ["who", "what"], keep = 0.35): Promise<Array<{ name: string; u: Float32Array }>> {
  const ix = await loadReferenceIndex(data);
  if (!ix) throw new Error("no reference index");
  const concepts: Record<string, string[]> = { person: PERSON };
  for (const g of groups) {
    for (const [n, p] of Object.entries(CONTENT_CONCEPTS[g])) concepts[`${g}:${n}`] = p;
    if (g === "what") for (const w of [...OBJECT_WORDS, ...PLACE_WORDS]) concepts[`what:${w}`] ??= [`a photo of a ${w}`];
  }
  const t = await conceptVectors(data, concepts);
  const rows: number[] = [];
  for (let i = 0; i < ix.shotOk.length; i++) if (ix.shotOk[i]) rows.push(i);
  // one pass: every shot's similarity to every concept
  const names = Object.keys(concepts);
  const sims = names.map(() => new Float32Array(rows.length));
  rows.forEach((i, k) => {
    const r = row(ix.shotVec, i);
    names.forEach((n, c) => { const tv = t[n]!; let s = 0; for (let d = 0; d < DIM; d++) s += r[d]! * tv[d]!; sims[c]![k] = s; });
  });
  const meanOf = (ks: number[]) => { const u = new Float64Array(DIM); for (const k of ks) { const r = row(ix.shotVec, rows[k]!); for (let d = 0; d < DIM; d++) u[d]! += r[d]! / ks.length; } return u; };
  const topK = (s: Float32Array, among: number[], q: number) => [...among].sort((a, b) => s[b]! - s[a]!).slice(0, Math.max(20, Math.floor(among.length * q)));
  const all = rows.map((_, k) => k);
  const pS = sims[names.indexOf("person")]!;
  const people = topK(pS, all, 0.3);
  const base = { who: meanOf(people), what: meanOf(all) };
  const dotv = (x: ArrayLike<number>, y: ArrayLike<number>) => { let s = 0; for (let d = 0; d < DIM; d++) s += x[d]! * y[d]!; return s; };
  const out: Array<{ name: string; u: Float32Array }> = [];
  for (const n of names) {
    if (n === "person") continue;
    const g = n.split(":")[0] as ContentGroup;
    const u = meanOf(topK(sims[names.indexOf(n)]!, g === "who" ? people : all, g === "who" ? 0.05 : 0.01));
    for (let d = 0; d < DIM; d++) u[d]! -= base[g][d]!;
    const n0 = Math.sqrt(dotv(u, u));
    for (const p of out) { const c = dotv(u, p.u); for (let d = 0; d < DIM; d++) u[d]! -= c * p.u[d]!; }
    const n1 = Math.sqrt(dotv(u, u));
    if (n1 < keep * n0) continue;
    out.push({ name: n, u: Float32Array.from(u, (v) => v / n1) });
  }
  return out;
}

/** What the thumb heads never see by default. Both: who is pictured (the three subject axes and the `who` bank). The
 *  channel head also: what the story is about (`what`), since it learns "this channel vs the others" from 37 against
 *  117 thumbnails and otherwise reads topic as channel. The pro head keeps topic: real vs ours/degraded is not a topic
 *  contrast, and erasing topic there too marked the owner's chosen Emma thumbnail down (4.5 → 4.1, 2026-11-29). */
export const ERASE = { both: [...Object.keys(SUBJECT_AXES), "who"], channel: ["what"] };

/** The named subject axes (SUBJECT_AXES keys) and content groups ("who", "what"), as one orthonormal set. */
export async function nuisanceAxes(data: string, names: string[]): Promise<Array<{ name: string; u: Float32Array }>> {
  const subj = (await subjectAxes(data)).filter((a) => names.includes(a.name));
  const groups = (["who", "what"] as const).filter((g) => names.includes(g));
  const content = groups.length ? await contentAxes(data, [...groups]) : [];
  const out = [...subj];
  for (const a of content) {
    const u = Float64Array.from(a.u);
    for (const p of out) { let c = 0; for (let d = 0; d < DIM; d++) c += u[d]! * p.u[d]!; for (let d = 0; d < DIM; d++) u[d]! -= c * p.u[d]!; }
    let n = 0; for (let d = 0; d < DIM; d++) n += u[d]! * u[d]!;
    n = Math.sqrt(n);
    if (n > 0.2) out.push({ name: a.name, u: Float32Array.from(u, (v) => v / n) });
  }
  return out;
}

/** x with the given orthonormal axes projected out. */
export function eraseAxes(x: Float32Array, axes: Array<{ u: Float32Array }>): Float32Array {
  const y = Float32Array.from(x);
  for (const { u } of axes) {
    let c = 0;
    for (let d = 0; d < DIM; d++) c += y[d]! * u[d]!;
    for (let d = 0; d < DIM; d++) y[d]! -= c * u[d]!;
  }
  return y;
}

/** `excludeFilms` (reference film ids) and `excludeJobs` (our out/ folders) are left out of training entirely, so a
 *  referee can be tested on material the model never saw; `write: false` returns the model without saving it. */
export async function trainTaste(o: { root: string; data: string; reference: string; channel: ChannelId; kind: TasteKind; log?: (s: string) => void; excludeFilms?: string[]; excludeJobs?: string[]; write?: boolean; /** subject axes (SUBJECT_AXES keys) and content groups ("who", "what") projected out for both heads; default ERASE.both for thumbs, none for shots */ erase?: string[]; /** projected out for the channel head only, on top of `erase`; default ERASE.channel for thumbs */ eraseChannel?: string[]; /** L2 strength of the channel head (default 1e-3) */ channelLambda?: number }): Promise<TasteModel> {
  const exFilms = new Set(o.excludeFilms ?? []);
  const log = o.log ?? (() => {});
  const ix = await loadReferenceIndex(o.data);
  if (!ix) throw new Error("no reference index — run `pnpm opumia build-reference-index` first");
  const rnd = seeded(o.kind === "thumb" ? 11 : 23);
  const real: Sample[] = [];
  const degradeItems: Array<EmbedItem & { group: string }> = [];
  if (o.kind === "thumb") {
    ix.thumbs.forEach((t, i) => {
      if (!ix.thumbOk[i] || exFilms.has(t.film)) return;
      real.push({ x: Float32Array.from(row(ix.thumbVec, i)), y: 1, group: t.film, tag: t.channel === o.channel ? "real" : "other" });
      for (const [j, d] of DEGRADES.entries()) if (t.channel === o.channel || (i + j) % 3 === 0) degradeItems.push({ file: path.join(o.reference, t.file), degrade: d, seed: i * 7 + j, group: t.film });
    });
  } else {
    // A sample of real shots: up to 60 per film, all channels; degraded versions of a smaller sample.
    const byFilm = new Map<string, number[]>();
    ix.shots.forEach((s, i) => {
      if (ix.shotOk[i] && !exFilms.has(s.film)) (byFilm.get(s.film) ?? byFilm.set(s.film, []).get(s.film)!).push(i);
    });
    const films = new Map(ix.manifest.films.map((f) => [f.id, f]));
    for (const [film, idx] of byFilm) {
      const ch = films.get(film)!.channel;
      const take = idx.filter(() => rnd() < Math.min(1, 60 / idx.length));
      for (const i of take) real.push({ x: Float32Array.from(row(ix.shotVec, i)), y: 1, group: film, tag: ch === o.channel ? "real" : "other" });
      for (const i of take.filter(() => rnd() < (ch === o.channel ? 0.35 : 0.1))) {
        const s = ix.shots[i]!;
        const dir = (await readFile(path.join(o.reference, ".analysis", "meta", `${film}.json`), "utf8").then((t) => (JSON.parse(t) as { folder: string }).folder, () => null));
        if (!dir) continue;
        const mp4 = readdirSync(path.join(o.reference, dir)).find((f) => f.endsWith(".mp4"));
        if (mp4) degradeItems.push({ file: path.join(o.reference, dir, mp4), t: (s.t0 + s.t1) / 2, degrade: DEGRADES[Math.floor(rnd() * DEGRADES.length)]!, seed: i, group: film });
      }
    }
  }
  const ours = ourWork(o.root, o.kind, o.excludeJobs ?? []);
  log(`  taste ${o.kind}: ${real.length} real, ${ours.length} of ours, ${degradeItems.length} degraded — embedding what is not cached…`);
  const ov = await embedPictures({ root: o.root, data: o.data, items: ours.map((x) => ({ file: x.file, t: x.t ?? null })), log });
  const dv = await embedPictures({ root: o.root, data: o.data, items: degradeItems, log });
  const oursS: Sample[] = ours.flatMap((x, i) => (ov[i] ? [{ x: ov[i]!, y: 0, group: x.group, tag: "ours" as const }] : []));
  const degS: Sample[] = degradeItems.flatMap((x, i) => (dv[i] ? [{ x: dv[i]!, y: 0, group: x.group, tag: "degraded" as const }] : []));
  const erase = o.erase ?? (o.kind === "thumb" ? ERASE.both : []);
  const eraseCh = [...erase, ...(o.eraseChannel ?? (o.kind === "thumb" ? ERASE.channel : []))];
  const axes = { pro: erase.length ? await nuisanceAxes(o.data, erase) : [], channel: eraseCh.length ? await nuisanceAxes(o.data, eraseCh) : [] };
  if (eraseCh.length) log(`  taste ${o.kind}: projected out — pro head ${axes.pro.length} axes (${erase.join(", ") || "none"}), channel head ${axes.channel.length} (${eraseCh.join(", ")})`);
  const erased = (s: Sample, head: "pro" | "channel"): Sample => (axes[head].length ? { ...s, x: eraseAxes(s.x, axes[head]) } : s);

  // pro head: all real vs ours + degraded. Degraded versions share their source film's group (never split across folds).
  const proSet = [...real, ...oursS, ...degS].map((s) => erased(s, "pro"));
  const proHeld = heldOut(proSet);
  const proAuc = auc(proHeld, proSet.map((s) => s.y));
  // channel head: this channel's real vs other channels' real.
  const chSet = real.map((s) => ({ ...erased(s, "channel"), y: s.tag === "real" ? 1 : 0 }));
  const chLambda = o.channelLambda;
  const chHeld = heldOut(chSet, 5, chLambda);
  const chAuc = auc(chHeld, chSet.map((s) => s.y));
  const proM = fit(proSet.map((s) => s.x), proSet.map((s) => s.y));
  const chM = fit(chSet.map((s) => s.x), chSet.map((s) => s.y), chLambda === undefined ? {} : { lambda: chLambda });

  // Calibration on held-out predictions: the channel head for ours/degraded is the full model's (they were never in
  // its training set); the pro head is held-out.
  const score = (pro: number, ch: number) => 10 * Math.sqrt(pro * ch);
  // proSet starts with `real` in the same order as chSet; ours and degraded were never in the channel head's training
  const scored = proSet.map((s, i) => ({ s, v: score(proHeld[i]!, i < real.length ? chHeld[i]! : predict(chM, erased(s, "channel").x)) }));
  const tagged = (t: Sample["tag"]) => scored.filter((x) => x.s.tag === t).map((x) => x.v);
  const model: TasteModel = {
    schemaVersion: 1, channel: o.channel, kind: o.kind,
    pro: { w: Array.from(proM.w, (v) => Math.round(v * 1e5) / 1e5), b: proM.b, auc: Math.round(proAuc * 1000) / 1000, n: { pos: real.length, neg: oursS.length + degS.length } },
    channelHead: { w: Array.from(chM.w, (v) => Math.round(v * 1e5) / 1e5), b: chM.b, auc: Math.round(chAuc * 1000) / 1000, n: { pos: chSet.filter((s) => s.y).length, neg: chSet.filter((s) => !s.y).length } },
    calibration: {
      ours: { median: pct(tagged("ours"), 0.5), p90: pct(tagged("ours"), 0.9), n: tagged("ours").length },
      real: { median: pct(tagged("real"), 0.5), p10: pct(tagged("real"), 0.1), n: tagged("real").length },
      degraded: { median: pct(tagged("degraded"), 0.5), n: tagged("degraded").length },
    },
    ...(erase.length ? { erased: erase } : {}),
    ...(eraseCh.length > erase.length ? { erasedChannel: eraseCh } : {}),
    heldOutReal: scored.filter((x) => x.s.tag === "real").map((x) => ({ id: x.s.group, score: Math.round(x.v * 10) / 10 })),
    trainedAt: new Date().toISOString(),
  };
  if (o.write === false) return model;
  const file = path.join(o.data, "taste", `${o.channel}-${o.kind}.json`);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(`${file}.tmp`, JSON.stringify(model) + "\n");
  await rename(`${file}.tmp`, file);
  return model;
}

/** A model's 0–10 score for one embedding (the same formula as scoreTaste). */
export function tasteOf(m: TasteModel, v: Float32Array): number {
  return Math.round(100 * Math.sqrt(predict(m.pro, v) * predict(m.channelHead, v))) / 10;
}

/** Both heads and the score for one embedding (probes and regressions). */
export function tasteHeads(m: Pick<TasteModel, "pro" | "channelHead">, v: Float32Array): { score: number; pro: number; channel: number } {
  const pro = predict(m.pro, v), channel = predict(m.channelHead, v);
  return { score: 10 * Math.sqrt(pro * channel), pro, channel };
}

const models = new Map<string, Promise<TasteModel | null>>();
export function loadTaste(data: string, channel: ChannelId, kind: TasteKind): Promise<TasteModel | null> {
  const k = `${data}|${channel}|${kind}`;
  if (!models.has(k)) models.set(k, readFile(path.join(data, "taste", `${channel}-${kind}.json`), "utf8").then((t) => JSON.parse(t) as TasteModel, () => null));
  return models.get(k)!;
}

export interface TasteScore { score: number; pro: number; channel: number; /** where it sits against the real channel's held-out scores */ verdict: string; nearest: Array<{ id: string; sim: number; what: string }> }

/** Score our pictures with the trained taste model; also the nearest real examples by picture. */
export async function scoreTaste(o: { root: string; data: string; channel: ChannelId; kind: TasteKind; items: EmbedItem[]; log?: (s: string) => void }): Promise<Array<TasteScore | null>> {
  const m = await loadTaste(o.data, o.channel, o.kind);
  if (!m) return o.items.map(() => null);
  const ix = await loadReferenceIndex(o.data);
  const vs = await embedPictures({ root: o.root, data: o.data, items: o.items, ...(o.log ? { log: o.log } : {}) });
  return vs.map((v) => {
    if (!v) return null;
    const pro = predict(m.pro, v);
    const ch = predict(m.channelHead, v);
    const score = Math.round(100 * Math.sqrt(pro * ch)) / 10;
    const c = m.calibration;
    const verdict = score >= c.real.median ? "inside the real channel's typical range" : score >= c.real.p10 ? "inside the real channel's range (lower part)" : score > c.ours.p90 ? "better than most of our past work, still below the real channel" : "reads like our past work, not like the channel";
    const near = !ix ? [] : o.kind === "thumb"
      ? nearest(ix.thumbVec, ix.thumbOk, v, 3, (i) => ix.thumbs[i]!.channel === o.channel).map((n) => ({ id: ix.thumbs[n.i]!.film, sim: Math.round(n.sim * 1000) / 1000, what: ix.thumbs[n.i]!.title }))
      : nearest(ix.shotVec, ix.shotOk, v, 3, (i) => ix.shots[i]!.channel === o.channel).map((n) => ({ id: ix.shots[n.i]!.id, sim: Math.round(n.sim * 1000) / 1000, what: `${ix.shots[n.i]!.picture}/${ix.shots[n.i]!.overlay}: "${ix.shots[n.i]!.line.slice(0, 80)}"` }));
    return { score, pro: Math.round(pro * 1000) / 1000, channel: Math.round(ch * 1000) / 1000, verdict, nearest: near };
  });
}
