// Score a folder of stills with the picture referee, lowest first (offline; the same model preflight uses).
import { readdirSync } from "node:fs";
import path from "node:path";
import { refereeScore } from "../referee/score.js";
const dir = path.resolve(process.argv[2]!), root = process.cwd();
const files = readdirSync(dir).filter((f) => f.endsWith(".jpg")).map((f) => path.join(dir, f));
const v = await refereeScore({ root, data: path.join(root, "data"), reference: path.join(root, "Reference"), channel: "magnates-media", stills: files });
console.log(`mean ${v.score} (bar ${v.bar}) on ${files.length}`);
for (const s of [...v.stretches].sort((a, b) => a.score - b.score)) console.log(s.score.toFixed(2), path.basename(s.file ?? ""));
