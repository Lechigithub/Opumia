// Is this finished film the one everything was checked on? Every render writes what source it drew (picture.stamp.json),
// every mix which picture, sound plan and voice it joined (film_16x9.stamp.json), and the gate accepts a film only when the
// whole chain holds today. Why (audit, 2026-12-03): the gate judged the CURRENT source against whatever picture was there —
// take an illegal clip out of the code without rendering again and it passed while the film still showed it; a render that
// skipped preflight was never asked for one; the 4K master could be of another source; a film mixed any other way counted.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileId, pictureStamp } from "../../../../packages/motion-engine/src/hand/stamp.js";
import { filmPath } from "./plan.js";
import { narrationFile } from "./voice-seams.js";

/** What is in a file (its bytes), short. */
export const contentId = (f: string | null): string => { try { return f ? createHash("sha1").update(readFileSync(f)).digest("hex").slice(0, 16) : ""; } catch { return ""; } };
const stampOf = (f: string) => f.replace(/\.mp4$/, ".stamp.json");
const read = <T>(f: string): T | null => { try { return JSON.parse(readFileSync(f, "utf8")) as T; } catch { return null; } };
type FilmStamp = { film: string; picture: string; mix: string; voice: string };

/** Written by mix.ts when a mix is finished. */
export function stampFilm(job: string, film: string, picture: string): void {
  const s: FilmStamp = { film: fileId(film), picture: fileId(picture), mix: contentId(path.join(job, "mix.json")), voice: contentId(narrationFile(job)) };
  writeFileSync(stampOf(film), JSON.stringify({ ...s, at: new Date().toISOString() }, null, 1));
}

/** Everything that breaks the chain source → picture → film (empty = this film is the one that was checked). */
export function provenanceProblems(job: string, film = filmPath(job)): string[] {
  const p: string[] = [], pic = path.join(job, "picture.mp4"), now = pictureStamp(job);
  const f = read<FilmStamp>(stampOf(film));
  if (!f) p.push("the film has no record of how it was mixed — film-tools mix");
  else {
    if (f.film !== fileId(film)) p.push("the film changed after it was mixed — film-tools mix");
    if (f.picture !== fileId(pic)) p.push("the film was mixed with another picture — film-tools mix");
    if (f.mix !== contentId(path.join(job, "mix.json"))) p.push("mix.json changed since the mix — film-tools mix");
    if (f.voice !== contentId(narrationFile(job))) p.push("the narration changed since the mix — film-tools mix");
  }
  const r = read<{ source: string; picture: string }>(stampOf(pic));
  if (!r) p.push("the picture has no record of the source it was drawn from — film-tools render");
  else {
    if (r.picture !== fileId(pic)) p.push("picture.mp4 is not the file the render wrote — film-tools render");
    if (r.source !== now) p.push("the film's source changed since it was rendered — film-tools render (only what changed is drawn again)");
  }
  const pf = read<{ pass?: boolean; picture?: string }>(path.join(job, "PREFLIGHT.json"));
  if (!pf?.pass || pf.picture !== now) p.push("no passing preflight of this source — film-tools preflight");
  return p;
}

/** The gate's own verdict, tied to the film it judged (the master is made of nothing else). */
export function recordGate(job: string, pass: boolean): void {
  writeFileSync(path.join(job, "GATE.json"), JSON.stringify({ pass, film: fileId(filmPath(job)), source: pictureStamp(job), at: new Date().toISOString() }, null, 1));
}
export function gatedProblem(job: string): string | null {
  const g = read<{ pass: boolean; film: string; source: string }>(path.join(job, "GATE.json"));
  if (!g?.pass) return "the film has not passed the gate";
  if (g.film !== fileId(filmPath(job))) return "the film changed since it passed the gate";
  if (g.source !== pictureStamp(job)) return "the film's source changed since it passed the gate — the master would be another film";
  return existsSync(filmPath(job)) ? null : "no film";
}

/** Checks that must have given an answer: one that could not run, or was never asked, is a failure — never a pass. */
export function missingAnswers(checks: Array<{ id: string; pass: boolean; detail: string }>, required: readonly string[]): Array<{ id: string; pass: boolean; detail: string }> {
  return required.filter((id) => !checks.some((c) => c.id === id)).map((id) => ({ id, pass: false, detail: "this check gave no answer (its input is missing or its tool did not run) — a film is never passed on a check that did not happen" }));
}
