// captions.srt from a film's timed script.  npx tsx apps/cli/src/dev/hand/captions.ts out/<job>
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
const job = path.resolve(process.argv[2] ?? "."), ts = JSON.parse(readFileSync(path.join(job, "timed-script.json"), "utf8")) as { segments: Array<{ words: Array<{ word: string; startS: number; endS: number }> }> };
const t = (s: number) => { const ms = Math.round(s * 1000), p = (n: number, w = 2) => String(n).padStart(w, "0"); return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`; };
const out: string[] = []; let n = 0;
for (const s of ts.segments) {
  let g: typeof s.words = [];
  const flush = () => { if (g.length) out.push(`${++n}\n${t(g[0]!.startS)} --> ${t(Math.max(g.at(-1)!.endS, g[0]!.startS + 0.6))}\n${g.map((w) => w.word).join(" ")}\n`); g = []; };
  for (const w of s.words) { g.push(w); if (g.map((x) => x.word).join(" ").length > 36 || (/[,.?!]$/.test(w.word) && g.length >= 4)) flush(); }
  flush();
}
writeFileSync(path.join(job, "captions.srt"), out.join("\n")); console.log(`${n} captions`);
