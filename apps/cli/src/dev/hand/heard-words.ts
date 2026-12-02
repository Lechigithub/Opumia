// The narration's words as heard, with their times in the audio (local ASR) → <job>/heard-words.json.
// The ElevenLabs timing data drifts ±0.5 s from its own audio (hand Uber, 2026-12-01); a film is cut to the words
// where they are actually spoken.   npx tsx apps/cli/src/dev/hand/heard-words.ts out/<job>
import { writeFileSync, renameSync } from "node:fs";
import path from "node:path";
import { transcribe } from "@opumia/senses";
import { narrationFile } from "../../film-agent/voice-seams.js";
const job = path.resolve(process.argv[2] ?? "."), root = path.resolve(job, "..", "..");
const f = narrationFile(job) ?? path.join(job, "narration.wav");
const h = await transcribe(f, { dataDir: path.join(root, "data"), language: "en" });
const out = path.join(job, "heard-words.json");
writeFileSync(out + ".tmp", JSON.stringify({ file: path.basename(f), backend: h.backend, words: h.words }, null, 0)); renameSync(out + ".tmp", out);
console.log(`${h.words.length} words heard in ${path.basename(f)} (${h.backend}, ${h.seconds} s)`);
