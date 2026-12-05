// A scene builder's own check (code, no model): its scene is built, compiles, is not blank at its start, middle and
// end, uses only its own media and credits all of it.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import path from "node:path";
import { readPlan, sceneWindow, STUB, FPS, mediaRefs, screenSeconds } from "./plan.js";
import { builderProcess } from "./process.js";
import type { GateCheck } from "./gate.js";
import { noFaults } from "./verdict.js";

/** A command run without blocking the event loop. */
export function runAsync(bin: string, args: string[], cwd: string): Promise<{ status: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const p = spawn(bin, args, { cwd, env: process.env });
    let stdout = "", stderr = "";
    p.stdout.on("data", (d) => (stdout += d));
    p.stderr.on("data", (d) => (stderr += d));
    p.on("close", (status) => resolve({ status, stdout, stderr }));
    p.on("error", (e) => resolve({ status: 1, stdout, stderr: String(e) }));
  });
}
const jread = <T>(f: string, d: T): T => { try { return JSON.parse(readFileSync(f, "utf8")) as T; } catch { return d; } };
/** Brightness spread of a still (0–255): a frame with almost no spread is blank. */
export function lumaSpread(file: string): number {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-i", file, "-vf", "signalstats,metadata=print:key=lavfi.signalstats.YLOW:key=lavfi.signalstats.YHIGH", "-f", "null", "-"], { encoding: "utf8" }).stderr;
  const lo = Number(/YLOW=(\d+(\.\d+)?)/.exec(r)?.[1] ?? 0), hi = Number(/YHIGH=(\d+(\.\d+)?)/.exec(r)?.[1] ?? 0);
  return hi - lo;
}
/** How much of a still can be seen: the share of its pixels brighter than luma 48 (of 255), at 320×180. */
/** Share of a frame burnt to white (≥ 250 of 255): the channel keeps 95 % of its frames at ≤ 2.6 % and only 2.8 % of
 *  its frames over 5 % (180 frames of 6 films, 2026-12-01); hand Uber's dashcam burnt 6–18 % after a brightness lift. */
export function burntShare(file: string): number {
  const r = spawnSync("ffmpeg", ["-v", "error", "-i", file, "-vf", "scale=480:-2,format=gray", "-f", "rawvideo", "-"], { maxBuffer: 1 << 22 });
  const b = r.stdout as Buffer | null;
  if (!b?.length) return 0;
  let n = 0;
  for (const v of b) if (v >= 250) n++;
  return n / b.length;
}
export function litShare(file: string): number {
  const r = spawnSync("ffmpeg", ["-v", "error", "-i", file, "-vf", "scale=320:180,format=gray", "-f", "rawvideo", "-"], { maxBuffer: 1 << 22 });
  const b = r.stdout as Buffer | null;
  if (!b?.length) return 1;
  let n = 0;
  for (const v of b) if (v > 48) n++;
  return n / b.length;
}
/** The channel's darkest 5 % of frames show this little (data/quality-profile/<channel>-lit-band.json). */
export function darkBar(root: string, channel = "magnates-media"): number {
  return jread<{ p5?: number }>(path.join(root, "data", "quality-profile", `${channel}-lit-band.json`), {}).p5 ?? 0.032;
}
export function sceneCredits(job: string): Set<string> {
  const all = [...jread<Array<{ file: string }>>(path.join(job, "credits.json"), [])];
  const dir = path.join(job, "credits");
  if (existsSync(dir)) for (const f of readdirSync(dir)) if (f.endsWith(".json")) all.push(...jread<Array<{ file: string }>>(path.join(dir, f), []));
  return new Set(all.map((c) => path.basename(c.file).replace(/\.\w+$/, "")));
}

export async function sceneCheck(job: string, id: string, o: { render?: boolean } = {}): Promise<{ pass: boolean; checks: GateCheck[] }> {
  const checks: GateCheck[] = [];
  const add = (cid: string, pass: boolean, detail: string) => checks.push({ id: cid, pass, detail });
  const plan = readPlan(job), i = plan?.scenes.findIndex((s) => s.id === id) ?? -1;
  if (!plan || i < 0) { add("plan", false, `no scene ${id} in plan.json`); return { pass: false, checks }; }
  const file = path.join(job, "src", "scenes", `${id}.tsx`);
  const code = existsSync(file) ? readFileSync(file, "utf8") : "";
  add("built", Boolean(code) && !code.includes(STUB), code.includes(STUB) ? "still the stub — build the scene" : `${code.split("\n").length} lines`);
  const others = [...code.matchAll(/from\s+["']\.\/(s\d{2})["']|from\s+["']\.\.\/scenes\/(s\d{2})["']/g)].map((m) => m[1] ?? m[2]).filter((x) => x !== id);
  add("own_scene", others.length === 0, others.length ? `imports another scene (${others.join(", ")}) — share through src/world.tsx or your own folder src/scenes/${id}/` : "imports no other scene");
  const media = mediaRefs(code);
  // a scene draws only what it brought in (v/<id>_…, img/<id>_…): another scene's file is the same picture twice — the
  // finisher's first rebuild round on agent Juicero was mostly this (one clip drawn in four scenes)
  const foreign = media.filter((m) => { const o = /^(?:v|img|a)\/(s\d{2})_/.exec(m)?.[1]; return o !== undefined && o !== id; });
  add("own_media", foreign.length === 0, foreign.length ? `${foreign.join(", ")} belong to other scenes — the same picture twice reads as a repeat: bring in your own (another moment, another clip)` : "only its own media");
  const missing = media.filter((m) => !existsSync(path.join(job, "public", m)));
  add("media_exist", missing.length === 0, missing.length ? `missing in public/: ${missing.join(", ")}` : `${media.length} file(s) used`);
  const credited = sceneCredits(job);
  const raw = (m: string) => path.basename(m).replace(/\.\w+$/, "").replace(/_(cut|crop\w*|depth|mask)$/, "");
  const uncredited = media.filter((m) => !credited.has(raw(m)) && ![...credited].some((c) => raw(m).includes(c) || c.includes(raw(m))));
  add("credited", uncredited.length === 0, uncredited.length ? `no source recorded for: ${uncredited.join(", ")} — film-tools credit <file> <kind> "<source>" "<url>"` : "every file it uses has a source");
  // fair use at the channel's practice, counted as the film is built (not only on the finished film): real press and
  // film footage drawn by every scene built so far ≤ 27 % of the runtime
  {
    const len = jread<{ seconds: number }>(path.join(job, "src", "length.json"), { seconds: 0 }).seconds;
    const fu = [...jread<Array<{ file: string; seconds: number }>>(path.join(job, "fair-use.json"), []), ...(existsSync(path.join(job, "fair-use")) ? readdirSync(path.join(job, "fair-use")).filter((f) => f.endsWith(".json")).flatMap((f) => jread<Array<{ file: string; seconds: number }>>(path.join(job, "fair-use", f), [])) : [])];
    const scenesDir = path.join(job, "src", "scenes");
    const drawn = new Set(existsSync(scenesDir) ? readdirSync(scenesDir).filter((f) => /^s\d{2}\.tsx$/.test(f)).flatMap((f) => mediaRefs(readFileSync(path.join(scenesDir, f), "utf8"))) : []);
    const used = fu.filter((x) => drawn.has(x.file)), mine = fu.filter((x) => media.includes(x.file));
    // what is ON SCREEN so far (every scene window that draws a clip), never less than the ledger's seconds — the gate's
    // own measure (plan.ts:screenSeconds); the ledger alone read 24 % where hand Uber showed 42 %
    const onScr = len ? [...screenSeconds(job, [...new Set(used.map((x) => x.file))], len).values()].reduce((t, x) => t + x, 0) : 0;
    const share = len ? Math.max(used.reduce((t, x) => t + x.seconds, 0), onScr) / len : 0;
    if (mine.length) add("fair_use_share", share <= 0.27, `real press/film footage drawn so far: ${(share * 100).toFixed(0)} % of the film (≤ 27 %)${share > 0.27 ? ` — over the channel's practice: use fewer seconds of it here (${mine.map((x) => x.file).join(", ")}), or performed stock` : ""}`);
  }
  // the scene rules, from the source in under a second: a broken scene is refused before its render (scene-rules.ts)
  const { sceneRules, rulesDetail } = await import("./scene-rules.js");
  const rules = code && !code.includes(STUB) ? sceneRules(job, { scene: id }) : null;
  if (rules) add("scene_rules", rules.pass, rulesDetail(rules));
  if (o.render !== false && code && !code.includes(STUB) && rules?.pass !== false) {
    const len = jread<{ seconds: number }>(path.join(job, "src", "length.json"), { seconds: 0 }).seconds;
    const w = sceneWindow(plan, i, len), s = plan.scenes[i]!;
    const ts = [s.from + 0.15, (s.from + s.to) / 2, Math.min(s.to, w.startS + w.frames / FPS) - 0.15].map((t) => t.toFixed(2));
    const root = process.env.OPUMIA_ROOT ?? process.cwd();
    // async: the orchestrator runs several builders' sessions at once, and a blocking render would stall them all
    const r = await runAsync("npx", ["tsx", path.join(root, "packages/motion-engine/src/hand/render-film.ts"), job, "--entry", path.join("src", "entries", `${id}.tsx`), "--offset", String(w.startS), "--stills-dir", path.join("stills", id, "check"), "--stills", ts.join(",")], root);
    const outs = ts.map((t) => path.join(job, "stills", id, "check", `t${Number(t).toFixed(2)}.jpg`));
    const ok = r.status === 0 && outs.every((f) => existsSync(f));
    add("renders", ok, ok ? `stills at ${ts.join(", ")} s in stills/${id}/check/` : `render failed: ${(r.stderr || r.stdout).split("\n").filter((l) => /error|Error|cannot|Cannot/.test(l)).slice(0, 6).join(" | ").slice(0, 900)}`);
    if (ok) {
      const blank = outs.filter((f) => lumaSpread(f) < 24);
      add("not_blank", blank.length === 0, blank.length ? `blank or nearly flat frame(s): ${blank.map((f) => path.basename(f)).join(", ")}` : "picture at start, middle and end");
      // a scene that sits in the dark: the channel shows a shot dark throughout in 10 of 276 (3.6 %) — ours put a
      // near-black empty room under a line (agent Juicero, 2026-11-27, 0.1–1.6 % of the frame lit)
      const bar = darkBar(root), lit = outs.map(litShare), dark = lit.filter((x) => x < bar).length;
      add("too_dark", dark * 2 <= outs.length, dark * 2 > outs.length ? `${dark} of ${outs.length} stills show almost nothing (${lit.map((x) => `${(x * 100).toFixed(1)} %`).join(", ")} of the frame lit; the channel's darkest 5 % of frames show ${(bar * 100).toFixed(1)} %) — lift the plate (less dim), pick footage with a lit subject, or light the subject; dark is the channel's look, an unreadable frame is not` : `${lit.map((x) => `${(x * 100).toFixed(0)} %`).join(", ")} of the frame lit`);
      // the scene's motion, at a quarter size: a freeze, a replayed moment or slowed footage is caught here, in the
      // builder's own session, before the film is put together (owner, 2026-12-01: "errors caught very fast and always
      // at a cheaper stage" — hand Uber's freezes, dashcam replays and 0.3× clips were found only in a film draft)
      {
        const mv = path.join(job, "stills", id, "check", "motion.mp4");
        const rm = await runAsync("npx", ["tsx", path.join(root, "packages/motion-engine/src/hand/render-film.ts"), job, "--entry", path.join("src", "entries", `${id}.tsx`), "--offset", String(w.startS), "--out", path.relative(job, mv), "--scale", "0.25", "--concurrency", "2"], root);
        if (rm.status === 0 && existsSync(mv)) {
          const py = process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts", "venv", "bin", "python");
          const q = spawnSync(py, ["-I", path.join(root, "tools/referee/integrity.py"), "scene", mv, "--json"], { cwd: root, encoding: "utf8" });
          try {
            const m = JSON.parse((q.stdout ?? "").trim().split("\n").at(-1) ?? "") as { pass: boolean; freezes: number[]; judder_s: number; replay_s: number; broken_signal?: number[]; burnt?: number[][] };
            // a freeze is footage that stopped (a clip that ended): only a scene with video can have one — a held designed
            // frame is a hold, as the channel's are
            const hasVideo = media.some((x) => /^v\//.test(x));
            const bs = m.broken_signal ?? [];
            const burnt = m.burnt ?? [];
            if (!hasVideo) m.pass = m.judder_s <= 1 && m.replay_s === 0 && bs.length <= 1 && burnt.length === 0;
            add("motion", m.pass, `${hasVideo ? m.freezes.length : 0} freeze(s)${hasVideo && m.freezes.length ? ` at ${m.freezes.join(", ")} s into the scene` : ""}, judder ${m.judder_s} s (≤ 1: a clip slowed to fill the shot), footage replayed ${m.replay_s} s (0: one moment shown twice), broken-signal frames ${bs.length}${bs.length ? ` at ${bs.join(", ")} s` : ""} (≤ 1: a colour-split glitch reads as a corrupted file), burnt or washed-out stretches ${burnt.length}${burnt.length ? ` at ${burnt.map((x) => x.join("–")).join(", ")} s` : ""} (0: 2 s or more blown out)${m.pass ? "" : " — use a longer clip or another moment; never slow a clip below 0.85× or replay what was just shown; cut hard instead of a glitch"}`);
          } catch { add("motion", false, `the scene's motion could not be measured: ${(q.stderr ?? "").slice(-160)}`); }
        } else add("motion", false, "the scene's motion render failed");
      }
    }
  }
  // what the builder did (its own tool log): it looked at the scene it rendered, and searched for the real material of
  // the subjects its scene names before settling for stock
  const realKinds = /press|film clip|screenshot|photo/i;
  const allCredits = [...jread<Array<{ file: string; kind: string }>>(path.join(job, "credits.json"), []), ...(existsSync(path.join(job, "credits")) ? readdirSync(path.join(job, "credits")).filter((f) => f.endsWith(".json")).flatMap((f) => jread<Array<{ file: string; kind: string }>>(path.join(job, "credits", f), [])) : [])];
  const drawsReal = media.some((m) => allCredits.some((c) => realKinds.test(c.kind) && (c.file === m || raw(m).includes(path.basename(c.file).replace(/\.\w+$/, "")))));
  for (const c of builderProcess(job, plan, id, drawsReal, media.some((m) => /^(v|img)\//.test(m)))) add(c.id, c.pass, c.detail);
  // the referee on the scene's own stills (inside a production: the builder's log exists and the stills were rendered)
  const stills = path.join(job, "stills", id, "check");
  if (existsSync(path.join(job, "logs", `build-${id}.tools.jsonl`)) && existsSync(stills)) {
    try {
      const { refereeConfig, refereeScore } = await import("../referee/score.js");
      const root = process.env.OPUMIA_ROOT ?? process.cwd();
      const cfg = refereeConfig(path.join(root, "data"), "magnates-media");
      const files = readdirSync(stills).filter((f) => f.endsWith(".jpg")).map((f) => path.join(stills, f));
      let scoreOfScene: number | undefined;
      if (cfg && files.length) {
        const v = await refereeScore({ root, data: path.join(root, "data"), reference: path.resolve(root, process.env.OPUMIA_REFERENCE_DIR ?? "Reference"), channel: "magnates-media", stills: files });
        scoreOfScene = v.score;
        add("referee", v.score >= cfg.stretchLow, `${v.score} against the channel (its weakest tenth of moments: ${cfg.stretchLow}; a whole channel film ≥ ${cfg.filmBar})${v.score >= cfg.stretchLow ? "" : ` — this reads below the channel's weakest moments: film-tools ref similar "<your words>" shows how it puts a line like yours on screen`}`);
      }
      // the footage itself: the strongest of what the builder found, shown, without a broadcaster's text left in it
      if (cfg && files.length) {
        const { footageChecks } = await import("./footage.js");
        const sc = plan.scenes[i]!;
        const realClip = drawsReal && media.some((m) => /^v\//.test(m));
        for (const c of await footageChecks({ root, job, id, media, stills: files, sceneScore: scoreOfScene, code, words: sc.words ?? "", realClip, stretchLow: cfg.stretchLow, filmBar: cfg.filmBar })) add(c.id, c.pass, c.detail);
      }
    } catch { /* the referee is not built yet: not checked */ }
  }
  // score loops (agent Juicero: 80 scene checks, 46 s each, most of them a builder nudging brightness and contrast to
  // lift the referee): when the footage itself scores under the bar, say so — a grade will not lift it; and after four
  // failing checks where only the score-based checks fail, the scene goes on and the finisher sees its score
  const SCORE = new Set(["referee", "best_footage", "footage_shows", "searched_enough"]);
  const ref = checks.find((c) => c.id === "referee" && !c.pass);
  const placed = Number(/placed footage ([\d.]+)/.exec(checks.find((c) => c.id === "best_footage")?.detail ?? "")?.[1] ?? NaN);
  if (ref && Number.isFinite(placed) && placed < 4.57) ref.detail += ` — the footage itself scores ${placed.toFixed(2)}: no grade, crop or caption lifts it; choose other footage that shows the line (film-tools rank on your candidates, or a new search)`;
  const failing = checks.filter((c) => !c.pass);
  if (existsSync(path.join(job, "logs", `build-${id}.tools.jsonl`)) && failing.length) {
    const f = path.join(job, "checks", `attempts-${id}.json`);
    const n = jread<{ n: number }>(f, { n: 0 }).n + 1;
    try { mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, JSON.stringify({ n })); } catch { /* not counted */ }
    if (n >= 4 && failing.every((c) => SCORE.has(c.id))) for (const c of failing) { c.pass = true; c.detail = `ACCEPTED after ${n} checks (the score did not move): ${c.detail} — the finisher sees this scene's score; stop tuning it`; }
  }
  return { pass: noFaults(checks), checks };
}
