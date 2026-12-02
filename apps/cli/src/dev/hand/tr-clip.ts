// transcribe one clip (listen-back spot check): npx tsx apps/cli/src/dev/hand/tr-clip.ts <file.wav>
import path from "node:path";
import { transcribe } from "@opumia/senses";
const r = await transcribe(path.resolve(process.argv[2]!), { dataDir: path.resolve("data"), language: "en" });
console.log(r.text);
