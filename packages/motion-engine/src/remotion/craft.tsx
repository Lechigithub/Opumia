/**
 * The channel's craft as tools (hand film v31–v32, 2026-11-25): what made the hand-built FTX opening read like the
 * channel, taken out of that film's kit so every film's art director and scene designer can use it. A kit imports them
 * with `import { Slab3D, Shatter, … } from "@craft"`.
 *
 * These are TECHNIQUES, not a look (owner: zero template share). None carries a colour, typeface, layout or timing of
 * its own that a film would inherit: every colour and font is a required prop or a neutral that the kit is expected to
 * replace, and every placement and moment is the kit's. Two films using Slab3D share a technique the reference uses,
 * the way two editors share a whip pan; they must not share how it is set.
 */
import React, { useEffect, useState } from "react";
import { AbsoluteFill, continueRender, delayRender, Easing, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame, useVideoConfig } from "remotion";

export const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
/** Seeded noise in [0, 1): the same (i, k) always gives the same value, so a render is deterministic. */
export const rnd = (i: number, k: number) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
export const EASE_OUT = Easing.bezier(0.16, 1, 0.3, 1);
export const EASE_IN_OUT = Easing.bezier(0.65, 0, 0.35, 1);
/** 0→1 between two frames, clamped, eased. */
export const ramp = (f: number, a: number, b: number, ease: (x: number) => number = EASE_OUT) => interpolate(f, [a, b], [0, 1], { ...clamp, easing: ease });
const src = (s: string) => (/^(https?:|data:|\/)/.test(s) ? s : staticFile(s));

/**
 * Type with thickness: the face plus a stack of darker slices behind it in real 3D (preserve-3d), so it can fly in from
 * depth and turn without going flat. Put it inside a parent with `perspective`. Colours and font are the kit's.
 */
export const Slab3D: React.FC<{ text: string; size: number; fontFamily: string; weight?: number; face: string; side: string; highlight?: string; lowlight?: string; glow?: string; depthPx?: number; slices?: number; upper?: boolean; spacing?: number }> = (p) => {
  const d = p.depthPx ?? p.size * 0.12, n = p.slices ?? 14;
  const base: React.CSSProperties = { position: "absolute", left: 0, top: 0, whiteSpace: "nowrap", fontFamily: p.fontFamily, fontWeight: p.weight ?? 900, fontSize: p.size, lineHeight: 1, textTransform: p.upper === false ? "none" : "uppercase", letterSpacing: p.spacing ?? 0 };
  const faceFill = p.highlight || p.lowlight ? { backgroundImage: `linear-gradient(180deg, ${p.highlight ?? p.face} 0%, ${p.face} 45%, ${p.lowlight ?? p.face} 100%)`, WebkitBackgroundClip: "text", backgroundClip: "text", WebkitTextFillColor: "transparent" } : { color: p.face };
  return <div style={{ position: "relative", transformStyle: "preserve-3d", width: "max-content", height: p.size }}>
    {Array.from({ length: n }, (_, i) => <div key={i} style={{ ...base, color: p.side, transform: `translateZ(${-d * (i + 1) / n}px)`, filter: `brightness(${1 - i / (n * 1.6)})` }}>{p.text}</div>)}
    <div style={{ ...base, position: "relative", ...faceFill, ...(p.glow ? { filter: `drop-shadow(0 0 ${p.size * 0.1}px ${p.glow})` } : {}) }}>{p.text}</div>
  </div>;
};

/** A flat object with two real faces (a banknote, a card, a coin, a ticket) that can tumble and show its back. */
export const TwoSided: React.FC<{ front: string; back: string; w: number; aspect?: number; style?: React.CSSProperties }> = ({ front, back, w, aspect = 0.43, style }) => <div style={{ position: "absolute", width: w, height: w * aspect, transformStyle: "preserve-3d", ...style }}>
  <Img src={src(front)} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", backfaceVisibility: "hidden" }} />
  <Img src={src(back)} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", backfaceVisibility: "hidden", transform: "rotateY(180deg)" }} />
</div>;

/**
 * Many objects falling and tumbling through real depth (the channel's money rain, papers, cards). Drawn in two passes
 * so a subject can stand between them: `layer="far"` behind the subject, `layer="near"` in front. `fall` (0→1) drops
 * them all out of frame (the collapse). Put it inside a parent with `perspective`.
 */
export const DepthRain: React.FC<{ n: number; t: number; seed?: number; layer?: "far" | "near" | "all"; split?: number; zFrom?: number; zTo?: number; speed?: number; spread?: number; fall?: number; render: (i: number) => React.ReactNode }> = (p) => {
  const { width: W, height: H } = useVideoConfig();
  const zFrom = p.zFrom ?? -1600, zTo = p.zTo ?? 400, split = p.split ?? -500, sd = p.seed ?? 0, sp0 = p.speed ?? 0.0045, fall = p.fall ?? 0;
  return <>{Array.from({ length: p.n }, (_, i) => {
    const z = zFrom + rnd(i + sd, 1) * (zTo - zFrom);
    if ((p.layer === "far" && z > split) || (p.layer === "near" && z <= split)) return null;
    const x = (rnd(i + sd, 2) - 0.5) * W * (p.spread ?? 2.2), sp = 0.5 + rnd(i + sd, 3);
    const y = ((rnd(i + sd, 4) * 1.6 + p.t * sp0 * sp) % 1.6 - 0.35) * H * 1.6 + fall * H * 1.8 * sp;
    const rx = p.t * (2 + rnd(i + sd, 5) * 5), ry = p.t * (3 + rnd(i + sd, 6) * 6) + rnd(i + sd, 7) * 360, rz = rnd(i + sd, 8) * 360 + p.t * 1.5;
    return <div key={i} style={{ position: "absolute", left: W / 2 + x, top: y - H * 0.3, transformStyle: "preserve-3d", transform: `translate3d(-50%, -50%, ${z}px) rotateX(${rx}deg) rotateY(${ry}deg) rotateZ(${rz}deg)`, filter: z < zFrom + (zTo - zFrom) * 0.3 ? "blur(3px) brightness(0.6)" : z > zTo - (zTo - zFrom) * 0.1 ? "blur(2px)" : undefined }}>{p.render(i)}</div>;
  })}</>;
};

/** A drop-shadow stack that lights a cut-out's edge from the scene's own light, then sets it on the ground. */
export const rimLight = (light: string, core = light, spread = 26) => `drop-shadow(0 0 2px ${core}) drop-shadow(0 0 ${spread}px ${light}) drop-shadow(0 40px 50px rgba(0,0,0,.75))`;

/**
 * The hero: a real cut-out, big, standing on the bottom of the frame, rim-lit by the scene's light, its top edge (where
 * the cut-out ends) fading out. The mask sits on the same element as the filter, so it is applied after the glow and the
 * glow never outlines the fade. Lesson (hand v32): a payoff's hero covers 30–60 % of the frame and is sharp; a small,
 * soft figure among props reads as a pasted photo.
 */
export const HeroCutout: React.FC<{ src: string; x: number; w: number; bottom: number; light: string; core?: string; fadeTop?: number; scale?: number; brightness?: number; opacity?: number; extraFilter?: string }> = (p) => {
  const { width: W, height: H } = useVideoConfig();
  const fade = p.fadeTop ?? 0.16;
  const mask = fade > 0 ? `linear-gradient(180deg, transparent 0%, #000 ${fade * 100}%)` : undefined;
  return <div style={{ position: "absolute", left: W * p.x, bottom: -H * (p.bottom), width: W * p.w, transform: `scale(${p.scale ?? 1})`, transformOrigin: "50% 100%", opacity: p.opacity ?? 1, filter: `${rimLight(p.light, p.core)}${p.brightness !== undefined ? ` brightness(${p.brightness})` : ""} ${p.extraFilter ?? ""}`.trim(), ...(mask ? { maskImage: mask, WebkitMaskImage: mask } : {}) }}>
    <Img src={src(p.src)} style={{ width: "100%" }} />
  </div>;
};

/**
 * A name (or any words) wrapping round the subject: drawn once behind the subject and again in front of it, clipped to
 * the right of `frontFrom` (0–1 of the frame width) — the subject's head rises through the middle of its own name.
 */
export const WrapAround: React.FC<{ words: React.ReactNode; subject: React.ReactNode; frontFrom: number; perspective?: number; origin?: string }> = (p) => {
  const { width: W } = useVideoConfig();
  const layer = (clip?: string) => <AbsoluteFill style={{ perspective: p.perspective ?? W, perspectiveOrigin: p.origin ?? "50% 40%", ...(clip ? { clipPath: clip } : {}) }}>{p.words}</AbsoluteFill>;
  return <>{layer()}{p.subject}{layer(`inset(0 0 0 ${W * p.frontFrom}px)`)}</>;
};

/** A second real picture laid into the frame by its light (screen), masked to an area, faint: a face in the city lights. */
export const DoubleExposure: React.FC<{ src: string; opacity: number; cx?: number; cy?: number; radius?: number; scale?: number; shiftX?: number; filter: string }> = (p) => {
  const { width: W } = useVideoConfig();
  const mask = `radial-gradient(ellipse at ${(p.cx ?? 0.6) * 100}% ${(p.cy ?? 0.45) * 100}%, #000 ${(p.radius ?? 0.4) * 50}%, transparent ${(p.radius ?? 0.4) * 155}%)`;
  return <AbsoluteFill style={{ mixBlendMode: "screen", opacity: p.opacity, transform: `scale(${p.scale ?? 1.25}) translateX(${W * (p.shiftX ?? 0.12)}px)`, filter: p.filter, maskImage: mask, WebkitMaskImage: mask }}>
    <Img src={src(p.src)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
  </AbsoluteFill>;
};

/**
 * A whip: the whole layer smears sideways with motion blur. `out` leaves (k 0→1 as it goes), `in` arrives (k 1→0 as it
 * settles). Pair an `out` on one beat with an `in` on the next for a whip pan between two built scenes.
 */
export const Whip: React.FC<{ k: number; dir: "out" | "in"; side?: 1 | -1; blur?: number; children: React.ReactNode }> = ({ k, dir, side = 1, blur = 26, children }) => {
  const { width: W } = useVideoConfig();
  const x = (dir === "out" ? -1 : 1) * side * k * W * 0.9;
  return <AbsoluteFill style={{ transform: `translateX(${x}px) scaleX(${1 + k * 0.25})`, filter: k > 0.02 ? `blur(${k * blur}px)` : undefined }}>{children}</AbsoluteFill>;
};

/** Anamorphic flare: a thin streak with a hot core crossing the frame (screen-blended). Colours are the scene's light. */
export const Flare: React.FC<{ x: number; y: number; w: number; op: number; light: string; core: string }> = ({ x, y, w, op, light, core }) => op > 0.01 ? <div style={{ position: "absolute", left: x - w / 2, top: y, width: w, height: 6, background: `linear-gradient(90deg, transparent 0%, ${light} 40%, ${core} 50%, ${light} 60%, transparent 100%)`, filter: "blur(2px)", opacity: op, mixBlendMode: "screen", boxShadow: `0 0 40px 12px ${light}` }} /> : null;

/** A device with a lit screen (glass, bezel, a reflection), holding whatever is put in it; `glow` lights what is around. */
export const Phone: React.FC<{ w: number; glow?: number; light: string; body: string; screen: string; children?: React.ReactNode }> = ({ w, glow = 1, light, body, screen, children }) => <div style={{ width: w, height: w * 2.05, borderRadius: w * 0.14, background: `linear-gradient(145deg, ${body}, rgba(0,0,0,.55) 40%, ${body})`, padding: w * 0.035, boxShadow: `0 ${w * 0.1}px ${w * 0.3}px rgba(0,0,0,.8), 0 0 ${w * 0.25 * glow}px ${light}`, position: "relative" }}>
  <div style={{ width: "100%", height: "100%", borderRadius: w * 0.11, overflow: "hidden", background: screen, position: "relative" }}>{children}
    <div style={{ position: "absolute", inset: 0, background: "linear-gradient(120deg, rgba(255,255,255,.18) 0%, rgba(255,255,255,0) 35%)", pointerEvents: "none" }} />
  </div>
  <div style={{ position: "absolute", top: w * 0.06, left: "50%", width: w * 0.28, height: w * 0.05, marginLeft: -w * 0.14, borderRadius: w, background: screen }} />
</div>;

/** The shards of a pane of glass broken at (cx, cy), as triangles reaching past the frame. */
export const shardsOf = (cx: number, cy: number, n: number, reach: number) => Array.from({ length: n }, (_, i) => { const a0 = (i / n) * Math.PI * 2 + rnd(i, 5) * 0.2, a1 = ((i + 1) / n) * Math.PI * 2 + rnd(i + 1, 5) * 0.2; return [[cx, cy], [cx + Math.cos(a0) * reach, cy + Math.sin(a0) * reach], [cx + Math.cos(a1) * reach, cy + Math.sin(a1) * reach]] as [[number, number], [number, number], [number, number]]; });

/** Cracks spreading from the break point (k 0→1); cx, cy in fractions of the frame. */
export const Cracks: React.FC<{ cx: number; cy: number; k: number; n?: number; color: string }> = ({ cx: fx, cy: fy, k, n = 14, color }) => {
  const { width: W, height: H } = useVideoConfig(); const cx = fx * W, cy = fy * H;
  if (k <= 0) return null;
  // each crack zig-zags out from the break in short kinked runs, thinning as it goes, and branches once (glass, not rays)
  const crack = (i: number, a: number, len: number, w: number, seed: number) => {
    const pts: string[] = [`${cx},${cy}`]; let x = cx, y = cy, ang = a;
    const steps = 9, reach = len * k;
    for (let s = 1; s <= steps; s++) { ang += (rnd(seed + s, i) - 0.5) * 0.7; const d = (reach / steps) * (0.6 + rnd(seed + s, i + 3) * 0.8); x += Math.cos(ang) * d; y += Math.sin(ang) * d; pts.push(`${x},${y}`); }
    return <polyline key={`${seed}-${i}`} points={pts.join(" ")} fill="none" stroke={color} strokeWidth={w} strokeLinejoin="miter" opacity={0.9} />;
  };
  return <svg width={W} height={H} style={{ position: "absolute", inset: 0 }}>
    {Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2 + rnd(i, 5) * 0.4, len = W * (0.25 + rnd(i, 6) * 0.45);
      return <g key={i}>{crack(i, a, len, 2.4, 1)}{rnd(i, 8) > 0.45 ? crack(i, a + (rnd(i, 9) - 0.5) * 0.9, len * 0.5, 1.4, 50) : null}</g>; })}
  </svg>;
};

/**
 * A transition built from the picture: the frame (children) breaks into shards that fall and turn away (k 0→1),
 * showing whatever is drawn under this layer. Draw the next scene first, then this over it.
 */
export const Shatter: React.FC<{ k: number; cx: number; cy: number; n?: number; children: React.ReactNode }> = ({ k, cx: fx, cy: fy, n = 14, children }) => {
  const { width: W, height: H } = useVideoConfig(); const cx = fx * W, cy = fy * H;  // the break point in fractions of the frame
  if (k <= 0) return <AbsoluteFill>{children}</AbsoluteFill>;
  return <AbsoluteFill style={{ perspective: W }}>{shardsOf(cx, cy, n, W * 1.6).map((tri, i) => {
    const dx = (tri[1][0] + tri[2][0]) / 2 - cx, dy = (tri[1][1] + tri[2][1]) / 2 - cy;
    return <AbsoluteFill key={i} style={{ clipPath: `polygon(${tri.map((q) => `${q[0]}px ${q[1]}px`).join(",")})`, transform: `translate3d(${dx * 0.12 * k}px, ${dy * 0.12 * k + H * 0.9 * k * k * (0.6 + rnd(i, 2))}px, ${300 * k}px) rotateX(${(rnd(i, 3) - 0.5) * 140 * k}deg) rotateZ(${(rnd(i, 4) - 0.5) * 60 * k}deg)`, opacity: 1 - k * 0.7 }}>{children}</AbsoluteFill>;
  })}</AbsoluteFill>;
};

/** A pane of glass in depth holding content: stacked edge slices, a light reflection sweeping, an optional reflected picture. */
export const GlassSlab: React.FC<{ w: number; k: number; edge: string; glow: string; reflect?: string; reflectOpacity?: number; radius?: number; children: React.ReactNode }> = (p) => {
  const r = p.radius ?? p.w * 0.033;
  return <div style={{ position: "relative", transformStyle: "preserve-3d" }}>
    {[6, 4, 2].map((d) => <div key={d} style={{ position: "absolute", inset: 0, transform: `translateZ(${-d * 4}px)`, background: p.edge, borderRadius: r }} />)}
    <div style={{ position: "relative", width: p.w, borderRadius: r, overflow: "hidden", boxShadow: `0 0 ${p.w * 0.1}px ${p.glow}, 0 ${p.w * 0.05}px ${p.w * 0.13}px rgba(0,0,0,.9)` }}>
      {p.children}
      {p.reflect ? <AbsoluteFill style={{ mixBlendMode: "screen", opacity: p.reflectOpacity ?? 0.16, filter: "grayscale(1) contrast(1.3)" /* technique: a reflection carries no colour */, transform: `translateX(${p.w * 0.08 * p.k}px)` }}><Img src={src(p.reflect)} style={{ width: "100%", height: "100%", objectFit: "cover" }} /></AbsoluteFill> : null}
      <div style={{ position: "absolute", inset: 0, background: `linear-gradient(${110 + 40 * p.k}deg, rgba(255,255,255,0) 30%, rgba(255,255,255,.14) 45%, rgba(255,255,255,0) 60%)` }} />
    </div>
  </div>;
};

/** A camera shake on an impact: an offset in px for frame f, from `at` for `len` frames. */
export const shake = (f: number, at: number, len = 10, amp = 30) => (f >= at && f < at + len ? (rnd(f, 9) - 0.5) * amp * (1 - (f - at) / len) : 0);


// ── the minute's techniques (hand film v34, 2026-11-25: built after watching the channel's first minutes at 12 fps) ──

/**
 * The line's key words, huge, building WORD BY WORD on the voice: each word arrives on its own time out of a blur, a
 * little large, settles and keeps growing slowly; the block leaves together at `until` (s). Fills are the film's own
 * (a CSS gradient clipped to the letters); a glow filter and fonts are the film's too. The longest line is fitted to
 * its box, so nothing runs off the frame. Channel: the typical word stays up ≈ 2.5 s. A word marked `c` takes the
 * `hi` fill: the key word of a line picked out in the film's warning colour (a channel staple).
 */
export const BuildWords: React.FC<{ words: Array<{ text: string; at: number; br?: boolean; c?: "r" | "y" }>; x: number; y: number; w: number; size: number; fontFamily: string; fill: string; /** fill of the key words (`c`), the channel's one word picked out in colour */ hi?: string; glow?: string; until?: number; align?: "left" | "center" | "right"; tilt?: number; caps?: boolean; charEm?: number; enter?: "rise" | "fly" | "spin" }> = (p) => {
  const f = useCurrentFrame(); const { width: W, height: H, fps } = useVideoConfig();
  if (!p.words.length) return null;
  const first = Math.min(...p.words.map((w) => w.at));
  const gone = p.until !== undefined ? interpolate(f, [p.until * fps, p.until * fps + 8], [1, 0], clamp) : 1;
  if (gone <= 0 || f < first * fps - 6) return null;
  const grow = interpolate(f, [first * fps, first * fps + 150], [1, 1.06], clamp);
  const lines: Array<typeof p.words> = [[]];
  for (const w of p.words) { if (w.br) lines.push([]); lines.at(-1)!.push(w); }
  const em = p.charEm ?? 0.41;
  const est = Math.max(...lines.map((l) => l.reduce((a, w) => a + (w.text.length + 1) * em, 0)));
  const size = Math.min(p.size, (p.w * W * 0.96) / Math.max(1, est));
  return <div style={{ position: "absolute", left: W * p.x, top: H * p.y, width: W * p.w, display: "flex", flexDirection: "column", alignItems: p.align === "left" ? "flex-start" : p.align === "right" ? "flex-end" : "center", transform: `scale(${grow}) rotate(${p.tilt ?? 0}deg)`, opacity: gone, filter: `${p.glow ?? ""}${gone < 1 ? ` blur(${(1 - gone) * 14}px)` : ""}` || undefined }}>
    {lines.map((l, i) => <div key={i} style={{ display: "flex", gap: size * 0.12, whiteSpace: "nowrap", lineHeight: 0.92 }}>{l.map((w, j) => {
      const letterStyle: React.CSSProperties = { display: "inline-block", whiteSpace: "nowrap", fontFamily: p.fontFamily, fontSize: size, textTransform: p.caps === false ? "none" : "uppercase", backgroundImage: w.c && p.hi ? p.hi : p.fill, WebkitBackgroundClip: "text", backgroundClip: "text", WebkitTextFillColor: "transparent", color: "transparent" };
      if (p.enter === "spin") {
        // letters turn in one after another (the channel's title letters spinning in)
        return <span key={j} style={{ display: "inline-block", whiteSpace: "nowrap", perspective: size * 4, padding: `0 ${size * 0.02}px` }}>{[...w.text].map((ch, c) => { const kc = interpolate(f, [w.at * fps - 3 + c * 1.6, w.at * fps + 8 + c * 1.6], [0, 1], { ...clamp, easing: EASE_OUT }); return <span key={c} style={{ ...letterStyle, opacity: kc, transform: `rotateY(${(1 - kc) * 95}deg) scale(${1.4 - 0.4 * kc})`, filter: kc < 0.99 ? `blur(${(1 - kc) * 8}px)` : undefined }}>{ch === " " ? "\u00a0" : ch}</span>; })}</span>;
      }
      const k = interpolate(f, [w.at * fps - (p.enter === "fly" ? 5 : 3), w.at * fps + (p.enter === "fly" ? 7 : 6)], [0, 1], { ...clamp, easing: EASE_OUT });
      const tr = p.enter === "fly" ? `scale(${2.8 - 1.8 * k}) translateY(${(1 - k) * -size * 0.4}px)` : `translateY(${(1 - k) * size * 0.25}px) scale(${1.25 - 0.25 * k})`;
      return <span key={j} style={{ ...letterStyle, opacity: Math.min(1, k * 1.4), transform: tr, filter: k < 0.99 ? `blur(${(1 - k) * (p.enter === "fly" ? 20 : 12)}px)` : undefined, padding: `0 ${size * 0.02}px` }}>{w.text}</span>;
    })}</div>)}
  </div>;
};

/** A performed clip (or photo) filling the frame under the film's grade, with its own bloom, pushing in the whole time;
 *  `from` (s) starts a clip later in the shot (a second picture dissolving in). */
export const GradedPlate: React.FC<{ src?: string; trim?: number; from?: number; push?: [number, number]; pan?: [number, number]; rot?: [number, number]; len: number; bloom?: number; grade: string; blend?: React.CSSProperties["mixBlendMode"]; opacity?: number }> = (p) => {
  const f = useCurrentFrame(); const { fps } = useVideoConfig();
  if (!p.src) return null;
  const k = interpolate(f, [0, Math.max(1, p.len * fps)], [0, 1], clamp);
  const [a, b] = p.push ?? [1.04, 1.16], [x0, x1] = p.pan ?? [0, 0];
  const style: React.CSSProperties = { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" };
  const isV = /\.(mp4|mov|webm)$/i.test(p.src);
  const pic = (filter: string) => isV ? <Sequence from={Math.round((p.from ?? 0) * fps)} layout="none"><OffthreadVideo src={src(p.src!)} muted startFrom={Math.round((p.trim ?? 0) * fps)} style={{ ...style, filter }} /></Sequence> : <Img src={src(p.src!)} style={{ ...style, filter }} />;
  const [r0, r1] = p.rot ?? [0, 0];
  return <AbsoluteFill style={{ transform: `scale(${a + (b - a) * k}) translateX(${(x0 + (x1 - x0) * k) * 100}%) rotate(${r0 + (r1 - r0) * k}deg)`, mixBlendMode: p.blend ?? "normal", opacity: p.opacity ?? 1 }}>
    {pic(p.grade)}
    {p.bloom ? <AbsoluteFill style={{ mixBlendMode: "screen", opacity: p.bloom }}>{pic(`${p.grade} blur(22px) brightness(1.35)`)}</AbsoluteFill> : null}
  </AbsoluteFill>;
};

/** A light flash carrying one picture into the next: from white at the start (inF frames), to white at the end (outF),
 *  and short flashes at `at` (s). The channel changes picture this way every few seconds in a cold open. */
export const FlashCut: React.FC<{ len: number; inF?: number; outF?: number; at?: number[]; colour: string }> = ({ len, inF = 7, outF = 4, at = [], colour }) => {
  const f = useCurrentFrame(); const { fps } = useVideoConfig();
  const end = len * fps;
  let o = Math.max(inF > 0 ? interpolate(f, [0, inF], [1, 0], clamp) : 0, outF > 0 ? interpolate(f, [end - outF, end], [0, 1], clamp) : 0);
  for (const t of at) o = Math.max(o, interpolate(f, [t * fps - 2, t * fps, t * fps + 7], [0, 0.95, 0], clamp));
  return o > 0.01 ? <AbsoluteFill style={{ background: colour, opacity: o }} /> : null;
};

/** The frame's own light: a soft-light wash in the film's colour, a hot centre, the edges burned down. */
export const LightWash: React.FC<{ wash: string; washOpacity?: number; hot: string; cx?: number; cy?: number; edge: string }> = ({ wash, washOpacity = 0.38, hot, cx = 50, cy = 45, edge }) => <>
  <AbsoluteFill style={{ background: wash, mixBlendMode: "soft-light", opacity: washOpacity }} />
  <AbsoluteFill style={{ background: `radial-gradient(ellipse at ${cx}% ${cy}%, ${hot} 0%, rgba(0,0,0,0) 55%)`, mixBlendMode: "screen" }} />
  <AbsoluteFill style={{ background: `radial-gradient(ellipse at 50% 50%, rgba(0,0,0,0) 52%, ${edge} 100%)` }} />
</>;

/** Light filmed on black (sparks, embers, dust in a beam) laid over by its light. */
export const LightLayer: React.FC<{ src?: string; opacity?: number; trim?: number; filter?: string }> = ({ src: s, opacity = 0.5, trim = 0, filter }) => { const { fps } = useVideoConfig(); return s ? <AbsoluteFill style={{ mixBlendMode: "screen", opacity }}><OffthreadVideo src={src(s)} muted startFrom={Math.round(trim * fps)} style={{ width: "100%", height: "100%", objectFit: "cover", ...(filter ? { filter } : {}) }} /></AbsoluteFill> : null; };


/** A zoom-through between two built shots: the shot arrives out of a blurred, enlarged frame (inF frames) and leaves
 *  into one (outF frames), so the picture changes by moving, not by a cut. Wrap a whole shot in it. */
export const ZoomThrough: React.FC<{ len: number; inF?: number; outF?: number; children: React.ReactNode }> = ({ len, inF = 8, outF = 6, children }) => {
  const f = useCurrentFrame(); const { fps } = useVideoConfig();
  const end = len * fps;
  const ki = inF > 0 ? interpolate(f, [0, inF], [1, 0], { ...clamp, easing: Easing.out(Easing.cubic) }) : 0;
  const ko = outF > 0 ? interpolate(f, [end - outF, end], [0, 1], { ...clamp, easing: Easing.in(Easing.cubic) }) : 0;
  const k = Math.max(ki, ko);
  return <AbsoluteFill style={{ transform: `scale(${1 + 0.45 * ki + 0.5 * ko})`, filter: k > 0.02 ? `blur(${k * 9}px) brightness(${1 + 0.25 * k})` : undefined }}>{children}</AbsoluteFill>;
};

/** What the tools are for, as the agents see it (the art director's and scene designer's brief). */
/** Camera keyframes over time (s): scale, x/y (fractions of the frame), rotation (deg). Eased between keys. A plain
 *  building block (build list 6, F1): the look of what it moves through is the film's own. */
export type CamKey = { t: number; s?: number; x?: number; y?: number; r?: number };
export function camAt(keys: CamKey[], t: number): Required<Omit<CamKey, "t">> {
  const ks = [...keys].sort((a, b) => a.t - b.t);
  const v = (k: CamKey) => ({ s: k.s ?? 1, x: k.x ?? 0, y: k.y ?? 0, r: k.r ?? 0 });
  if (!ks.length) return { s: 1, x: 0, y: 0, r: 0 };
  if (t <= ks[0]!.t) return v(ks[0]!);
  for (let i = 1; i < ks.length; i++) if (t <= ks[i]!.t) {
    const a = v(ks[i - 1]!), b = v(ks[i]!), u = EASE_IN_OUT((t - ks[i - 1]!.t) / Math.max(1e-3, ks[i]!.t - ks[i - 1]!.t));
    return { s: a.s + (b.s - a.s) * u, x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, r: a.r + (b.r - a.r) * u };
  }
  return v(ks[ks.length - 1]!);
}
export const CameraPath: React.FC<{ keys: CamKey[]; depth?: number; origin?: [number, number]; children: React.ReactNode }> = ({ keys, depth = 1, origin = [0.5, 0.5], children }) => {
  const f = useCurrentFrame(); const { fps, width: W, height: H } = useVideoConfig();
  const c = camAt(keys, f / fps);
  return <AbsoluteFill style={{ transformOrigin: `${origin[0] * 100}% ${origin[1] * 100}%`, transform: `translate(${c.x * W * depth}px, ${c.y * H * depth}px) scale(${1 + (c.s - 1) * depth}) rotate(${c.r * depth}deg)` }}>{children}</AbsoluteFill>;
};

/** A real still made to move like a filmed shot: the photo split into depth planes (its background, softened, and the
 *  subject cut out at the place it stood — `box` from the cut-out tool), each plane following the same camera path at its
 *  own depth, so the subject travels against its background. Plain block: grade, colour and type stay the film's. */
export const Parallax: React.FC<{ bg: string; cut?: string; box?: [number, number, number, number]; aspect: number; keys: CamKey[]; near?: number; far?: number; bgFilter?: string; cutFilter?: string; extra?: React.ReactNode }> = (p) => {
  const { width: W, height: H } = useVideoConfig();
  // the photo fitted to cover the frame (with room to travel)
  const fw = Math.max(W, H * p.aspect) * 1.08, fh = fw / p.aspect;
  const plane = (child: React.ReactNode, depth: number, key: string) => <CameraPath key={key} keys={p.keys} depth={depth}><div style={{ position: "absolute", left: (W - fw) / 2, top: (H - fh) / 2, width: fw, height: fh }}>{child}</div></CameraPath>;
  const b = p.box ?? [0, 0, 1, 1];
  return <AbsoluteFill style={{ overflow: "hidden" }}>
    {plane(<Img src={src(p.bg)} style={{ width: "100%", height: "100%", objectFit: "fill", filter: p.bgFilter ?? "blur(3px)", transform: "scale(1.22)" }} />, p.far ?? 0.55, "bg")} {/* the far plane is oversized so the camera never travels past its edge */}
    {p.extra ? plane(p.extra, ((p.far ?? 0.55) + (p.near ?? 1.35)) / 2, "mid") : null}
    {p.cut ? plane(<Img src={src(p.cut)} style={{ position: "absolute", left: `${b[0] * 100}%`, top: `${b[1] * 100}%`, width: `${b[2] * 100}%`, height: `${b[3] * 100}%`, filter: p.cutFilter ?? "drop-shadow(0 18px 30px rgba(0,0,0,.55))" }} />, p.near ?? 1.35, "cut") : null}
  </AbsoluteFill>;
};

// ---- from Wirecard v7 (2026-11-26, footage first): the quiet devices the channel uses between its big words

/** A place or name line, the documentary way: a thin rule drawing out, mono caps beside it, an optional second line.
 *  Not a box or a label: it sits on the footage. Your font and colours. */
export const PlaceLine: React.FC<{ text: string; sub?: string; at: number; x: number; y: number; until?: number; font: string; color: string; subColor?: string; rule: string; size?: number }> = (p) => {
  const t = useCurrentFrame() / useVideoConfig().fps;
  const k = interpolate(t, [p.at, p.at + 0.5], [0, 1], { ...clamp, easing: EASE_OUT });
  const g = p.until !== undefined ? interpolate(t, [p.until - 0.25, p.until], [1, 0], clamp) : 1;
  if (k <= 0) return null;
  const z = p.size ?? 52;
  return <div style={{ position: "absolute", left: `${(p.x) * 100}%`, top: `${(p.y) * 100}%`, opacity: g }}>
    <div style={{ width: k * z * 5, height: Math.max(3, z / 10), background: p.rule, marginBottom: z * 0.27 }} />
    <div style={{ fontFamily: p.font, fontWeight: 600, fontSize: z, letterSpacing: "0.18em", color: p.color, opacity: k, textShadow: "0 2px 18px rgba(0,0,0,.95)" }}>{p.text}</div>
    {p.sub ? <div style={{ fontFamily: p.font, fontWeight: 500, fontSize: z * 0.58, letterSpacing: "0.26em", color: p.subColor ?? p.color, opacity: k, marginTop: z * 0.15, textShadow: "0 2px 14px rgba(0,0,0,.95)" }}>{p.sub}</div> : null}
  </div>;
};

/** A lit information board in a dark room (stock index, departures, scoreboard): glowing rows on a dot-pitch screen,
 *  seen at an angle; one row changes on cue (flickers, then shows its new text in its new colour). Your font and colours. */
export const LedBoard: React.FC<{ rows: Array<{ name: string; value?: string; to?: string; toColor?: string }>; swapAt?: number; font: string; color: string; up: string; down: string; room: string; panel: string; frame: string; size: number; columns?: number; tilt?: number }> = (p) => {
  const t = useCurrentFrame() / useVideoConfig().fps;
  const sw = p.swapAt !== undefined ? interpolate(t, [p.swapAt, p.swapAt + 0.35], [0, 1], clamp) : 0;
  const flick = sw > 0 && sw < 1 ? (Math.floor(t * 30) % 2 ? 0.2 : 1) : 1;
  return <AbsoluteFill style={{ background: p.room }}>
    <AbsoluteFill style={{ transform: `perspective(1600px) rotateY(${p.tilt}deg)`, transformOrigin: "30% 40%" }}>
      <div style={{ position: "absolute", left: "8%", top: "50%", width: "84%", transform: "translateY(-50%)", background: p.panel, border: `6px solid ${p.frame}`, padding: "28px 40px", columnCount: p.columns ?? 2, columnGap: 80 }}>
        {p.rows.map((r, i) => {
          const swapped = r.to !== undefined && sw >= 0.5;
          const c = swapped ? r.toColor ?? p.color : p.color;
          const v = r.value ?? "";
          const vc = v.trim().startsWith("-") ? p.down : p.up;
          return <div key={i} style={{ display: "flex", justifyContent: "space-between", fontFamily: p.font, fontWeight: 900, fontSize: p.size, letterSpacing: "0.04em", color: c, textShadow: `0 0 12px ${c}, 0 0 30px ${c}`, opacity: r.to !== undefined ? flick : 0.92, padding: "4px 0" }}>
            <span>{swapped ? r.to : r.name}</span>{v ? <span style={{ color: vc, textShadow: "0 0 10px currentColor" }}>{v}</span> : null}
          </div>;
        })}
      </div>
      <AbsoluteFill style={{ backgroundImage: "radial-gradient(circle, rgba(0,0,0,0) 0 1.6px, rgba(0,0,0,.55) 2.2px)", backgroundSize: "6px 6px" }} />
    </AbsoluteFill>
    <AbsoluteFill style={{ background: "radial-gradient(ellipse at 40% 45%, rgba(0,0,0,0) 40%, rgba(0,0,0,.75) 100%)" }} />
  </AbsoluteFill>;
};

/** A real photo printed and pinned into a scene (an evidence board, a wall), dropping in on cue, with a thread drawn
 *  to it. Put it over footage of the place it is pinned in. */
export const PinnedPrint: React.FC<{ src: string; at: number; right: number; top: number; w: number; pin: string; paper: string; thread?: { from: [number, number] }; filter: string }> = (p) => {
  const { fps, width: W, height: H } = useVideoConfig();
  const t = useCurrentFrame() / fps;
  const k = interpolate(t, [p.at, p.at + 0.4], [0, 1], { ...clamp, easing: EASE_OUT });
  const right = p.right, top = p.top, w = p.w;
  return <>
    <div style={{ position: "absolute", right: `${right * 100}%`, top: `${top * 100}%`, width: `${w * 100}%`, aspectRatio: "4 / 5", background: p.paper, padding: "1.2%", transform: `rotate(${4 - k * 2}deg) translateY(${(1 - k) * -60}px)`, opacity: k, boxShadow: "0 30px 60px rgba(0,0,0,.7)" }}>
      <div style={{ width: "100%", height: "100%", background: p.paper, overflow: "hidden" }}><Img src={src(p.src)} style={{ width: "120%", marginLeft: "-10%", filter: p.filter }} /></div>
      <div style={{ position: "absolute", left: "48%", top: -10, width: 22, height: 22, borderRadius: 11, background: p.pin, boxShadow: "0 4px 6px rgba(0,0,0,.6)" }} />
    </div>
    {p.thread ? <svg width="100%" height="100%" style={{ position: "absolute", inset: 0 }} viewBox={`0 0 ${W} ${H}`}><path d={`M ${W * (1 - right - w / 2)} ${H * (top - 0.01)} Q ${W * 0.55} ${H * 0.24} ${W * p.thread.from[0]} ${H * p.thread.from[1]}`} stroke={p.pin} strokeWidth="4" fill="none" strokeDasharray={`${k * W} ${W * 2}`} /></svg> : null}
  </>;
};

/** A beam of light sweeping across a print or a document on a dark wall (a torch, a passing car) — a still made to
 *  play. Lay it over the print's box. */
export const LightSweep: React.FC<{ from?: number; to?: number; len: number; dark?: number; light?: number }> = ({ from = -40, to = 140, len, dark = 0.55, light = 0.18 }) => {
  const t = useCurrentFrame() / useVideoConfig().fps;
  const x = interpolate(t, [0, len], [from, to], clamp);
  return <AbsoluteFill style={{ background: `linear-gradient(105deg, rgba(0,0,0,${dark}) ${x - 30}%, rgba(255,255,255,${light}) ${x}%, rgba(0,0,0,${dark}) ${x + 30}%)` }} />;
};

// ---- from Wirecard v7.1–v7.2 (2026-11-26): what the channel lays over its footage. A menu, never a recipe: each film
//      uses what its own story calls for (see packages/agents/skills/scenes.md "The channel's menu").

/** The subject arriving out of a broken signal: RGB split, jitter and tear lines settling into the picture over `len`
 *  seconds. For a shock or the first sight of a person — not a default opening. */
export const GlitchIn: React.FC<{ len?: number; from?: number; children: React.ReactNode }> = ({ len = 0.8, from = 0, children }) => {
  const { fps } = useVideoConfig(); const t = useCurrentFrame() / fps - from;
  const g = interpolate(t, [0, len], [1, 0], { ...clamp, easing: EASE_OUT });
  if (t < 0 || g <= 0.01) return <>{children}</>;
  const f = Math.floor(t * fps), j = (k: number) => (rnd(f, k) - 0.5) * 2;
  return <AbsoluteFill>
    <AbsoluteFill style={{ transform: `translateX(${j(1) * 40 * g}px)` }}>{children}</AbsoluteFill>
    <AbsoluteFill style={{ mixBlendMode: "screen", opacity: 0.7 * g, transform: `translateX(${18 * g + j(2) * 20 * g}px)`, filter: "sepia(1) saturate(6) hue-rotate(-50deg)" /* technique: the split channel IS the glitch */ }}>{children}</AbsoluteFill>
    <AbsoluteFill style={{ mixBlendMode: "screen", opacity: 0.7 * g, transform: `translateX(${-18 * g + j(3) * 20 * g}px)`, filter: "sepia(1) saturate(6) hue-rotate(170deg)" /* technique: the split channel IS the glitch */ }}>{children}</AbsoluteFill>
    {[0, 1, 2, 3].map((k) => <div key={k} style={{ position: "absolute", left: 0, right: 0, top: `${rnd(f, 10 + k) * 100}%`, height: `${2 + rnd(f, 20 + k) * 6}%`, background: "rgba(255,255,255,.12)", opacity: g, transform: `translateX(${j(4 + k) * 80}px)` }} />)}
  </AbsoluteFill>;
};

/** A real article (a screenshot of the cited source, never retyped) laid into the shot as a lit print, a marker sweeping
 *  the words that prove the line, its source and date under it. The claim shown, not only said. */
export const PressHeadline: React.FC<{ src: string; at: number; x: number; y: number; w: number; rot: number; mark?: { x: number; y: number; w: number; h: number; at: number }; markColor: string; source: string; sourceFont: string; sourceColor: string }> = (p) => {
  const { fps } = useVideoConfig(); const t = useCurrentFrame() / fps;
  const k = interpolate(t, [p.at, p.at + 0.45], [0, 1], { ...clamp, easing: EASE_OUT });
  const gl = interpolate(t, [p.at, p.at + 0.25], [1, 0], clamp);
  const mk = p.mark ? interpolate(t, [p.mark.at, p.mark.at + 0.5], [0, 1], { ...clamp, easing: EASE_OUT }) : 0;
  if (k <= 0) return null;
  return <div style={{ position: "absolute", left: `${p.x * 100}%`, top: `${p.y * 100}%`, width: `${p.w * 100}%`, transform: `translate(-50%, -50%) rotate(${p.rot}deg) scale(${0.94 + 0.06 * k}) translateX(${(rnd(Math.floor(t * fps), 3) - 0.5) * 60 * gl}px)`, opacity: k, boxShadow: "0 40px 80px rgba(0,0,0,.75)" }}>
    <Img src={src(p.src)} style={{ width: "100%", display: "block" }} />
    {p.mark ? <div style={{ position: "absolute", left: `${p.mark.x * 100}%`, top: `${p.mark.y * 100}%`, width: `${p.mark.w * mk * 100}%`, height: `${p.mark.h * 100}%`, background: p.markColor, opacity: 0.4, mixBlendMode: "multiply" }} /> : null}
    <div style={{ position: "absolute", left: 0, bottom: -46, fontFamily: p.sourceFont, fontWeight: 600, fontSize: 24, letterSpacing: "0.24em", color: p.sourceColor }}>{p.source}</div>
  </div>;
};

/** The film's signature object: one real object from THIS story (cut out), lit on a dark ground, with a surface whose
 *  content the scene controls (a terminal's screen, a phone, a ticket board, a stamp's face) — it returns two or three
 *  times and its meaning changes. `screen` is the surface quad in fractions of the cut-out (centre, size, rotation). */
export const SignatureObject: React.FC<{ src: string; aspect: number; w: number; screen?: { cx: number; cy: number; w: number; h: number; rot: number }; text?: string; textAt?: number; dieAt?: number; color: string; font: string; size?: number; keys?: CamKey[]; ground: string; grade: string; blink?: boolean }> = (p) => {
  const { fps, width: W } = useVideoConfig(); const t = useCurrentFrame() / fps;
  const c = camAt(p.keys ?? [{ t: 0, s: 1 }, { t: 3, s: 1.1 }], t);
  const on = interpolate(t, [p.textAt ?? 0.15, (p.textAt ?? 0.15) + 0.12], [0, 1], clamp) * (p.dieAt !== undefined ? interpolate(t, [p.dieAt, p.dieAt + 0.08, p.dieAt + 0.16, p.dieAt + 0.5], [1, 0.3, 0.8, 0], clamp) : 1);
  const bl = p.blink ? (Math.floor(t * 3) % 2 ? 1 : 0.55) : 1;
  const w = p.w * W, h = w / p.aspect;
  return <AbsoluteFill style={{ background: p.ground }}>
    <AbsoluteFill style={{ transform: `translate(${c.x}%, ${c.y}%) scale(${c.s}) rotate(${c.r}deg)` }}>
      <div style={{ position: "absolute", left: "50%", top: "50%", width: w, height: h, transform: "translate(-50%, -50%)" }}>
        <Img src={src(p.src)} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", filter: `${p.grade} drop-shadow(0 50px 60px rgba(0,0,0,.85))` }} />
        {p.screen && p.text ? <div style={{ position: "absolute", left: `${p.screen.cx * 100}%`, top: `${p.screen.cy * 100}%`, width: `${p.screen.w * 100}%`, height: `${p.screen.h * 100}%`, transform: `translate(-50%, -50%) rotate(${p.screen.rot}deg)`, boxShadow: `0 0 ${60 * on}px ${p.color}`, display: "flex", alignItems: "center", justifyContent: "center", borderRadius: 6 }}>
          <span style={{ fontFamily: p.font, fontWeight: 900, fontSize: p.size ?? 40, letterSpacing: "0.04em", color: p.color, opacity: on * bl, textShadow: `0 0 14px ${p.color}, 0 0 34px ${p.color}` }}>{p.text}</span>
        </div> : null}
      </div>
    </AbsoluteFill>
  </AbsoluteFill>;
};

/** One figure carried across several shots on its own layer (put it above the shots, in film time): it arrives, rides
 *  along (`path`: where it sits and how big, over time), and at `breakAt` falls apart letter by letter — the money that
 *  was never there. Your font, colour and glow. */
export const TravellingFigure: React.FC<{ text: string; at: number; path: Array<{ t: number; x: number; y: number; size: number }>; breakAt?: number; font: string; color: string; glow: string }> = (p) => {
  const { fps } = useVideoConfig(); const t = useCurrentFrame() / fps;
  const k = interpolate(t, [p.at, p.at + 0.45], [0, 1], { ...clamp, easing: EASE_OUT });
  if (k <= 0) return null;
  const pt = (key: "x" | "y" | "size") => { const ps = p.path; if (t <= ps[0]!.t) return ps[0]![key]; for (let i = 0; i < ps.length - 1; i++) if (t <= ps[i + 1]!.t) return interpolate(t, [ps[i]!.t, ps[i + 1]!.t], [ps[i]![key], ps[i + 1]![key]], { ...clamp, easing: EASE_IN_OUT }); return ps[ps.length - 1]![key]; };
  const br = p.breakAt !== undefined ? interpolate(t, [p.breakAt, p.breakAt + 1.2], [0, 1], clamp) : 0;
  const size = pt("size");
  return <div style={{ position: "absolute", left: `${pt("x") * 100}%`, top: `${pt("y") * 100}%`, transform: "translate(-50%,-50%)", display: "flex", whiteSpace: "pre" }}>
    {p.text.split("").map((ch, i) => { const d = Math.max(0, br * 1.7 - rnd(i, 1) * 0.7);
      return <span key={i} style={{ fontFamily: p.font, fontWeight: 900, fontSize: size, color: p.color, opacity: k * (1 - Math.min(1, d)), display: "inline-block", transform: `translate(${(rnd(i, 2) - 0.5) * d * 160}px, ${d * d * 520}px) rotate(${(rnd(i, 3) - 0.5) * d * 140}deg)`, filter: `blur(${(1 - k) * 12}px)`, textShadow: `0 0 ${size * 0.3}px ${p.glow}, 0 6px 30px rgba(0,0,0,.6)` }}>{ch}</span>; })}
  </div>;
};

/** A wall of screens: every cell shows `before` (pictures or one video in the centre), then from `flipAt` the cells turn
 *  to `after` one by one from the centre out while the camera pulls back — one person everywhere, a name in every
 *  headline. `cells` 3–7 a side. Ground and glow are the film's own. */
export const ScreenWall: React.FC<{ cells?: number; before: string[]; after: string[]; centreBefore?: string; centreAfter?: string; flipAt: number; keys?: CamKey[]; afterFilter?: string; beforeFilter?: string; glow: string; ground: string }> = (p) => {
  const { fps } = useVideoConfig(); const t = useCurrentFrame() / fps;
  const n = p.cells ?? 5, w = 100 / n, gap = 0.7, mid = Math.floor(n / 2);
  const c = camAt(p.keys ?? [{ t: 0, s: 3 }, { t: p.flipAt - 0.1, s: 2.6 }, { t: p.flipAt + 1.6, s: 1.08 }], t);
  const isV = (f: string) => /\.(mp4|webm|mov)$/i.test(f);
  const pic = (f: string, filter?: string, from?: number) => isV(f) ? (from !== undefined ? <Sequence from={Math.round(from * fps)} layout="none"><OffthreadVideo src={src(f)} muted style={{ width: "100%", height: "100%", objectFit: "cover", filter }} /></Sequence> : <OffthreadVideo src={src(f)} muted style={{ width: "100%", height: "100%", objectFit: "cover", filter }} />) : <Img src={src(f)} style={{ width: "100%", height: "100%", objectFit: "cover", filter }} />;
  return <AbsoluteFill style={{ background: p.ground, transform: `scale(${c.s}) translate(${c.x}%, ${c.y}%)` }}>
    {Array.from({ length: n * n }).map((_, i) => {
      const cx = i % n, cy = Math.floor(i / n), centre = cx === mid && cy === mid;
      const flipped = t > p.flipAt + Math.hypot(cx - mid, cy - mid) * 0.18 + rnd(i, 7) * 0.15;
      const f = centre ? (flipped ? p.centreAfter ?? p.after[0]! : p.centreBefore ?? p.before[0]!) : (flipped ? p.after[Math.floor(rnd(i, 8) * p.after.length)]! : p.before[i % p.before.length]!);
      return <div key={i} style={{ position: "absolute", left: `${cx * w + gap / 2}%`, top: `${cy * w + gap / 2}%`, width: `${w - gap}%`, height: `${w - gap}%`, overflow: "hidden", background: p.ground, boxShadow: `0 0 30px ${p.glow}` }}>
        {pic(f, flipped ? p.afterFilter : p.beforeFilter, centre && flipped ? p.flipAt : undefined)}
        <div style={{ position: "absolute", inset: 0, background: "repeating-linear-gradient(0deg, rgba(0,0,0,.22) 0 2px, rgba(0,0,0,0) 2px 4px)" }} />
      </div>;
    })}
  </AbsoluteFill>;
};

export { DepthPlate } from "./depth";
/**
 * Words set into footage with a light glow, settling in from a blur — one of the ways the channel puts words in the
 * picture, not the only one. It has no look of its own: font, size, case, colour and glow are required and come from
 * the film's world, set the way the channel set that kind of line. Times in seconds from the Sequence start.
 */
export const GlowCaption: React.FC<{ text: string; at?: number; until?: number; x: number; y: number; size: number; font: string; weight?: number; color: string; glow: string; upper: boolean; sub?: string; subFont?: string; subAt?: number; align?: "center" | "left"; /** 0–1: the glow buzzes and drops out like a neon tube (the channel's "March 1985") */ flicker?: number }> = (p) => {
  const f = useCurrentFrame(), { fps } = useVideoConfig();
  const t = f / fps, at = p.at ?? 0;
  const k = interpolate(t, [at, at + 0.45], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) });
  const g = p.until !== undefined ? interpolate(t, [p.until - 0.25, p.until], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) : 1;
  if (k <= 0) return null;
  const size = p.size, glow = p.glow, fl = p.flicker ? 1 - p.flicker * (rnd(Math.floor(f / 2), 3) > 0.82 ? 0.75 : rnd(f, 4) * 0.25) : 1;
  const ks = p.subAt !== undefined ? interpolate(t, [p.subAt, p.subAt + 0.35], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) : k;
  return (
    <div style={{ position: "absolute", left: `${p.x * 100}%`, top: `${p.y * 100}%`, transform: `translate(${p.align === "left" ? "0" : "-50%"}, -50%) translateY(${(1 - k) * 18 - (t - at) * 3}px)`, textAlign: p.align ?? "center", opacity: g, whiteSpace: "nowrap" }}>
      <div style={{ fontFamily: p.font, fontWeight: p.weight ?? 900, fontSize: size, lineHeight: 0.9, color: p.color, letterSpacing: `${(1 - k) * 0.35 + 0.01}em`, filter: `blur(${(1 - k) * 14}px)`, opacity: k * (0.55 + 0.45 * fl), textShadow: `0 0 ${size * 0.3 * fl}px ${glow}, 0 0 ${size * 0.07}px ${glow}, 0 6px 30px rgba(0,0,0,.6)`, textTransform: p.upper ? "uppercase" : "none" }}>{p.text}</div>
      {p.sub ? <div style={{ fontFamily: p.subFont ?? p.font, fontWeight: 600, fontSize: size * 0.16, letterSpacing: "0.32em", color: p.color, marginTop: size * 0.12, opacity: ks * 0.85, textTransform: p.upper ? "uppercase" : "none", textShadow: "0 2px 14px rgba(0,0,0,.95)" }}>{p.sub}</div> : null}
    </div>
  );
};
/** Footage dimmed so words over it read. `push` is the camera's scale range and is required: [1.12, 1.02] pulls out,
 *  [1.02, 1.12] pushes in — alternate it as the channel does. How far it is dimmed is the film's: our films came out darker than the
 *  channel's (2026-12-04), so there is no default. */
export const DarkPlate: React.FC<{ src: string; video?: boolean; trim?: number; dim: number; contrast?: number; push: [number, number]; len?: number; pos?: string }> = (p) => {
  const f = useCurrentFrame(), { fps, durationInFrames } = useVideoConfig();
  const len = (p.len ?? durationInFrames / fps) * fps;
  const [s0, s1] = p.push;
  const sc = interpolate(f, [0, len], [s0, s1], { extrapolateRight: "clamp", easing: Easing.inOut(Easing.sin) });
  const style: React.CSSProperties = { width: "100%", height: "100%", objectFit: "cover", objectPosition: p.pos ?? "50% 50%", transform: `scale(${sc})`, filter: `brightness(${p.dim}) contrast(${p.contrast ?? 1.12}) saturate(0.9)` };
  return <AbsoluteFill style={{ overflow: "hidden" }}>{p.video ? <OffthreadVideo src={src(p.src)} muted startFrom={Math.round((p.trim ?? 0) * fps)} style={style} /> : <Img src={src(p.src)} style={style} />}</AbsoluteFill>;
};

/**
 * Footage played on a screen in a room — one way the channel shows news or product footage being watched, when it does.
 * `room` is a real place of this film's own, blurred and dimmed behind the screen. Glow, tilt and the camera's scale
 * range are required: the film decides them.
 */
export const RoomScreen: React.FC<{ src: string; video?: boolean; trim?: number; room: string; roomVideo?: boolean; roomGrade: string; screenGrade: string; glow: string; frame: string; tilt: number; push: [number, number]; crop?: number; focus?: string }> = (p) => {
  const f = useCurrentFrame(), { fps, durationInFrames } = useVideoConfig();
  const push = interpolate(f, [0, durationInFrames], p.push, clamp);
  const fill: React.CSSProperties = { width: "100%", height: "100%", objectFit: "cover" };
  return (
    <AbsoluteFill style={{ perspective: 1800 }}>
      <AbsoluteFill style={{ filter: `${p.roomGrade} blur(6px)`, transform: `scale(${push})` }}>{p.roomVideo ? <OffthreadVideo src={src(p.room)} muted style={fill} /> : <Img src={src(p.room)} style={fill} />}</AbsoluteFill>
      <div style={{ position: "absolute", left: "15%", top: "10%", width: "68%", height: "64%", transform: `rotateY(${p.tilt}deg) rotateX(3deg) scale(${push})`, boxShadow: `0 0 90px ${p.glow}, 0 50px 120px rgba(0,0,0,.9)`, border: `14px solid ${p.frame}`, borderRadius: 10, overflow: "hidden" }}>
        {/* crop: zoom inside the screen (e.g. 1.35, focus "50% 0%") to frame out a broadcaster's burned-in caption or logo */}
        {p.video === false ? <Img src={src(p.src)} style={{ ...fill, filter: p.screenGrade, transform: `scale(${p.crop ?? 1})`, transformOrigin: p.focus ?? "50% 50%" }} /> : <OffthreadVideo src={src(p.src)} muted startFrom={Math.round((p.trim ?? 0) * fps)} style={{ ...fill, filter: p.screenGrade, transform: `scale(${p.crop ?? 1})`, transformOrigin: p.focus ?? "50% 50%" }} />}
        <AbsoluteFill style={{ background: "repeating-linear-gradient(0deg, rgba(0,0,0,.18) 0 2px, transparent 2px 4px)" }} />
      </div>
    </AbsoluteFill>
  );
};
/** A real photo as a print laid into footage rather than full frame on black. Border, angle and the camera's scale
 *  range are required: the film decides them. */
export const PhotoPrint: React.FC<{ src: string; w: number; rot: number; x: number; y: number; border: string; filter: string; push: [number, number] }> = (p) => {
  const f = useCurrentFrame(), { durationInFrames } = useVideoConfig();
  const k = interpolate(f, [0, 8], [0, 1], clamp), s = interpolate(f, [0, durationInFrames], p.push, clamp);
  return <AbsoluteFill><Img src={src(p.src)} style={{ position: "absolute", left: `${p.x * 100}%`, top: `${p.y * 100}%`, width: `${p.w * 100}%`, translate: "-50% -50%", border: `12px solid ${p.border}`, transform: `rotate(${p.rot}deg) scale(${s * (0.96 + 0.04 * k)})`, opacity: k, boxShadow: "0 50px 120px rgba(0,0,0,.9)", filter: p.filter }} /></AbsoluteFill>;
};

/**
 * Real photos in cells — a row, a grid, or a film strip that slides — the way the channel turns ordinary photos into a designed shot
 * (a contact sheet, 35 mm frames, a wall of prints). Where the group sits, its cells' shape and border, their grade and the
 * sprocket colour are the film's: nothing here has a place or a look of its own. `at` brings the cells in one after another.
 */
export const Frames: React.FC<{ items: string[]; layout: "row" | "grid" | "strip"; x: number; y: number; w: number; cols?: number; aspect: number; gap: number; radius: number; border: string; borderW: number; filter: string; at: number; step?: number; slide?: number; sprockets?: string; rot?: number }> = (p) => {
  const f = useCurrentFrame(), { fps, width: W } = useVideoConfig(), t = f / fps;
  const cols = p.layout === "grid" ? p.cols ?? 3 : p.items.length, rows = Math.ceil(p.items.length / cols);
  const cw = (p.w * W - p.gap * (cols - 1)) / cols, ch = cw / p.aspect;
  const shift = p.layout === "strip" ? (t - p.at) * (p.slide ?? 0) * W : 0;
  // a film strip's holes run along its edge, outside the picture (the border is the film)
  const hole = (k: number, top: boolean) => <div key={`${top}${k}`} style={{ position: "absolute", left: k * cw * 0.125 + cw * 0.03, [top ? "top" : "bottom"]: p.borderW * 0.25, width: cw * 0.055, height: p.borderW * 0.5, borderRadius: p.borderW * 0.08, background: p.sprockets }} />;
  return <div style={{ position: "absolute", left: `${p.x * 100}%`, top: `${p.y * 100}%`, width: p.w * W, height: rows * ch + (rows - 1) * p.gap, transform: `translate(-50%, -50%) rotate(${p.rot ?? 0}deg)` }}>
    {p.items.map((it, i) => {
      const k = interpolate(t, [p.at + i * (p.step ?? 0.12), p.at + i * (p.step ?? 0.12) + 0.35], [0, 1], { ...clamp, easing: EASE_OUT });
      const c = i % cols, r = Math.floor(i / cols);
      return <div key={i} style={{ position: "absolute", left: c * (cw + p.gap) - shift, top: r * (ch + p.gap), width: cw, height: ch, borderRadius: p.radius, overflow: "hidden", background: p.border, padding: p.borderW, boxSizing: "border-box", opacity: k, transform: `translateY(${(1 - k) * ch * 0.25}px) scale(${0.94 + 0.06 * k})`, boxShadow: "0 20px 50px rgba(0,0,0,.5)" }}>
        <Img src={src(it)} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block", borderRadius: Math.max(0, p.radius - p.borderW), filter: p.filter }} />
        {p.sprockets ? <>{Array.from({ length: 8 }, (_, h) => hole(h, true))}{Array.from({ length: 8 }, (_, h) => hole(h, false))}</> : null}
      </div>;
    })}
  </div>;
};

/**
 * A company's real logo arriving: growing into place out of a blur with a bloom, assembling from slices that snap together, or
 * catching a beam of light that sweeps across it. The logo is the real file (never redrawn); where it sits, its size, its light
 * colour and how it arrives are the film's.
 */
export const LogoReveal: React.FC<{ src: string; x: number; y: number; w: number; at: number; mode: "grow" | "slices" | "sweep"; light: string; slices?: number }> = (p) => {
  const f = useCurrentFrame(), { fps, width: W } = useVideoConfig(), t = f / fps;
  const k = interpolate(t, [p.at, p.at + (p.mode === "slices" ? 0.5 : 0.7)], [0, 1], { ...clamp, easing: EASE_OUT });
  if (k <= 0) return null;
  const w = p.w * W, logo = (style: React.CSSProperties = {}) => <Img src={src(p.src)} style={{ width: "100%", display: "block", ...style }} />;
  const box: React.CSSProperties = { position: "absolute", left: `${p.x * 100}%`, top: `${p.y * 100}%`, width: w, transform: "translate(-50%, -50%)" };
  const bloom = interpolate(t, [p.at + 0.2, p.at + 0.5, p.at + 1.3], [0, 1, 0.25], clamp);
  const glow = `drop-shadow(0 0 ${w * 0.04 * bloom}px ${p.light}) drop-shadow(0 0 ${w * 0.12 * bloom}px ${p.light})`;
  if (p.mode === "grow") return <div style={{ ...box, transform: `translate(-50%, -50%) scale(${0.72 + 0.28 * k})`, opacity: Math.min(1, k * 1.6), filter: `blur(${(1 - k) * 18}px) ${glow}` }}>{logo()}</div>;
  if (p.mode === "slices") {
    const n = p.slices ?? 7;
    return <div style={{ ...box, filter: glow }}>{logo({ visibility: "hidden" })}{Array.from({ length: n }, (_, i) => <div key={i} style={{ position: "absolute", inset: 0, clipPath: `inset(${(i / n) * 100}% 0 ${100 - ((i + 1) / n) * 100}% 0)`, transform: `translateX(${(1 - k) * (rnd(i, 11) - 0.5) * w * 0.9}px)`, opacity: Math.min(1, k * 2) }}>{logo()}</div>)}</div>;
  }
  // sweep: the logo is there; a band of the film's light crosses it, clipped to its own shape
  const band = interpolate(t, [p.at + 0.1, p.at + 1.1], [-0.4, 1.4], clamp);
  const m: React.CSSProperties = { WebkitMaskImage: `url(${src(p.src)})`, maskImage: `url(${src(p.src)})`, WebkitMaskSize: "100% 100%", maskSize: "100% 100%" };
  return <div style={{ ...box, opacity: Math.min(1, k * 2), filter: glow }}>{logo()}<div style={{ position: "absolute", inset: 0, ...m, background: `linear-gradient(105deg, transparent ${(band - 0.15) * 100}%, ${p.light} ${band * 100}%, transparent ${(band + 0.15) * 100}%)`, mixBlendMode: "screen" }} /></div>;
};

/**
 * A chart that draws itself on the voice: a line that runs out point by point, or bars that grow one after another, each value
 * labelled as it lands — how the channel shows a rise, a fall or a comparison. Real figures only (from the fact sheet). Where it sits,
 * its size, colours, typeface and how far it is drawn are the film's.
 */
export const Chart: React.FC<{ kind: "line" | "bars"; values: number[]; labels?: string[]; x: number; y: number; w: number; h: number; at: number; len: number; stroke: string; fill: string; axis: string; text: string; font: string; size: number; format?: (v: number) => string; max?: number }> = (p) => {
  const f = useCurrentFrame(), { fps, width: W, height: H } = useVideoConfig(), t = f / fps;
  const k = interpolate(t, [p.at, p.at + p.len], [0, 1], { ...clamp, easing: EASE_IN_OUT });
  if (t < p.at - 0.05) return null;
  const w = p.w * W, h = p.h * H, n = p.values.length, top = p.max ?? Math.max(...p.values) * 1.1;
  const X = (i: number) => (n === 1 ? w / 2 : (i / (n - 1)) * w), Y = (v: number) => h - (v / top) * h;
  const fmt = p.format ?? ((v: number) => v.toLocaleString("en-US"));
  const shown = k * (n - 1);
  const label = (i: number, v: number, cx: number, cy: number) => { const o = interpolate(shown, [i - 0.15, i + 0.1], [0, 1], clamp); return o > 0 ? <text key={`l${i}`} x={cx} y={cy - p.size * 0.5} textAnchor="middle" fontFamily={p.font} fontWeight={800} fontSize={p.size} fill={p.text} opacity={o}>{fmt(v)}</text> : null; };
  const base = <line x1={0} y1={h} x2={w} y2={h} stroke={p.axis} strokeWidth={3} />;
  const xs = (p.labels ?? []).map((l, i) => <text key={`x${i}`} x={p.kind === "bars" ? ((i + 0.5) / n) * w : X(i)} y={h + p.size * 1.3} textAnchor="middle" fontFamily={p.font} fontWeight={600} fontSize={p.size * 0.7} fill={p.axis}>{l}</text>);
  let body: React.ReactNode;
  if (p.kind === "line") {
    const pts = p.values.map((v, i) => [X(i), Y(v)] as const), whole = Math.floor(shown), part = shown - whole;
    const drawn = pts.slice(0, whole + 1).map(([a, b]) => `${a},${b}`);
    if (whole < n - 1) { const [a0, b0] = pts[whole]!, [a1, b1] = pts[whole + 1]!; drawn.push(`${a0 + (a1 - a0) * part},${b0 + (b1 - b0) * part}`); }
    const tip = drawn.at(-1)!.split(",").map(Number);
    body = <><polygon points={`0,${h} ${drawn.join(" ")} ${tip[0]},${h}`} fill={p.fill} /><polyline points={drawn.join(" ")} fill="none" stroke={p.stroke} strokeWidth={8} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={tip[0]} cy={tip[1]} r={12} fill={p.stroke} />{pts.map(([a, b], i) => (i <= shown + 0.05 ? label(i, p.values[i]!, a, b) : null))}</>;
  } else {
    const bw = (w / n) * 0.62;
    body = <>{p.values.map((v, i) => { const g = interpolate(shown, [i - 0.4, i + 0.4], [0, 1], { ...clamp, easing: EASE_OUT }), bh = (v / top) * h * g, cx = ((i + 0.5) / n) * w;
      return <g key={i}><rect x={cx - bw / 2} y={h - bh} width={bw} height={bh} fill={p.stroke} />{g > 0.95 ? label(i, v, cx, h - bh) : null}</g>; })}</>;
  }
  return <svg style={{ position: "absolute", left: p.x * W, top: p.y * H, overflow: "visible" }} width={w} height={h}>{base}{body}{xs}</svg>;
};

/**
 * A fast montage: real pictures one after another, each shorter than the last (from `first` to `last` seconds), so the run builds —
 * how the channel lists, piles up or speeds into a turn. Cuts are hard, or a flash of the film's light. Which pictures, their grade
 * and the pace are the film's. Times in seconds from the Sequence start.
 */
export const Montage: React.FC<{ items: Array<{ src: string; video?: boolean; trim?: number; pos?: string }>; first: number; last: number; filter: string; flash?: string; push?: number }> = (p) => {
  const f = useCurrentFrame(), { fps } = useVideoConfig(), t = f / fps, n = p.items.length;
  const durs = p.items.map((_, i) => p.first + (p.last - p.first) * (n === 1 ? 0 : i / (n - 1)));
  let start = 0, i = 0;
  while (i < n - 1 && t >= start + durs[i]!) { start += durs[i]!; i++; }
  const it = p.items[i]!, local = t - start, d = durs[i]!;
  const sc = 1 + (p.push ?? 0.06) * (local / d);
  const style: React.CSSProperties = { width: "100%", height: "100%", objectFit: "cover", objectPosition: it.pos ?? "50% 50%", transform: `scale(${sc})`, filter: p.filter };
  const fl = p.flash && i > 0 ? interpolate(local, [0, 0.05, 0.16], [0.9, 0.7, 0], clamp) : 0;
  return <AbsoluteFill style={{ overflow: "hidden" }}>
    {it.video ? <OffthreadVideo key={i} src={src(it.src)} muted startFrom={Math.round((it.trim ?? 0) * fps)} style={style} /> : <Img key={i} src={src(it.src)} style={style} />}
    {fl > 0.01 ? <AbsoluteFill style={{ background: p.flash, opacity: fl }} /> : null}
  </AbsoluteFill>;
};

/** How a thing leaves: sliding off with a blur, wiped away, or eroding into specks (`at` is when it starts going, `len` how long). */
export const Exit: React.FC<{ at: number; len: number; mode: "slide" | "wipe" | "erode"; dir?: 1 | -1; children: React.ReactNode }> = (p) => {
  const uid = React.useId();  // hooks first, before any early return
  const t = useCurrentFrame() / useVideoConfig().fps, k = interpolate(t, [p.at, p.at + p.len], [0, 1], { ...clamp, easing: Easing.in(Easing.cubic) });
  if (k >= 1) return null;
  if (k <= 0) return <AbsoluteFill>{p.children}</AbsoluteFill>;
  const d = p.dir ?? 1, id = `erode${uid.replace(/[^a-z0-9]/gi, "")}`;
  if (p.mode === "slide") return <AbsoluteFill style={{ transform: `translateX(${d * k * 60}%)`, filter: `blur(${k * 16}px)`, opacity: 1 - k * 0.6 }}>{p.children}</AbsoluteFill>;
  if (p.mode === "wipe") return <AbsoluteFill style={{ clipPath: d > 0 ? `inset(0 0 0 ${k * 100}%)` : `inset(0 ${k * 100}% 0 0)` }}>{p.children}</AbsoluteFill>;
  return <AbsoluteFill><svg width="0" height="0" style={{ position: "absolute" }}><filter id={id}><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="4" result="n" />
    <feComponentTransfer in="n" result="m"><feFuncA type="linear" slope="-6" intercept={String(6 * (1 - k) - 2.5)} /></feComponentTransfer><feComposite in="SourceGraphic" in2="m" operator="in" /></filter></svg>
    <AbsoluteFill style={{ filter: `url(#${id})`, transform: `translateY(${-k * 2}%)` }}>{p.children}</AbsoluteFill></AbsoluteFill>;
};

/** People as solid black shapes (or the film's colour): real cut-outs filled flat — a crowd, a queue, someone nameless. */
export const Silhouette: React.FC<{ items: Array<{ src: string; x: number; y: number; h: number; at?: number }>; colour: string; edge?: string }> = (p) => {
  const t = useCurrentFrame() / useVideoConfig().fps;
  return <>{p.items.map((it, i) => { const k = interpolate(t, [it.at ?? 0, (it.at ?? 0) + 0.35], [0, 1], { ...clamp, easing: EASE_OUT });
    const m = { WebkitMaskImage: `url(${src(it.src)})`, maskImage: `url(${src(it.src)})`, WebkitMaskSize: "contain", maskSize: "contain", WebkitMaskRepeat: "no-repeat", maskRepeat: "no-repeat", WebkitMaskPosition: "center bottom", maskPosition: "center bottom" } as React.CSSProperties;
    return <div key={i} style={{ position: "absolute", left: `${it.x * 100}%`, top: `${it.y * 100}%`, height: `${it.h * 100}%`, aspectRatio: "0.6", transform: `translate(-50%, -100%) translateY(${(1 - k) * 12}%)`, opacity: k, filter: p.edge ? `drop-shadow(0 0 6px ${p.edge})` : undefined }}>
      <div style={{ width: "100%", height: "100%", background: p.colour, ...m }} /></div>; })}</>;
};

/** A row of icons as a statistic — "1 in 4", "8 of 10": `of` icons, the first `filled` in the lit colour, popping in one by one. Icons are single-colour pictures, recoloured. */
export const Icons: React.FC<{ src: string; of: number; filled: number; x: number; y: number; w: number; cols?: number; at: number; step?: number; on: string; off: string; gap?: number }> = (p) => {
  const { fps, width: W } = useVideoConfig(), t = useCurrentFrame() / fps, cols = p.cols ?? p.of, g = p.gap ?? 0.2;
  const size = (p.w * W) / (cols + (cols - 1) * g);
  const m = { WebkitMaskImage: `url(${src(p.src)})`, maskImage: `url(${src(p.src)})`, WebkitMaskSize: "contain", maskSize: "contain", WebkitMaskRepeat: "no-repeat", maskRepeat: "no-repeat", WebkitMaskPosition: "center", maskPosition: "center" } as React.CSSProperties;
  return <div style={{ position: "absolute", left: `${p.x * 100}%`, top: `${p.y * 100}%`, width: p.w * W, transform: "translate(-50%, -50%)", display: "grid", gridTemplateColumns: `repeat(${cols}, ${size}px)`, gap: size * g }}>
    {Array.from({ length: p.of }, (_, i) => { const k = interpolate(t, [p.at + i * (p.step ?? 0.07), p.at + i * (p.step ?? 0.07) + 0.25], [0, 1], { ...clamp, easing: EASE_OUT });
      return <div key={i} style={{ width: size, height: size, background: i < p.filled ? p.on : p.off, ...m, transform: `scale(${0.4 + 0.6 * k})`, opacity: k }} />; })}</div>;
};

/** A transition of coloured bars sweeping across: they cover the old picture and pull off the new one. Colours, angle and count are the film's. */
export const BarWipe: React.FC<{ at: number; len: number; colours: string[]; angle: number; n?: number }> = (p) => {
  const { fps, width: W, height: H } = useVideoConfig(), t = useCurrentFrame() / fps, n = p.n ?? p.colours.length, D = Math.hypot(W, H);
  const k = (t - p.at) / p.len;
  if (k <= 0 || k >= 1) return null;
  return <AbsoluteFill style={{ overflow: "hidden" }}><div style={{ position: "absolute", left: "50%", top: "50%", width: D, height: D, transform: `translate(-50%, -50%) rotate(${p.angle}deg)` }}>
    {Array.from({ length: n }, (_, i) => { const lag = (i / n) * 0.35, a = interpolate(k, [lag, lag + 0.45], [0, 1], { ...clamp, easing: EASE_IN_OUT }), b = interpolate(k, [lag + 0.4, lag + 0.65], [0, 1], { ...clamp, easing: EASE_IN_OUT });
      return <div key={i} style={{ position: "absolute", left: 0, top: (i / n) * D, width: D, height: D / n + 1, background: p.colours[i % p.colours.length], transform: `scaleX(${a - b})`, transformOrigin: b > 0 ? "right" : "left" }} />; })}
  </div></AbsoluteFill>;
};

/** A hand-drawn mark drawing itself on: an arrow, a circle round something, an underline or a cross — wobbly like a pen. */
export const Scribble: React.FC<{ kind: "arrow" | "circle" | "underline" | "cross"; x: number; y: number; w: number; h?: number; rot?: number; at: number; len?: number; colour: string; width: number; seed?: number }> = (p) => {
  const { fps, width: W, height: H } = useVideoConfig(), t = useCurrentFrame() / fps, k = interpolate(t, [p.at, p.at + (p.len ?? 0.5)], [0, 1], { ...clamp, easing: EASE_OUT });
  if (k <= 0) return null;
  const w = p.w * W, h = (p.h ?? p.w * 0.4) * W, sd = p.seed ?? 1, j = (i: number) => (rnd(i, sd) - 0.5) * w * 0.03;
  let d = "";
  if (p.kind === "circle") { const pts = Array.from({ length: 26 }, (_, i) => { const a = (i / 24) * Math.PI * 2 - 0.6; return [w / 2 + Math.cos(a) * (w / 2 + j(i)), h / 2 + Math.sin(a) * (h / 2 + j(i + 40))]; }); d = `M ${pts.map((q) => q.join(" ")).join(" L ")}`; }
  if (p.kind === "underline") d = `M 0 ${h / 2} Q ${w * 0.3} ${h / 2 + j(1)} ${w * 0.55} ${h / 2 + j(2)} T ${w} ${h / 2 + j(3)}`;
  if (p.kind === "arrow") d = `M 0 ${h} Q ${w * 0.45} ${h * 0.95 + j(1)} ${w} ${h * 0.1} M ${w - w * 0.16} ${h * 0.08 + j(2)} L ${w} ${h * 0.1} L ${w * 0.95} ${h * 0.32 + j(3)}`;
  if (p.kind === "cross") d = `M 0 0 L ${w} ${h} M ${w} ${j(4)} L ${j(5)} ${h}`;
  return <svg style={{ position: "absolute", left: p.x * W, top: p.y * H, overflow: "visible", transform: `translate(-50%, -50%) rotate(${p.rot ?? 0}deg)` }} width={w} height={h}>
    <path d={d} fill="none" stroke={p.colour} strokeWidth={p.width} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray="1" strokeDashoffset={1 - k} /></svg>;
};

/** Letters arriving one at a time, as typed, with a cursor that blinks after. */
export const Typewriter: React.FC<{ text: string; at: number; cps: number; x: number; y: number; font: string; size: number; colour: string; cursor?: string; align?: "left" | "center" }> = (p) => {
  const t = useCurrentFrame() / useVideoConfig().fps, n = Math.max(0, Math.min(p.text.length, Math.floor((t - p.at) * p.cps)));
  if (t < p.at) return null;
  const blink = n >= p.text.length ? Math.floor(t * 2) % 2 === 0 : true;
  return <div style={{ position: "absolute", left: `${p.x * 100}%`, top: `${p.y * 100}%`, transform: `translate(${p.align === "center" ? "-50%" : "0"}, -50%)`, fontFamily: p.font, fontSize: p.size, color: p.colour, whiteSpace: "pre" }}>
    {p.text.slice(0, n)}<span style={{ visibility: "hidden" }}>{p.text.slice(n)}</span>{p.cursor ? <span style={{ position: "absolute", marginLeft: -p.text.slice(n).length * p.size * 0.6, opacity: blink ? 1 : 0, color: p.cursor }}>▌</span> : null}</div>;
};

/** Two pictures side by side — a contrast, a before and after, two rivals — split straight, on a slant, or torn, sliding in from both sides. */
export const Split: React.FC<{ left: React.ReactNode; right: React.ReactNode; at: number; edge: "straight" | "slant" | "torn"; line: string; lineW: number; slant?: number }> = (p) => {
  const t = useCurrentFrame() / useVideoConfig().fps, k = interpolate(t, [p.at, p.at + 0.5], [0, 1], { ...clamp, easing: EASE_OUT }), s = p.edge === "slant" ? p.slant ?? 8 : 0;
  const torn = Array.from({ length: 24 }, (_, i) => `${50 + (rnd(i, 3) - 0.5) * 3}% ${(i / 23) * 100}%`).join(", ");
  const L = p.edge === "torn" ? `polygon(0 0, ${torn}, 0 100%)` : `polygon(0 0, ${50 + s}% 0, ${50 - s}% 100%, 0 100%)`;
  const R = p.edge === "torn" ? `polygon(100% 0, ${torn}, 100% 100%)` : `polygon(${50 + s}% 0, 100% 0, 100% 100%, ${50 - s}% 100%)`;
  return <AbsoluteFill>
    <AbsoluteFill style={{ clipPath: L, transform: `translateX(${(k - 1) * 50}%)` }}>{p.left}</AbsoluteFill>
    <AbsoluteFill style={{ clipPath: R, transform: `translateX(${(1 - k) * 50}%)` }}>{p.right}</AbsoluteFill>
    {p.edge !== "torn" && k > 0.95 ? <svg style={{ position: "absolute", inset: 0 }} width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none"><line x1={50 + s} y1={0} x2={50 - s} y2={100} stroke={p.line} strokeWidth={p.lineW} vectorEffect="non-scaling-stroke" /></svg> : null}
  </AbsoluteFill>;
};

/** A real map drawn from geographic data (GeoJSON from Library/maps, copied into public/): the region's countries, the ones named lit,
 *  and pins dropping where things happened, with their labels. Region, colours, type and pins are the film's. */
export const MapPins: React.FC<{ geo: string; box: [number, number, number, number]; land: string; border: string; lit?: string[]; litFill?: string; pins?: Array<{ lon: number; lat: number; label?: string; at: number }>; pin: string; font: string; size: number; text: string }> = (p) => {
  const { fps, width: W, height: H } = useVideoConfig(), t = useCurrentFrame() / fps;
  const [geo, setGeo] = useState<{ features: Array<{ properties: Record<string, string>; geometry: { type: string; coordinates: number[][][] | number[][][][] } }> } | null>(null);
  const [hold] = useState(() => delayRender(`map ${p.geo}`));
  useEffect(() => { fetch(src(p.geo)).then((r) => r.json()).then((j) => { setGeo(j); continueRender(hold); }).catch(() => continueRender(hold)); }, [p.geo, hold]);
  if (!geo) return null;
  const [x0, y0, x1, y1] = p.box, kx = W / (x1 - x0), ky = H / (y1 - y0), sc = Math.min(kx, ky), ox = (W - (x1 - x0) * sc) / 2, oy = (H - (y1 - y0) * sc) / 2;
  const P = (lon: number, lat: number): [number, number] => [ox + (lon - x0) * sc, oy + (y1 - lat) * sc];
  const ring = (r: number[][]) => `M ${r.map(([a, b]) => P(a!, b!).join(" ")).join(" L ")} Z`;
  const name = (f: { properties: Record<string, string> }) => f.properties.NAME ?? f.properties.ADMIN ?? f.properties.name ?? "";
  return <svg style={{ position: "absolute", inset: 0 }} width={W} height={H}>
    {geo.features.map((f, i) => { const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates as number[][][]] : (f.geometry.coordinates as number[][][][]); const lit = p.lit?.includes(name(f));
      return <path key={i} d={polys.map((pl) => pl.map(ring).join(" ")).join(" ")} fill={lit ? p.litFill ?? p.pin : p.land} stroke={p.border} strokeWidth={1.2} fillRule="evenodd" />; })}
    {(p.pins ?? []).map((q, i) => { const [x, y] = P(q.lon, q.lat), k = interpolate(t, [q.at, q.at + 0.35], [0, 1], { ...clamp, easing: EASE_OUT }); if (k <= 0) return null;
      return <g key={`p${i}`} transform={`translate(${x}, ${y - (1 - k) * 40})`} opacity={k}><circle r={p.size * 0.32} fill={p.pin} /><circle r={p.size * 0.32 + 10 * (1 - k)} fill="none" stroke={p.pin} strokeWidth={3} opacity={1 - k} />
        {q.label ? <text x={p.size * 0.6} y={p.size * 0.35} fontFamily={p.font} fontSize={p.size} fontWeight={800} fill={p.text}>{q.label}</text> : null}</g>; })}
  </svg>;
};

/** A picture as a torn piece of paper laid into the frame: ragged edges, the paper's own colour showing at the tear. */
export const TornPaper: React.FC<{ x: number; y: number; w: number; aspect: number; rot: number; paper: string; at: number; seed?: number; children: React.ReactNode }> = (p) => {
  const { fps, width: W } = useVideoConfig(), t = useCurrentFrame() / fps, k = interpolate(t, [p.at, p.at + 0.35], [0, 1], { ...clamp, easing: EASE_OUT }), sd = p.seed ?? 2;
  if (k <= 0) return null;
  const edge = (n: number, f: (i: number, r: number) => string) => Array.from({ length: n }, (_, i) => f(i, rnd(i, sd)));
  const torn = (a: number) => [...edge(14, (i, r) => `${(i / 13) * 100}% ${a + r * 3}%`), ...edge(10, (i, r) => `${100 - a - r * 2.5}% ${(i / 9) * 100}%`), ...edge(14, (i, r) => `${100 - (i / 13) * 100}% ${100 - a - r * 3}%`), ...edge(10, (i, r) => `${a + r * 2.5}% ${100 - (i / 9) * 100}%`)].join(", ");
  const w = p.w * W;
  return <div style={{ position: "absolute", left: `${p.x * 100}%`, top: `${p.y * 100}%`, width: w, height: w / p.aspect, transform: `translate(-50%, -50%) rotate(${p.rot}deg) scale(${0.92 + 0.08 * k})`, opacity: k, filter: "drop-shadow(0 18px 24px rgba(0,0,0,.55))" }}>
    <div style={{ position: "absolute", inset: 0, background: p.paper, clipPath: `polygon(${torn(0)})` }} />
    <div style={{ position: "absolute", inset: 0, clipPath: `polygon(${torn(2.5)})`, overflow: "hidden" }}>{p.children}</div>
  </div>;
};

/** Focus pulling from one layer to another: what is wrapped goes from blurred to sharp (or back) over a time. */
export const RackFocus: React.FC<{ at: number; len: number; from: number; to: number; children: React.ReactNode }> = (p) => {
  const t = useCurrentFrame() / useVideoConfig().fps, b = interpolate(t, [p.at, p.at + p.len], [p.from, p.to], { ...clamp, easing: EASE_IN_OUT });
  return <AbsoluteFill style={{ filter: b > 0.2 ? `blur(${b}px)` : undefined }}>{p.children}</AbsoluteFill>;
};

/** A glowing outline — a frame, a ring, a rounded box — round a portrait, a logo or words, drawing on and buzzing like neon. */
export const NeonFrame: React.FC<{ shape: "box" | "ring"; x: number; y: number; w: number; h: number; colour: string; width: number; at: number; flicker?: number }> = (p) => {
  const { fps, width: W, height: H } = useVideoConfig(), f = useCurrentFrame(), t = f / fps, k = interpolate(t, [p.at, p.at + 0.5], [0, 1], { ...clamp, easing: EASE_OUT });
  if (k <= 0) return null;
  const fl = p.flicker ? 1 - p.flicker * (rnd(Math.floor(f / 2), 5) > 0.85 ? 0.7 : rnd(f, 6) * 0.2) : 1, w = p.w * W, h = p.h * H;
  const per = p.shape === "ring" ? Math.PI * (w + h) / 2 : 2 * (w + h);
  return <svg style={{ position: "absolute", left: p.x * W - w / 2, top: p.y * H - h / 2, overflow: "visible", filter: `drop-shadow(0 0 ${p.width * 2}px ${p.colour}) drop-shadow(0 0 ${p.width * 6}px ${p.colour})`, opacity: 0.55 + 0.45 * fl }} width={w} height={h}>
    {p.shape === "ring" ? <ellipse cx={w / 2} cy={h / 2} rx={w / 2} ry={h / 2} fill="none" stroke={p.colour} strokeWidth={p.width} strokeDasharray={per} strokeDashoffset={per * (1 - k)} />
      : <rect x={0} y={0} width={w} height={h} rx={p.width * 3} fill="none" stroke={p.colour} strokeWidth={p.width} strokeDasharray={per} strokeDashoffset={per * (1 - k)} />}</svg>;
};

/** A caption whose words light up as they are spoken (word times from timed-script.json). */
export const Karaoke: React.FC<{ words: Array<{ text: string; at: number }>; x: number; y: number; font: string; size: number; base: string; lit: string; until?: number; box?: string; align?: "left" | "center" }> = (p) => {
  const t = useCurrentFrame() / useVideoConfig().fps;
  if (!p.words.length || t < p.words[0]!.at - 0.15 || (p.until !== undefined && t > p.until)) return null;
  return <div style={{ position: "absolute", left: `${p.x * 100}%`, top: `${p.y * 100}%`, transform: `translate(${p.align === "left" ? "0" : "-50%"}, -50%)`, fontFamily: p.font, fontSize: p.size, fontWeight: 800, background: p.box, padding: p.box ? `${p.size * 0.15}px ${p.size * 0.35}px` : 0, whiteSpace: "nowrap" }}>
    {p.words.map((w, i) => <span key={i} style={{ color: t >= w.at ? p.lit : p.base, marginRight: p.size * 0.25, transition: "none" }}>{w.text}</span>)}</div>;
};

/** A photo printed as a halftone, the way a newspaper prints it: the picture read cell by cell, a dot of ink in each sized by how dark the
 *  cell is, on the paper's colour (a still; drawn once). Ink, paper, dot size and screen angle are the film's. */
export const Halftone: React.FC<{ src: string; ink: string; paper: string; dot: number; angle: number; pos?: string }> = (p) => {
  const { width: W, height: H } = useVideoConfig();
  const ref = React.useRef<HTMLCanvasElement>(null);
  const [hold] = useState(() => delayRender(`halftone ${p.src}`));
  useEffect(() => {
    const im = new Image(); im.crossOrigin = "anonymous";
    im.onload = () => {
      const c = ref.current!, g = c.getContext("2d")!, off = document.createElement("canvas"), og = off.getContext("2d", { willReadFrequently: true })!;
      off.width = W; off.height = H;
      const sc = Math.max(W / im.width, H / im.height), dw = im.width * sc, dh = im.height * sc;   // cover, like the film's other pictures
      og.drawImage(im, (W - dw) / 2, (H - dh) / 2, dw, dh);
      const px = og.getImageData(0, 0, W, H).data;
      g.fillStyle = p.paper; g.fillRect(0, 0, W, H); g.fillStyle = p.ink;
      const a = (p.angle * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a), R = Math.hypot(W, H);
      for (let u = -R; u < R; u += p.dot) for (let v = -R; v < R; v += p.dot) {
        const x = W / 2 + u * ca - v * sa, y = H / 2 + u * sa + v * ca;
        if (x < -p.dot || y < -p.dot || x > W + p.dot || y > H + p.dot) continue;
        const xi = Math.min(W - 1, Math.max(0, Math.round(x))), yi = Math.min(H - 1, Math.max(0, Math.round(y))), o = (yi * W + xi) * 4;
        const lum = (0.2126 * px[o]! + 0.7152 * px[o + 1]! + 0.0722 * px[o + 2]!) / 255;
        const r = (p.dot / 2) * Math.sqrt(1 - lum) * 1.15;
        if (r > 0.3) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
      }
      continueRender(hold);
    };
    im.onerror = () => continueRender(hold);
    im.src = src(p.src);
  }, [p.src, p.ink, p.paper, p.dot, p.angle, W, H, hold]);
  return <canvas ref={ref} width={W} height={H} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} />;
};

// ---- the finish: what makes a frame look made, not assembled (the channel's frames, 2026-12-05: a pool of light behind the subject,
// glow on what is bright, particles in the air, film grain, depth, nothing frozen). Every amount and colour is the film's own.

/** Light in the scene: a soft pool behind the subject, rays turning slowly out of it if wanted, and the frame's edges sinking into dark. */
export const LightPool: React.FC<{ x: number; y: number; size: number; colour: string; strength: number; vignette: number; rays?: number; raysTurn?: number }> = (p) => {
  const t = useCurrentFrame() / useVideoConfig().fps;
  return <AbsoluteFill style={{ pointerEvents: "none" }}>
    <AbsoluteFill style={{ background: `radial-gradient(ellipse ${p.size * 100}% ${p.size * 80}% at ${p.x * 100}% ${p.y * 100}%, ${p.colour} 0%, transparent 70%)`, mixBlendMode: "screen", opacity: p.strength }} />
    {p.rays ? <AbsoluteFill style={{ background: `repeating-conic-gradient(from ${(p.raysTurn ?? 4) * t}deg at ${p.x * 100}% ${p.y * 100}%, ${p.colour} 0deg 2deg, transparent 2deg ${360 / p.rays}deg)`, WebkitMaskImage: `radial-gradient(ellipse ${p.size * 120}% ${p.size * 100}% at ${p.x * 100}% ${p.y * 100}%, #000 0%, transparent 75%)`, maskImage: `radial-gradient(ellipse ${p.size * 120}% ${p.size * 100}% at ${p.x * 100}% ${p.y * 100}%, #000 0%, transparent 75%)`, mixBlendMode: "screen", opacity: p.strength * 0.45, filter: "blur(6px)" }} /> : null}
    <AbsoluteFill style={{ background: `radial-gradient(ellipse 75% 70% at 50% 50%, transparent 45%, rgba(0,0,0,${p.vignette}) 100%)` }} />
  </AbsoluteFill>;
};

/** A soft bloom round what is bright in what it wraps (type, a logo, a lit object): a blurred, lifted copy laid over by its light. */
export const Bloom: React.FC<{ radius: number; strength: number; children: React.ReactNode }> = (p) => <AbsoluteFill>
  <AbsoluteFill>{p.children}</AbsoluteFill>
  <AbsoluteFill style={{ filter: `blur(${p.radius}px) brightness(1.4) contrast(1.3)`, mixBlendMode: "screen", opacity: p.strength, pointerEvents: "none" }}>{p.children}</AbsoluteFill>
</AbsoluteFill>;

/** Film texture: grain that changes every frame, and, if wanted, specks of dust and the odd scratch. */
export const Grain: React.FC<{ strength: number; size: number; dust?: number; scratches?: number; scratchColour?: string }> = (p) => {
  const f = useCurrentFrame(), { width: W, height: H } = useVideoConfig(), id = `grain${React.useId().replace(/[^a-z0-9]/gi, "")}`;
  return <AbsoluteFill style={{ pointerEvents: "none" }}>
    <svg width={W} height={H} style={{ position: "absolute", inset: 0, mixBlendMode: "overlay", opacity: p.strength }}>
      <filter id={id}><feTurbulence type="fractalNoise" baseFrequency={1 / p.size} numOctaves={2} seed={f % 97} /><feColorMatrix type="saturate" values="0" /></filter> {/* technique: grain carries no colour */}
      <rect width={W} height={H} filter={`url(#${id})`} /></svg>
    {p.dust ? <svg width={W} height={H} style={{ position: "absolute", inset: 0 }}>{Array.from({ length: p.dust }, (_, i) => rnd(f, i) > 0.55 ? <circle key={i} cx={rnd(f + i, 1) * W} cy={rnd(f + i, 2) * H} r={0.8 + rnd(f + i, 3) * 2.2} fill={rnd(i, f) > 0.5 ? "rgba(255,255,255,.55)" : "rgba(0,0,0,.6)"} /> : null)}
      {Array.from({ length: p.scratches ?? 0 }, (_, i) => rnd(f, 30 + i) > 0.6 ? <line key={`s${i}`} x1={rnd(f + i, 4) * W} y1={0} x2={rnd(f + i, 4) * W + (rnd(f, i) - 0.5) * 6} y2={H} stroke={p.scratchColour} strokeWidth={1} /> : null)}</svg> : null}
  </AbsoluteFill>;
};

/** Particles in the air — embers rising, dust drifting, ash falling — each its own size, speed and depth, catching the light. Size and glow are in
 * thousandths of the frame width (so a particle looks the same at any render size). */
export const Embers: React.FC<{ n: number; colour: string; size: number; speed: number; dir: "up" | "down" | "drift"; glow: number; seed?: number; area?: [number, number, number, number] }> = (p) => {
  const t = useCurrentFrame() / useVideoConfig().fps, { width: W, height: H } = useVideoConfig(), sd = p.seed ?? 1, [ax, ay, aw, ah] = p.area ?? [0, 0, 1, 1];
  return <svg width={W} height={H} style={{ position: "absolute", inset: 0, pointerEvents: "none", overflow: "visible" }}>
    {Array.from({ length: p.n }, (_, i) => {
      const z = 0.35 + rnd(i, sd) * 0.65, sp = p.speed * z * H * 0.08, x0 = (ax + rnd(i, sd + 1) * aw) * W, y0 = (ay + rnd(i, sd + 2) * ah) * H;
      const travel = p.dir === "up" ? -sp * t : p.dir === "down" ? sp * t : Math.sin(t * 0.7 + i) * sp * 0.4;
      const y = ((((y0 + travel) % (H * ah)) + H * ah) % (H * ah)) + ay * H, x = x0 + Math.sin(t * (0.6 + rnd(i, sd + 3)) + i) * W * 0.01 * z;
      const u = W / 1000, r = p.size * u * z * (0.6 + rnd(i, sd + 4) * 0.8), tw = 0.55 + 0.45 * Math.sin(t * (2 + rnd(i, sd + 5) * 3) + i);
      return <circle key={i} cx={x} cy={y} r={r} fill={p.colour} opacity={tw * z} style={{ filter: p.glow ? `drop-shadow(0 0 ${p.glow * u * z}px ${p.colour})` : undefined }} />;
    })}</svg>;
};

/** What it wraps laid on a plane in 3D — tilted away like a screen, a table or a chart floor — with focus falling off into the distance. */
export const Plane3D: React.FC<{ rotX: number; rotY: number; z?: number; focusAt: number; blur: number; children: React.ReactNode }> = (p) => {
  const { width: W } = useVideoConfig(), farMask = `linear-gradient(${p.rotX >= 0 ? 180 : 0}deg, #000 0%, transparent ${p.focusAt * 100}%)`;
  const plane = (style: React.CSSProperties) => <AbsoluteFill style={{ transform: `rotateX(${p.rotX}deg) rotateY(${p.rotY}deg) translateZ(${p.z ?? 0}px)`, ...style }}>{p.children}</AbsoluteFill>;
  return <AbsoluteFill style={{ perspective: W * 1.1 }}>
    {plane({})}
    {plane({ filter: `blur(${p.blur}px)`, WebkitMaskImage: farMask, maskImage: farMask })}
  </AbsoluteFill>;
};

/** A clean cut-out edge: the matte pulled in by `choke` pixels and softened by `soft`, so no pale fringe or halo of the old
 *  background shows round hair, ears and shoulders (three of three judges named the halo on our test intro, 2026-12-05). */
export const CleanEdge: React.FC<{ choke: number; soft: number; children: React.ReactNode }> = (p) => {
  const id = `edge${React.useId().replace(/[^a-z0-9]/gi, "")}`;
  return <AbsoluteFill>
    <svg width="0" height="0" style={{ position: "absolute" }}><filter id={id} x="-5%" y="-5%" width="110%" height="110%">
      <feMorphology in="SourceAlpha" operator="erode" radius={p.choke} result="in" /><feGaussianBlur in="in" stdDeviation={p.soft} result="matte" />
      <feComposite in="SourceGraphic" in2="matte" operator="in" />
    </filter></svg>
    <AbsoluteFill style={{ filter: `url(#${id})` }}>{p.children}</AbsoluteFill>
  </AbsoluteFill>;
};

/** Nothing frozen: it arrives with a small overshoot and then keeps breathing — a slow drift, a turn, a swell — as the channel's layers do. */
export const Float: React.FC<{ at: number; from: number; drift: number; turn: number; swell: number; period: number; children: React.ReactNode }> = (p) => {
  const t = useCurrentFrame() / useVideoConfig().fps, k = interpolate(t, [p.at, p.at + 0.6], [0, 1], { ...clamp, easing: Easing.out(Easing.back(1.6)) }), w = (t - p.at) / p.period;
  if (t < p.at) return null;
  const s = (p.from + (1 - p.from) * k) * (1 + p.swell * Math.sin(w * Math.PI * 2));
  return <AbsoluteFill style={{ transform: `translate(${Math.sin(w * Math.PI * 2) * p.drift}%, ${Math.cos(w * Math.PI * 1.3) * p.drift * 0.6}%) rotate(${Math.sin(w * Math.PI * 1.7) * p.turn}deg) scale(${s})`, opacity: Math.min(1, k * 1.5) }}>{p.children}</AbsoluteFill>;
};

/**
 * A colour world: everything inside is turned into the film's own tones — its shadows, its colour in the middle, its light (the
 * channel keeps its blacks deep and its highlights near white, with the colour in between) — mixed back with the original by `amount`. The channel gives a film or a part of it one strong colour that runs through its
 * pictures, frames and titles (Chanel magenta, Gucci green, Tencent red on black); our films ran one brown grade over everything
 * (owner, 2026-12-04). Shadow, colour, light and amount are required: they come from the subject's own things, never from an earlier film.
 */
export const Tint: React.FC<{ shadow: string; colour: string; light: string; amount: number; children: React.ReactNode }> = (p) => {
  const id = `tint${React.useId().replace(/[^a-z0-9]/gi, "")}`;
  const rgb = (c: string) => { const h = c.replace("#", ""); const x = h.length === 3 ? h.split("").map((d) => d + d).join("") : h; return [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16) / 255); };
  const [a, m, b] = [rgb(p.shadow), rgb(p.colour), rgb(p.light)];
  const table = (i: number) => `${a[i]!} ${m[i]!} ${b[i]!}`;
  return <AbsoluteFill>
    <svg width="0" height="0" style={{ position: "absolute" }}><filter id={id} colorInterpolationFilters="sRGB">
      <feColorMatrix in="SourceGraphic" type="matrix" values="0.2126 0.7152 0.0722 0 0  0.2126 0.7152 0.0722 0 0  0.2126 0.7152 0.0722 0 0  0 0 0 1 0" result="grey" />
      <feComponentTransfer in="grey" result="duo"><feFuncR type="table" tableValues={table(0)} /><feFuncG type="table" tableValues={table(1)} /><feFuncB type="table" tableValues={table(2)} /></feComponentTransfer>
      <feComposite in="duo" in2="SourceGraphic" operator="arithmetic" k1="0" k2={String(p.amount)} k3={String(1 - p.amount)} k4="0" />
    </filter></svg>
    <AbsoluteFill style={{ filter: `url(#${id})` }}>{p.children}</AbsoluteFill>
  </AbsoluteFill>;
};

/**
 * Words on a shape: a strip behind the line, a skewed tape, a tight box, or a name plate (a name with a smaller role under it). The
 * shape draws across first, then the words arrive on it — how the channel introduces people and sets dates, quotes and places on
 * screen. Shape, colours, font, size and case are required: they are the film's.
 */
export const Label: React.FC<{ text: string; sub?: string; at: number; until?: number; x: number; y: number; shape: "strip" | "tape" | "box" | "plate"; fill: string; color: string; font: string; size: number; upper: boolean; weight?: number; subColor?: string; subFill?: string; subFont?: string; tilt?: number; align?: "left" | "center" | "right" }> = (p) => {
  const f = useCurrentFrame(), { fps } = useVideoConfig(), t = f / fps;
  const draw = interpolate(t, [p.at, p.at + 0.28], [0, 1], { ...clamp, easing: EASE_OUT });
  const words = interpolate(t, [p.at + 0.12, p.at + 0.42], [0, 1], { ...clamp, easing: EASE_OUT });
  const out = p.until !== undefined ? interpolate(t, [p.until - 0.2, p.until], [1, 0], clamp) : 1;
  if (draw <= 0 || out <= 0) return null;
  const pad = p.shape === "box" ? [p.size * 0.12, p.size * 0.22] : [p.size * 0.18, p.size * 0.45];
  const skew = p.shape === "tape" ? -8 : 0, from = p.align === "right" ? "right" : "left";
  const line = (text: string, size: number, fill: string, color: string, font: string, weight: number, d: number, w: number) => <div style={{ position: "relative", display: "inline-block", alignSelf: p.align === "right" ? "flex-end" : p.align === "center" ? "center" : "flex-start" }}>
    <div style={{ position: "absolute", inset: 0, background: fill, transform: `skewX(${skew}deg) scaleX(${d})`, transformOrigin: from, borderRadius: p.shape === "plate" ? size * 0.12 : 0, boxShadow: p.shape === "plate" ? "0 10px 30px rgba(0,0,0,.45)" : undefined }} />
    <div style={{ position: "relative", padding: `${pad[0]}px ${pad[1]}px`, fontFamily: font, fontWeight: weight, fontSize: size, lineHeight: 1, color, whiteSpace: "nowrap", textTransform: p.upper ? "uppercase" : "none", opacity: w, transform: `translateY(${(1 - w) * size * 0.35}px)`, clipPath: `inset(0 ${(1 - d) * 100}% 0 0)` }}>{text}</div>
  </div>;
  return <div style={{ position: "absolute", left: `${p.x * 100}%`, top: `${p.y * 100}%`, transform: `translate(${p.align === "center" ? "-50%" : p.align === "right" ? "-100%" : "0"}, -50%) rotate(${p.tilt ?? 0}deg)`, display: "flex", flexDirection: "column", gap: p.size * 0.08, opacity: out }}>
    {line(p.text, p.size, p.fill, p.color, p.font, p.weight ?? 800, draw, words)}
    {p.sub ? line(p.sub, p.size * 0.48, p.subFill ?? p.fill, p.subColor ?? p.color, p.subFont ?? p.font, 600, interpolate(t, [p.at + 0.2, p.at + 0.45], [0, 1], { ...clamp, easing: EASE_OUT }), interpolate(t, [p.at + 0.3, p.at + 0.6], [0, 1], clamp)) : null}
  </div>;
};

export const CRAFT_TOOLS: Record<string, string> = {
  LightPool: "the finish — a soft pool of the film's light behind the subject, slow rays out of it if wanted, the frame's edges sinking into dark",
  Bloom: "the finish — a soft glow round what is bright (type, a logo, a lit object)",
  CleanEdge: "a cut-out's edge pulled in and softened so no halo or fringe of its old background shows",
  Grain: "the finish — film grain that moves every frame, specks of dust and the odd scratch if the film is aged",
  Embers: "the finish — particles in the air (embers rising, dust drifting, ash falling) at their own depths, catching the light",
  Plane3D: "the finish — a chart, a screen or a map laid on a plane tilted in 3D, focus falling off into the distance",
  Float: "the finish — a layer arriving with a small overshoot and then breathing (drift, turn, swell), so nothing in a designed shot is frozen",
  Exit: "how a thing leaves — sliding off with a blur, wiped away, or eroding into specks — so words and pictures go as deliberately as they came",
  Silhouette: "people as flat shapes in the film's colour, from real cut-outs: a crowd, a queue, someone nameless",
  Icons: "a statistic as a row or grid of icons, the first N lit (\"1 in 4\"); single-colour icons from Library/icons recoloured",
  BarWipe: "coloured bars sweeping across at an angle, covering one picture and pulling off the next",
  Scribble: "a hand-drawn arrow, circle, underline or cross drawing itself on, wobbly like a pen — pointing at the thing that matters",
  Typewriter: "letters arriving one at a time as typed, a cursor blinking after — a note, a message, a document being written",
  Split: "two pictures side by side — straight, slanted or torn — sliding in from both sides: a contrast, a before and after, two rivals",
  MapPins: "a real map from geographic data (Library/maps): the region, the countries named lit, pins dropping where things happened with their labels",
  TornPaper: "a picture as a torn piece of paper laid into the frame, ragged edges in the paper's colour — a collage",
  RackFocus: "focus pulling from blurred to sharp (or back) on what it wraps — a reveal by focus",
  NeonFrame: "a glowing outline (a box or a ring) drawing on round a portrait, a logo or words, buzzing like neon",
  Karaoke: "a caption whose words light up as they are spoken",
  Halftone: "a picture printed as a halftone — big dots of the film's ink where it is dark, small where it is light, on its paper colour — a newspaper or poster finish",
  Chart: "a line or bars drawing themselves on the voice, each value labelled as it lands — a rise, a fall, a comparison, with the fact sheet's real figures; place, size, colours and type are the film's",
  Montage: "real pictures in a run, each shorter than the last, hard cuts or flashes of the film's light — a list, a pile-up, a speeding into a turn",
  Solid3D: "a company's real logo (its SVG) made solid in 3D — extruded, lit by the film's light, turning or flying in (from \"@craft3d\") — the channel's 3D logos; the logo's own colours, never redrawn",
  Frames: "real photos in cells — a row, a grid, or a 35 mm film strip that slides — brought in one after another: a contact sheet, a wall of prints, the people of a story side by side; place, cell shape, border, grade and sprocket colour are the film's",
  LogoReveal: "a company's real logo arriving — growing out of a blur with a bloom, assembling from slices, or catching a sweep of the film's light — the moment a brand enters the story; the real file, never redrawn",
  Tint: "a colour world: footage, photos and frames turned into the film's own tones (shadow, its colour in the middle, light) and mixed back by an amount — give a film or one of its parts one strong colour from its subject, the way the channel does — on the world around people (backdrops, frames, cards), never on a face, with deep blacks and bright whites kept; never the colours of an earlier film of ours",
  Label: "words on a shape the film chooses — a strip behind a line, a skewed tape, a tight box, or a name plate with the role under it: introduce a person, set a date, a quote or a place; the shape draws across, then the words land on it",
  RoomScreen: "footage played on a screen in a room (glow, tilt, camera range required); crop/focus frame out a broadcaster's burned-in caption or logo",
  PhotoPrint: "a real photo as a print laid into footage instead of full frame on black (place, size, border, angle, grade and camera range required)",
  GlowCaption: "words set into footage with a glow, settling in from a blur, an optional second line under them, an optional neon flicker; font, size, case, colour and glow required — one of several ways to put words in the picture",
  DarkPlate: "footage dimmed so words over it read; camera scale range required (alternate push and pull)",
  DepthPlate: "a real still made into a 3D surface from its own depth map (tools/depth/depth.py) and filmed by a real camera: dolly, drift and orbit with true parallax and occlusion — the channel's layered photo move",
  CameraPath: "a camera move through keyframes (scale, x, y, rotation at times), eased; wraps anything; depth scales how far a layer travels",
  Parallax: "a real still made to move like a filmed shot: its background softened and its subject cut out where it stood (box from the cut-out tool), each plane on the same camera path at its own depth",
  Slab3D: "spoken words as thick carved 3D type that flies in from depth and turns (inside perspective); colours and font are yours",
  TwoSided: "a real flat object with two photographed faces (banknote front/back, a card) that tumbles and shows its back",
  DepthRain: "many objects falling and tumbling in real depth, in a far pass behind the subject and a near pass in front of it; fall collapses them",
  HeroCutout: "the subject cut out BIG (30–60 % of the frame), sharp, standing on the frame's bottom, rim-lit by the scene's own light, top edge faded",
  rimLight: "a filter string: edge glow from the scene's light colour plus a ground shadow, for any cut-out",
  WrapAround: "a name or phrase behind the subject and again in front of it (clipped), so the subject breaks through its own words",
  DoubleExposure: "a second real picture (a face) faint in the light of the first (a city), masked to an area",
  Whip: "a whip pan between two built beats: out on one, in on the next, with motion blur",
  Flare: "an anamorphic light streak crossing on a hit or a figure",
  Phone: "a device with a lit screen carrying a real post, flown in 3D",
  GlassSlab: "content on a pane of glass with depth, a sweeping reflection and a faint reflected face",
  Cracks: "cracks spreading from a point before a break",
  Shatter: "the frame breaks into shards that fall away and reveal the next scene beneath (a transition made of the picture)",
  shake: "camera shake offset on an impact",
  BuildWords: "the line's key words, huge, building word by word on the voice out of a blur and staying (fitted to their box; your font, gradient fill and glow)",
  GradedPlate: "a performed clip filling the frame under your grade with its own bloom, pushing in; `from` dissolves a second picture in later in the shot",
  FlashCut: "a light flash carrying one picture into the next (in at the start, out at the end, short flashes inside the shot)",
  LightWash: "the frame's own light: a soft-light wash in your colour, a hot centre, edges burned down",
  LightLayer: "sparks, embers or dust filmed on black, screened over the picture",
  PlaceLine: "a place or a name as the documentary marks it: a thin rule drawing out and mono caps beside it, on the footage (never a box or a label); a second smaller line under it",
  LedBoard: "a lit information board in a dark room (a stock index, departures) at an angle, glowing rows on a dot-pitch screen; one row flickers and changes on cue (a company replacing another)",
  PinnedPrint: "a real photo of a person printed and pinned into footage of a place (an evidence board, a wall) on cue, with a thread drawn to it — who is being looked at",
  LightSweep: "a beam sweeping across a print or document on a dark wall, so a still plays",
  GlitchIn: "a subject arriving out of a broken signal (RGB split, tear lines) — for a shock or a person's first appearance; never every film's opening",
  PressHeadline: "a real article screenshot laid into the shot as a lit print, a marker sweeping the words that prove the line, source and date under it",
  SignatureObject: "THIS film's one recurring object, cut out from a real photo and lit, whose state changes with the story (whole, then broken, then gone); chosen from the film's own story, never reused by another film",
  TravellingFigure: "one figure on its own layer carried across several shots (arrives, rides along, falls apart at the turn) — the idea that links a sequence",
  ScreenWall: "a wall of screens whose cells turn to one person or one name from the centre out while the camera pulls back — how big someone became, or how everyone reported it",
  ZoomThrough: "wrap a built shot: it arrives out of a blurred enlarged frame and leaves into one — a picture change by moving, not a cut",
};
