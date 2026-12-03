// Does every picture show its line? A wrong figure on screen, footage of another time, a stranger's face under a real
// person's name. These were checked only for films with a plan.json (an agent film), and a FIX was cleared by naming it in
// FIXES.md; a hand film had no findings at all and the gate read that as "0 findings, all answered" (audit, 2026-12-03).
// Now any film is judged the same way: the finished picture every 4 s beside the words spoken there. The verdict belongs to
// that exact picture. With no API key a session's subagent judges the packet (film-tools pictures / pictures-score).
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { CLEAN_ASK } from "./clean-judge.js";
import { beatsOf } from "./plan.js";
import { fileId } from "../../../../packages/motion-engine/src/hand/stamp.js";

const STEP = 4, COLS = 5, ROWS = 4;
export type PictureProblem = { t: number; kind: string; why: string };
export type PictureAnswer = { sheets: Record<string, string>; problems: PictureProblem[] };
type Verdict = { picture: string; problems: PictureProblem[]; judge: string; at: string };

export const PICTURE_BRIEF = `You check a documentary before it is published. Each sheet holds 20 frames of the film in order, left to right then down, most of them the end of a shot; lines.txt gives every frame's time and the words spoken around it. Report only what a viewer would call wrong:
- figure: a number shown on screen that contradicts the words spoken there or is written wrong, such as a year with a comma (a sign in real footage is not wrong)
- period: footage that cannot be from the time the words are about (a modern car under a 1950s line)
- stranger: somebody else's face shown as a named real person, or a quote shown over someone who did not say it, when the film shows that person's real face elsewhere (an actor re-enacting where no real picture appears is allowed)
- line: a picture that contradicts its line or has nothing to do with it`;

/** The frames and lines of the finished picture, in a folder that names nothing else. */
export function picturePacket(job: string, film = path.join(job, "picture.mp4")): { dir: string; sheets: number } {
  const d = Number(spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", film], { encoding: "utf8" }).stdout) || 0;
  const dir = path.join(tmpdir(), `pictures-${Math.random().toString(36).slice(2, 10)}`);
  mkdirSync(dir, { recursive: true });
  // each shot half a second before it ends, where its figures have stopped counting and its words are all there; a long
  // shot also every 6 s; a film whose shots cannot be read, every 4 s
  const shots = beatsOf(job, d).filter((b) => b.b - b.a > 0.6), times: number[] = [];
  for (const b of shots) { for (let t = b.a + 6; t < b.b - 3; t += 6) times.push(t); times.push(Math.min(d - 0.1, b.b - 0.5)); }
  if (times.length < d / 12) { times.length = 0; for (let t = STEP / 2; t < d; t += STEP) times.push(t); }
  times.sort((x, y) => x - y);
  const at = times.filter((t, i) => !i || t - times[i - 1]! > 0.8);
  mkdirSync(path.join(dir, "f"));
  at.forEach((t, i) => spawnSync("ffmpeg", ["-v", "error", "-y", "-ss", t.toFixed(2), "-i", film, "-frames:v", "1", "-vf", "scale=480:-2", path.join(dir, "f", `${String(i).padStart(4, "0")}.jpg`)]));
  spawnSync("ffmpeg", ["-v", "error", "-y", "-i", path.join(dir, "f", "%04d.jpg"), "-vf", `tile=${COLS}x${ROWS}:padding=4:color=white`, "-q:v", "4", path.join(dir, "sheet_%02d.jpg")]);
  rmSync(path.join(dir, "f"), { recursive: true, force: true });
  const words = (() => { try { return (JSON.parse(readFileSync(path.join(job, "timed-script.json"), "utf8")) as { segments: Array<{ words: Array<{ word: string; startS: number }> }> }).segments.flatMap((s) => s.words); } catch { return []; } })();
  writeFileSync(path.join(dir, "lines.txt"), at.map((t, i) => `sheet ${Math.floor(i / (COLS * ROWS)) + 1}, row ${Math.floor((i % (COLS * ROWS)) / COLS) + 1}, frame ${(i % COLS) + 1} — ${t.toFixed(1)} s: ${words.filter((w) => w.startS >= t - 4 && w.startS < t + 2).map((w) => w.word).join(" ")}`).join("\n") + "\n");
  const sheets = readdirSync(dir).filter((f) => f.startsWith("sheet_")).length;
  writeFileSync(path.join(dir, "CHECK.md"), `${PICTURE_BRIEF}\n\nThe files are in this folder: sheet_01.jpg … sheet_${String(sheets).padStart(2, "0")}.jpg and lines.txt. Open every sheet; use nothing else.\n\n${CLEAN_ASK}\n\nEnd with exactly one JSON object ("context" as asked above; "sheets": one sentence on what each sheet shows; an answer without all of them is thrown away):\n{"sheets": {"1": "…"}, "problems": [{"t": seconds, "kind": "figure|period|stranger|line", "why": "…"}]}\n`);
  return { dir, sheets };
}
export function parsePictures(text: string): PictureAnswer | null {
  for (let i = text.indexOf("{"); i >= 0; i = text.indexOf("{", i + 1)) { try { const j = JSON.parse(text.slice(i).trim().replace(/```\s*$/, "")) as PictureAnswer; if (j.sheets && Array.isArray(j.problems)) return j; } catch { /* next brace */ } }
  return null;
}
/** Keep a verdict for the picture it judged; a judge who did not describe every sheet is not counted. */
export function scorePictures(job: string, a: PictureAnswer, sheets: number, judge: string): { ok: boolean; why?: string } {
  const missed = Array.from({ length: sheets }, (_, i) => String(i + 1)).filter((k) => (a.sheets[k] ?? "").trim().length < 12);
  if (missed.length) return { ok: false, why: `sheet(s) ${missed.join(", ")} were not described: ask the judge again` };
  writeFileSync(path.join(job, "PICTURES.json"), JSON.stringify({ picture: fileId(path.join(job, "picture.mp4")), problems: a.problems, judge, at: new Date().toISOString() } satisfies Verdict, null, 1));
  return { ok: true };
}
export function picturesCheck(job: string): { pass: boolean; detail: string } {
  let v: Verdict;
  try { v = JSON.parse(readFileSync(path.join(job, "PICTURES.json"), "utf8")) as Verdict; } catch { return { pass: false, detail: "the pictures have not been checked against their lines — film-tools pictures" }; }
  if (v.picture !== fileId(path.join(job, "picture.mp4"))) return { pass: false, detail: "the pictures were checked on an older picture — film-tools pictures" };
  return { pass: v.problems.length === 0, detail: v.problems.length ? `${v.problems.length} picture(s) wrong for their line: ${v.problems.slice(0, 6).map((p) => `${p.t} s ${p.kind}: ${p.why}`).join("; ")}` : "every picture fits its line (figures, period, faces)" };
}
/** The agent's path: the same packet judged on Sonnet (paid; part of a film run). */
export async function runPictures(job: string): Promise<{ ok: boolean; usd: number }> {
  const { structured, MODELS } = await import("@opumia/agents"), z = await import("zod/v4");
  const { dir, sheets } = picturePacket(job);
  const img = (f: string) => ({ type: "image" as const, source: { type: "base64" as const, media_type: "image/jpeg" as const, data: readFileSync(f).toString("base64") } });
  try {
    const content = [{ type: "text", text: `${PICTURE_BRIEF}\n\nAnswer with one sentence on every sheet, and the problems.\n\n${readFileSync(path.join(dir, "lines.txt"), "utf8")}` }, ...Array.from({ length: sheets }, (_, i) => img(path.join(dir, `sheet_${String(i + 1).padStart(2, "0")}.jpg`)))];
    const schema = z.object({ sheets: z.array(z.object({ sheet: z.number(), shows: z.string() })), problems: z.array(z.object({ t: z.number(), kind: z.enum(["figure", "period", "stranger", "line"]), why: z.string() })) });
    const { data, usage } = await structured({ stage: "pictures", model: MODELS.sonnet, system: [{ type: "text", text: "You check documentaries before they are published. Answer only from what you see and read." }], user: content as never, schema, effort: "medium", maxTokens: 6000 });
    return { ok: scorePictures(job, { sheets: Object.fromEntries(data.sheets.map((s) => [String(s.sheet), s.shows])), problems: data.problems }, sheets, "sonnet (API)").ok, usd: usage.usd };
  } finally { if (existsSync(dir)) rmSync(dir, { recursive: true, force: true }); }
}
