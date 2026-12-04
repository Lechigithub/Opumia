// The blind script test with no API key: a packet of our excerpt among five channel narrations, for clean judges.
// npx tsx apps/cli/src/dev/script-blind.ts out/<job> [script.txt]
import { readFileSync } from "node:fs";
import path from "node:path";
import { runScriptBlind } from "../film-agent/blind.js";
const job = path.resolve(process.argv[2]!), r = await runScriptBlind({ root: process.cwd(), job, text: readFileSync(path.join(job, process.argv[3] ?? "script.txt"), "utf8").replace(/\s+/g, " "), judge: null });
console.log(r.report);
