// The upload kit must describe the film that passed, not an earlier cut (hand Uber, 2026-12-02: the film passed the gate
// while captions.srt was timed to an earlier narration — its last caption at 10:52 against a voice ending at 10:34 —
// and UPLOAD.md gave the length as 10:56 and every chapter 1–11 s late; the gate only checked that captions existed).
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const srtTime = (s: string) => { const m = s.match(/(\d+):(\d+):(\d+)[,.](\d+)/); return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / 1000 : NaN; };
const mmss = (s: string) => { const p = s.split(":").map(Number); return p.length === 3 ? p[0]! * 3600 + p[1]! * 60 + p[2]! : p[0]! * 60 + p[1]!; };

/** Where each chapter starts in the film: a hand film's <Chapter n={k}> scenes in src/Film.tsx, else plan.json's chapter scenes. */
export function chapterStarts(job: string): Map<number, number> {
  const out = new Map<number, number>();
  const film = path.join(job, "src", "Film.tsx");
  if (existsSync(film)) for (const m of readFileSync(film, "utf8").matchAll(/<S a=\{([\d.]+)\}[^>]*>[^\n]*?<Chapter n=\{(\d+)\}/g)) out.set(Number(m[2]), Number(m[1]));
  if (!out.size && existsSync(path.join(job, "plan.json"))) {
    try {
      const plan = JSON.parse(readFileSync(path.join(job, "plan.json"), "utf8")) as { scenes?: Array<{ kind?: string; id?: string; from?: number; startS?: number }> };
      let k = 0;
      for (const s of plan.scenes ?? []) if (s.kind === "chapter" || /chapter/i.test(s.id ?? "")) out.set(++k, s.from ?? s.startS ?? NaN);
    } catch { /* no plan */ }
  }
  return out;
}

/** Captions and upload kit against the film: problems found (empty = the kit describes this film). */
export function uploadKitProblems(job: string, filmSeconds: number): string[] {
  const bad: string[] = [];
  const ts = (() => { try { return JSON.parse(readFileSync(path.join(job, "timed-script.json"), "utf8")) as { segments: Array<{ words?: Array<{ startS: number; endS: number }> }> }; } catch { return null; } })();
  const words = ts?.segments.flatMap((s) => s.words ?? []) ?? [];
  const srt = path.join(job, "captions.srt");
  if (!existsSync(srt)) bad.push("no captions.srt");
  else if (words.length) {
    const cues = [...readFileSync(srt, "utf8").matchAll(/([\d:,.]+)\s*-->\s*([\d:,.]+)/g)].map((m) => [srtTime(m[1]!), srtTime(m[2]!)] as const);
    const first = words[0]!.startS, last = Math.max(...words.map((w) => w.endS));
    if (!cues.length) bad.push("captions.srt has no cues");
    else {
      const c0 = cues[0]![0], c1 = Math.max(...cues.map((c) => c[1]));
      if (Math.abs(c0 - first) > 1.5) bad.push(`captions start at ${c0.toFixed(1)} s, the narration at ${first.toFixed(1)} s`);
      if (Math.abs(c1 - last) > 1.5) bad.push(`captions end at ${c1.toFixed(1)} s, the narration at ${last.toFixed(1)} s — remade from an earlier narration? (film-agent checks write captions.srt from timed-script.json)`);
    }
  }
  const up = path.join(job, "UPLOAD.md");
  if (existsSync(up)) {
    const text = readFileSync(up, "utf8");
    const len = text.match(/\((\d+:\d{2}(?::\d{2})?), 16:9|\((\d+:\d{2}(?::\d{2})?), 9:16/);
    const stated = len ? mmss(len[1] ?? len[2]!) : NaN;
    if (Number.isFinite(stated) && Math.abs(stated - Math.floor(filmSeconds)) > 1) bad.push(`UPLOAD.md gives the length as ${len![1] ?? len![2]}; the film runs ${Math.floor(filmSeconds / 60)}:${String(Math.floor(filmSeconds % 60)).padStart(2, "0")}`);
    const starts = chapterStarts(job);
    for (const m of text.matchAll(/^(\d{1,2}:\d{2}(?::\d{2})?) Chapter (\d+)/gm)) {
      const at = starts.get(Number(m[2]));
      if (at !== undefined && Number.isFinite(at) && Math.abs(mmss(m[1]!) - Math.floor(at)) > 1) bad.push(`UPLOAD.md puts chapter ${m[2]} at ${m[1]}; it starts at ${Math.floor(at / 60)}:${String(Math.floor(at % 60)).padStart(2, "0")}`);
    }
  }
  return bad;
}
