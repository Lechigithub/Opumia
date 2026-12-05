// The crafts the still picture cannot show — cutting, camera motion, sound — against the channel's own films
// (tools/referee/compare.py; hand Uber, 2026-12-01: 14 measures outside the channel's range on a film every still check
// had passed). Preflight reads the last comparison of a draft; the gate measures the finished film.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

/** Measures the owner's rules decide, not the channel's spread: the narration keeps its own natural pace and pauses, and
 *  the narrator's intonation is the owner's chosen voice (Christopher on Eleven v4): its pitch spread across words is
 *  5.2–5.4 semitones whatever the stability and style (channel 3.5–4.6); the owner kept the voice, 2026-12-01. */
export const CRAFT_EXEMPT = new Set(["share of time speaking", "narration words a minute", "typical pause (s)", "long pause (s)", "narrator emphasis: pitch spread across words (semitones)"]);
/** Devices: having fewer than the channel is never a defect, only more. Hand Uber was pushed to fill these counts — one metal
 *  hit 52 times because "hits a minute" read low, tears and whips on every third shot because "whips" did (2026-12-03). */
export const DEVICE = /whip|wipe|flash|burn|leak|dips to black|\bhits\b|impacts|booms|whoosh|risers|drop-outs|words entering|animating|that move\b|layer moves|music changes|silences/i;
type Gap = { craft: string; measure: string; ours: number; channel: { p10?: number | null; p50?: number | null; p90?: number | null }; outside: boolean; extreme?: boolean; why?: string; where?: unknown[] };
const allowedOutside = (root: string) => { try { return (JSON.parse(readFileSync(path.join(root, "data", "referee", "magnates-media-crafts.json"), "utf8")) as { allowedOutside?: number }).allowedOutside ?? 0; } catch { return 0; } };

/** A film passes when nothing is far beyond the channel's whole range and it has no more measures outside the channel's
 *  10–90 % band than the channel's own films have (leave one out: data/referee/magnates-media-crafts.json
 *  allowedOutside) — a 10–90 % band leaves a fifth of the channel outside on every measure. Referee bars (a score
 *  against a bar) and the cut/camera/sound measures with no allowance count as hard. */
export function verdictOf(gaps: Gap[], allowed = 0): { pass: boolean; out: Gap[] } {
  const live = gaps.filter((g) => !CRAFT_EXEMPT.has(g.measure) && !(DEVICE.test(g.measure) && !/could not be measured/.test(g.measure) && g.channel.p10 != null && g.ours < g.channel.p10));
  const isBar = (g: Gap) => g.channel.p90 == null && g.channel.p10 != null;  // a referee score against its bar
  const hard = live.filter((g) => g.outside && (g.extreme || isBar(g)));
  const soft = live.filter((g) => g.outside && !g.extreme && !isBar(g));
  return { pass: hard.length === 0 && soft.length <= allowed, out: [...hard, ...soft] };
}
// each failing measure names what it counts and the moments behind it (crafts.py WHERE/WHY): fixes go there, not guessed
const at = (w: unknown[] | undefined) => (w?.length ? ` at ${w.slice(0, 6).map((x) => (typeof x === "object" && x && "t" in x ? (x as { t: number }).t : Array.isArray(x) ? `${x[0]}–${x[1]}` : x)).join(", ")} s` : "");
const say = (g: Gap) => `${g.craft} ${g.measure}: ${g.ours} (channel ${g.channel.p90 != null ? `${g.channel.p10}–${g.channel.p90}` : g.channel.p10 != null ? `bar ${g.channel.p10}` : g.channel.p50})${at(g.where)}`;

/** Preflight: the last draft comparison (film-tools render --draft, then film-tools compare). */
export function craftsVerdict(job: string): { pass: boolean; detail: string } {
  const f = path.join(job, "COMPARE.json");
  if (!existsSync(f)) return { pass: false, detail: "no comparison yet — film-tools render --draft, then film-tools compare (the cut, the camera and the sound against the channel)" };
  const rep = JSON.parse(readFileSync(f, "utf8")) as { gaps: Gap[]; at?: string; video?: string };
  const v = verdictOf(rep.gaps, allowedOutside(path.resolve(job, "..", "..")));
  return { pass: v.pass, detail: v.pass ? `cut, camera and sound inside the channel's range (${rep.video ?? "draft"}, ${rep.at?.slice(0, 16) ?? ""})` : `${v.out.length} outside the channel's range: ${v.out.slice(0, 6).map(say).join("; ")}` };
}

/** Gate: the finished film measured now. */
export function craftsOfFilm(root: string, film: string): { pass: boolean; detail: string } {
  const r = spawnSync(process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts/venv/bin/python"), ["-I", path.join(root, "tools/referee/compare.py"), film, ...(existsSync(path.join(path.dirname(film), "timed-script.json")) ? ["--words", path.join(path.dirname(film), "timed-script.json")] : []), "--json"], { cwd: root, encoding: "utf8", maxBuffer: 1 << 26, timeout: 3_600_000 });
  try {
    const v = verdictOf((JSON.parse((r.stdout ?? "").trim().split("\n").at(-1) ?? "") as { gaps: Gap[] }).gaps, allowedOutside(root));
    return { pass: v.pass, detail: v.pass ? "cut, camera and sound inside the channel's range" : `${v.out.length} outside the channel's range: ${v.out.slice(0, 6).map(say).join("; ")}` };
  } catch { return { pass: false, detail: `the comparison could not run: ${(r.stderr ?? "").split("\n").slice(-3).join(" ").slice(0, 200)}` }; }
}

/** Gate: is the finished film broken — hard mutes, freezes, stutters (tools/referee/integrity.py, the channel's bars)? */
export function integrityOfFilm(root: string, film: string): { pass: boolean; detail: string } {
  const r = spawnSync(process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts/venv/bin/python"), ["-I", path.join(root, "tools/referee/integrity.py"), film, "--json"], { cwd: root, encoding: "utf8", maxBuffer: 1 << 24, timeout: 1_800_000 });
  try {
    const rep = JSON.parse((r.stdout ?? "").trim().split("\n").at(-1) ?? "") as { pass: boolean; measures: Array<{ measure: string; ours: number; bar: number; broken: boolean }> };
    const bad = rep.measures.filter((m) => m.broken);
    return { pass: rep.pass, detail: rep.pass ? `no hard mutes, freezes or stutters beyond the channel's own (${rep.measures.map((m) => `${m.measure} ${m.ours}`).join(", ")})` : `sounds or looks broken: ${bad.map((m) => `${m.measure} ${m.ours} (bar ${m.bar})`).join(", ")} — find them and listen; a hard mute in the music or a jump inside a shot reads as a faulty file` };
  } catch { return { pass: false, detail: `the integrity check could not run: ${(r.stderr ?? "").split("\n").slice(-2).join(" ").slice(0, 200)}` }; }
}

const PYBIN = () => process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts/venv/bin/python");
const tool = (root: string, t: string, film: string) => {
  const r = spawnSync(PYBIN(), ["-I", path.join(root, "tools/referee", t), film, "--json"], { cwd: root, encoding: "utf8", maxBuffer: 1 << 24, timeout: 1_800_000 });
  try { return JSON.parse((r.stdout ?? "").trim().split("\n").at(-1) ?? "") as { pass: boolean; at: unknown[]; share?: number; bar: number | null; per_min?: number }; } catch { return { error: (r.stderr ?? "").split("\n").slice(-2).join(" ").slice(0, 200) }; }
};
/** Two defects no still, file or count shows (owner, 2026-12-03), on the draft before any full render and on the film:
 *  transitions whose wash of light snaps off in one frame, and the same few pictures coming back. */
export function seenInMotion(root: string, film: string): Array<{ id: string; pass: boolean; detail: string }> {
  const w = tool(root, "wash_pop.py", film), p = tool(root, "repeats.py", film);
  return [
    "error" in w ? { id: "transition_pops", pass: false, detail: `could not be measured: ${w.error}` }
      : { id: "transition_pops", pass: w.pass, detail: `${w.at.length} transition(s) snap off in one frame, ${w.per_min} a minute (channel ≤ ${w.bar})${w.pass ? "" : ` at ${w.at.slice(0, 10).join(", ")} s — watch the transition frame by frame and blend its last frame into the shot`}` },
    "error" in p ? { id: "repeated_pictures", pass: false, detail: `could not be measured: ${p.error}` }
      : { id: "repeated_pictures", pass: p.pass, detail: `${Math.round((p.share ?? 0) * 100)} % of frames repeat an earlier picture (channel films this long ≤ ${Math.round((p.bar ?? 0) * 100)} %)${p.pass ? "" : `: ${(p.at as Array<[number, number]>).slice(0, 8).map(([a, b]) => `${a} s like ${b} s`).join(", ")} — new pictures for those lines`}` },
  ];
}

/** Gate: the music under the voice on the finished film itself, however its sound was made (tools/referee/music_level.py). */
export function musicLevelOfFilm(root: string, film: string): { pass: boolean; detail: string } {
  const r = spawnSync(PYBIN(), [path.join(root, "tools/referee/music_level.py"), film, "--json"], { cwd: root, encoding: "utf8", maxBuffer: 1 << 24, timeout: 1_800_000 });
  try {
    const v = JSON.parse((r.stdout ?? "").trim().split("\n").at(-1) ?? "") as { pass: boolean; median: number; loudest: number; at: Array<[number, number]>; bar: [number, number] };
    return { pass: v.pass, detail: `music and effects ${v.median} dB under the voice (≥ ${v.bar[0]}), loudest 30 s ${v.loudest} (≥ ${v.bar[1]})${v.pass ? "" : `${v.at?.length ? ` from ${v.at.slice(0, 6).map((x) => x[0]).join(", ")} s` : ""} — mix it with film-tools mix, which sets the level`}` };
  } catch { return { pass: false, detail: `the music's level could not be measured: ${(r.stderr ?? "").split("\n").slice(-2).join(" ").slice(0, 200)}` }; }
}

/** Gate: music that stops and starts again for no reason (tools/referee/sound_breaks.py), each by its moment. */
export function soundBreaksOfFilm(root: string, film: string): { pass: boolean; detail: string } {
  const r = spawnSync(PYBIN(), ["-I", path.join(root, "tools/referee/sound_breaks.py"), film, "--json"], { cwd: root, encoding: "utf8", maxBuffer: 1 << 24, timeout: 1_800_000 });
  try {
    const v = JSON.parse((r.stdout ?? "").trim().split("\n").at(-1) ?? "") as { pass: boolean; breaks: Array<[number, number]> };
    return { pass: v.pass, detail: v.pass ? "the music never stops and starts again for no reason" : `the music breaks off and comes back at ${v.breaks.map(([t, w]) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0")} (${w} s)`).join(", ")}: heard as a broken film — change the music there in mix.json and mix again (no render)` };
  } catch { return { pass: false, detail: `the film was not listened to for breaks: ${(r.stderr ?? "").split("\n").slice(-2).join(" ").slice(0, 200)}` }; }
}

/** Gate: how the finished sound is made — tone, harshness, movement, distortion — inside the channel's own range
 *  (tools/referee/audio_quality.py), and sound fit to publish: 48 kHz stereo, at least 256 kb/s. */
export function audioQualityOfFilm(root: string, film: string): { pass: boolean; detail: string } {
  const a = spawnSync("ffprobe", ["-v", "error", "-select_streams", "a:0", "-show_entries", "stream=sample_rate,channels,bit_rate", "-of", "csv=p=0", film], { encoding: "utf8" }).stdout.trim().split(",").map(Number);
  const file = a[0] === 48000 && a[1] === 2 && (a[2] ?? 0) >= 250_000;
  const r = spawnSync(PYBIN(), ["-I", path.join(root, "tools/referee/audio_quality.py"), "check", film, "--json"], { cwd: root, encoding: "utf8", maxBuffer: 1 << 24, timeout: 900_000 });
  try {
    const v = JSON.parse((r.stdout ?? "").trim().split("\n").at(-1) ?? "") as { pass: boolean; outside: string[]; measures: Record<string, number>; limits: Record<string, { lo: number | null; hi: number }> };
    return { pass: v.pass && file, detail: `${v.pass ? "the speech's tone, movement and cleanness are the channel's" : `outside the channel's range: ${v.outside.map((k) => `${k} ${v.measures[k]} (${v.limits[k]!.lo ?? "…"} to ${v.limits[k]!.hi})`).join("; ")} — film-tools mix finishes the voice`}${file ? "" : `; sound file ${a.join(", ")} (needs 48 kHz stereo at 256 kb/s or more)`}` };
  } catch { return { pass: false, detail: `the sound's quality could not be measured: ${(r.stderr ?? "").split("\n").slice(-2).join(" ").slice(0, 200)}` }; }
}
