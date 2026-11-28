/**
 * Taste polish: after a thumbnail design is rendered, try the moves that measurably carry a render toward the
 * channel's real thumbnails, and keep whichever the trained taste (taste.ts — SigLIP heads learned from the
 * reference, no model call) scores highest. Never worse than the render it starts from.
 *
 * Measured on the Eiffel rebuild (2026-11-28, out/hand-eiffel/thumb): 6.2 → 7.5 against the original's 7.2 —
 *   layout   the hero (the face) large and cropped by the frame edge, mirrored if that reads better, a hot glow
 *            behind it                                                                         (6.2 → 7.3)
 *   finish   multi-scale clarity, saturation, bloom (tools/thumb/finish.py)                    (7.3 → 7.5)
 * Words cost taste there, but the word rule (the channel's share of worded thumbnails) is the agent's, not this
 * step's: polish never adds, removes or covers words.
 *
 * Guards: a hero enlarged over a picture or a word drawn before it may hide no more than a quarter more of it than
 * the original did; the hero stays inside the frame width; at most `maxLayouts` renders.
 */
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { run } from "@opumia/senses";
import type { ChannelId } from "@opumia/contracts";
import { scoreTaste } from "./taste.js";

export interface PolishPic { aspect: number; face: boolean; kind: string }
type El = Record<string, unknown> & { type: string; x: number; y: number; w: number };
export interface PolishSpec { elements: El[] }
export interface LayoutVariant { name: string; spec: PolishSpec; flip: boolean; glow: string }
/** What won, in a form another frame can reuse (the 9:16 cover takes the mirroring, glow and finish, not the scale). */
export interface PolishMoves { flip: boolean; glow: string; hdr: number; sat: number }
export interface PolishResult { file: string; spec: PolishSpec; before: number; after: number; changed: string[]; moves: PolishMoves }

const FRAME = { w: 1280, h: 720 };
/** Height of a drawn element as a share of the frame height (cut-outs keep their picture's aspect). */
function boxOf(e: El, pics: PolishPic[]): { x: number; y: number; w: number; h: number } {
  const p = typeof e.slot === "number" ? pics[e.slot] : undefined;
  const h = e.type === "text" ? Number(e.size ?? 0.16) * 1.15 : typeof e.h === "number" ? e.h : p ? (e.w * FRAME.w) / (p.aspect * FRAME.h) : e.w * 0.75;
  return { x: e.x, y: e.y, w: e.w, h };
}
const overlap = (a: ReturnType<typeof boxOf>, b: ReturnType<typeof boxOf>) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/** The hero: the largest cut-out of a face, else the largest cut-out. */
export function heroIndex(spec: PolishSpec, pics: PolishPic[]): number {
  let best = -1, area = 0, face = false;
  spec.elements.forEach((e, i) => {
    if (e.type !== "cutout" || typeof e.slot !== "number" || !pics[e.slot]) return;
    const b = boxOf(e, pics), a = b.w * b.h, f = pics[e.slot]!.face;
    if ((f && !face) || (f === face && a > area)) { best = i; area = a; face = f; }
  });
  return best;
}

/** Layouts to try: the hero scaled about its centre-bottom (so the frame crops it), mirrored, and lit from behind. */
export function layoutVariants(spec: PolishSpec, pics: PolishPic[], o: { glows?: string[]; scales?: number[]; maxLayouts?: number } = {}): LayoutVariant[] {
  const hi = heroIndex(spec, pics);
  if (hi < 0) return [];
  const hero = spec.elements[hi]!;
  const hb = boxOf(hero, pics);
  const below = spec.elements.slice(0, hi).map((e) => ({ e, b: boxOf(e, pics) })).filter(({ e }) => e.type !== "texture" && e.type !== "shape");
  const hiddenBefore = below.map(({ b }) => overlap(b, hb) / Math.max(1e-6, b.w * b.h));
  const out: LayoutVariant[] = [];
  const scales = o.scales ?? [1, 1.2, 1.4];
  const glows = o.glows ?? ["", "#ff3c28", "#ff7828", "#28c8ff"];
  for (const s of scales) {
    const w = hb.w * s, h = hb.h * s;
    if (w > 0.95) continue;
    const cx = hb.x + hb.w / 2;
    // bigger heroes grow upward from a bottom that sits on (or past) the frame's lower edge
    const bottom = s > 1 ? Math.max(hb.y + hb.h, 1.02) : hb.y + hb.h;
    const nb = { x: Math.max(0, Math.min(1 - w, cx - w / 2)), y: bottom - h, w, h };
    if (s > 1 && below.some(({ b }, k) => overlap(b, nb) / Math.max(1e-6, b.w * b.h) > hiddenBefore[k]! + 0.25)) continue;
    for (const flip of [false, true]) {
      for (const g of glows) {
        const he: El = { ...hero, x: nb.x, y: nb.y, w: nb.w, ...(flip ? { flip: !hero.flip } : {}), ...(g ? { glowColor: g, glowSize: 2.2 } : {}) };
        const els = spec.elements.map((e, i) => (i === hi ? he : e));
        out.push({ name: [s !== 1 ? `hero ×${s}` : "", flip ? "mirrored" : "", g ? `glow ${g}` : ""].filter(Boolean).join(", ") || "as designed", spec: { ...spec, elements: els }, flip, glow: g });
      }
    }
  }
  // the designed render first; then spread the budget across the moves rather than exhausting one
  const [first, ...rest] = out;
  const max = o.maxLayouts ?? 8;
  const step = Math.max(1, Math.floor(rest.length / Math.max(1, max - 1)));
  return [first!, ...rest.filter((_, i) => i % step === 0)].slice(0, max);
}

/** The thumbnail's winning mirroring and glow, applied to another layout of the same idea (the 9:16 cover). */
export function applyMoves(spec: PolishSpec, pics: PolishPic[], m: PolishMoves): PolishSpec {
  const hi = heroIndex(spec, pics);
  if (hi < 0 || (!m.flip && !m.glow)) return spec;
  return { ...spec, elements: spec.elements.map((e, i) => (i === hi ? { ...e, ...(m.flip ? { flip: !e.flip } : {}), ...(m.glow ? { glowColor: m.glow, glowSize: 2.2 } : {}) } : e)) };
}

/** The channel's finish (tools/thumb/finish.py) on a rendered file, in place. */
export async function finishInPlace(root: string, file: string, hdr: number, sat: number): Promise<void> {
  if (hdr <= 0 && sat === 1) return;
  const py = process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts", "venv", "bin", "python");
  await run(py, ["-I", path.join(root, "tools", "thumb", "finish.py"), file, `${file}:${hdr}:${sat}`]);
}

export const FINISHES: Array<{ hdr: number; sat: number }> = [
  { hdr: 0, sat: 1 }, { hdr: 0.5, sat: 1.15 }, { hdr: 0.8, sat: 1.3 }, { hdr: 1.1, sat: 1.3 }, { hdr: 0.8, sat: 1.5 }, { hdr: 1.1, sat: 1.6 },
];

export async function polishThumbnail(o: {
  root: string; data: string; channel: string; dir: string; base: string; spec: PolishSpec; pics: PolishPic[];
  render: (spec: PolishSpec, out: string) => Promise<void>; maxLayouts?: number; log?: (s: string) => void;
}): Promise<PolishResult | null> {
  const score = async (files: string[]) =>
    (await scoreTaste({ root: o.root, data: o.data, channel: o.channel as ChannelId, kind: "thumb", items: files.map((file) => ({ file })) }).catch(() => files.map(() => null))).map((x) => x?.score ?? -1);
  const [before] = await score([o.base]);
  if (before === undefined || before < 0) return null;
  await mkdir(o.dir, { recursive: true });
  // 1. layouts (each one a render), the designed one reused
  const layouts = layoutVariants(o.spec, o.pics, { maxLayouts: o.maxLayouts ?? 8 });
  const lf: Array<{ v: LayoutVariant; file: string }> = layouts.length ? [{ v: layouts[0]!, file: o.base }] : [];
  for (const [i, v] of layouts.slice(1).entries()) {
    const file = path.join(o.dir, `l${i + 1}.jpg`);
    try { await o.render(v.spec, file); lf.push({ v, file }); } catch (e) { o.log?.(`      polish: layout "${v.name}" failed: ${String(e).slice(0, 80)}`); }
  }
  const ls = lf.length ? await score(lf.map((x) => x.file)) : [];
  const topL = lf.map((x, i) => ({ ...x, s: ls[i] ?? -1 })).sort((a, b) => b.s - a.s).slice(0, 2);
  // 2. finishes on the two best layouts
  const py = process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts", "venv", "bin", "python");
  const cand: Array<{ file: string; spec: PolishSpec; what: string[]; moves: PolishMoves }> = [];
  for (const [k, l] of topL.entries()) {
    const outs = FINISHES.slice(1).map((f, j) => ({ f, file: path.join(o.dir, `f${k}_${j}.jpg`) }));
    await run(py, ["-I", path.join(o.root, "tools", "thumb", "finish.py"), l.file, ...outs.map((x) => `${x.file}:${x.f.hdr}:${x.f.sat}`)]);
    cand.push({ file: l.file, spec: l.v.spec, what: l.v.name === "as designed" ? [] : [l.v.name], moves: { flip: l.v.flip, glow: l.v.glow, hdr: 0, sat: 1 } });
    for (const x of outs) cand.push({ file: x.file, spec: l.v.spec, what: [...(l.v.name === "as designed" ? [] : [l.v.name]), `finish clarity ${x.f.hdr}, saturation ${x.f.sat}`], moves: { flip: l.v.flip, glow: l.v.glow, hdr: x.f.hdr, sat: x.f.sat } });
  }
  const cs = await score(cand.map((c) => c.file));
  let bi = -1, bs = before;
  cs.forEach((s, i) => { if (s > bs + 0.05) { bs = s; bi = i; } });
  if (bi < 0) return { file: o.base, spec: o.spec, before, after: before, changed: [], moves: { flip: false, glow: "", hdr: 0, sat: 1 } };
  const w = cand[bi]!;
  o.log?.(`      polish: taste ${before} → ${bs} (${w.what.join("; ")})`);
  return { file: w.file, spec: w.spec, before, after: bs, changed: w.what, moves: w.moves };
}
