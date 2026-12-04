// Record a hand film's narration paragraph by paragraph with the channel's voice (ElevenLabs only, no Claude API):
// one take per paragraph at speed 1.0 (the voice's natural pace), the neighbouring paragraphs passed as context so
// the delivery runs on, each take's character timings saved for alignment.
//   npx tsx apps/cli/src/dev/hand/narrate-paragraphs.ts <job dir> <script.txt> <prefix>
// Writes <job>/<prefix>_<n>.mp3 and <job>/<prefix>_<n>.align.json. Paid (ElevenLabs characters): owner approval first.
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DEFAULT_TTS_MODEL, resolveChannelVoice, ttsWithTimestamps } from "@opumia/narration";
import { loadKeys } from "../../keys.js";

const pos = process.argv.slice(2).filter((a, i, all) => !a.startsWith("--") && !(all[i - 1] ?? "").startsWith("--"));
const [jobArg, scriptArg, prefix = "take_v4"] = pos;
// --stability / --style: a delivery test against the channel's measured narrator (never speed: the voice keeps its pace)
const num = (k: string) => { const i = process.argv.indexOf(k); return i > 0 ? Number(process.argv[i + 1]) : undefined; };
if (!jobArg || !scriptArg) throw new Error("usage: narrate-paragraphs.ts <job> <script.txt> [prefix]");
const root = path.resolve(process.cwd());
loadKeys(root);
const job = path.resolve(jobArg);
const paras = readFileSync(path.resolve(scriptArg), "utf8").split("\n").map((s) => s.trim()).filter(Boolean);
const voice = await resolveChannelVoice("magnates-media", path.join(root, "data"));
const atomic = (f: string, b: Buffer | string) => { writeFileSync(`${f}.tmp`, b); renameSync(`${f}.tmp`, f); };
let chars = 0;
const only = num("--only");  // re-record one paragraph (0-based), its neighbours still passed as context
for (let i = 0; i < paras.length; i++) {
  if (only !== undefined && i !== only) continue;
  const r = await ttsWithTimestamps({
    voiceId: voice.voiceId, modelId: process.env.OPUMIA_TTS_MODEL ?? DEFAULT_TTS_MODEL, text: paras[i]!,
    speed: 1.0, stability: num("--stability") ?? voice.settings.stability, similarityBoost: voice.settings.similarityBoost, style: num("--style") ?? voice.settings.style,
    ...(i > 0 ? { previousText: paras[i - 1]!.slice(-600) } : {}), ...(i + 1 < paras.length ? { nextText: paras[i + 1]!.slice(0, 600) } : {}),
  });
  atomic(path.join(job, `${prefix}_${i}.mp3`), r.audio);
  atomic(path.join(job, `${prefix}_${i}.align.json`), JSON.stringify(r.alignment));
  chars += r.characters;
  console.log(`paragraph ${i + 1}/${paras.length}: ${r.characters} chars`);
}
console.log(`done: ${chars} characters, voice ${voice.name}`);
