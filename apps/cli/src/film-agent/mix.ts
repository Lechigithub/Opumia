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
import { existsSync, readFileSync, renameSync } from "node:fs";
import path from "node:path";
import { coverPath } from "./plan.js";

const ROOT = process.env.OPUMIA_ROOT ?? process.cwd();
const job = path.resolve(process.argv[2]!);
const opt = (k: string) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : undefined);
const spec = JSON.parse(readFileSync(path.join(job, "mix.json"), "utf8")) as { beds?: Array<{ file: string; from: number; to: number; inS?: number; gainDb?: number }>; cues?: Array<{ t: number; file: string; db?: number }>; drops?: Array<{ from: number; to: number }> };
const abs = (f: string) => (path.isAbsolute(f) ? f : existsSync(path.join(job, f)) ? path.join(job, f) : path.join(ROOT, f));
const lufs = (f: string, extra: string[] = []) => {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-nostats", ...extra, "-i", f, "-vn", "-af", "ebur128=framelog=quiet", "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 26 }).stderr;
  const m = [...r.matchAll(/^\s+I:\s+(-?[\d.]+) LUFS/gm)].map((x) => Number(x[1]));
  return m.length ? m[m.length - 1]! : -23;
};
// the narration the word times belong to: produce may reshape the cold open (narration-shaped.mp3) and rewrite the
// times to it — timed-script.json names the file that matches them
const timedVoice = (() => { try { return (JSON.parse(readFileSync(path.join(job, "timed-script.json"), "utf8")) as { voice?: { audioPath?: string } }).voice?.audioPath; } catch { return undefined; } })();
const voice = timedVoice && existsSync(timedVoice) ? timedVoice : existsSync(path.join(job, "narration-shaped.mp3")) ? path.join(job, "narration-shaped.mp3") : path.join(job, "narration.mp3");
// Bed levels by loudness meter: 15.8 / 19.1 dB under the voice measured as LUFS on the channels' mixes; once not ducked,
// Demucs separation (the referee's measure) read our voice 18.2 dB over the bed against the channels' 21.5. Tried on
// agent Juicero (2026-11-27): 1.5 dB lower → 20.5 dB, sound referee 0.74 (0 dB: 0.79 but 3 dB too loud; 3 dB: 0.64).
// film-tools compare on hand Uber (2026-12-01): Demucs read our voice 24.9 dB over the bed against the channel's 19.1
// (its films 14.8–24.7) — the beds come up 4 dB from the meter's levels.
const VOICE = -16, COLD = 15, UNDER_COLD = 13.3, UNDER_BODY = 16.6, TONE_UNDER = 27;
// the broadcast voice chain (warmth, presence, de-ess, two-stage compression, short reflections — the same chain the
// platform's narration was always mastered with), rendered once, then levelled to −16 LUFS
const chained = path.join(job, "voice-chain.wav");
execFileSync("ffmpeg", ["-v", "error", "-y", "-i", voice, "-af", "aresample=48000,aformat=channel_layouts=stereo,highpass=f=70,equalizer=f=160:t=q:w=1.0:g=2,equalizer=f=380:t=q:w=1.4:g=-2,equalizer=f=3200:t=q:w=1.2:g=1.5,deesser=i=0.35:m=0.5:f=0.5,acompressor=threshold=-24dB:ratio=2.2:attack=20:release=250:makeup=2,acompressor=threshold=-12dB:ratio=4:attack=3:release=60:makeup=1,highshelf=f=11000:g=1,aecho=1:1:31|53:0.14|0.09,aecho=1:1:23|41:0.12|0.08", "-c:a", "pcm_s24le", chained]);
const vGain = VOICE - lufs(chained);
// room tone: measured on five MagnatesMedia films, the quietest 1 % of the sound sits 21–33 dB under the speech; a dry
// voice on digital silence reads as synthetic — filtered brown noise ≈ 27 dB under the voice across the whole film
const voiceLen = Number(spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", chained], { encoding: "utf8" }).stdout.trim() || 60);
const tone = path.join(job, "room-tone.wav");
execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `anoisesrc=color=brown:amplitude=1:sample_rate=48000:duration=${(voiceLen + 8).toFixed(2)}:seed=7`, "-af", "highpass=f=80,lowpass=f=1800,aformat=channel_layouts=stereo", "-c:a", "pcm_s24le", tone]);
const tGain = VOICE - TONE_UNDER - lufs(tone);
const ins: string[] = ["-i", chained, "-i", tone];
const fl: string[] = [`[0:a]aformat=sample_rates=48000:channel_layouts=stereo,volume=${vGain.toFixed(2)}dB[v]`, `[1:a]aformat=sample_rates=48000:channel_layouts=stereo,volume=${tGain.toFixed(2)}dB,afade=t=in:d=0.4[tone]`];
const beds: string[] = [];
for (const [i, b] of (spec.beds ?? []).entries()) {
  const f = abs(b.file);
  const len = Math.max(0.5, b.to - b.from);
  const bl = lufs(f, ["-ss", String(b.inS ?? 0), "-t", String(len)]);
  const target = VOICE - (b.from < COLD ? UNDER_COLD : UNDER_BODY);
  const g = target - bl + (b.gainDb ?? 0);
  ins.push("-ss", String(b.inS ?? 0), "-t", String(len), "-i", f);
  const ms = Math.round(b.from * 1000);
  fl.push(`[${i + 2}:a]aformat=sample_rates=48000:channel_layouts=stereo,volume=${g.toFixed(2)}dB,afade=t=in:d=0.8,afade=t=out:st=${Math.max(0, len - 1.2).toFixed(2)}:d=1.2,adelay=${ms}|${ms}[b${i}]`);
  beds.push(`[b${i}]`);
}
let bedOut = "";
if (beds.length) {
  fl.push(`${beds.join("")}amix=inputs=${beds.length}:normalize=0:duration=longest[bedraw]`);
  // the music drops out in the narration's pauses as well as at the marked moments: the channel's bed is gone 34 times
  // a minute (its films 18–46) and present 92 % of the time; ours, held under every word, 13 and 99.9 % (compare,
  // hand Uber 2026-12-01). Pauses of 0.25 s or more between words, from the word times.
  const words = (() => { try { return (JSON.parse(readFileSync(path.join(job, "timed-script.json"), "utf8")) as { segments?: Array<{ words?: Array<{ startS: number; endS: number }> }> }).segments?.flatMap((g) => g.words ?? []) ?? []; } catch { return []; } })();
  const pauses = (spec as { autoDrops?: boolean }).autoDrops === false ? [] : words.slice(1).map((w, i) => ({ from: words[i]!.endS + 0.03, to: w.startS - 0.05 })).filter((p) => p.to - p.from >= 0.45 && p.from > 2);  // phrase and sentence breaks only, back before the next word (owner 2026-12-01: hard mutes in every short pause sounded broken)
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
const base = 2 + (spec.beds?.length ?? 0);
for (const [i, c] of (spec.cues ?? []).entries()) {
  ins.push("-i", abs(c.file));
  const ms = Math.round(c.t * 1000);
  fl.push(`[${base + i}:a]aformat=sample_rates=48000:channel_layouts=stereo,volume=${c.db ?? -10}dB,adelay=${ms}|${ms}[s${i}]`);
  cues.push(`[s${i}]`);
}
fl.push(`[v][tone]${bedOut}${cues.join("")}amix=inputs=${2 + (bedOut ? 1 : 0) + cues.length}:normalize=0:duration=longest[m]`);
const pre = path.join(job, "premix.wav");
execFileSync("ffmpeg", ["-v", "error", "-y", ...ins, "-filter_complex", fl.join(";"), "-map", "[m]", "-c:a", "pcm_s24le", pre], { maxBuffer: 1 << 26 });
const r = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", pre, "-af", "loudnorm=I=-12.5:TP=-1.5:LRA=11:print_format=json", "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 26 }).stderr;
const j = JSON.parse(r.slice(r.lastIndexOf("{"), r.lastIndexOf("}") + 1)) as Record<string, string>;
const af = `loudnorm=I=-12.5:TP=-1.5:LRA=11:measured_I=${j.input_i}:measured_TP=${j.input_tp}:measured_LRA=${j.input_lra}:measured_thresh=${j.input_thresh}:offset=${j.target_offset}:linear=true,alimiter=limit=0.8128:level=false,aresample=48000,apad`;
const master = path.join(job, "master.wav");
const picLen = (() => { const p = path.join(job, opt("--picture") ?? "picture.mp4"); return existsSync(p) ? Number(spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", p], { encoding: "utf8" }).stdout.trim() || 0) : 0; })();
// apad is cut at the picture's length (or the premix's own when there is no picture yet)
execFileSync("ffmpeg", ["-v", "error", "-y", "-i", pre, "-af", picLen ? af : af.replace(/,apad$/, ""), ...(picLen ? ["-t", picLen.toFixed(3)] : []), "-c:a", "pcm_s24le", master]);
const pic = path.join(job, opt("--picture") ?? "picture.mp4");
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
if (existsSync(pic)) execFileSync("ffmpeg", ["-v", "error", "-y", "-i", pic, "-i", master, ...vMap, "-map", "1:a", "-c:v", "libx264", "-crf", "20", "-maxrate", "10M", "-bufsize", "20M", "-preset", "slow", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "256k", "-shortest", outF]);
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
if (existsSync(outF) && Number(P) > -1.5) {
  const tp = outF.replace(/\.mp4$/, ".tp.mp4");
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", outF, "-c:v", "copy", "-af", "alimiter=limit=0.708:level=false:attack=1:release=50", "-c:a", "aac", "-b:a", "256k", tp]);
  renameSync(tp, outF);
  ({ I, P } = meter(outF));
}
console.log(`mixed${cover ? " (cover as frame one)" : ""}: voice chain + ${vGain >= 0 ? "+" : ""}${vGain.toFixed(1)} dB → −16 LUFS, room tone ${TONE_UNDER} dB under, ${spec.beds?.length ?? 0} bed(s), ${spec.cues?.length ?? 0} cue(s), ${spec.drops?.length ?? 0} drop-out(s); master ${I} LUFS, peak ${P} dB → ${existsSync(pic) ? path.basename(outF) : "master.wav (no picture.mp4 yet)"}`);
