// film-tools mix: the film's sound from the agent's mix.json, at the channel's measured levels, muxed with its picture.
//   npx tsx apps/cli/src/film-agent/mix.ts <job> [--picture picture.mp4] [--out film_16x9.mp4]
// mix.json: { "beds": [{ "file": "Library/music/…mp3", "from": 0, "to": 30, "inS": 12, "gainDb"?: 0 }],
//             "cues": [{ "t": 4.1, "file": "Library/sfx/…mp3", "db": -8 }], "drops": [{ "from": 63.9, "to": 64.6 }] }
// Levels (build list 6, 37 MagnatesMedia films): the narration enters at −16 LUFS; a bed sits ≈ 15.8 dB under the
// voice in the cold open (first 15 s) and ≈ 19.1 dB in the body, NOT ducked under the voice — measured with Demucs on
// the channels' own films (2026-11-27, tools/referee/motion_sound2.py): they duck the bed 0.2 dB and keep it present 95 %
// of the time; ours, sidechain-ducked, measured 8.9 dB of ducking, the voice 28 dB over the bed (the channels ≈ 21.5)
// and the bed present 75 %; master −12.5 LUFS, limiter
// at −1.8 dBFS so peaks stay ≤ −1.5 dB.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { coverPath } from "./plan.js";
import { BALANCE, bedOffsets, effectGain, effectKind, levels, sectionRide, speech, underVoice } from "./levels.js";

const ROOT = process.env.OPUMIA_ROOT ?? process.cwd();
const job = path.resolve(process.argv[2]!);
const opt = (k: string) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : undefined);
const spec = JSON.parse(readFileSync(path.join(job, "mix.json"), "utf8")) as { beds?: Array<{ file: string; from: number; to: number; inS?: number; gainDb?: number }>; cues?: Array<{ t: number; file: string; db?: number }>; drops?: Array<{ from: number; to: number }> };
const abs = (f: string) => (path.isAbsolute(f) ? f : existsSync(path.join(job, f)) ? path.join(job, f) : path.join(ROOT, f));
const lufs = (f: string, extra: string[] = []) => {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-nostats", ...extra, "-i", f, "-vn", "-af", "ebur128=framelog=quiet", "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 26 }).stderr;
  const m = [...r.matchAll(/^\s+I:\s+(-?[\d.]+) LUFS/gm)].map((x) => Number(x[1]));
  if (!m.length) throw new Error(`mix: could not meter ${path.basename(f)} — not mixing on a guessed level`);
  return m[m.length - 1]!;
};
// the narration the word times belong to: produce may reshape the cold open (narration-shaped.mp3) and rewrite the
// times to it — timed-script.json names the file that matches them
// the narration the seam check reads too (voice-seams.ts): one choice, so a checked file is always the mixed file
const voice = (await import("./voice-seams.js")).narrationFile(job) ?? path.join(job, "narration.mp3");
console.log(`voice: ${path.basename(voice)}`);
// the mix refuses a voice with seams or false word times (it would hide the seams under the bed, and the draft, the
// comparison and the owner's ears would be spent on it): fixed at the narration, never discovered in a draft
{
  const { voiceIntegrity } = await import("./voice-seams.js");
  const v = voiceIntegrity(path.resolve(job, "..", ".."), job);
  if (!v.pass) { console.log(`mix refused — the voice fails its integrity checks: ${v.detail}`); process.exit(2); }
}
// Bed levels by loudness meter: 15.8 / 19.1 dB under the voice measured as LUFS on the channels' mixes; once not ducked,
// Demucs separation (the referee's measure) read our voice 18.2 dB over the bed against the channels' 21.5. Tried on
// agent Juicero (2026-11-27): 1.5 dB lower → 20.5 dB, sound referee 0.74 (0 dB: 0.79 but 3 dB too loud; 3 dB: 0.64).
// film-tools compare on hand Uber (2026-12-01): Demucs read our voice 24.9 dB over the bed against the channel's 19.1
// (its films 14.8–24.7) — the beds come up 4 dB from the meter's levels.
const VOICE = -16, COLD = 15, UNDER_COLD = 13.3, UNDER_BODY = 16.6, TONE_UNDER = 27;
// the narrator's finish (tools/audio/voice_finish.py): the channel's speech tone, words even within their sentence, the slow
// rise and fall kept — measured for every voice, never a fixed chain (the fixed one left every film of ours 7 dB harsher than
// the channel's and squashed: owner, 2026-12-03). Made once per recording.
const PYA = process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts/venv/bin/python");
const chained = path.join(job, "voice-chain.wav");
{
  const { contentId } = await import("./provenance.js"), mark = path.join(job, "voice-chain.json"), tool = path.join(ROOT, "tools/audio/voice_finish.py"), key = `${contentId(voice)}:${contentId(tool)}`;
  const had = (() => { try { return (JSON.parse(readFileSync(mark, "utf8")) as { key: string }).key; } catch { return ""; } })();
  if (had !== key || !existsSync(chained)) {
    const r = spawnSync(PYA, ["-I", tool, voice, chained], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 24 });
    if (r.status !== 0) throw new Error(`mix: the narrator's finish failed: ${(r.stderr ?? "").slice(-300)}`);
    writeFileSync(mark, JSON.stringify({ key, equaliser: JSON.parse((r.stdout ?? "{}").trim().split("\n").at(-1) ?? "{}") }, null, 1));
  }
}
const vGain = VOICE - lufs(chained);
const report: { musicUnderVoice?: number; tracks?: Array<{ from: number; correctedDb: number }>; effects: Record<string, { kind: string; gainDb: number; askedDb?: number; plays: number }> } = { effects: {} };
// room tone: measured on five MagnatesMedia films, the quietest 1 % of the sound sits 21–33 dB under the speech; a dry
// voice on digital silence reads as synthetic — filtered brown noise ≈ 27 dB under the voice across the whole film
const voiceLen = Number(spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", chained], { encoding: "utf8" }).stdout.trim() || 60);
const tone = path.join(job, "room-tone.wav");
execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `anoisesrc=color=brown:amplitude=1:sample_rate=48000:duration=${(voiceLen + 8).toFixed(2)}:seed=7`, "-af", "highpass=f=80,lowpass=f=1800,aformat=channel_layouts=stereo", "-c:a", "pcm_s24le", tone]);
const tGain = VOICE - TONE_UNDER - lufs(tone);
const ins: string[] = ["-i", chained, "-i", tone];
const fl: string[] = [`[0:a]aformat=sample_rates=48000:channel_layouts=stereo,volume=${vGain.toFixed(2)}dB[v]`, `[1:a]aformat=sample_rates=48000:channel_layouts=stereo,volume=${tGain.toFixed(2)}dB,afade=t=in:d=0.4[tone]`];
const beds: string[] = [];
const bedIns: string[] = [], bedSpec: Array<{ from: number; to: number; g: number; len: number; ms: number; balance: number }> = [];
// every bed's own gain, plus what its measured level was off by (bedFix)
const bedFix: number[] = [];
const bedGraph = () => bedSpec.map((b, i) => `[${i}:a]aformat=sample_rates=48000:channel_layouts=stereo,volume=${(b.g + (bedFix[i] ?? 0)).toFixed(2)}dB,afade=t=in:d=0.8,afade=t=out:st=${Math.max(0, b.len - 1.2).toFixed(2)}:d=1.2,adelay=${b.ms}|${b.ms}[b${i}]`);
for (const [i, b] of (spec.beds ?? []).entries()) {
  const f = abs(b.file);
  const len = Math.max(0.5, b.to - b.from);
  const bl = lufs(f, ["-ss", String(b.inS ?? 0), "-t", String(len)]);
  const target = VOICE - (b.from < COLD ? UNDER_COLD : UNDER_BODY);
  bedIns.push("-ss", String(b.inS ?? 0), "-t", String(len), "-i", f);
  bedSpec.push({ from: b.from, to: b.to, g: target - bl, len, ms: Math.round(b.from * 1000), balance: Math.max(-BALANCE, Math.min(BALANCE, b.gainDb ?? 0)) });
  beds.push(`[b${i}]`);
}
let bedOut = "";
if (beds.length) {
  // the bed carries the narrator's pauses: unchanged under speech, lifted in every pause of 0.2 s or more, eased over
  // 120 ms (the channel's sound falls 18 dB under its speech ~1 time a minute; hand Uber's bed, held 20 dB under the voice,
  // left 5.3 near-silent pauses a minute — "a sharp pause, then a jump"). From the narration's own audio, not word times.
  const swell = Math.max(0, Math.min(6, (spec as { swellDb?: number }).swellDb ?? 6));  // never more: it would lift the music past its measured level
  let swellIn = "";
  {
    // decoded whole or not at all: a short or empty decode (seen once right after a render) made an empty curve and
    // multiplying the beds by it silenced the music — the pause check caught it; the mix now refuses instead
    const decode = () => (spawnSync("ffmpeg", ["-v", "error", "-i", voice, "-ac", "1", "-ar", "1000", "-f", "f32le", "-"], { maxBuffer: 1 << 28 }).stdout as Buffer | null) ?? Buffer.alloc(0);
    let raw = decode();
    for (let k = 0; k < 2 && raw.length / 4000 < voiceLen - 1; k++) raw = decode();
    if (raw.length / 4000 < voiceLen - 1) throw new Error(`mix: the narration decoded to ${(raw.length / 4000).toFixed(1)} s of ${voiceLen.toFixed(1)} s — the bed swell would silence the music; not mixing`);
    const x = new Float32Array(raw.buffer, raw.byteOffset, Math.floor(raw.length / 4));
    const fr = 10, m = Math.floor(x.length / fr), db = new Float32Array(m);
    for (let i = 0; i < m; i++) { let e = 0; for (let k = 0; k < fr; k++) e += x[i * fr + k]! ** 2; db[i] = 10 * Math.log10(e / fr + 1e-12); }
    const sorted = [...db].sort((p, q) => p - q), floor = sorted[Math.floor(m * 0.05)]!, speech = sorted[Math.floor(m * 0.7)]!;
    // a very clean voice (floor −86 dB, Chinese cars film) put the bar at −74 dB: a breath or a word's tail kept most pauses from counting, the music
    // was never lifted and every sentence ended on a hard drop (37 hard gaps a minute, channel ≤ 29) — so the bar never sits more than 34 dB under speech
    const q = Math.max(Math.min(floor + 12, speech - 20), speech - 34), lift = 10 ** (swell / 20);
    const quiet = Array.from(db, (d) => d < q);
    // pauses of 0.2 s or more (20 frames), shrunk by 30 ms at each end so the lift never touches a word
    const target = new Float32Array(m).fill(1);
    for (let i = 0; i < m;) { if (!quiet[i]) { i++; continue; } let j = i; while (j < m && quiet[j]) j++; if (j - i >= 20) for (let k = i + 3; k < j - 3; k++) target[k] = lift; i = j; }
    // ease: 120 ms ramps (a one-pole follower at 10 ms steps reaches 95 % in ~12 steps)
    // the curve runs past the last bed's end (held at its last value): the beds × curve stops at the shorter one, and a
    // curve that ended with the narration would have cut the closing music
    const bedEnd = Math.max(voiceLen, ...(spec.beds ?? []).map((b) => b.to)) + 2;
    const env = new Float32Array(Math.max(m * fr, Math.ceil(bedEnd * 1000))); let g = 1;
    // eased both ways, so the music is already rising as the last word fades, not 100 ms after it
    const ease = new Float32Array(m); for (let i = 0; i < m; i++) { g += (target[i]! - g) * 0.3; ease[i] = g; }
    g = ease[m - 1] ?? 1; for (let i = m - 1; i >= 0; i--) { g += (Math.max(ease[i]!, target[i]!) - g) * 0.3; ease[i] = g; }
    for (let i = 0; i < m; i++) for (let k = 0; k < fr; k++) env[i * fr + k] = ease[i]!;
    g = ease[m - 1] ?? 1;
    env.fill(g, m * fr);
    if (env.length / 1000 < voiceLen - 1) throw new Error("mix: the bed swell curve is shorter than the narration — not mixing");
    // NOT ffmpeg's amultiply: over identical graphs and curves it silenced the music in 3 runs of 5 (its frame pairing is
    // not deterministic; the pause check caught every one). The beds are rendered to a stem, multiplied here sample by
    // sample, and the swelled stem enters the mix as one input.
    const stem = path.join(job, "bed-stem.f32"), swelled = path.join(job, "bed-swelled.f32");
    const render = () => execFileSync("ffmpeg", ["-v", "error", "-y", ...bedIns, "-filter_complex", [...bedGraph(), `${beds.join("")}amix=inputs=${beds.length}:normalize=0:duration=longest[bs]`].join(";"), "-map", "[bs]", "-ac", "2", "-ar", "48000", "-f", "f32le", stem], { maxBuffer: 1 << 26 });
    // each track is measured under the voice on its own and set to the channel's typical level (levels.ts): corrected
    // together, one track 10 dB too loud passed as a good average (2026-12-03); a film's gainDb balances ± 2 dB
    const vLev = levels(chained, { highpass: true }).map((x) => x + vGain), bedIn = ["-f", "f32le", "-ar", "48000", "-ac", "2"];
    for (let pass = 0; pass < 2; pass++) {
      render();
      const bl = levels(stem, { in: bedIn, highpass: true });
      const off = bedOffsets(vLev, bl, bedSpec);
      if (off.some((x) => !Number.isFinite(x))) throw new Error("mix: a music track's level could not be measured — not mixing");
      off.forEach((x, i) => { bedFix[i] = (bedFix[i] ?? 0) + x; });
      if (off.every((x) => Math.abs(x) < 0.3)) break;
      if (pass === 1) render();
    }
    const sb = readFileSync(stem), sx = new Float32Array(sb.buffer, sb.byteOffset, Math.floor(sb.length / 4));
    const frames = sx.length / 2;
    for (let n = 0; n < frames; n++) { const e = env[Math.min(env.length - 1, Math.floor(n / 48))]!; sx[2 * n] = sx[2 * n]! * e; sx[2 * n + 1] = sx[2 * n + 1]! * e; }
    const write = () => writeFileSync(swelled, Buffer.from(sx.buffer, sx.byteOffset, sx.length * 4));
    write();
    // and no passage inside a track (a crescendo, a drop) may come closer to the voice than SECTION_CLOSER allows: it is
    // ridden down slowly, over seconds
    {
      const ride = sectionRide(vLev, levels(swelled, { in: bedIn, highpass: true }));
      for (let i = 0; i < sx.length; i++) { const p = i / 2 / 4800, k = Math.min(ride.length - 1, Math.floor(p)), k2 = Math.min(ride.length - 1, k + 1); sx[i] = sx[i]! * 10 ** ((ride[k]! + (ride[k2]! - ride[k]!) * (p - k)) / 20); }
      write();
      report.tracks = bedSpec.map((b, i) => ({ from: b.from, correctedDb: Math.round(bedFix[i]! * 10) / 10 }));
      report.musicUnderVoice = Math.round(underVoice(vLev, levels(swelled, { in: bedIn, highpass: true })) * 10) / 10;
      console.log(`music ${report.musicUnderVoice} dB under the voice; tracks moved by ${report.tracks.map((t) => t.correctedDb).join(", ")} dB; ${ride.filter((x) => x < -0.5).length / 10} s ridden down`);
    }
    writeFileSync(path.join(job, "bed-swell.f32"), Buffer.from(env.buffer));
    ins.push("-f", "f32le", "-ar", "48000", "-ac", "2", "-i", swelled);
    swellIn = `[${ins.filter((t) => t === "-i").length - 1}:a]`;
  }
  fl.push(`${swellIn}aformat=sample_rates=48000:channel_layouts=stereo[bedraw]`);
  // the music drops out in the narration's pauses as well as at the marked moments: the channel's bed is gone 34 times
  // a minute (its films 18–46) and present 92 % of the time; ours, held under every word, 13 and 99.9 % (compare,
  // hand Uber 2026-12-01). Pauses of 0.25 s or more between words, from the word times.
  const words = (() => { try { return (JSON.parse(readFileSync(path.join(job, "timed-script.json"), "utf8")) as { segments?: Array<{ words?: Array<{ startS: number; endS: number }> }> }).segments?.flatMap((g) => g.words ?? []) ?? []; } catch { return []; } })();
  // OFF unless mix.json asks ("autoDrops": true): measured directly on the channel's finished films, the sound falls
  // 18 dB or more under the speech only ~1 time a minute (pause_depth.py: 0.5–1.9) — the "34 drop-outs a minute" was a
  // stem-separation reading. Dropping the bed in every pause made hand Uber stop dead at sentence after sentence, picture
  // and sound together (owner, 2026-12-01: "a sharp pause, then a jump", 5.7 deep pauses a minute)
  const pauses = (spec as { autoDrops?: boolean }).autoDrops !== true ? [] : words.slice(1).map((w, i) => ({ from: words[i]!.endS + 0.03, to: w.startS - 0.05 })).filter((p) => p.to - p.from >= 0.45 && p.from > 2);  // phrase and sentence breaks only, back before the next word (owner 2026-12-01: hard mutes in every short pause sounded broken)
  // one volume filter per 15 drop-outs (a single expression with a hundred-odd terms runs ffmpeg out of memory); the
  // drop-outs never overlap, so the chain is the same as one filter
  // on the music's own beat, as the channel's editors cut it (tools/audio/beats.py): a pause's drop-out starts on the
  // nearest beat of the bed playing then (within 0.25 s) and returns on a beat before the next word; no beat near → no
  // drop-out (a cut off the beat in the narration's pause sounded broken: owner, 2026-12-01)
  const bedFiles = [...new Set((spec.beds ?? []).map((b) => abs(b.file)))];
  const grids = (() => { try { const r = spawnSync(process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts/venv/bin/python"), ["-I", path.join(ROOT, "tools/audio/beats.py"), ...bedFiles], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 24 }); return JSON.parse(r.stdout) as Record<string, { beats: number[] }>; } catch { return {} as Record<string, { beats: number[] }>; } })();
  const beatsAt = (t: number) => { const b = (spec.beds ?? []).find((x) => t >= x.from && t < x.to); if (!b) return []; const g = grids[abs(b.file)]?.beats ?? []; return g.map((m) => b.from + (m - (b.inS ?? 0))).filter((x) => x >= b.from && x < b.to); };
  const onBeat = pauses.flatMap((p) => { const bs = beatsAt(p.from); const a = bs.filter((x) => Math.abs(x - p.from) <= 0.25).sort((x, y) => Math.abs(x - p.from) - Math.abs(y - p.from))[0]; if (a === undefined) return []; const b = bs.filter((x) => x > a + 0.2 && x <= p.to).at(-1); return b === undefined ? [] : [{ from: a, to: b }]; });
  const all = [...(spec.drops ?? []), ...onBeat];
  const chunks = all.length ? Array.from({ length: Math.ceil(all.length / 15) }, (_, i) => all.slice(i * 15, i * 15 + 15)) : [[]];
  // each drop-out fades out over 80 ms and back over 150 ms (an instant mute reads as a broken file)
  const term = (d: { from: number; to: number }) => `(1-0.94*between(t,${d.from.toFixed(2)},${d.to.toFixed(2)})*clip((t-${d.from.toFixed(2)})/0.08,0,1)*clip((${d.to.toFixed(2)}-t)/0.15,0,1))`;
  chunks.forEach((c, i) => fl.push(`[${i ? `bd${i - 1}` : "bedraw"}]volume='${c.map(term).join("*") || "1"}':eval=frame[${i === chunks.length - 1 ? "beddrop" : `bd${i}`}]`));
  bedOut = "[beddrop]";
}
const cues: string[] = [];
const base = ins.filter((t) => t === "-i").length;  // counted: the bed swell adds an input before the cues
// each effect at the channel's level for its kind (levels.ts); a film's db moves it 3 dB at most
const fam = (() => { try { const li = (JSON.parse(readFileSync(path.join(ROOT, "data/library-index.json"), "utf8")) as { assets: Array<{ id: string; relPath: string }> }).assets, sfx = (JSON.parse(readFileSync(path.join(ROOT, "data/audio-profile.json"), "utf8")) as { sfx: Record<string, { family: string }> }).sfx; return new Map(li.map((a) => [a.relPath, sfx[a.id]?.family])); } catch { return new Map<string, string | undefined>(); } })();
const peaks = new Map<string, number>(), speechDb = speech(levels(chained)).db + vGain;
const cueGain = (c: { file: string; db?: number }) => {
  if (!peaks.has(c.file)) { const l = levels(abs(c.file), { hopS: 0.05 }); let m = -120; for (let i = 0; i < l.length; i++) m = Math.max(m, 10 * Math.log10((10 ** (l[i]! / 10) + 10 ** ((l[i + 1] ?? -120) / 10)) / 2)); peaks.set(c.file, m); }
  const kind = effectKind(c.file, fam.get(c.file.replace(/^Library\//, ""))), g = effectGain({ kind, peakDb: peaks.get(c.file)!, speechDb, askedDb: c.db });
  const e = (report.effects[path.basename(c.file)] ??= { kind, gainDb: g, askedDb: c.db, plays: 0 }); e.plays++;
  return g;
};
for (const [i, c] of (spec.cues ?? []).entries()) {
  ins.push("-i", abs(c.file));
  const ms = Math.max(0, Math.round(c.t * 1000));  // a cue before 0 s (a whoosh leading the first shot) never breaks the mix
  fl.push(`[${base + i}:a]aformat=sample_rates=48000:channel_layouts=stereo,volume=${cueGain(c)}dB,adelay=${ms}|${ms}[s${i}]`);
  cues.push(`[s${i}]`);
}
fl.push(`[v][tone]${bedOut}${cues.join("")}amix=inputs=${2 + (bedOut ? 1 : 0) + cues.length}:normalize=0:duration=longest[m]`);
writeFileSync(path.join(job, "mix.report.json"), JSON.stringify(report, null, 1));
const pre = path.join(job, "premix.wav");
writeFileSync(path.join(job, "mix.graph.txt"), [...ins, "", ...fl].join("\n"));  // what was mixed, every run (to diff two mixes)
execFileSync("ffmpeg", ["-v", "error", "-y", ...ins, "-filter_complex", fl.join(";"), "-map", "[m]", "-c:a", "pcm_s24le", pre], { maxBuffer: 1 << 26 });
// mastering: one steady gain for the whole film and a true-peak limiter (4× the sample rate). loudnorm rode the volume up and
// down whenever a peak stood in its way (it did on every film with effects) and flattened the film's movement.
const LOUD = -12.5, loudOf = (f: string) => lufs(f);
let masterGain = LOUD - loudOf(pre);
const chainOf = (g: number, limit: number) => `volume=${g.toFixed(2)}dB,aresample=192000,alimiter=limit=${limit}:level=false:attack=4:release=80,aresample=48000,apad`;
const master = path.join(job, "master.wav");
// the picture: --picture, else the film's own render, else the measuring draft — a draft mixed with no picture wrote only
// master.wav and compare measured a stale draft_mix.mp4 (hand Uber, 2026-12-01)
const picName = opt("--picture") ?? (["picture.mp4", "draft.mp4"].filter((f) => existsSync(path.join(job, f))).sort((a, b) => statSync(path.join(job, b)).mtimeMs - statSync(path.join(job, a)).mtimeMs)[0] ?? "picture.mp4");
const picLen = (() => { const p = path.join(job, picName); return existsSync(p) ? Number(spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", p], { encoding: "utf8" }).stdout.trim() || 0) : 0; })();
// apad is cut at the picture's length (or the premix's own when there is no picture yet)
const makeMaster = (limit: number) => { const af = chainOf(masterGain, limit); execFileSync("ffmpeg", ["-v", "error", "-y", "-i", pre, "-af", picLen ? af : af.replace(/,apad$/, ""), ...(picLen ? ["-t", picLen.toFixed(3)] : []), "-c:a", "pcm_s24le", master]); };
makeMaster(0.794);
// what the limiter took away is given back as gain (two small steps land within 0.1 LU)
for (let k = 0; k < 2; k++) { const off = LOUD - loudOf(master); if (Math.abs(off) < 0.15) break; masterGain += off; makeMaster(0.794); }
const pic = path.join(job, picName);
const aspect = (() => { try { return (JSON.parse(readFileSync(path.join(job, "job.json"), "utf8")) as { aspect?: string }).aspect; } catch { return undefined; } })();
// a picture smaller than the film's frame is a draft (film-tools render --draft): its mix is never named like the film —
// a measuring draft written as film_16x9.mp4 was watched as the film (owner, 2026-12-01)
const picH = existsSync(pic) ? Number(spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=height", "-of", "csv=p=0", pic], { encoding: "utf8" }).stdout) : 0;
const isDraft = picH > 0 && picH < (aspect === "9:16" ? 1920 : 1080);
const outF = path.join(job, opt("--out") ?? (isDraft ? "draft_mix.mp4" : aspect === "9:16" ? "film_9x16.mp4" : "film_16x9.mp4"));
// a 9:16 film carries its cover as frame one, so the shorts/reels feed shows it with no separate upload (owner, 2026-11-28);
// a 16:9 film's thumbnail stays a separate file. The packaging writes cover_9x16.jpg; every mix puts it back in.
const cover = aspect === "9:16" ? coverPath(job) : null;
const vMap = cover ? ["-loop", "1", "-i", cover, "-filter_complex", "[2:v][0:v]scale2ref[c][b];[c]setsar=1[c1];[b][c1]overlay=0:0:enable='eq(n,0)':shortest=1[vo]", "-map", "[vo]"] : ["-map", "0:v"];
if (existsSync(pic)) execFileSync("ffmpeg", ["-v", "error", "-y", "-i", pic, "-i", master, ...vMap, "-map", "1:a", "-c:v", "libx264", "-crf", "20", "-maxrate", "10M", "-bufsize", "20M", "-preset", "slow", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "320k", "-shortest", outF]);
const meter = (f: string) => {
  // quiet per-frame log, audio only and a large buffer: on a 10-min film the default 1 MB stderr buffer overflowed, the
  // meter read undefined and the true-peak pass below was skipped (hand Uber, −1.0 dBFS shipped to the gate).
  const t = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", f, "-vn", "-af", "ebur128=peak=true:framelog=quiet", "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 26 }).stderr;
  return { I: /^\s+I:\s+(-?[\d.]+) LUFS/m.exec(t)?.[1], P: /^\s+Peak:\s+(-?[\d.]+) dBFS/m.exec(t)?.[1] };
};
let { I, P } = meter(existsSync(outF) ? outF : master);
// AAC encoding lifts inter-sample peaks above the master's limiter (hand FedEx −0.7 dB, hand Eiffel −0.6 dB against the
// −1.5 dB bar): when the encoded film's true peak is over, its audio is limited once more at −3 dBFS and re-encoded,
// the picture copied (both films: −2.2/−2.3 dB, loudness unchanged at −12.6 LUFS).
if (P === undefined || I === undefined) throw new Error(`mix: could not meter ${outF} (loudness/peak unread)`);
// The pass repeats with a lower limit while the re-encoded peak is still over (hand Uber re-voice, 2026-12-01: sharp
// effects made AAC overshoot a −3 dB limit back to −1.0 dB): −2, −3, then −4 dBFS, limited at 4× the sample rate.
for (const limit of [0.794, 0.708, 0.631]) {
  if (!existsSync(outF) || Number(P) <= -1.5) break;
  const tp = outF.replace(/\.mp4$/, ".tp.mp4");
  // from the lossless master every time: the sound is compressed to AAC once, however many tries its peaks take
  makeMaster(limit);
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", outF, "-i", master, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "320k", "-shortest", tp]);  // 4× oversampled: it sees the inter-sample peaks AAC makes
  renameSync(tp, outF);
  ({ I, P } = meter(outF));
}
if (existsSync(outF) && existsSync(pic)) (await import("./provenance.js")).stampFilm(job, outF, pic);  // which picture, sound plan and voice this film is
// the mix's own pauses, measured on what it just wrote (tools/referee/pause_depth.py): a mix whose sound falls to
// near-silence at pause after pause fails here, the cheapest stage the music exists at (owner, 2026-12-01)
if (existsSync(outF)) {
  const allow = (spec.drops ?? []).map((d) => `${d.from}-${d.to}`).join(",");
  const pd = spawnSync(process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts/venv/bin/python"), ["-I", path.join(ROOT, "tools/referee/pause_depth.py"), outF, ...(allow ? ["--allow", allow] : [])], { cwd: ROOT, encoding: "utf8" });
  console.log((pd.stdout ?? "").trim());
  if (pd.status !== 0) process.exitCode = 2;
}
if (existsSync(outF)) {
  const q = spawnSync(PYA, ["-I", path.join(ROOT, "tools/referee/audio_quality.py"), "check", outF], { cwd: ROOT, encoding: "utf8" }), out = (q.stdout ?? "").split("\n").filter((l) => l.startsWith("OUT"));
  console.log(out.length || !q.stdout ? `FAIL sound quality:\n${out.join("\n") || (q.stderr ?? "").slice(-200)}` : "PASS sound quality: tone, movement and cleanness inside the channel's range");
  if (out.length || !q.stdout) process.exitCode = 2;
}
console.log(`mixed${cover ? " (cover as frame one)" : ""}: voice chain + ${vGain >= 0 ? "+" : ""}${vGain.toFixed(1)} dB → −16 LUFS, room tone ${TONE_UNDER} dB under, ${spec.beds?.length ?? 0} bed(s), ${spec.cues?.length ?? 0} cue(s), ${spec.drops?.length ?? 0} drop-out(s); master ${I} LUFS, peak ${P} dB → ${existsSync(pic) ? path.basename(outF) : "master.wav (no picture.mp4 yet)"}`);
