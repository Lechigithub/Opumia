// Every free script check at once, for a film written by hand (no model, no key): the voice meter, the script referee, the channel's
// structure and the story check. npx tsx apps/cli/src/dev/script-score.ts out/<job> [script.txt]   (paragraphs split by blank lines)
import { readFileSync } from "node:fs";
import path from "node:path";
import { ensureReferenceFilms } from "../../../../packages/agents/src/story-measure.js";
import { heldBackScripts, scriptReferee, scriptRefereeReport } from "../../../../packages/agents/src/script-referee.js";
import { offendersReport, voiceBand, voiceReport, voiceStats } from "../../../../packages/agents/src/voice-meter.js";
import { storyCheck } from "../film-agent/story-check.js";

const ROOT = process.cwd(), job = path.resolve(process.argv[2] ?? "."), text = readFileSync(path.join(job, process.argv[3] ?? "script.txt"), "utf8").replace(/^#.*$/gm, "").trim();
const data = path.join(ROOT, "data"), films = await ensureReferenceFilms({ reference: path.join(ROOT, "Reference"), data, channelId: "magnates-media" });
const band = voiceBand({ data, films, held: heldBackScripts(data) }), words = text.split(/\s+/).length;
console.log(`${words} words ≈ ${(words / 166).toFixed(1)} min\n${voiceReport(voiceStats(text), band)}\n${offendersReport(text)}`);
const v = scriptReferee(ROOT, text);
console.log(v ? scriptRefereeReport(v) : "script referee: no answer");
const s = storyCheck(ROOT, job, text);
console.log(`${s.pass ? "PASS" : "FAIL"} story: ${s.detail}`);
