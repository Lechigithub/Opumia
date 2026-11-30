// The benchmark ledger: every film's record from its stages.jsonl (renders, preflights, gate runs, blind verdicts),
// against the films before it. A film counts as better only when it matches or beats the best earlier film on every
// measure that is lower-is-better (full renders, defects found by the gate, the judges' median on ours) without
// failing the blind check. Hand Uber (2026-11-30) is the baseline: five full renders, most defects found by the gate.
import { existsSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

export interface Bench { job: string; at: string; fullRenders: number; partRenders: number; preflights: number; preflightCatches: number; gateRuns: number; gateCatches: number; blindRounds: number; blindPassed: boolean | null; blindMedianP: number | null; gatePassed: boolean; note?: string }

export function benchOf(job: string): Bench {
  const lines = existsSync(path.join(job, "stages.jsonl")) ? readFileSync(path.join(job, "stages.jsonl"), "utf8").split("\n").filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } }) : [];
  const of = (s: string) => lines.filter((x) => x.stage === s);
  const pf = of("preflight"), gate = of("gate"), blind = of("blind").filter((x) => x.mode === "film");
  // a defect class counts once at the first stage that caught it
  const seen = new Set<string>();
  let preflightCatches = 0, gateCatches = 0;
  for (const x of lines) for (const f of (x.fails ?? []) as string[]) if (!seen.has(f)) { seen.add(f); if (x.stage === "preflight") preflightCatches++; else if (x.stage === "gate") gateCatches++; }
  const lastBlind = blind.at(-1);
  return { job: path.basename(job), at: new Date().toISOString().slice(0, 10), fullRenders: of("render").filter((x) => x.kind === "full").length, partRenders: of("render").filter((x) => x.kind === "part").length, preflights: pf.length, preflightCatches, gateRuns: gate.length, gateCatches, blindRounds: blind.length, blindPassed: lastBlind ? Boolean(lastBlind.pass) : null, blindMedianP: lastBlind?.medianP ?? null, gatePassed: Boolean(gate.at(-1)?.pass) };
}

/** Record this film in data/benchmarks.json and compare it with the best earlier film. */
export function benchmark(root: string, job: string, note?: string): { entry: Bench; lines: string[]; better: boolean } {
  const f = path.join(root, "data", "benchmarks.json");
  const all = existsSync(f) ? (JSON.parse(readFileSync(f, "utf8")) as Bench[]) : [];
  const entry = { ...benchOf(job), ...(note ? { note } : {}) };
  const earlier = all.filter((b) => b.job !== entry.job);
  const best = (k: keyof Bench) => { const v = earlier.map((b) => b[k]).filter((x): x is number => typeof x === "number"); return v.length ? Math.min(...v) : null; };
  const lines: string[] = [];
  let better = entry.blindPassed === true && entry.gatePassed;
  for (const k of ["fullRenders", "gateCatches", "blindMedianP"] as const) {
    const b = best(k), v = entry[k];
    if (b === null || v === null) { lines.push(`${k}: ${v ?? "—"} (no earlier film to beat)`); continue; }
    lines.push(`${k}: ${v} — best earlier ${b} ${v < b ? "BEATS" : v === b ? "MATCHES" : "WORSE"}`);
    if (v > b) better = false;
  }
  lines.push(`blind: ${entry.blindPassed === null ? "not judged" : entry.blindPassed ? "passed" : "FAILED"}; gate: ${entry.gatePassed ? "passed" : "not passed"}; preflight caught ${entry.preflightCatches} defect class(es), the gate ${entry.gateCatches}`);
  const next = [...earlier, entry];
  writeFileSync(`${f}.tmp`, JSON.stringify(next, null, 1)); renameSync(`${f}.tmp`, f);
  return { entry, lines, better };
}

/** Every check id the code runs: gate, preflight and scene-check add("…") ids, finding checks and regression cases. */
export function checkIdsKnown(root: string): Set<string> {
  const ids = new Set<string>();
  for (const f of ["gate.ts", "preflight.ts", "scene-check.ts", "checks.ts", "plan.ts", "footage.ts"]) {
    const p = path.join(root, "apps/cli/src/film-agent", f);
    if (existsSync(p)) for (const m of readFileSync(p, "utf8").matchAll(/(?:add|push)\(\s*"([a-z0-9_]+)"|check: "([a-z0-9_]+)"/g)) ids.add((m[1] ?? m[2])!);
  }
  const reg = path.join(root, "apps/cli/src/dev/regressions.ts");
  if (existsSync(reg)) for (const m of readFileSync(reg, "utf8").matchAll(/id: "([a-z0-9-]+)"/g)) ids.add(m[1]!);
  return ids;
}
/** Lessons from this date on must carry [check: id] (a check the code runs) or [open: why]. */
export const LESSONS_TAGGED_FROM = "2026-11-30";
export function lessonAudit(root: string): { untagged: string[]; unknownChecks: string[]; open: string[] } {
  const ids = checkIdsKnown(root), untagged: string[] = [], unknownChecks: string[] = [], open: string[] = [];
  const dir = path.join(root, "data", "agents");
  if (!existsSync(dir)) return { untagged, unknownChecks, open };
  for (const a of readdirSync(dir)) {
    const d = path.join(dir, a);
    if (!statSync(d).isDirectory()) continue;
    for (const f of readdirSync(d).filter((x) => x.endsWith(".md"))) for (const l of readFileSync(path.join(d, f), "utf8").split("\n")) {
      const date = /\b(20\d\d-\d\d-\d\d)\)/.exec(l)?.[1];
      if (!date || date < LESSONS_TAGGED_FROM) continue;
      const where = `${a}/${f}: ${l.slice(0, 90)}`;
      const c = /\[check: ([^\]]+)\]/.exec(l), o = /\[open: ([^\]]+)\]/.exec(l);
      if (c) { for (const id of c[1]!.split(",").map((x) => x.trim())) if (!ids.has(id)) unknownChecks.push(`${where} (${id})`); }
      else if (o) open.push(where);
      else untagged.push(where);
    }
  }
  return { untagged, unknownChecks, open };
}
