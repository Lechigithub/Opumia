// Listen-back for a hand film's narration: transcribe narration.wav, compare word for word with timed-script.json,
// write narration.report.json (wer, unresolved) the way the directed narration does, so the gate's voice_words check
// sees a hand film's narration too.  npx tsx apps/cli/src/dev/hand/listen-back.ts out/<job>
import { readFileSync, writeFileSync, renameSync, mkdtempSync } from "node:fs";
import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { transcribe, diffSpeech } from "@opumia/senses";

const job = path.resolve(process.argv[2] ?? ".");
const root = path.resolve(job, "..", "..");
const ts = JSON.parse(readFileSync(path.join(job, "timed-script.json"), "utf8")) as { audioPath?: string; segments: Array<{ words: Array<{ word: string; startS: number }> }> };
const words = ts.segments.flatMap((s) => s.words);
const { narrationFile } = await import("../../film-agent/voice-seams.js");
const voiceFile = narrationFile(job) ?? path.join(job, "narration.wav");  // the file the mix uses
console.log(`listening to ${path.basename(voiceFile)}`);
const heard = await transcribe(voiceFile, { dataDir: path.join(root, "data"), language: "en" });
const diff = diffSpeech(words, heard.words);
// A figure the script spells out ("ninety thousand") and the transcriber writes as digits ("$90,000") is the same speech:
// those are format, not error (the directed narration confirms them by sound; a hand film's script is written in words).
const NUMW = /^(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion|point|and|a|half)( |$)/i;
const format = (x: { expected: string; heard: string }) => /\d/.test(x.heard) || (x.heard === "" && NUMW.test(x.expected.replace(/[^\p{L} ]/gu, "")));
let real = diff.issues.filter((x) => x.kind !== "extra" && !format(x));
// a run of 3+ missing words is checked again on its own clip: the whole-file pass can skip a phrase that is plainly
// spoken (hand Uber v8, 446 s: "the only one who can see both of them is Uber" heard in full on its own)
const runs: Array<typeof real> = [];
for (const x of real) { const last = runs.at(-1); if (x.kind === "missing" && last && last.at(-1)!.kind === "missing" && x.scriptIndex === last.at(-1)!.scriptIndex + 1) last.push(x); else runs.push([x]); }
const tmp = mkdtempSync(path.join(os.tmpdir(), "lb-"));
const heardAgain = new Set<object>();
for (const r of runs.filter((r) => r.length >= 3 && r[0]!.kind === "missing")) {
  const a = Math.max(0, r[0]!.atS - 2), b = r.at(-1)!.atS + 2, clip = path.join(tmp, `c${Math.round(a * 100)}.wav`);
  spawnSync("ffmpeg", ["-v", "error", "-y", "-ss", String(a), "-to", String(b), "-i", voiceFile, clip]);
  const t = (await transcribe(clip, { dataDir: path.join(root, "data"), language: "en" })).words.map((w) => w.word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""));
  for (const x of r) if (t.includes(x.expected.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""))) heardAgain.add(x);
}
if (heardAgain.size) console.log(`  ${heardAgain.size} word(s) the whole-file pass skipped were heard on their own clip`);
real = real.filter((x) => !heardAgain.has(x));
const wer = Math.round((real.length / words.length) * 1000) / 1000;
const near = (t: number) => { const i = words.findIndex((w) => w.startS > t + 0.01); return words.slice(Math.max(0, (i < 0 ? words.length : i) - 6), (i < 0 ? words.length : i) + 3).map((w) => w.word).join(" "); };
const { contentId } = await import("../../film-agent/provenance.js");
const report = { audio: contentId(voiceFile), lines: ts.segments.length, asr: heard.backend, wer, issues: diff.issues.map((x) => ({ ...x, context: near(x.atS) })), unresolved: [] as string[], at: new Date().toISOString(), source: "dev/hand/listen-back.ts" };
const f = path.join(job, "narration.report.json");
writeFileSync(f + ".tmp", JSON.stringify(report, null, 2)); renameSync(f + ".tmp", f);
console.log(`listen-back (${heard.backend}, ${heard.seconds} s): word error ${(wer * 100).toFixed(1)} % over ${words.length} words; ${real.length} missing/swapped, ${diff.issues.filter((x) => x.kind !== "extra").length - real.length} figures heard as digits (format, not error), ${diff.issues.filter((x) => x.kind === "extra").length} extra`);
for (const x of real.slice(0, 40)) console.log(`  ${x.atS.toFixed(1)} s ${x.kind}: "${x.expected}" heard "${x.heard}" — ${near(x.atS)}`);
