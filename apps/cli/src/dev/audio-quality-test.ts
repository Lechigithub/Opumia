// Every film's sound at one standard (owner, 2026-12-03): a harsh, a muffled and a boomy voice must all leave the narrator's
// finish inside the channel's range, the check must refuse them before it, and the mix must compress the sound once.
// Offline: speech-like noise, no model.   npx tsx apps/cli/src/dev/audio-quality-test.ts
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const PY = process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts", "venv", "bin", "python");
export function audioQuality(): string[] {
  const bad: string[] = [], want = (ok: boolean, why: string) => { if (!ok) bad.push(why); };
  if (!existsSync("data/referee/magnates-media-audio-quality.json")) return ["the channel's sound has not been measured: python -I tools/referee/audio_quality.py build"];
  const dir = mkdtempSync(path.join(tmpdir(), "aq-"));
  const check = (f: string) => JSON.parse((spawnSync(PY, ["-I", "tools/referee/audio_quality.py", "check", f, "--json"], { encoding: "utf8" }).stdout || "{}").trim().split("\n").at(-1) ?? "{}") as { outside?: string[] };
  try {
    for (const [name, tone] of [["harsh", "treble=g=6:f=2500"], ["muffled", "lowpass=f=1800:p=1"], ["boomy", "bass=g=10:f=200"]] as const) {
      const f = path.join(dir, `${name}.wav`), o = path.join(dir, `${name}_out.wav`);
      // noise in syllables and sentences, tilted like speech
      spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "anoisesrc=color=pink:d=40:r=48000:amplitude=0.5:seed=3", "-af", `highpass=f=90,volume='(0.25+0.75*abs(sin(13*t)))*if(lt(mod(t,4),3.4),1,0.003)':eval=frame,${tone}`, "-ac", "1", f]);
      const isTone = (k: string) => /Hz/.test(k), before = (check(f).outside ?? []).filter(isTone);
      const r = spawnSync(PY, ["-I", "tools/audio/voice_finish.py", f, o], { encoding: "utf8" }), after = (check(o).outside ?? ["not measured"]).filter((k) => isTone(k) || k === "not measured");
      want(before.length > 0, `a ${name} voice passed the check`);
      want(r.status === 0 && after.length === 0, `a ${name} voice left the finish with ${after.join(", ") || (r.stderr ?? "").slice(-160)}`);
    }
    const mix = readFileSync("apps/cli/src/film-agent/mix.ts", "utf8"), story = readFileSync("packages/narration/src/directed.ts", "utf8") + readFileSync("packages/narration/src/refit.ts", "utf8");
    want(/voice_finish\.py/.test(mix) && !/acompressor/.test(mix) && !/loudnorm=I/.test(mix), "the mix has a fixed voice chain or a loudness rider again");
    want(!/"-i", outF, "-c:v", "copy", "-af"/.test(mix), "the finished sound is decoded and compressed again");
    want(!/libmp3lame/.test(story), "the narration is saved as an MP3 while it is edited");
    want(/"audio_quality"/.test(readFileSync("apps/cli/src/film-agent/gate.ts", "utf8")), "the gate does not check the sound's quality");
  } finally { rmSync(dir, { recursive: true, force: true }); }
  return bad;
}
if (process.argv[1]?.endsWith("audio-quality-test.ts")) { const f = audioQuality(); console.log(f.length ? `FAIL\n${f.map((x) => `- ${x}`).join("\n")}` : "audio quality: bad voices refused, every finished voice in the channel's range"); process.exitCode = f.length ? 1 : 0; }
