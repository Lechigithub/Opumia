// Paragraph takes → narration.wav + timed-script.json, for a hand film. Word times come from the audio itself (local ASR), never from ElevenLabs'
// character timing (it drifts ±0.5 s). Pauses over 0.5 s inside a paragraph are shortened in their quietest part; every gap is filled with the take's own
// room, never with digital silence. Says which paragraph does not match its text.
//   npx tsx apps/cli/src/dev/hand/assemble-narration.ts out/<job> <paras.txt> <prefix> "<gap after paragraph 1,2,…>" [sections "0,1,4,6,8"] [longest pause, s: 0.5]
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { alignWords } from "@opumia/narration";
import { transcribe } from "@opumia/senses";

const [jobArg, parasArg, prefix, gapsArg = "", secArg = "0", maxP = "0.5"] = process.argv.slice(2), PAUSE = Number(maxP), job = path.resolve(jobArg!), root = path.resolve(job, "..", ".."), SR = 44100;
const paras = readFileSync(path.resolve(parasArg!), "utf8").split("\n").map((s) => s.trim()).filter(Boolean), gaps = gapsArg.split(",").map(Number), secs = secArg.split(",").map(Number);
const load = (f: string) => { const r = spawnSync("ffmpeg", ["-v", "error", "-i", f, "-ar", String(SR), "-ac", "1", "-f", "f32le", "-"], { maxBuffer: 1 << 30 }).stdout; return new Float32Array(r.buffer, r.byteOffset, r.byteLength >> 2).slice(); };
const rms = (a: Float32Array, i: number, n: number) => { let s = 0; for (let k = i; k < i + n && k < a.length; k++) s += a[k]! * a[k]!; return Math.sqrt(s / n); };
const FR = Math.round(SR * 0.01);
/** the quietest 250 ms of a take: its room */
function room(a: Float32Array): Float32Array { const n = Math.round(SR * 0.25); let best = 0, v = Infinity; for (let i = 0; i + n < a.length; i += FR * 2) { const r = rms(a, i, n); if (r > 1e-6 && r < v) { v = r; best = i; } } return a.slice(best, best + n); }
function fill(r: Float32Array, n: number): Float32Array { const o = new Float32Array(n), m = r.length, x = Math.round(m * 0.3); let p = 0; while (p < n) { for (let k = 0; k < m && p + k < n; k++) { const w = Math.min(1, k / x, (m - 1 - k) / x); o[p + k]! += r[k]! * (p === 0 && k < x ? 1 : w); } p += m - x; } return o; }
type W = { word: string; startS: number; endS: number };
const out: Float32Array[] = [], seg: Array<{ p: number; words: W[] }> = []; let at = 0, xf = Math.round(SR * 0.012);
const push = (a: Float32Array) => { const last = out.at(-1); if (last && last.length > xf && a.length > xf) { for (let k = 0; k < xf; k++) last[last.length - xf + k] = last[last.length - xf + k]! * (1 - k / xf) + a[k]! * (k / xf); out.push(a.slice(xf)); at += a.length - xf; } else { out.push(a); at += a.length; } };
push(fill(room(load(path.join(job, `${prefix}_0.mp3`))), Math.round(SR * 0.3)));
for (let i = 0; i < paras.length; i++) {
  const f = path.join(job, `${prefix}_${i}.mp3`), a = load(f), r = room(a), cache = path.join(job, `${prefix}_${i}.heard.json`);
  if (!existsSync(cache)) { const h = await transcribe(f, { dataDir: path.join(root, "data"), language: "en" }); writeFileSync(cache, JSON.stringify(h.words)); }
  const heard = JSON.parse(readFileSync(cache, "utf8")) as Array<{ word: string; start: number; end: number }>, text = paras[i]!.split(/\s+/);
  const ws = alignWords(text, heard.map((h) => ({ text: h.word, startS: h.start, endS: h.end })));
  const miss = ws.filter((w) => !w.matched).map((w) => w.word), t0 = Math.max(0, ws[0]!.startS - 0.1), t1 = Math.min(a.length / SR, ws.at(-1)!.endS + 0.22);
  console.log(`¶${i + 1} ${(a.length / SR).toFixed(1)} s, ${text.length} words, heard ${heard.length}; unmatched: ${miss.slice(0, 14).join(" ") || "none"}`);
  // long pauses: cut their quiet middle
  const cuts: Array<[number, number]> = [];
  for (let k = 1; k < ws.length; k++) {
    let x = Math.round(ws[k - 1]!.endS * SR), y = Math.round(ws[k]!.startS * SR); if (y - x < SR * PAUSE) continue;
    const th = Math.max(rms(r, 0, r.length) * 4, 0.0025); while (x < y && rms(a, x, FR) > th) x += FR; while (y > x && rms(a, y - FR, FR) > th) y -= FR;
    const over = y - x - Math.round(SR * PAUSE); if (over > FR * 3) { const m = x + Math.round((y - x - over) / 2); cuts.push([m, m + over]); console.log(`   pause ${((y - x) / SR).toFixed(2)} s after "${ws[k - 1]!.word}" shortened`); }
  }
  const parts: Float32Array[] = []; let p = Math.round(t0 * SR); const shift = (t: number) => { let s = t * SR - t0 * SR; for (const [u, v] of cuts) if (t * SR >= v) s -= v - u + xf; return s / SR; };
  for (const [u, v] of [...cuts, [Math.round(t1 * SR), 0] as [number, number]]) { parts.push(a.slice(p, u)); p = v; }
  const base = at / SR - xf / SR; for (const q of parts) push(q);
  seg.push({ p: i, words: ws.map((w) => ({ word: w.word, startS: +(base + shift(w.startS)).toFixed(3), endS: +(base + shift(w.endS)).toFixed(3) })) });
  push(fill(r, Math.round(SR * (gaps[i] || 0.45))));
}
const n = out.reduce((s, x) => s + x.length, 0), pcm = new Float32Array(n); let q = 0; for (const x of out) { pcm.set(x, q); q += x.length; }
const wav = path.join(job, "narration.wav"); spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "f32le", "-ar", String(SR), "-ac", "1", "-i", "-", "-c:a", "pcm_s24le", `${wav}.tmp.wav`], { input: Buffer.from(pcm.buffer), maxBuffer: 1 << 30 }); renameSync(`${wav}.tmp.wav`, wav);
// a sentence starts where its speech starts: the recogniser is up to 0.4 s off after a pause, so each start moves to the real onset beside it
const on: Array<[number, number]> = []; { const h = Math.round(SR * 0.005), db: number[] = []; for (let i = 0; i + h <= n; i += h) db.push(20 * Math.log10(rms(pcm, i, h) + 1e-9)); const so = [...db].sort((a, b) => a - b), pc = (x: number) => so[Math.floor(so.length * x)]!, th = Math.min(pc(0.05) + 12, pc(0.7) - 20); let st = -1; db.forEach((d, i) => { if (d < th && st < 0) st = i; if (d >= th && st >= 0) { if ((i - st) * h / SR >= 0.25) on.push([st * h / SR, i * h / SR]); st = -1; } }); }
{ const all = seg.flatMap((x) => x.words); all.forEach((w, i) => { const prev = all[i - 1]; if (i && !/[.?!]["”]?$/.test(prev!.word)) return; const o = on.filter(([, t]) => Math.abs(t - w.startS) < 0.75).sort((a, b) => Math.abs(a[1] - w.startS) - Math.abs(b[1] - w.startS))[0]; if (!o) return;
  // words the recogniser put before the onset are spoken after it: spread them up to the first word that is safely past it
  let k = i + 1; while (k < all.length && k < i + 5 && all[k]!.startS < o[1] + 0.09 * (k - i)) k++;
  const step = Math.max(0.07, ((all[k]?.startS ?? o[1] + 0.2 * (k - i)) - o[1]) / (k - i)); for (let j = i; j < k; j++) { all[j]!.startS = +(o[1] + step * (j - i)).toFixed(3); all[j]!.endS = +Math.max(j === k - 1 ? all[j]!.endS : 0, all[j]!.startS + Math.min(step * 0.95, 0.5)).toFixed(3); }
  if (prev) prev.endS = +Math.max(prev.startS + 0.05, Math.min(o[0] + 0.05, prev.endS > o[0] ? o[0] + 0.05 : prev.endS)).toFixed(3); }); }
{ let t = 0; for (const w of seg.flatMap((x) => x.words)) { w.startS = Math.max(w.startS, t); w.endS = Math.max(w.endS, +(w.startS + 0.04).toFixed(3)); t = w.startS; } }
const segments: unknown[] = []; let id = 0;
for (const s of seg) { let cur: W[] = []; const sec = secs.filter((x) => x <= s.p).length - 1; for (const w of s.words) { cur.push(w); if (/[.?!]["”]?$/.test(w.word) && !/^(St|Mr|Mrs|Dr|U\.S|J\.P)\.$/.test(w.word)) { segments.push({ id: `s${String(++id).padStart(3, "0")}`, role: s.p === 0 ? "cold_open" : "body", section: sec, text: cur.map((x) => x.word).join(" "), startS: cur[0]!.startS, endS: cur.at(-1)!.endS, words: cur }); cur = []; } } }
const info = JSON.parse(readFileSync(path.join(job, "job.json"), "utf8")) as { topic: string };
const ts = { schemaVersion: 1, id: path.basename(job), title: info.topic, styleProfileId: "magnates-media", aspect: "16:9", language: "en", voice: { provider: "elevenlabs", voiceId: "RolvCZ4e0AkAR2dzyTx0", modelId: "eleven_v4", audioPath: wav }, durationS: +(n / SR).toFixed(2), generatedAt: new Date().toISOString(), sectionStarts: secs.map((p) => seg.find((s) => s.p === p)!.words[0]!.startS), segments };
const tf = path.join(job, "timed-script.json"); writeFileSync(`${tf}.tmp`, JSON.stringify(ts)); renameSync(`${tf}.tmp`, tf);
console.log(`narration.wav ${(n / SR).toFixed(1)} s, ${id} sentences, sections at ${ts.sectionStarts.join(", ")}`);
