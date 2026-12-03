// Seams in the narration itself: where the voice track was cut rather than paused (tools/referee/voice_seams.py).
// Hand Uber, 2026-12-01: a hand assembler cut every sentence into digital silence — 104 seams, the owner heard a jump on
// almost every line — and the listen-back, the sound referee (0.98 on the mix) and the integrity check all passed it,
// because the bed and room tone masked the drops in the mix. This reads the narration file, before the mix hides it.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

/** The narration the mix uses — the one file both mix.ts and this check read, so the check can never pass a file the
 *  film does not carry (hand Uber, 2026-12-01: narration.wav was replaced and checked clean while timed-script.json still
 *  sent the mix the seamed narration_v6.wav; the owner heard the old seams). */
export function narrationFile(job: string): string | null {
  let timed: string | undefined;
  try { timed = (JSON.parse(readFileSync(path.join(job, "timed-script.json"), "utf8")) as { voice?: { audioPath?: string } }).voice?.audioPath; } catch { /* none */ }
  if (timed && existsSync(timed)) return timed;
  for (const f of ["narration-shaped.wav", "narration-shaped.mp3", "narration.wav", "narration.mp3"]) if (existsSync(path.join(job, f))) return path.join(job, f);
  return null;
}

export function voiceSeams(root: string, job: string): { pass: boolean; detail: string } {
  const f = narrationFile(job);
  if (!f) return { pass: false, detail: "no narration file to check for seams" };
  const py = process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts", "venv", "bin", "python");
  const r = spawnSync(py, ["-I", path.join(root, "tools/referee/voice_seams.py"), f, "--json"], { cwd: root, encoding: "utf8", timeout: 600_000 });
  try {
    const v = JSON.parse((r.stdout ?? "").trim().split("\n").at(-1) ?? "") as { pass: boolean; silences: number; hard: number; fragments?: number; dead_air?: number; at: number[] };
    return { pass: v.pass, detail: v.pass ? `${path.basename(f)}: no seams (no digital silence inside the speech, no line cut off, no stray fragment, no dead air)` : `${path.basename(f)}: ${v.silences} digital-silence gap(s), ${v.hard} hard cut(s), ${v.fragments ?? 0} stray fragment(s), ${v.dead_air ?? 0} dead-air pause(s) at ${v.at.slice(0, 8).join(", ")} s — the voice was cut, not paused: join takes with their own air and crossfades (the narration path does), never into digital silence or inside a word` };
  } catch { return { pass: false, detail: `the narration could not be checked for seams: ${(r.stderr ?? "").slice(-160)}` }; }
}

/** Are the words where the timed script says? Every cut and word cue is set to these times (tools/referee/voice_timing.py;
 *  hand Uber, 2026-12-01: ElevenLabs' timing put 5 of 102 sentence starts on an actual onset). */
export function voiceTiming(root: string, job: string): { pass: boolean; detail: string } {
  const f = narrationFile(job), ts = path.join(job, "timed-script.json");
  if (!f || !existsSync(ts)) return { pass: false, detail: "no narration or timed script to check the word times against" };
  const py = process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts", "venv", "bin", "python");
  const r = spawnSync(py, ["-I", path.join(root, "tools/referee/voice_timing.py"), ts, f, "--json"], { cwd: root, encoding: "utf8", timeout: 600_000 });
  try {
    const v = JSON.parse((r.stdout ?? "").trim().split("\n").at(-1) ?? "") as { pass: boolean; share: number; checked: number; off: number[] };
    return { pass: v.pass, detail: `${Math.round(v.share * 100)} % of ${v.checked} sentence starts on their real onset (bar 90 %)${v.pass ? "" : ` — off at ${v.off.slice(0, 8).join(", ")} s: the cut and the words are set to wrong times; take the times from the audio`}` };
  } catch { return { pass: false, detail: `the word times could not be checked: ${(r.stderr ?? "").slice(-160)}` }; }
}

/** Both voice checks, for the cheapest stage that has a narration (the story stage, the mix). */
export function voiceIntegrity(root: string, job: string): { pass: boolean; detail: string } {
  const s = voiceSeams(root, job), t = voiceTiming(root, job);
  return { pass: s.pass && t.pass, detail: `seams: ${s.detail}; timing: ${t.detail}` };
}
