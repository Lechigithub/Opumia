// Fault injection for the scene rules (film-agent/scene-rules.ts): for every rule, a tiny synthetic film whose source
// breaks it must fail, and the same film made right must pass. No render, no media, no model: sources and JSON only, in
// a temporary folder. The regression suite runs one case per rule (regressions.ts).
//   npx tsx apps/cli/src/dev/scene-rules-test.ts
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { sceneRules, RULES, loadFilm, type RuleId } from "../film-agent/scene-rules.js";
import { predict, craftVerdict, precheck, CALIBRATION, craftRows, dataRoot, type CraftRow } from "../film-agent/craft-predict.js";
import { existsSync, readFileSync } from "node:fs";

type Fx = { film?: string[]; u?: string; durs?: Record<string, number>; length?: number; mix?: unknown; words?: Array<[string, number, number]>; plan?: unknown; scenes?: Record<string, string>; world?: string; seqs?: string[]; job?: unknown };

/** Components a hand film might define (its own, never shared): words, a ground, a cut with a channel split under `g`. */
const U = `import React from "react";
export const Punch: React.FC<{ words: Array<{ t: string; at: number }> }> = ({ words }) => {
  return <div style={{ position: "absolute", color: "#fff" }}>{words.map((w, i) => <span key={i}>{w.t}</span>)}</div>;
};
export const Pill: React.FC<{ text: string; at?: number; y?: number; hold?: number }> = ({ text, at = 0, y = 0.18, hold = 999 }) => {
  return <div style={{ position: "absolute", top: y * 1080, fontSize: 54 }}>{text}</div>;
};
export const Ground: React.FC<{ v?: React.ReactNode; lift?: number; children?: React.ReactNode }> = ({ v, lift = 0.66, children }) => {
  return <AbsoluteFill><AbsoluteFill style={{ filter: \`brightness(\${lift}) saturate(1.1)\` }}>{v}</AbsoluteFill>{children}</AbsoluteFill>;
};
export const Look: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return <AbsoluteFill><svg width="0" height="0">
    <filter id="onlyR" colorInterpolationFilters="sRGB"><feColorMatrix type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" /></filter>
    <filter id="onlyGB" colorInterpolationFilters="sRGB"><feColorMatrix type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 1 0" /></filter>
  </svg>{children}</AbsoluteFill>;
};
export const Cut: React.FC<{ g?: number; children: React.ReactNode }> = ({ g = 0, children }) => {
  const f = useCurrentFrame();
  if (g && f < g) {
    const dx = 30;
    return (
      <AbsoluteFill>
        <AbsoluteFill style={{ filter: "url(#onlyR)", transform: \`translateX(\${dx}px)\`, mixBlendMode: "screen" }}>{children}</AbsoluteFill>
        <AbsoluteFill style={{ filter: "url(#onlyGB)", transform: \`translateX(\${-dx}px)\`, mixBlendMode: "screen" }}>{children}</AbsoluteFill>
      </AbsoluteFill>
    );
  }
  return <AbsoluteFill>{children}</AbsoluteFill>;
};
`;
const S = `const S: React.FC<{ a: number; b: number; g?: number; xin?: number; wi?: number; wo?: number; hard?: boolean; children: React.ReactNode }> = ({ a, b, g = 0, children }) => <Sequence from={a * 24}><Cut g={g}>{children}</Cut></Sequence>;`;
const V = `const V = (src: string, o = {}) => <Vid src={\`v/\${src}.mp4\`} {...o} />;`;

function job(fx: Fx): string {
  const j = mkdtempSync(path.join(tmpdir(), "scene-rules-"));
  mkdirSync(path.join(j, "src"), { recursive: true });
  writeFileSync(path.join(j, "src", "length.json"), JSON.stringify({ seconds: fx.length ?? 12 }));
  if (fx.job) writeFileSync(path.join(j, "job.json"), JSON.stringify(fx.job));
  if (fx.plan) {
    mkdirSync(path.join(j, "src", "scenes"), { recursive: true });
    writeFileSync(path.join(j, "plan.json"), JSON.stringify(fx.plan));
    for (const [id, code] of Object.entries(fx.scenes ?? {})) writeFileSync(path.join(j, "src", "scenes", `${id}.tsx`), code);
    writeFileSync(path.join(j, "src", "world.tsx"), fx.world ?? "export const PAL = {};\n");
    writeFileSync(path.join(j, "src", "Film.tsx"), `import React from "react";\n${Object.keys(fx.scenes ?? {}).map((id) => `import ${id.toUpperCase()} from "./scenes/${id}";`).join("\n")}\nexport const FilmRoot: React.FC = () => (\n  <AbsoluteFill>\n${(fx.seqs ?? []).join("\n")}\n  </AbsoluteFill>\n);\n`);
  } else {
    writeFileSync(path.join(j, "src", "U.tsx"), fx.u ?? U);
    writeFileSync(path.join(j, "src", "Film.tsx"), `import React from "react";\nimport { Punch, Pill, Ground, Look, Cut } from "./U";\n${S}\n${V}\nexport const FilmRoot: React.FC = () => (\n  <Look>\n${(fx.film ?? []).map((l) => `    ${l}`).join("\n")}\n  </Look>\n);\n`);
  }
  writeFileSync(path.join(j, "src", "durs.json"), JSON.stringify(fx.durs ?? (fx.plan ? { "v/s01_a.mp4": 20, "v/s02_b.mp4": 20 } : { "v/a.mp4": 10, "v/b.mp4": 10, "v/c.mp4": 10 })));
  writeFileSync(path.join(j, "mix.json"), JSON.stringify(fx.mix ?? { beds: [{ file: "Library/music/none.mp3", from: 0, to: fx.length ?? 12, inS: 0 }], cues: [], drops: [] }));
  writeFileSync(path.join(j, "timed-script.json"), JSON.stringify({ durationS: fx.length ?? 12, segments: [{ startS: fx.words?.[0]?.[1] ?? 0, endS: fx.words?.at(-1)?.[2] ?? 0, words: (fx.words ?? []).map(([word, startS, endS]) => ({ word, startS, endS })) }] }));
  return j;
}
/** The rule's verdict on a fixture: does it fail (a violation of that rule at fail level)? */
function fails(rule: RuleId, fx: Fx, level: "fail" | "warn" = "fail"): boolean {
  const j = job(fx);
  try { return sceneRules(j).violations.some((v) => v.rule === rule && v.level === level); } finally { rmSync(j, { recursive: true, force: true }); }
}
function withJob<T>(fx: Fx, fn: (j: string) => T): T { const j = job(fx); try { return fn(j); } finally { rmSync(j, { recursive: true, force: true }); } }
async function withJobAsync<T>(fx: Fx, fn: (j: string) => Promise<T>): Promise<T> { const j = job(fx); try { return await fn(j); } finally { rmSync(j, { recursive: true, force: true }); } }

/** Three clean shots of 4 s (each its own clip): the base every fault is injected into. */
const clean = [`<S a={0} b={4}>{V("a", { trim: 0 })}</S>`, `<S a={4} b={8}>{V("b", { trim: 0 })}</S>`, `<S a={8} b={12}>{V("c", { trim: 0 })}</S>`];
const withShot = (k: number, line: string) => clean.map((l, i) => (i === k ? line : l));

/** One agent film: two scenes over a 10 s film, a clip each. */
const agent = (s1: string, s2?: string, extra: Partial<Fx> = {}): Fx => ({
  length: 10,
  plan: { scenes: [{ id: "s01", from: 0, to: 5, lead: 0, enter: "cut" }, { id: "s02", from: 5, to: 10, lead: 0.3 }] },
  scenes: { s01: s1, s02: s2 ?? `export default () => <AbsoluteFill><OffthreadVideo src={staticFile("v/s02_b.mp4")} muted /></AbsoluteFill>;` },
  seqs: [`    <Sequence from={0} durationInFrames={120} name="s01"><S01 /></Sequence>`, `    <Sequence from={113} durationInFrames={127} name="s02"><S02 /></Sequence>`],
  ...extra,
});
const agentDurs = (j: Fx, durs: Record<string, number>): Fx => ({ ...j, durs });

export type Case = { id: string; defect: string; run: () => Promise<boolean> };
const say = (id: string, broken: boolean, ok: boolean) => { if (!broken || ok) console.log(`  ! scene-rules ${id}: ${!broken ? "the broken scene passed" : "the clean scene failed"}`); return broken && !ok; };

export const sceneRuleCases: Case[] = [
  { id: "scene-rules-channel-split", defect: `hand Uber (2026-12-02): ${RULES.channel_split}`, run: async () => {
    const hand = say("channel_split/hand", fails("channel_split", { film: withShot(1, `<S a={4} b={8} g={4}>{V("b")}</S>`) }), fails("channel_split", { film: clean }));
    const tint = (blur: boolean) => `export default () => <AbsoluteFill>
  <AbsoluteFill style={{ mixBlendMode: "screen", transform: \`translateX(18px)\`, filter: "sepia(1) saturate(6) hue-rotate(-50deg)${blur ? " blur(8px)" : ""}" }}><Img src={staticFile("img/s01_a.jpg")} /></AbsoluteFill>
</AbsoluteFill>;`;
    const ag = say("channel_split/agent", fails("channel_split", agent(tint(false))), fails("channel_split", agent(tint(true))));
    return hand && ag;
  } },
  { id: "scene-rules-brightness", defect: `hand Uber (2026-12-01): ${RULES.brightness_multiply}`, run: async () => {
    const lit = say("brightness/literal", fails("brightness_multiply", { film: withShot(0, `<S a={0} b={4}>{V("a", { filter: "brightness(1.3) contrast(1.05)" })}</S>`) }), fails("brightness_multiply", { film: withShot(0, `<S a={0} b={4}>{V("a", { filter: "brightness(0.9) contrast(1.05)" })}</S>`) }));
    const prop = say("brightness/prop", fails("brightness_multiply", { film: withShot(2, `<S a={8} b={12}><Ground v={V("c")} lift={1.3} /></S>`) }), fails("brightness_multiply", { film: withShot(2, `<S a={8} b={12}><Ground v={V("c")} lift={0.9} /></S>`) }));
    // a comment quoting the defect is not the defect
    const note = !fails("brightness_multiply", { film: withShot(0, `<S a={0} b={4}>{V("a")}</S> {/* brightness(1.28) burnt the dashcam */}`) });
    if (!note) console.log("  ! scene-rules brightness: a comment was read as code");
    return lit && prop && note;
  } },
  { id: "scene-rules-system-font", defect: `cloud proof (2026-12-02): ${RULES.system_font}`, run: async () => {
    return say("system-font", fails("system_font", { film: withShot(0, `<S a={0} b={4}><div style={{ fontFamily: "monospace" }}>96</div></S>`) }), fails("system_font", { film: withShot(0, `<S a={0} b={4}><div style={{ fontFamily: FIG }}>96</div></S>`) }));
  } },
  { id: "scene-rules-footage-fit", defect: `hand Uber (2026-12-01/02): ${RULES.footage_fit}`, run: async () => {
    const short = say("footage/hand-short", fails("footage_fit", { film: clean, durs: { "v/a.mp4": 2, "v/b.mp4": 10, "v/c.mp4": 10 } }), fails("footage_fit", { film: clean }));
    const replay = say("footage/hand-replay", fails("footage_fit", { film: withShot(2, `<S a={8} b={12}>{V("a", { trim: 1 })}</S>`) }), fails("footage_fit", { film: withShot(2, `<S a={8} b={12}>{V("a", { trim: 5.5 })}</S>`) }));
    const vid = (trim: number, len: number) => `export default () => <AbsoluteFill><OffthreadVideo src={staticFile("v/s01_a.mp4")} startFrom={${trim * 24}} muted /></AbsoluteFill>;\n// len ${len}`;
    const ag = say("footage/agent-short", fails("footage_fit", agentDurs(agent(vid(2, 5)), { "v/s01_a.mp4": 5, "v/s02_b.mp4": 9 })), fails("footage_fit", agentDurs(agent(vid(0, 5)), { "v/s01_a.mp4": 6, "v/s02_b.mp4": 9 })));
    const seq = (gap: number) => `export default () => <AbsoluteFill>
  <Sequence from={0} durationInFrames={48}><OffthreadVideo src={staticFile("v/s01_a.mp4")} startFrom={0} muted /></Sequence>
  <Sequence from={48} durationInFrames={72}><OffthreadVideo src={staticFile("v/s01_a.mp4")} startFrom={${(2 + gap) * 24}} muted /></Sequence>
</AbsoluteFill>;`;
    const jump = say("footage/agent-jump", fails("footage_fit", agentDurs(agent(seq(0.2)), { "v/s01_a.mp4": 20, "v/s02_b.mp4": 9 })), fails("footage_fit", agentDurs(agent(seq(4)), { "v/s01_a.mp4": 20, "v/s02_b.mp4": 9 })));
    const loop = say("footage/agent-loop", fails("footage_fit", agentDurs(agent(`export default () => <AbsoluteFill><OffthreadVideo src={staticFile("v/s01_a.mp4")} loop muted /></AbsoluteFill>;`), { "v/s01_a.mp4": 20, "v/s02_b.mp4": 9 })), fails("footage_fit", agentDurs(agent(`export default () => <AbsoluteFill><OffthreadVideo src={staticFile("v/s01_a.mp4")} muted /></AbsoluteFill>;`), { "v/s01_a.mp4": 20, "v/s02_b.mp4": 9 })));
    const slow = say("footage/slow-rate", fails("footage_fit", { film: withShot(2, `<S a={8} b={12}>{V("c", { trim: 0, rate: 0.5 })}</S>`) }), fails("footage_fit", { film: withShot(2, `<S a={8} b={12}>{V("c", { trim: 0, rate: 1 })}</S>`) }));
    return short && replay && ag && jump && loop && slow;
  } },
  { id: "scene-rules-black-open", defect: `hand Uber (2026-12-02): ${RULES.black_open}`, run: async () => {
    const gap = say("black/gap", fails("black_open", { film: withShot(1, `<S a={4.5} b={8}>{V("b")}</S>`) }), fails("black_open", { film: withShot(1, `<S a={4.2} b={8}>{V("b")}</S>`) }));
    const words = say("black/late-words", fails("black_open", { film: withShot(1, `<S a={4} b={8}><Punch words={[{ t: "Late", at: 14 }]} /></S>`) }), fails("black_open", { film: withShot(1, `<S a={4} b={8}><Punch words={[{ t: "Now", at: 3 }]} /></S>`) }));
    const dip = !fails("black_open", { film: withShot(1, `<S a={4} b={8} dip><Punch words={[{ t: "Title", at: 14 }]} /></S>`) });
    if (!dip) console.log("  ! scene-rules black_open: a marked dip failed");
    const fade = (n: number) => `export default () => { const t = useCurrentFrame() / 24; const o = interpolate(t, [0, ${n}], [0, 1]); return <AbsoluteFill style={{ opacity: o }}><Img src={staticFile("img/s02_a.jpg")} /></AbsoluteFill>; };`;
    const ag = say("black/agent-fade", fails("black_open", agent(`export default () => <AbsoluteFill />;`, fade(1.2))), fails("black_open", agent(`export default () => <AbsoluteFill />;`, fade(0.4))));
    return gap && words && dip && ag;
  } },
  { id: "scene-rules-transition-length", defect: `owner (2026-12-02): ${RULES.transition_length}`, run: async () => {
    const hand = say("transition/hand", fails("transition_length", { film: [`<S a={0} b={4}>{V("a")}</S>`, `<S a={4} b={5}>{V("b")}</S>`, `<S a={5} b={12} xin={30}>{V("c")}</S>`] }), fails("transition_length", { film: [`<S a={0} b={4}>{V("a")}</S>`, `<S a={4} b={5}>{V("b")}</S>`, `<S a={5} b={12} xin={6}>{V("c")}</S>`] }));
    // a hand-over longer than the shot it hands to: s02 (15 frames) starts 20 frames before s01 ends
    const ag = (dur: number) => ({ ...agent(`export default () => <AbsoluteFill />;`), seqs: [`    <Sequence from={0} durationInFrames={120} name="s01"><S01 /></Sequence>`, `    <Sequence from={100} durationInFrames={${dur}} name="s02"><S02 /></Sequence>`] });
    const agt = say("transition/agent", fails("transition_length", ag(15)), fails("transition_length", ag(140)));
    return hand && agt;
  } },
  { id: "scene-rules-formula-transition", defect: `owner (2026-12-03): ${RULES.formula_transition}`, run: async () => {
    const u = (pick: string) => U + `export const Shot: React.FC<{ a: number; tear?: number; children: React.ReactNode }> = ({ a, tear, children }) => {
  const k = Math.round(a * 10) % 3;
  const tr = ${pick};
  return <Cut g={tr}>{children}</Cut>;
};
`;
    return say("formula_transition", fails("formula_transition", { film: clean, u: u("tear ?? (k === 0 ? 1 : 0)") }), fails("formula_transition", { film: clean, u: u("tear ?? 0") }));
  } },
  { id: "scene-rules-effects", defect: `owner (2026-12-03): ${RULES.effects}`, run: async () => {
    const mix = (n: number, files: number, why?: string) => ({ beds: [{ file: "x.mp3", from: 0, to: 120 }], cues: Array.from({ length: n }, (_, i) => ({ t: 2 + i * 9, file: `Library/sfx/hit_${i % files}.mp3`, ...(why ? { why } : {}) })) });
    const fx = (m: unknown): Fx => ({ film: clean, length: 120, mix: m });
    const ok = !fails("effects", fx(mix(7, 7, "the price lands")));
    const many = say("effects/density", fails("effects", fx(mix(12, 12, "x"))), !ok);
    const one = say("effects/one-sound", fails("effects", fx(mix(6, 1, "x"))), !ok);
    const bare = say("effects/no-reason", fails("effects", fx(mix(4, 4))), !ok);
    return ok && many && one && bare;
  } },
  { id: "scene-rules-mix-beds", defect: `hand Uber (2026-12-02): ${RULES.mix_beds}`, run: async () => {
    const beds = [{ file: "Library/music/x.mp3", from: 0, to: 5 }, { file: "Library/music/y.mp3", from: 6, to: 12 }];
    const gap = say("mix/gap", fails("mix_beds", { film: clean, mix: { beds, drops: [] } }), fails("mix_beds", { film: clean, mix: { beds, drops: [{ from: 5, to: 6, why: "the turn" }] } }));
    const tail = say("mix/tail", fails("mix_beds", { film: clean, mix: { beds: [{ file: "x.mp3", from: 0, to: 9 }] } }), fails("mix_beds", { film: clean, mix: { beds: [{ file: "x.mp3", from: 0, to: 12 }] } }));
    const join = (b: number) => ({ beds: [{ file: "x.mp3", from: 0, to: 6 }, { file: "y.mp3", from: b, to: 12 }] });
    const dip = say("mix/join", fails("mix_beds", { film: clean, mix: join(6) }), fails("mix_beds", { film: clean, mix: join(5.4) }));
    const cut = (w: number) => ({ beds: [{ file: "x.mp3", from: 0, to: 12 }], drops: [{ from: 5, to: 5 + w }] });
    const brk = say("mix/short-drop", fails("mix_beds", { film: clean, mix: cut(0.48) }), fails("mix_beds", { film: clean, mix: cut(1.2) }));
    return gap && tail && dip && brk;
  } },
  { id: "scene-rules-cue-in-word", defect: `hand Uber (2026-12-02): ${RULES.cue_in_word}`, run: async () => {
    const words: Array<[string, number, number]> = [["seven", 5.0, 5.6], ["dollars", 5.7, 6.3]];
    const mix = (d: number) => ({ beds: [{ file: "x.mp3", from: 0, to: 12 }], drops: [{ from: d, to: d + 0.8 }] });
    return say("cue_in_word", fails("cue_in_word", { film: clean, words, mix: mix(5.3) }), fails("cue_in_word", { film: clean, words, mix: mix(5.65) }));
  } },
  // ---- captions (A)
  { id: "precheck-caption-timing", defect: `owner (2026-12-02): ${RULES.caption_late}; ${RULES.caption_overlap}; ${RULES.caption_sync}`, run: async () => {
    const words: Array<[string, number, number]> = [["the", 4.6, 4.8], ["price", 4.8, 5.0], ["was", 5.0, 5.2], ["seven", 5.2, 5.6], ["dollars", 5.7, 6.3]];
    const cap = (frame: number) => withShot(1, `<S a={4} b={8}>{V("b")}<Pill text="Seven dollars" at={${frame}} y={0.5} /></S>`);
    const late = say("caption_late", fails("caption_late", { film: cap(72), words }), fails("caption_late", { film: cap(30), words }));
    const two = (y2: number) => withShot(1, `<S a={4} b={8}>{V("b")}<Pill text="First line" at={0} y={0.5} /><Pill text="Second line" at={10} y={${y2}} /></S>`);
    const overlap = say("caption_overlap", fails("caption_overlap", { film: two(0.5), words }), fails("caption_overlap", { film: two(0.8), words }));
    // a caption far from its words is listed (the channel syncs only 25–72 % of its words), never failed
    const far = withShot(2, `<S a={8} b={12}>{V("c")}<Pill text="Seven dollars" at={48} y={0.5} /></S>`);
    const sync = fails("caption_sync", { film: far, words }, "warn") && !fails("caption_sync", { film: far, words }) && !fails("caption_sync", { film: cap(30), words }, "warn");
    if (!sync) console.log("  ! precheck caption_sync: not listed as a warning, or failed");
    return late && overlap && sync;
  } },
  // ---- crafts predicted from source (B)
  { id: "precheck-craft-prediction", defect: "owner (2026-12-02): every craft measure computable from the source is predicted before the first draft — shot lengths, transitions, words entering, the bed's presence — and set against the channel's band", run: async () => {
    const fx: Fx = { film: withShot(1, `<S a={4} b={8}>{V("b")}<Punch words={[{ t: "Now", at: 0 }]} /></S>`), mix: { beds: [{ file: "x.mp3", from: 0, to: 12 }], drops: [{ from: 2, to: 4 }] } };
    const p = withJob(fx, (j) => Object.fromEntries(predict(loadFilm(j)!).map((x) => [x.key, x.value])));
    const want: Record<string, number> = { median_shot_s: 4, transitions_per_min: 15, text_entries_per_min: 5, bed_presence: 0.833, cuts_per_min: 15 };
    const bad = Object.entries(want).filter(([k, v]) => Math.abs((p[k] ?? NaN) - v) > 0.01);
    if (bad.length) console.log(`  ! precheck prediction: ${bad.map(([k, v]) => `${k} ${p[k]} (want ${v})`).join(", ")}`);
    // the verdict counts only calibrated measures, outside the band
    const row = (key: string, value: number, status: "source" | "render"): CraftRow => ({ key, measure: key, group: "crafts", value, where: [], why: "", band: { p10: 1, p50: 2, p90: 3 }, outside: value < 1 || value > 3, extreme: value < 0 || value > 4, status });
    const v1 = craftVerdict([row("a", 9, "source")]), v2 = craftVerdict([row("a", 9, "render"), row("b", 2, "source")]);
    if (v1.pass || !v2.pass) console.log("  ! precheck verdict: an extreme calibrated measure passed, or a render-only one counted");
    return bad.length === 0 && !v1.pass && v2.pass;
  } },
  { id: "precheck-calibration", defect: "owner (2026-12-02): a crafts prediction is trusted only where it tracked the measured draft — the calibration table must hold on the films it was made on (out/<job>/COMPARE.json, read only)", run: async () => {
    const bad: string[] = [];
    for (const [k, c] of Object.entries(CALIBRATION)) if (c.status === "source" && Math.abs(c.err) > c.tol) bad.push(`${k} table`);
    for (const film of new Set(Object.values(CALIBRATION).flatMap((c) => c.films))) {
      const dir = path.join(dataRoot(), "out", film), cmp = path.join(dir, "COMPARE.json");
      if (!existsSync(cmp)) continue;
      const gaps = (JSON.parse(readFileSync(cmp, "utf8")) as { gaps: Array<{ key?: string; measure: string; ours: number }> }).gaps;
      for (const r of craftRows(dir).rows) { const c = CALIBRATION[r.key], g = gaps.find((x) => (x.key && x.key === r.key) || x.measure === r.measure); if (c?.status === "source" && g && Math.abs(r.value - g.ours) > c.tol) bad.push(`${film} ${r.key} ${r.value} vs ${g.ours}`); }
    }
    if (bad.length) console.log(`  ! precheck calibration no longer holds: ${bad.join("; ")}`);
    return bad.length === 0;
  } },
  { id: "precheck-command", defect: "owner (2026-12-02): one precheck before the first draft — the rules, the captions and the predicted crafts in one verdict", run: async () => {
    const broken = await withJobAsync({ film: withShot(0, `<S a={0} b={4}>{V("a", { filter: "brightness(1.3)" })}</S>`) }, (j) => precheck(j));
    const ok = !broken.pass && /^FAIL precheck: 1 rule violation/.test(broken.line) && broken.ms < 5000;
    if (!ok) console.log(`  ! precheck command: ${broken.line} (${broken.ms} ms)`);
    return ok;
  } },
];

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  let bad = 0;
  for (const c of sceneRuleCases) { const ok = await c.run(); if (!ok) bad++; console.log(`${ok ? "PASS" : "FAIL"}  ${c.id}`); }
  process.exit(bad ? 1 : 0);
}
