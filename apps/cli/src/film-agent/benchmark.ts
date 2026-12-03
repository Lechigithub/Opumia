// The benchmark ledger: every film's record from its stages.jsonl (renders, preflights, gate runs, blind verdicts),
// against the films before it. A film counts as better only when it matches or beats the best earlier film on every
// measure that is lower-is-better (full renders, defects found by the gate, the judges' median on ours) without
// failing the blind check. Hand Uber (2026-11-30) is the baseline: five full renders, most defects found by the gate.
import { existsSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

export interface Bench { job: string; at: string; fullRenders: number; partRenders: number; preflights: number; preflightCatches: number; gateRuns: number; gateCatches: number; blindRounds: number; blindPassed: boolean | null; blindMedianP: number | null; gatePassed: boolean; note?: string;
  /** measured working time (s) of every recorded stage, and per stage; work per minute of film */
  wallS?: number | null; stageSeconds?: Record<string, number>; wallPerFilmMin?: number | null;
  /** share of checked stages whose first run passed (preflight, gate, blind by mode, scene-check by scene, …) */
  firstPassRate?: number | null;
  /** chunks drawn / reused by the scene cache over the film's full renders */
  chunksRendered?: number; chunksReused?: number }

type Rec = Record<string, unknown> & { at?: string; stage?: string };
export function stageRecords(job: string): Rec[] {
  const f = path.join(job, "stages.jsonl");
  return existsSync(f) ? readFileSync(f, "utf8").split("\n").filter(Boolean).flatMap((l) => { try { return [JSON.parse(l) as Rec]; } catch { return []; } }) : [];
}
/** What a record is called in the timing: the stage, its kind or name, the film-tools command. */
const stageName = (x: Rec): string => x.stage === "phase" ? `agent: ${String(x.name)}` : x.stage === "story" ? `story: ${String(x.name)}` : x.stage === "time" ? String(x.cmd) : x.stage === "render" && x.kind && x.kind !== "full" ? `render ${String(x.kind)}` : String(x.stage);
/** Its working seconds (legacy preflight lines carry them as `seconds`; legacy renders carry the film's length there). */
const wallOf = (x: Rec): number | null => typeof x.wallS === "number" ? x.wallS : x.stage === "preflight" && typeof x.seconds === "number" ? x.seconds : null;

export interface Timing { rows: Array<{ stage: string; runs: number; seconds: number; unknown: number }>; totalS: number; agentS: number | null; spanS: number | null; firstPass: { passed: number; groups: number; rate: number | null; missed: string[] } }
/** Where a film's time went (stages.jsonl) and how many checked stages passed on their first run. The agent's phases
 *  contain its renders and checks, so they are totalled apart (agentS), never added to the stages' total. */
export function stageTiming(job: string): Timing {
  const recs = stageRecords(job);
  const rows = new Map<string, { stage: string; runs: number; seconds: number; unknown: number }>();
  let totalS = 0, agentS: number | null = null;
  for (const x of recs) {
    const name = stageName(x), w = wallOf(x);
    const r = rows.get(name) ?? { stage: name, runs: 0, seconds: 0, unknown: 0 };
    r.runs++; if (w === null) r.unknown++; else r.seconds += w;
    rows.set(name, r);
    if (w !== null) { if (x.stage === "phase") agentS = (agentS ?? 0) + w; else totalS += w; }
  }
  const times = recs.map((x) => Date.parse(String(x.at))).filter(Number.isFinite);
  // first pass: per checked stage (a scene's check per scene, the blind check per mode), did its first run pass?
  const first = new Map<string, boolean>();
  for (const x of recs) {
    if (typeof x.pass !== "boolean") continue;
    const k = [stageName(x), x.scene ?? x.mode ?? ""].filter(Boolean).join(" ");
    if (!first.has(k)) first.set(k, x.pass);
  }
  const passed = [...first.values()].filter(Boolean).length;
  return { rows: [...rows.values()].sort((a, b) => b.seconds - a.seconds), totalS: Math.round(totalS), agentS, spanS: times.length ? Math.round((Math.max(...times) - Math.min(...times)) / 1000) : null, firstPass: { passed, groups: first.size, rate: first.size ? Math.round((passed / first.size) * 100) / 100 : null, missed: [...first].filter(([, v]) => !v).map(([k]) => k) } };
}
const filmMinutes = (job: string): number | null => {
  for (const [f, k] of [["src/length.json", "seconds"], ["timed-script.json", "durationS"]] as const) { try { const v = (JSON.parse(readFileSync(path.join(job, f), "utf8")) as Record<string, number>)[k]; if (v) return v / 60; } catch { /* next */ } }
  return null;
};

// ---- preflight → gate: does preflight predict the gate? (build plan 2026-12-02, part 2)
/** The same check under preflight's and the gate's names (preflight's blind check accepts mocks; the gate's is the film). */
export const PREDICTS: Record<string, string> = { blind: "blind_film" };
export interface PredictionPair { check: string; preflight: boolean; gate: boolean }
export interface FilmPredictions { job: string; at: string; pairs: PredictionPair[]; misses: Array<{ check: string; at: string; reason?: string }> }
/** Each gate run beside the last preflight before it, on the checks both ran. */
export function predictionPairs(job: string): Array<{ at: string; pairs: PredictionPair[] }> {
  const out: Array<{ at: string; pairs: PredictionPair[] }> = [];
  let pre: Record<string, boolean> | null = null;
  for (const x of stageRecords(job)) {
    if (x.stage === "preflight" && x.checks && typeof x.checks === "object") pre = x.checks as Record<string, boolean>;
    if (x.stage === "gate" && x.checks && typeof x.checks === "object" && pre) {
      const g = x.checks as Record<string, boolean>, p = pre;
      out.push({ at: String(x.at), pairs: Object.keys(p).map((id) => ({ id, gid: PREDICTS[id] ?? id })).filter(({ gid }) => gid in g).map(({ id, gid }) => ({ check: gid === id ? id : `${id}→${gid}`, preflight: Boolean(p[id]), gate: Boolean(g[gid]) })) });
    }
  }
  return out;
}
const LEDGER = (root: string) => path.join(root, "data", "preflight-gate.json");
export function readPredictions(root: string): FilmPredictions[] { try { return JSON.parse(readFileSync(LEDGER(root), "utf8")) as FilmPredictions[]; } catch { return []; } }
function writePredictions(root: string, all: FilmPredictions[]): void { const f = LEDGER(root); writeFileSync(`${f}.tmp`, JSON.stringify(all, null, 1) + "\n"); renameSync(`${f}.tmp`, f); }
/** After a gate run: this film's pairs and every check that passed preflight and failed the gate (reasons kept). */
export function recordPrediction(root: string, job: string): FilmPredictions | null {
  try {
    const runs = predictionPairs(job);
    const all = readPredictions(root), id = path.basename(job);
    const old = all.find((x) => x.job === id);
    const misses = new Map((old?.misses ?? []).map((m) => [m.check, m]));
    for (const r of runs) for (const p of r.pairs) if (p.preflight && !p.gate && !misses.has(p.check)) misses.set(p.check, { check: p.check, at: r.at });
    const entry: FilmPredictions = { job: id, at: new Date().toISOString(), pairs: runs.at(-1)?.pairs ?? [], misses: [...misses.values()] };
    writePredictions(root, [...all.filter((x) => x.job !== id), entry]);
    return entry;
  } catch { return null; }  // never block the gate on its record
}
/** The reason a check passed preflight and failed the gate (and what now catches it earlier, or why nothing can). */
export function explainMiss(root: string, job: string, check: string, reason: string): boolean {
  const all = readPredictions(root), e = all.find((x) => x.job === path.basename(job));
  const m = e?.misses.find((x) => x.check === check || x.check.endsWith(`→${check}`));
  if (!e || !m) return false;
  m.reason = reason;
  writePredictions(root, all);
  return true;
}
/** Misses with no recorded reason, over every film. */
export const unexplainedMisses = (all: FilmPredictions[]) => all.flatMap((e) => e.misses.filter((m) => !m.reason?.trim()).map((m) => `${e.job}: ${m.check} (${m.at.slice(0, 10)})`));

export function benchOf(job: string): Bench {
  const lines = stageRecords(job) as Array<Record<string, any>>;
  const of = (s: string) => lines.filter((x) => x.stage === s);
  const pf = of("preflight"), gate = of("gate"), blind = of("blind").filter((x) => x.mode === "film");
  // a defect class counts once at the first stage that caught it
  const seen = new Set<string>();
  let preflightCatches = 0, gateCatches = 0;
  for (const x of lines) for (const f of (x.fails ?? []) as string[]) if (!seen.has(f)) { seen.add(f); if (x.stage === "preflight") preflightCatches++; else if (x.stage === "gate") gateCatches++; }
  const lastBlind = blind.at(-1);
  const t = stageTiming(job), mins = filmMinutes(job);
  const full = of("render").filter((x) => x.kind === "full");
  const timing = { wallS: t.totalS || null, stageSeconds: Object.fromEntries(t.rows.filter((r) => r.seconds > 0).map((r) => [r.stage, r.seconds])), wallPerFilmMin: t.totalS && mins ? Math.round(t.totalS / mins) : null, firstPassRate: t.firstPass.rate, chunksRendered: full.reduce((a, x) => a + (Number(x.rerendered) || 0), 0), chunksReused: full.reduce((a, x) => a + (Number(x.reused) || 0), 0) };
  return { ...timing, job: path.basename(job), at: new Date().toISOString().slice(0, 10), fullRenders: of("render").filter((x) => x.kind === "full").length, partRenders: of("render").filter((x) => x.kind === "part").length, preflights: pf.length, preflightCatches, gateRuns: gate.length, gateCatches, blindRounds: blind.length, blindPassed: lastBlind ? Boolean(lastBlind.pass) : null, blindMedianP: lastBlind?.medianP ?? null, gatePassed: Boolean(gate.at(-1)?.pass) };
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
  lines.push(`time: ${entry.wallS ?? "—"} s of measured work${entry.wallPerFilmMin ? ` (${entry.wallPerFilmMin} s per film minute)` : ""}; first pass ${entry.firstPassRate === null || entry.firstPassRate === undefined ? "—" : `${Math.round(entry.firstPassRate * 100)} %`}; scene cache ${entry.chunksReused ?? 0} chunk(s) reused, ${entry.chunksRendered ?? 0} drawn`);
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
  for (const reg of ["regressions.ts", "scene-rules-test.ts"].map((x) => path.join(root, "apps/cli/src/dev", x))) if (existsSync(reg)) for (const m of readFileSync(reg, "utf8").matchAll(/id: "([a-z0-9-]+)"/g)) ids.add(m[1]!);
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
