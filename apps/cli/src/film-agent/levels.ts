// Music and effect levels the channel's way, set by the mix itself and never by a film (owner, 2026-12-03, hand Uber: the
// music too loud, one metal hit loud and repeated all through the film). Both came from chasing a measure: the beds were
// raised 4 dB over a level that was already right because one reading called them quiet, and one effect was pushed up
// 11–13 dB because a check counted too few "hits". So: the music's level under the voice is closed-loop (each track
// measured, then set to the channel's typical level — a film's gainDb only balances its tracks, ± BALANCE), each effect plays
// at the channel's level for its kind, and how often effects play is limited on the source (scene-rules.ts).
import { spawnSync } from "node:child_process";

/** How far the music sits under the voice while it speaks (dB, 100 ms levels above 100 Hz). The channel's 37 films by
 *  Demucs: median 19.1 (p10 14.8, p90 24.7); Demucs reads 0.8 dB under the true stems (hand Uber: 15.3 read, 16.1 true). */
export const MUSIC_UNDER_VOICE = 19.9;
/** An effect's loudest 100 ms against typical speech (dB): the median of the channel's 3,033 effects by kind. */
export const EFFECT_LEVEL: Record<string, number> = { impact: -2.9, sub_boom: -2.9, thud: -5.7, shimmer: -7.7, texture: -10.3, riser: -11.6, whoosh: -15.1 };
export const EFFECT_SLACK = 3;   // a film may set an effect this far from its kind's level
/** Hits a minute: the channel's films median 3.1, 90th percentile 3.9. */
export const HITS_PER_MIN = 3.9;

/** What an effect is: its own name where it says so (the audio profile calls a low whoosh a boom), else its sound. */
export function effectKind(file: string, family?: string): string {
  const n = file.toLowerCase();
  if (/whoosh|swoosh|swish|swipe/.test(n)) return "whoosh";
  if (/riser|rise_/.test(n)) return "riser";
  if (/typ(e|ing)|click|tick|pop|ui_|paper|page/.test(n)) return "texture";
  return family && family in EFFECT_LEVEL ? family : "texture";
}
/** A hit is an effect that lands (not a whoosh, riser or a quiet texture like typing). */
export const isHit = (file: string) => !/whoosh|swoosh|swish|swipe|riser|rise_|typ(e|ing)|click|tick|pop|ui_|paper|page/.test(file.toLowerCase());

/** The gain (dB) an effect plays at: its kind's level, or the film's own choice kept within EFFECT_SLACK of it. */
export function effectGain(o: { kind: string; peakDb: number; speechDb: number; askedDb?: number }): number {
  const target = o.speechDb + (EFFECT_LEVEL[o.kind] ?? EFFECT_LEVEL.texture!) - o.peakDb;
  return Math.round(Math.min(target + EFFECT_SLACK, Math.max(target - EFFECT_SLACK, o.askedDb ?? target)) * 10) / 10;
}

/** 100 ms levels (dB) of any sound ffmpeg reads; never the whole file as video. */
export function levels(file: string, o: { in?: string[]; highpass?: boolean; hopS?: number } = {}): Float64Array {
  const sr = 16000, hop = Math.round(sr * (o.hopS ?? 0.1));
  const r = spawnSync("ffmpeg", ["-v", "error", ...(o.in ?? []), "-i", file, "-vn", ...(o.highpass ? ["-af", "highpass=f=100"] : []), "-ac", "1", "-ar", String(sr), "-f", "f32le", "-"], { maxBuffer: 1 << 29 });
  const b = (r.stdout as Buffer | null) ?? Buffer.alloc(0), x = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + Math.floor(b.length / 4) * 4));
  const out = new Float64Array(Math.floor(x.length / hop));
  for (let i = 0; i < out.length; i++) { let e = 0; for (let k = 0; k < hop; k++) e += x[i * hop + k]! ** 2; out[i] = 10 * Math.log10(e / hop + 1e-12); }
  return out;
}
const pct = (xs: ArrayLike<number>, p: number) => { const s = Array.from(xs).sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(s.length * p))] ?? -120; };
/** Which 100 ms steps are speech, and how loud speech typically is. */
export function speech(voice: ArrayLike<number>): { on: boolean[]; db: number } {
  const top = pct(voice, 0.95) - 20, on = Array.from(voice, (v) => v > top);
  return { on, db: pct(Array.from(voice).filter((_, i) => on[i]), 0.5) };
}
/** How far the bed sits under the voice while it speaks: the median over the film. */
export function underVoice(voice: ArrayLike<number>, bed: ArrayLike<number>): number {
  const { on } = speech(voice), d: number[] = [];
  for (let i = 0; i < Math.min(voice.length, bed.length); i++) if (on[i] && bed[i]! > -90) d.push(voice[i]! - bed[i]!);
  return d.length ? pct(d, 0.5) : NaN;
}

/** How far a film may move one track from the level (dB), and how much closer to the voice a passage may come. */
export const BALANCE = 2, SECTION_CLOSER = 4;
/** What each track must move by (dB) to sit at its level under the voice, measured over the speech it plays under. */
export function bedOffsets(voice: ArrayLike<number>, bed: ArrayLike<number>, tracks: Array<{ from: number; to: number; balance: number }>): number[] {
  const { on, db } = speech(voice), n = Math.min(voice.length, bed.length);
  // balance is between tracks: +2 asked of every track is no balance, and made a whole film 2 dB louder (2026-12-03)
  const len = tracks.map((t) => Math.max(0.1, t.to - t.from)), mean = tracks.reduce((s, t, i) => s + t.balance * len[i]!, 0) / len.reduce((a, b) => a + b, 0);
  return tracks.map((t, k) => {
    // where only this track plays: its crossfades with its neighbours are left out when it is long enough
    const a0 = Math.max(t.from, tracks[k - 1]?.to ?? t.from) + 1, b0 = Math.min(t.to, tracks[k + 1]?.from ?? t.to) - 1, [a, b] = b0 - a0 > 3 ? [a0, b0] : [t.from, t.to];
    const d: number[] = [], alone: number[] = [];
    for (let i = Math.max(0, Math.round(a * 10)); i < Math.min(bed.length, Math.round(b * 10)); i++) if (bed[i]! > -90) { alone.push(db - bed[i]!); if (i < n && on[i]) d.push(voice[i]! - bed[i]!); }
    // a track with (almost) no speech over it is set against how loud speech is in the film
    const at = d.length >= 20 ? pct(d, 0.5) : alone.length ? pct(alone, 0.5) : NaN;
    return at - (MUSIC_UNDER_VOICE - (t.balance - mean));
  });
}
/** Gain (dB, ≤ 0, every 100 ms) that keeps any 15 s of music from coming closer than SECTION_CLOSER to the voice; eased over 4 s. */
export function sectionRide(voice: ArrayLike<number>, bed: ArrayLike<number>): number[] {
  const { on } = speech(voice), n = bed.length, raw = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i += 5) {
    const d: number[] = [];
    for (let k = Math.max(0, i - 75); k < Math.min(n, voice.length, i + 75); k++) if (on[k] && bed[k]! > -90) d.push(voice[k]! - bed[k]!);
    const g = d.length >= 20 ? Math.min(0, pct(d, 0.5) - (MUSIC_UNDER_VOICE - SECTION_CLOSER)) : 0;
    for (let k = i; k < Math.min(n, i + 5); k++) raw[k] = g;
  }
  const sum = [0]; for (const x of raw) sum.push(sum.at(-1)! + x);
  return raw.map((_, i) => { const a = Math.max(0, i - 20), b = Math.min(n, i + 21); return (sum[b]! - sum[a]!) / (b - a); });
}
