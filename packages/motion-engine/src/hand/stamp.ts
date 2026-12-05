// The fingerprint of everything a film render draws: its source (src/, without the thumbnail/cover entries and the
// planner's mocks), the media in public/ (name, size, time), and the ledgers the checks read. Preflight records it; the
// full render refuses to start unless a passing preflight carries the same stamp (hand Uber, 2026-11-30: five full
// renders, most defects found only by the gate on the finished film).
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

export function sourceStamp(job: string): string {
  const h = createHash("sha256");
  const walk = (d: string, rel: string, code: boolean) => {
    if (!existsSync(d)) return;
    for (const e of readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (e.name.startsWith(".")) continue;
      const p = path.join(d, e.name), r = `${rel}/${e.name}`;
      if (e.isDirectory()) { if (!(code && (e.name === "entries" || e.name === "mocks"))) walk(p, r, code); continue; }
      if (code) { if (/\.(tsx?|json|css)$/.test(e.name) && !/\.(v\d+|bak|old)\.tsx?$/.test(e.name)) h.update(r).update(readFileSync(p)); }
      else { const s = statSync(p); h.update(`${r}:${s.size}:${Math.round(s.mtimeMs)}`); }
    }
  };
  walk(path.join(job, "src"), "src", true);
  walk(path.join(job, "public"), "public", false);
  for (const f of ["credits.json", "fair-use.json", "WORLD.md", "SCENES.md", "timed-script.json", "job.json"]) {
    const p = path.join(job, f);
    if (existsSync(p)) h.update(f).update(readFileSync(p));
  }
  return h.digest("hex").slice(0, 16);
}

/** Which bytes a file is (size and time; enough to know it was replaced). */
export const fileId = (f: string): string => { try { const s = statSync(f); return `${s.size}:${Math.round(s.mtimeMs)}`; } catch { return ""; } };

/** The fingerprint of what the PICTURE draws: the film's code (not the thumbnail's, not the mocks) and the media that code
 *  names. Credits, notes and packaging pictures are not in it: writing a credit never asks for a new render. */
export function pictureStamp(job: string): string {
  const h = createHash("sha256"), code: string[] = [], pub: string[] = [];
  const walk = (d: string, rel: string, src: boolean) => {
    if (!existsSync(d)) return;
    for (const e of readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (e.name.startsWith(".")) continue;
      const p = path.join(d, e.name), r = `${rel}/${e.name}`;
      if (e.isDirectory()) { if (!(src && (e.name === "entries" || e.name === "mocks"))) walk(p, r, src); continue; }
      if (!src) pub.push(p);
      else if (/\.(tsx?|json|css)$/.test(e.name) && !/\.(v\d+|bak|old)\.tsx?$/.test(e.name)) { const t = readFileSync(p, "utf8"); h.update(r).update(t); code.push(t); }
    }
  };
  walk(path.join(job, "src"), "src", true);
  walk(path.join(job, "public"), "public", false);
  const text = code.join("\n");
  for (const p of pub) if (text.includes(path.basename(p).replace(/\.\w+$/, ""))) h.update(`${path.relative(job, p)}:${fileId(p)}`);
  return h.digest("hex").slice(0, 16);
}

/** Why a full render may not start (null when a passing preflight matches the current sources). */
export function preflightBlock(job: string): string | null {
  const f = path.join(job, "PREFLIGHT.json");
  if (!existsSync(f)) return "no preflight — run `film-tools preflight` first (every gate check that needs no render, on the source and the gate's own still times)";
  let p: { pass?: boolean; stamp?: string; fails?: string[] };
  try { p = JSON.parse(readFileSync(f, "utf8")); } catch { return "PREFLIGHT.json is unreadable — run `film-tools preflight` again"; }
  if (p.stamp !== sourceStamp(job)) return "the sources changed since the last preflight — run `film-tools preflight` again";
  if (!p.pass) return `the last preflight failed (${(p.fails ?? []).join(", ")}) — fix those (PREFLIGHT.md), then run it again`;
  return null;
}

export const DRAFTS_MAX = 4;
/** Why another whole-film draft may not start (null when one is left). */
export function draftBlock(job: string): string | null {
  let n = 0;
  try { for (const l of readFileSync(path.join(job, "stages.jsonl"), "utf8").split("\n")) { if (!l.trim()) continue; const x = JSON.parse(l) as { stage?: string; frames?: string }; if (x.stage === "draft" && (x.frames ?? "all") === "all") n++; } } catch { /* none yet */ }
  return n >= DRAFTS_MAX ? `${n} whole-film drafts made already (at most ${DRAFTS_MAX}) — use film-tools sample for one minute, or render the film` : null;
}

/** One line per stage a film went through (render, preflight, gate, blind): what it cost and what it caught. The
 *  benchmark ledger is built from these (hand Uber: five full renders, most defects found by the gate — nothing
 *  recorded it, so "beat the last film" could not be measured). */
export function recordStage(job: string, rec: Record<string, unknown>): void {
  try { appendFileSync(path.join(job, "stages.jsonl"), JSON.stringify({ at: new Date().toISOString(), ...rec }) + "\n"); } catch { /* never block a stage on its record */ }
}
