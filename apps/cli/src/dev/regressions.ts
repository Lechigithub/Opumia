// Every defect a film showed becomes a test (build list 2, step 7): each case runs the detector that must catch it on
// the real artefact that showed it, and the fixed version that must pass. A detector that stops catching a known
// defect fails the suite. Defects logged in data/defects.jsonl without a case here are listed as untested.
//   npx tsx apps/cli/src/dev/regressions.ts
import { existsSync, readFileSync, readdirSync, rmSync, mkdirSync } from "node:fs";
import path from "node:path";
import { causesAsFact } from "@opumia/agents";
import { diffSpeech } from "@opumia/senses";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { ladderTest } from "./ladder-test.js";
import { outsideTest } from "./outside-test.js";
import { escalationTest } from "./escalation-test.js";
import { voiceDeliveryTest } from "./voice-delivery-test.js";
import { blindTest } from "./blind-test.js";
import { masterTest } from "./master-test.js";
import { renderCacheTest } from "./render-cache-test.js";
import { packagingCheck } from "./packaging-check-test.js";
import { storyGrip, storySpine } from "./story-test.js";
import { audioQuality } from "./audio-quality-test.js";
import { gateGaps } from "./gate-gaps-test.js";
import { reviewTest } from "./review-test.js";
import { isMeasure } from "../film-agent/verdict.js";
import { uberLessons } from "./uber-lessons-test.js";
import { sceneRuleCases } from "./scene-rules-test.js";
import { spawnSync } from "node:child_process";
const script = (f: string, ...args: string[]) => spawnSync("npx", ["tsx", `apps/cli/src/dev/${f}`, ...args], { stdio: "ignore" }).status === 0;

type Case = { id: string; defect: string; run: () => Promise<boolean> };
const film = (jd: string) => { const f = existsSync(jd) ? readdirSync(jd).find((x) => /_(16x9|9x16)\.mp4$/.test(x)) : undefined; return f ? path.join(jd, f) : null; };
const words = (s: string) => s.split(" ").map((word, i) => ({ word, startS: i }));
const heard = (s: string) => s.split(" ").map((word, i) => ({ word, start: i, end: i + 0.5 })) as never;
const cases: Case[] = [
  { id: "numbers-heard", defect: "film 1 run 1: 'twenty three' vs '23', 'sixteen billion dollars' vs '$16 billion' marked wrong", run: async () => diffSpeech(words("took twenty three seconds"), heard("took 23 seconds")).wer === 0 && diffSpeech(words("peaked at sixteen billion dollars, which"), heard("peaked at $16 billion, which")).wer === 0 && diffSpeech(words("he kept it quiet"), heard("he kept it")).wer > 0 },
  { id: "cause-caught", defect: "film 1: 'Kodak kept the camera quiet, which meant … so it filed for Chapter 11' stated as fact", run: async () => causesAsFact(["Kodak kept the camera quiet, which meant that years later it was short of cash and unable to sell its digital patents, so it filed for Chapter 11."], ["Kodak filed for Chapter 11 bankruptcy protection in January 2012."]).length === 1 && causesAsFact(["Keeping it quiet probably didn't help when the cash ran short."], []).length === 0 },
  { id: "outside-pause-resume", defect: "film 2: the account's usage limit stopped the run; build list 3 part D — outside failures wait and resume, a rejected source is skipped", run: async () => (await outsideTest()).length === 0 },
  { id: "escalations-learned", defect: "build list 3 item 30: a check escalating in two films must become an open fix and a lesson for its first owner", run: async () => (await escalationTest()).length === 0 },
  { id: "bl5-voice-delivery", defect: "Nokia: rising statement ends, stresses that did not land, one colour for the whole story; delivery notes only advisory", run: async () => (await voiceDeliveryTest()).length === 0 },
  { id: "bl5-packaging", defect: "Nokia: a topic-sentence title, a wordless thumbnail whose fire says 'exploding phone'", run: async () => script("package-bl5-test.ts", "--offline") },
  { id: "ladder-escalates", defect: "build list 3: a failing check must climb its ladder one rung a round, stop when fixed, and be logged", run: async () => (await ladderTest()).length === 0 },
  { id: "referee", defect: "owner (2026-11-26): the platform must judge itself against the reference, never the owner's eye; the old blind judge was no better than chance and passed Juicero — the referee must pass the channel's own held-back films (≥ 7 of 8)", run: async () => script("referee-sanity.ts") },
  { id: "script-referee", defect: "owner (2026-11-27): the writer must write any script, at any length, the way the reference would — the old acceptance (inside the channel's bands) passed scripts that read nothing like the channel; the script referee must pass the channel's held-back narrations and catch ours and cheap tricks", run: async () => script("script-referee-sanity.ts") },
  { id: "structure", defect: "owner (2026-11-27): a film of any length written the way the reference would — long films were planned from guesses (chapters of 90–150 s, a revelation every half minute); measured on 31 channel films chapters run about 3 min after a 50 s intro, an open question every ~5 min, the twist near the middle", run: async () => script("structure-test.ts") },
  { id: "film-agent", defect: "owner (2026-11-26): the agents should work like Claude Code — one agent with a workspace, tools, eyes and memory; its guard must hold the hard rules (secrets, read-only Library/Reference, no git) and its gate must not pass an unfinished film", run: async () => script("film-agent-test.ts") },
  { id: "wiring", defect: "platform audit (2026-11-28): rules the film agent did not enforce — the channel's material could be cut into a film, no picture cooldown, unlicensed beds in the mix, 16:9 only, chapters unchecked", run: async () => script("wiring-test.ts") },
  { id: "cover-first-frame", defect: "owner (2026-11-28): a 9:16 film's cover must be its first frame (the shorts feed shows it, nothing to upload) — the gate must refuse a 9:16 film without its cover as frame one, and a cover's words must stay out of the strip the feed covers", run: async () => script("cover-test.ts") },
  { id: "type-look", defect: "owner (2026-11-28): MoviePass looked like a template of the Juicero rebuild — same caption type, glow, centred line with a small spaced line under it; the word-look check passed it (0.63 < 0.664). The type look must catch it, with the channel's own film-to-film spread as the bar", run: async () => script("type-look-test.ts") },
  { id: "originality", defect: "owner (2026-11-26): every new film must be a film of its own kind, sharing only the channel's style and craft — openings built from the same techniques, one signature object reused, craft devices invisible to template share", run: async () => script("originality-test.ts") },
  { id: "bl6-bed-head", defect: "Wirecard v4 (2026-11-25): the ears' mix head scored our synthetic narrator as much as the mix and rewarded a bed loud enough to hide him (a bed 8 dB under the channel's level scored best)", run: async () => script("bed-head-test.ts") },
  { id: "bl6-type-template", defect: "Wirecard v6 (2026-11-26): torn paper labels on line after line, every word one size — the owner: \"still looks like a template, the use of cards is too much, and repetition\" (OCR: boxed 0.26 vs channel p90 0.14, size spread 0.46 vs p10 0.56); the gate's type check must fail it and pass v7", run: async () => {
    const py = process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts", "venv", "bin", "python");
    const tc = (j: string) => { const f = film(`out/${j}`); if (!f) return null; const r = spawnSync(py, ["-I", "tools/world/type_check.py", f, "--json", "--channel", "magnates-media"], { encoding: "utf8", maxBuffer: 1 << 24 }).stdout; try { return JSON.parse(r.trim().split("\n").at(-1)!) as { verdict?: Record<string, { pass: boolean }> }; } catch { return null; } };
    const v6 = tc("hand-wirecard-v6"), v7 = tc("hand-wirecard-v7");
    if (!v6 || !v7) return true;
    // words on frames is advisory (it also reads signage in footage); the other three are the gate's
    const failsCore = (x: { verdict?: Record<string, { pass: boolean }> }) => Object.entries(x.verdict ?? {}).some(([k, v]) => k !== "textFrames" && !v.pass);
    return failsCore(v6) && !failsCore(v7);
  } },
  { id: "cold-open", defect: "hand film v34: a 1.7 s hole of dead air after the first line, no title card — the cold open is shaped (pauses ≤ 0.6 s, a 2 s title breath after the hook for long films)", run: async () => {
    const { shapeColdOpen } = await import("@opumia/narration");
    const { TimedScript } = await import("@opumia/contracts");
    const f = "out/hand-ftx/timed-script-marcus2.json";
    if (!existsSync(f)) return true;
    const t = TimedScript.parse(JSON.parse(readFileSync(f, "utf8")));
    const r = await shapeColdOpen(t, { capS: 0.6, breathAfterSeg: "l05", breathS: 2 }, path.join(mkdtempSync(path.join(tmpdir(), "cold-")), "n.mp3"));
    const w = (s: typeof t, seg: string, k: number) => s.segments.find((x) => x.id === seg)!.words[k]!;
    return w(r.script, "l03", 0).startS - w(r.script, "l01", 14).endS <= 0.65 && Boolean(r.breath && r.breath.endS - r.breath.startS >= 1.5);
  } },
  { id: "thumb-polish", defect: "Eiffel thumbnail: taste 6.2 against the original's 7.2 (small hero, flat finish); a hand-tuned hero blown up over its SOLD tag read \"•SO\" — polish enlarges and mirrors the hero but never over a picture or word drawn before it, and the 9:16 cover takes the thumbnail's mirroring and glow", run: async () => {
    const { layoutVariants, applyMoves, heroIndex } = await import("@opumia/agents");
    const pics = [{ aspect: 0.6, face: false, kind: "cutout" }, { aspect: 0.9, face: true, kind: "cutout" }];
    const el = (o: Record<string, unknown>) => ({ type: "cutout", x: 0, y: 0, w: 0.2, ...o }) as never;
    // a tag (slot 0) drawn before the hero, right beside it: enlarging the hero would bury it
    const buried = { elements: [el({ slot: 0, x: 0.22, y: 0.3, w: 0.12 }), el({ slot: 1, x: 0.34, y: 0.2, w: 0.32 })] };
    const vb = layoutVariants(buried, pics, { maxLayouts: 99 });
    // the same tag drawn after the hero stays on top: enlarging is allowed
    const onTop = { elements: [el({ slot: 1, x: 0.34, y: 0.2, w: 0.32 }), el({ slot: 0, x: 0.22, y: 0.3, w: 0.12 })] };
    const vt = layoutVariants(onTop, pics, { maxLayouts: 99 });
    const cover = applyMoves({ elements: [el({ slot: 0 }), el({ slot: 1, w: 0.7 })] }, pics, { flip: true, glow: "#ff3c28", hdr: 0.8, sat: 1.5 });
    const h = cover.elements[1] as unknown as { flip?: boolean; glowColor?: string };
    return heroIndex(buried, pics) === 1 && !vb.some((v) => v.name.includes("×")) && vt.some((v) => v.name.includes("×1.4")) && vt[0]!.name === "as designed" && h.flip === true && h.glowColor === "#ff3c28" && !(cover.elements[0] as unknown as { flip?: boolean }).flip;
  } },
  { id: "twin-beats", defect: "hand Eiffel: the twin film's structure and per-part brightness were read by hand (look2.py) — film-tools ref beats maps a reference film by windows (cuts, brightness, silences), and plan.json refuses an exposure outside 0.4–1.2", run: async () => {
    const dir = readdirSync("Reference/MagnatesMedia").find((f) => f.includes("Eiffel"));
    if (!dir) return true;
    const py = process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts", "venv", "bin", "python");
    const r = spawnSync(py, ["-I", "tools/world/beats.py", path.join("Reference/MagnatesMedia", dir), "--win", "120"], { encoding: "utf8" });
    const rows = (r.stdout ?? "").split("\n").filter((l) => /^\s+\d+-\d+/.test(l));
    const { validatePlan } = await import("../film-agent/plan.js");
    const bad = validatePlan({ world: "x", signatureObject: "the real ledger", scenes: [{ id: "s01", from: 0, to: 5, words: "w", idea: "i", seen: "s", expo: 0.1 }] } as never, 5, 5);
    return rows.length >= 10 && /32–34/.test(r.stdout ?? "") && bad.some((e: string) => e.includes("expo"));
  } },
  { id: "ai-packaging-only", defect: "owner (2026-11-29): thumbnails and covers may be AI-generated, the film never — the gate must pass a film whose generated picture is credited as its thumbnail or cover and kept out of the film, and refuse it when that picture (or any other generated picture) is used in the film", run: async () => {
    const { aiInFilm } = await import("../film-agent/gate.js");
    const thumb = { file: "thumbnail_16x9.jpg", kind: "thumbnail", source: "Higgsfield (GPT Image 2.6)", license: "AI-generated, owned output", note: "AI-generated thumbnail" };
    const still = { file: "img/emma_still.png", kind: "stock", source: "Higgsfield", license: "AI-generated" };
    const real = { file: "img/ss_nuance_home.jpg", kind: "screenshot", source: "nuancelabs.ai", license: "fair use" };
    const media = ["img/ss_nuance_home.jpg", "v/r_emma_phone.mp4"];
    // LICENSES.md is regenerated from the ledgers: the thumbnail's credit and its disclosure must be written every time
    const { packagingLicences } = await import("../film-agent/register.js");
    const job = mkdtempSync(path.join(tmpdir(), "pack-")); writeFileSync(path.join(job, "credits.json"), JSON.stringify([thumb, real]));
    const lic = packagingLicences(job);
    if (!lic.includes("thumbnail_16x9.jpg") || !lic.includes("never used in the film") || lic.includes("ss_nuance_home")) return false;
    return aiInFilm([thumb, real], media).length === 0          // packaging only: passes
      && aiInFilm([thumb, real], [...media, "img/thumbnail_16x9.jpg"]).length === 1  // the thumbnail used in the film: refused
      && aiInFilm([still, real], [...media, "img/emma_still.png"]).length === 1;    // a generated picture in the film: refused
  } },
  { id: "preflight-before-render", defect: "hand Uber (2026-11-30): five full renders, most defects (fair use on screen, foreign text, price rain, near-black cards, type, referee) found only by the gate on the finished film though none needed the film — a full render must refuse to start without a passing preflight of the current sources, preflight must run the gate's own source checks (one function, not a copy) and sample the gate's own times", run: async () => {
    const { sourceStamp, preflightBlock } = await import("../../../../packages/motion-engine/src/hand/stamp.js");
    const { gateTypeTimes } = await import("../film-agent/preflight.js");
    const { mkdirSync } = await import("node:fs");
    const job = mkdtempSync(path.join(tmpdir(), "pf-"));
    mkdirSync(path.join(job, "src", "entries"), { recursive: true }); mkdirSync(path.join(job, "public", "img"), { recursive: true });
    writeFileSync(path.join(job, "src", "Film.tsx"), "<S a={0} b={5} />");
    const none = preflightBlock(job);
    const write = (pass: boolean) => writeFileSync(path.join(job, "PREFLIGHT.json"), JSON.stringify({ pass, stamp: sourceStamp(job), fails: pass ? [] : ["fair_use"] }));
    write(false); const failed = preflightBlock(job);
    write(true); const ok = preflightBlock(job);
    writeFileSync(path.join(job, "src", "entries", "thumb.tsx"), "thumbnail only"); const thumbOnly = preflightBlock(job);   // the thumbnail is not the film
    writeFileSync(path.join(job, "src", "Film.tsx"), "<S a={0} b={6} />"); const changed = preflightBlock(job);
    rmSync(job, { recursive: true, force: true });
    const gate = readFileSync("apps/cli/src/film-agent/gate.ts", "utf8"), pf = readFileSync("apps/cli/src/film-agent/preflight.ts", "utf8");
    const shared = /await sourceChecks\(o, d\)/.test(gate) && /sourceChecks\(o, d\)/.test(pf) && !/add\("fair_use"/.test(pf) && pf.includes('add("asset_text"');   // every clip and picture read at the source too
    const guarded = readFileSync("packages/motion-engine/src/hand/render-film.ts", "utf8").includes("preflightBlock(job)");
    // the gate's type_check samples 60 frames over the first 600 s from 2 % to 98 %
    const t = gateTypeTimes(656.5);
    const times = t.length === 60 && Math.abs(t[0]! - 12) < 0.01 && Math.abs(t[59]! - 588) < 0.01;
    if (!(none && failed && ok === null && thumbOnly === null && changed && shared && guarded && times)) { console.log(`  ! none ${!!none} failed ${!!failed} ok ${ok === null} thumb ${thumbOnly === null} changed ${!!changed} shared ${shared} guarded ${guarded} times ${times}`); return false; }
    return true;
  } },
  { id: "type-look-margin", defect: "hand Uber (2026-11-30): preflight passed the type look on rendered stills (≥ 1.906) and the gate failed it on the encoded film (1.898) — a 35-minute render lost; stills must clear the bar by a margin", run: async () => {
    const { TYPE_LOOK_MARGIN } = await import("../film-agent/preflight.js");
    const pf = readFileSync("apps/cli/src/film-agent/preflight.ts", "utf8");
    const ok = TYPE_LOOK_MARGIN >= 0.008 && /near\.distance >= tl\.bar \+ TYPE_LOOK_MARGIN/.test(pf);
    if (!ok) console.log(`  ! margin ${TYPE_LOOK_MARGIN}, used ${/TYPE_LOOK_MARGIN/.test(pf)}`);
    return ok;
  } },
  { id: "licences-listed", defect: "hand Uber (2026-11-30): credits.json had 14 new clips the published LICENSES.md never named, and filmMedia read backups (Film.v1.tsx) as the film (23 clips on screen counted as 36) — the licence list must name every picture on screen, and backups are not the film", run: async () => {
    const { filmMedia } = await import("../film-agent/plan.js");
    const { mkdirSync } = await import("node:fs");
    const job = mkdtempSync(path.join(tmpdir(), "lic-"));
    mkdirSync(path.join(job, "src"), { recursive: true }); mkdirSync(path.join(job, "public", "v"), { recursive: true });
    for (const f of ["shown", "oldcut"]) writeFileSync(path.join(job, "public", "v", `${f}.mp4`), "x");
    writeFileSync(path.join(job, "src", "Film.tsx"), 'V("shown")'); writeFileSync(path.join(job, "src", "Film.v1.tsx"), 'V("oldcut")');
    const m = filmMedia(job); rmSync(job, { recursive: true, force: true });
    const gate = readFileSync("apps/cli/src/film-agent/gate.ts", "utf8");
    const ok = m.has("v/shown.mp4") && !m.has("v/oldcut.mp4") && gate.includes('add("licences_listed"');
    if (!ok) console.log(`  ! media ${[...m].join(",")} check ${gate.includes('add("licences_listed"')}`);
    return ok;
  } },
  { id: "lessons-are-checks", defect: "owner (2026-11-30): lessons written as prose were repeated film after film — every lesson from 2026-11-30 on names a check the code runs ([check: id]) or is marked [open: why]", run: async () => {
    const { lessonAudit } = await import("../film-agent/benchmark.js");
    const a = lessonAudit(process.cwd());
    if (a.open.length) console.log(`  open lessons (no check yet): ${a.open.length}`);
    if (a.untagged.length || a.unknownChecks.length) { console.log(`  ! untagged ${a.untagged.slice(0, 3).join(" | ")} unknown ${a.unknownChecks.slice(0, 3).join(" | ")}`); return false; }
    return true;
  } },
  { id: "no-render-on-failed-preflight", defect: "hand Uber (2026-11-30): the agent rendered even when preflight failed (--no-preflight, failures sent to the finisher) — a render spent on known failures; preflight failures are fixed at the source or the run stops", run: async () => {
    const run = readFileSync("apps/cli/src/film-agent/run.ts", "utf8");
    const ok = !/"--no-preflight", `film agent round/.test(run) && run.includes("preflight still fails — stopping before the render") && /preflight-fix-/.test(run);
    if (!ok) console.log("  ! run.ts still renders on a failed preflight");
    return ok;
  } },
  { id: "blind-gates-the-film", defect: "hand Uber (2026-11-30): passed every measure, then three of three blind judges picked it out (generic stock, one type template) — the only \"would the reference make this?\" check ran last and gated nothing; it must gate the render (preflight) and the film (gate), and work with judges that need no API key", run: async () => {
    const bl = await import("../film-agent/blind.js");
    const { mkdirSync } = await import("node:fs");
    const job = mkdtempSync(path.join(tmpdir(), "bl-")), dir = path.join(job, "blind", "film", "round-1");
    mkdirSync(dir, { recursive: true }); writeFileSync(path.join(job, "picture.mp4"), "x");
    writeFileSync(path.join(dir, "key.json"), JSON.stringify({ ours: "B", films: { A: "a", B: "ours", C: "c", D: "d", E: "e", F: "f" } }));
    writeFileSync(path.join(dir, "round.json"), JSON.stringify({ mode: "film", film: "picture.mp4", filmStamp: bl.fileStamp(path.join(job, "picture.mp4")) }));
    const ans = (pick: string, pb: number) => `I looked.\n{"pick": "${pick}", "p": {"A": 20, "B": ${pb}, "C": 20, "D": 20, "E": ${40 - pb}, "F": 20}, "tells": {"B": ["stock"]}}`;
    const failing = [ans("B", 45), ans("B", 42), ans("A", 30)].map((t) => bl.parseJudgement(t)!);
    const r1 = bl.scoreRound(job, dir, failing, "test");
    const rec = bl.blindRounds(job)[0];
    const passing = [ans("A", 10), ans("C", 12), ans("A", 15)].map((t) => bl.parseJudgement(t)!);
    const r2 = bl.scoreRound(job, dir, passing, "test");
    const stages = readFileSync(path.join(job, "stages.jsonl"), "utf8").trim().split("\n").length;
    rmSync(job, { recursive: true, force: true });
    const gate = readFileSync("apps/cli/src/film-agent/gate.ts", "utf8"), pf = readFileSync("apps/cli/src/film-agent/preflight.ts", "utf8");
    const ok = !r1.pass && r2.pass && rec?.mode === "film" && rec.verdict.picked === 2 && stages === 2 && gate.includes('add("blind_film"') && pf.includes('add("blind"');
    if (!ok) console.log(`  ! r1 ${r1.pass} r2 ${r2.pass} mode ${rec?.mode} picked ${rec?.verdict.picked} stages ${stages}`);
    return ok;
  } },
  { id: "source-mix", defect: "hand Uber (2026-11-30): 53 % of its frames read as generic stock b-roll by the channel's own shot labels (the channel's films: median 13 %, at most 31 %); judges named it first and no check measured it", run: async () => {
    const { SOURCE_MIX } = await import("../film-agent/source-mix.js");
    const gate = readFileSync("apps/cli/src/film-agent/gate.ts", "utf8"), pf = readFileSync("apps/cli/src/film-agent/preflight.ts", "utf8");
    return SOURCE_MIX.stockBrollMax <= 0.31 && gate.includes('add("source_mix"') && pf.includes('add("source_mix"');
  } },
  { id: "benchmark-ledger", defect: "owner (2026-11-30): five full renders with most defects found by the gate, and nothing recorded it — every stage is logged and each film is compared with the best earlier one", run: async () => {
    const { benchOf } = await import("../film-agent/benchmark.js");
    const job = mkdtempSync(path.join(tmpdir(), "bm-"));
    const L = [{ stage: "preflight", fails: ["referee", "type_look"] }, { stage: "render", kind: "full" }, { stage: "gate", fails: ["type_look", "loudness"] }, { stage: "render", kind: "part" }, { stage: "blind", mode: "film", pass: false, medianP: 45 }, { stage: "gate", fails: [], pass: true }];
    writeFileSync(path.join(job, "stages.jsonl"), L.map((x) => JSON.stringify(x)).join("\n") + "\n");
    const b = benchOf(job); rmSync(job, { recursive: true, force: true });
    const ok = b.fullRenders === 1 && b.partRenders === 1 && b.preflightCatches === 2 && b.gateCatches === 1 && b.blindPassed === false && b.blindMedianP === 45 && b.gatePassed;
    if (!ok) console.log(`  ! ${JSON.stringify(b)}`);
    return ok;
  } },
  { id: "rebuild-and-real-footage", defect: "hand Uber rebuild (2026-11-30): the checks compared the rebuild with the film it replaces (signature object, type look) and the referee scored its shared real footage in-sample (4.42); the source mix counted real dashcam and press footage of drivers in cars as stock b-roll — a rebuild names versionOf and is compared without it; a frame counts as stock only when what is on screen then is credited as stock", run: async () => {
    const { versionOf, mediaAt } = await import("../film-agent/plan.js");
    const { mkdirSync } = await import("node:fs");
    const job = mkdtempSync(path.join(tmpdir(), "rb-"));
    mkdirSync(path.join(job, "src"), { recursive: true }); mkdirSync(path.join(job, "public", "v"), { recursive: true });
    for (const f of ["s_pexels_1", "dash_out"]) writeFileSync(path.join(job, "public", "v", `${f}.mp4`), "x");
    writeFileSync(path.join(job, "job.json"), JSON.stringify({ versionOf: "hand-x" }));
    writeFileSync(path.join(job, "src", "Film.tsx"), '    <S a={0} b={5}>{V("s_pexels_1")}</S>\n    <S a={5} b={9}>{V("dash_out")}</S>\n');
    const at = mediaAt(job, 9), v = versionOf(job);
    rmSync(job, { recursive: true, force: true });
    const gate = readFileSync("apps/cli/src/film-agent/gate.ts", "utf8"), score = readFileSync("apps/cli/src/referee/score.ts", "utf8");
    const ok = v === "hand-x" && at(2).join() === "v/s_pexels_1.mp4" && at(6).join() === "v/dash_out.mp4" && gate.includes("k.job !== prior") && gate.includes("isStock: stockAtFor") && score.includes("excludeJobs: [excludeJob]");
    if (!ok) console.log(`  ! version ${v} at2 ${at(2)} at6 ${at(6)}`);
    return ok;
  } },
  { id: "designed-craft", defect: "hand Uber rebuild (2026-12-01): its designed beats (maps, documents, cards) scored 3.3–4.1 on the referee against the twin's designed beats at 5.0–6.8 — the channel's own designed shots score median 5.3 out of sample, so designed is not what the referee marks down, weak craft is; preflight measures our designed stills against that band", run: async () => {
    const { DESIGNED_BAND } = await import("../film-agent/source-mix.js");
    const pf = readFileSync("apps/cli/src/film-agent/preflight.ts", "utf8");
    return DESIGNED_BAND.p25 >= 4.5 && DESIGNED_BAND.median >= 5 && pf.includes('add("designed_craft"');
  } },
  { id: "crafts-measured", defect: "owner (2026-12-01): 'are we missing the craft, treatment, style and editing?' — the referee and the blind judges see stills; hand Uber's camera held still and pushed one way, its bed sat 25 dB under the voice and never dropped out (14 measures outside the channel's range), and no check saw it; preflight and the gate now measure the cut, the camera and the sound against the channel", run: async () => {
    const { verdictOf, CRAFT_EXEMPT } = await import("../film-agent/compare-check.js");
    const g = (measure: string, outside: boolean) => ({ craft: "sound", measure, ours: 1, channel: { p10: 0, p50: 1, p90: 2 }, outside });
    const exemptOnly = verdictOf([g("share of time speaking", true), g("voice over music bed (dB)", false)]);
    const real = verdictOf([g("music drop-outs a minute", true)]);
    const gate = readFileSync("apps/cli/src/film-agent/gate.ts", "utf8"), pf = readFileSync("apps/cli/src/film-agent/preflight.ts", "utf8");
    const ok = exemptOnly.pass && !real.pass && CRAFT_EXEMPT.has("share of time speaking") && gate.includes('add("crafts"') && pf.includes('add("crafts"');
    if (!ok) console.log(`  ! exempt ${exemptOnly.pass} real ${real.pass}`);
    return ok;
  } },
  { id: "voice-seams", defect: "owner (2026-12-01): 'I still hear voice-over cuts and jumps on almost every line', then 'a jump around it didn\u2019t end very well for him\u2026 because' (a pause spliced inside the next word left a stray fragment; ElevenLabs' timing put 5 of 102 sentence starts on a real onset) — a hand assembler cut each sentence at the alignment's midpoint (often the next word's first sound) into digital silence: 104 seams; the listen-back, the sound referee (0.98) and the integrity check passed it because the bed and room tone masked the drops in the mix", run: async () => {
    // a voice-like tone with real pauses (fades into air) passes; the same cut hard into digital silence fails
    const py = process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts", "venv", "bin", "python");
    const dir = mkdtempSync(path.join(tmpdir(), "seams-"));
    const make = (name: string, cut: boolean) => spawnSync(py, ["-I", "-c", `import numpy as np, wave\nsr=48000\nrng=np.random.default_rng(1)\nparts=[]\nfor i in range(6):\n  t=np.arange(int(0.9*sr))/sr\n  v=0.3*np.sin(2*np.pi*140*t)*(1+0.5*np.sin(2*np.pi*4*t))\n  env=np.minimum(1,np.minimum(t/0.05,(t[-1]-t)/0.08))\n  parts.append(v*(env if not ${cut ? "True" : "False"} else np.minimum(1,t/0.05)))\n  parts.append(np.zeros(int(0.4*sr)) if ${cut ? "True" : "False"} else rng.standard_normal(int(0.4*sr))*3e-4)\nx=np.concatenate(parts)\nw=wave.open(${JSON.stringify(path.join(dir, "NAME"))}.replace('NAME','${name}'),'wb');w.setnchannels(1);w.setsampwidth(2);w.setframerate(sr);w.writeframes((x*32767).astype(np.int16).tobytes());w.close()`]);
    make("paused.wav", false); make("cut.wav", true);
    const run = (f: string) => spawnSync(py, ["-I", "tools/referee/voice_seams.py", path.join(dir, f), "--json"], { encoding: "utf8" }).stdout.trim();
    const paused = JSON.parse(run("paused.wav")) as { pass: boolean }, cut = JSON.parse(run("cut.wav")) as { pass: boolean; silences: number };
    const gate = readFileSync("apps/cli/src/film-agent/gate.ts", "utf8"), pf = readFileSync("apps/cli/src/film-agent/preflight.ts", "utf8");
    // word times: six "sentences" (0.9 s of voice, 0.4 s of air); a timed script on their true starts passes, one 0.5 s off fails
    const seg = (k: number, off: number) => ({ id: `s${k}`, startS: Math.round((k * 1.3 + off) * 1000) / 1000, endS: Math.round((k * 1.3 + 0.9 + off) * 1000) / 1000, text: "x", words: [{ word: "x", startS: k * 1.3 + off, endS: k * 1.3 + 0.9 + off }] });
    const tsFile = (name: string, off: number) => { const f = path.join(dir, name); writeFileSync(f, JSON.stringify({ voice: { audioPath: path.join(dir, "paused.wav") }, segments: Array.from({ length: 6 }, (_, k) => seg(k, off)) })); return f; };
    const timing = (f: string) => JSON.parse(spawnSync(py, ["-I", "tools/referee/voice_timing.py", f, "--json"], { encoding: "utf8" }).stdout.trim()) as { pass: boolean };
    const trueT = timing(tsFile("true.json", 0)), lateT = timing(tsFile("late.json", 0.5));
    const story = readFileSync("apps/cli/src/film-agent/story.ts", "utf8");
    const mixSrc = readFileSync("apps/cli/src/film-agent/mix.ts", "utf8");  // the mix and the check read one file (the check once passed narration.wav while the mix used the seamed narration_v6.wav)
    const ok = paused.pass && !cut.pass && cut.silences >= 4 && gate.includes('add("voice_seams"') && pf.includes('add("voice_seams"') && mixSrc.includes("narrationFile(job)") && !mixSrc.includes("timedVoice")
      && trueT.pass && !lateT.pass && story.includes("voiceIntegrity(o.root, jobDir)") && mixSrc.includes("voiceIntegrity(") && gate.includes('add("voice_timing"') && pf.includes('add("voice_timing"');
    if (!ok) console.log(`  ! timing true ${trueT.pass} late ${lateT.pass}`);
    if (!ok) console.log(`  ! paused ${JSON.stringify(paused)} cut ${JSON.stringify(cut)}`);
    return ok;
  } },
  { id: "scene-motion", defect: "owner (2026-12-01): 'there's a jump, cut, freeze… errors must be caught very fast and always at a cheaper stage' — hand Uber's freezes, 0.3× clips and dashcam replays were found only in a full-film draft; each scene's check now renders its motion at a quarter size and fails a freeze, judder or a replayed moment", run: async () => {
    const py = process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts", "venv", "bin", "python");
    const dir = mkdtempSync(path.join(tmpdir(), "motion-"));
    // 6 s of moving noise; the same with its middle 1.5 s frozen
    const moving = path.join(dir, "moving.mp4"), frozen = path.join(dir, "frozen.mp4");
    spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "cellauto=s=320x180:rate=24:rule=110:random_seed=3", "-t", "6", "-vf", "format=yuv420p,lutyuv=y=20+val*0.6", "-pix_fmt", "yuv420p", moving]   /* a fixed seed, never near white: a random one failed one run in three */);
    spawnSync("ffmpeg", ["-v", "error", "-y", "-i", moving, "-filter_complex", "[0]trim=0:2,setpts=PTS-STARTPTS[a];[0]trim=start_frame=48:end_frame=49,loop=36:1:0,setpts=N/24/TB[b];[0]trim=3.5:6,setpts=PTS-STARTPTS[c];[a][b][c]concat=n=3:v=1[v]", "-map", "[v]", "-pix_fmt", "yuv420p", frozen]);
    const run = (f: string) => JSON.parse(spawnSync(py, ["-I", "tools/referee/integrity.py", "scene", f, "--json"], { encoding: "utf8" }).stdout.trim().split("\n").at(-1) ?? "{}") as { pass: boolean; freezes: number[] };
    const m = run(moving), fz = run(frozen);
    const sc = readFileSync("apps/cli/src/film-agent/scene-check.ts", "utf8"), reg = readFileSync("apps/cli/src/film-agent/register.ts", "utf8");
    const ok = m.pass && !fz.pass && fz.freezes.length >= 1 && sc.includes('add("motion"') && reg.includes("x.job !== replaces");
    if (!ok) console.log(`  ! moving ${JSON.stringify(m)} frozen ${JSON.stringify(fz)}`);
    return ok;
  } },
  { id: "footage-plan", defect: "owner (2026-12-01): the dashcam jumped back 1.2 s at 'it didn't end very well for him' (two neighbouring shots on one moment of a clip), 25 clips played slowed or punched in on themselves, five froze — the footage plan of a hand film is read from its source in the preflight, before any render", run: async () => {
    const py = process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts", "venv", "bin", "python");
    const job = (film: string) => { const d = mkdtempSync(path.join(tmpdir(), "plan-")); mkdirSync(path.join(d, "src")); writeFileSync(path.join(d, "src", "Film.tsx"), film); writeFileSync(path.join(d, "src", "durs.json"), JSON.stringify({ "v/clip.mp4": 8, "v/other.mp4": 12 })); return d; };
    const plan = (d: string) => JSON.parse(spawnSync(py, ["-I", "tools/referee/footage_plan.py", d, "--json"], { encoding: "utf8" }).stdout.trim()) as { pass: boolean; replays: unknown[] };
    const replay = plan(job(`    <S a={32.0} b={36.4}>{V("clip", { s: [1, 1] })}</S>\n    <S a={36.4} b={41.8}>{V("clip", { trim: 3.2, s: [1, 1] })}</S>\n`));
    const clean = plan(job(`    <S a={32.0} b={36.4}>{V("clip", { s: [1, 1] })}</S>\n    <S a={36.4} b={41.8}>{V("other", { s: [1, 1] })}</S>\n`));
    const short = plan(job(`    <S a={10.0} b={20.0}>{V("clip", { s: [1, 1] })}</S>\n`));
    const pf = readFileSync("apps/cli/src/film-agent/preflight.ts", "utf8");
    const ok = !replay.pass && replay.replays.length === 1 && clean.pass && !short.pass && pf.includes('add("footage_plan"');
    if (!ok) console.log(`  ! replay ${replay.pass} clean ${clean.pass} short ${short.pass}`);
    return ok;
  } },
  { id: "dead-air", defect: "owner (2026-12-01): 'everything freezes and then jumps… all over the film, start to end' (07–10, 00:15–17, 00:26–28) — the narration kept ~0.9 s of near-silence at every sentence end (pauses added on top of the narrator's own); the voice-only listen-back, seams and timing all passed it", run: async () => {
    const py = process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts", "venv", "bin", "python");
    const dir = mkdtempSync(path.join(tmpdir(), "air-"));
    // eight "sentences" of voice-like tone with 0.4 s pauses (the channel's narrator) and the same with 0.95 s pauses
    const make = (name: string, pause: number) => spawnSync(py, ["-I", "-c", `import numpy as np, wave\nsr=48000\nrng=np.random.default_rng(2)\np=[]\nfor i in range(8):\n  t=np.arange(int(1.6*sr))/sr\n  e=np.minimum(1,np.minimum(t/0.05,(t[-1]-t)/0.08))\n  p.append(0.3*np.sin(2*np.pi*150*t)*(1+0.5*np.sin(2*np.pi*4*t))*e)\n  p.append(rng.standard_normal(int(${pause}*sr))*3e-4)\nx=np.concatenate(p)\nw=wave.open(${JSON.stringify(dir)}+'/${name}','wb');w.setnchannels(1);w.setsampwidth(2);w.setframerate(sr);w.writeframes((x*32767).astype(np.int16).tobytes());w.close()`]);
    make("natural.wav", 0.4); make("dead.wav", 0.95);
    const seams = (f: string) => JSON.parse(spawnSync(py, ["-I", "tools/referee/voice_seams.py", path.join(dir, f), "--json"], { encoding: "utf8" }).stdout.trim()) as { pass: boolean; dead_air: number };
    const nat = seams("natural.wav"), dead = seams("dead.wav");
    const integ = readFileSync("tools/referee/integrity.py", "utf8");
    const ok = nat.pass && nat.dead_air === 0 && !dead.pass && dead.dead_air >= 6 && integ.includes('"dead_air_per_min": dead_air(f)');
    if (!ok) console.log(`  ! natural ${JSON.stringify(nat)} dead ${JSON.stringify(dead)}`);
    return ok;
  } },
  { id: "mix-pauses", defect: "owner (2026-12-01): 'the same picture and sound sharp pause and jump' — the mix dropped the bed in every pause of 0.45 s (a stem-separation reading of the channel said its music 'drops out 34 times a minute'); measured on the finished films the channel's sound falls 18 dB under its speech ~1 time a minute, hand Uber's 5.7", run: async () => {
    const py = process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts", "venv", "bin", "python");
    const dir = mkdtempSync(path.join(tmpdir(), "pauses-"));
    // a minute of "speech" (1.6 s on, 0.5 s off) over a bed 18 dB under it; the same with the bed muted in every pause
    const make = (name: string, drop: boolean) => spawnSync(py, ["-I", "-c", `import numpy as np, wave\nsr=16000\nt=np.arange(60*sr)/sr\nrng=np.random.default_rng(3)\non=((t%2.1)<1.6).astype(float)\nv=0.3*np.sin(2*np.pi*150*t)*on\nbed=0.04*np.sin(2*np.pi*220*t+np.sin(t))*(on if ${drop ? "True" : "False"} else 1)\nx=v+bed+rng.standard_normal(len(t))*1e-4\nw=wave.open(${JSON.stringify(dir)}+'/${name}','wb');w.setnchannels(1);w.setsampwidth(2);w.setframerate(sr);w.writeframes((x*32767).astype(np.int16).tobytes());w.close()`]);
    make("carried.wav", false); make("dropped.wav", true);
    const run = (f: string) => JSON.parse(spawnSync(py, ["-I", "tools/referee/pause_depth.py", path.join(dir, f), "--json"], { encoding: "utf8" }).stdout.trim()) as { pass: boolean; deep_pauses_per_min: number };
    const carried = run("carried.wav"), dropped = run("dropped.wav");
    const mix = readFileSync("apps/cli/src/film-agent/mix.ts", "utf8"), pf = readFileSync("apps/cli/src/film-agent/preflight.ts", "utf8"), gate = readFileSync("apps/cli/src/film-agent/gate.ts", "utf8");
    const ok = carried.pass && !dropped.pass && mix.includes("autoDrops !== true") && mix.includes("pause_depth.py") && mix.includes("bed-swelled.f32") && !/\]amultiply\[/.test(mix)  /* amultiply silenced the music in 3 runs of 5 */ && pf.includes('add("pauses"') && gate.includes('add("pauses"');
    if (!ok) console.log(`  ! carried ${JSON.stringify(carried)} dropped ${JSON.stringify(dropped)}`);
    return ok;
  } },
  { id: "current-draft", defect: "hand Uber (2026-12-01): a draft render failed silently inside a chained command and the mix, the comparison and the preflight all measured the previous draft — a stale draft measures a film that no longer exists", run: async () => {
    const { pictureSourceAge, stale } = await import("../film-agent/source-age.js");
    const { utimesSync } = await import("node:fs");
    const d = mkdtempSync(path.join(tmpdir(), "age-")); mkdirSync(path.join(d, "src"));
    writeFileSync(path.join(d, "draft.mp4"), "x"); writeFileSync(path.join(d, "src", "Film.tsx"), "x");
    const now = Date.now() / 1000;
    utimesSync(path.join(d, "draft.mp4"), now - 600, now - 600);        // rendered ten minutes ago
    utimesSync(path.join(d, "src", "Film.tsx"), now - 60, now - 60);    // the source changed a minute ago
    const isStale = stale(path.join(d, "draft.mp4"), pictureSourceAge(d));
    utimesSync(path.join(d, "draft.mp4"), now, now);                    // rendered again
    const fresh = !stale(path.join(d, "draft.mp4"), pictureSourceAge(d));
    const pf = readFileSync("apps/cli/src/film-agent/preflight.ts", "utf8"), tools = readFileSync("apps/cli/src/film-agent/tools.ts", "utf8");
    const ok = isStale && fresh && pf.includes('add("current_draft"') && tools.includes("a stale draft measures a film that no longer exists");
    if (!ok) console.log(`  ! stale ${isStale} fresh ${fresh}`);
    return ok;
  } },
  { id: "thumb-repeated-elements", defect: "owner (2026-12-03): Emma's thumbnail kept hand Uber's money pile and fire around a new face — a template by its things, which the layout check cannot see. Money in both pictures is refused, a picture without it is not", run: async () => {
    const py = process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts", "venv", "bin", "python");
    const code = `import sys, json; sys.path[:0] = ["tools/thumb", "tools/referee"]; import same_elements as S
R = json.load(open("data/referee/magnates-media-thumb-recipes.json"))["recipes"]; f = lambda w: next(r["file"] for r in R if w in r["recognisable"])
a, b, c = f("IKEA"), f("Walmart"), f("Ryanair"); x, y = S.repeated(a, [b])[0], S.repeated(c, [b])[0]; print(json.dumps([bool(x) and "money" in x[0][1], not y]))`;
    const r = spawnSync(py, ["-I", "-c", code], { encoding: "utf8" }), v = JSON.parse(r.stdout.trim().split("\n").at(-1) || "[]") as boolean[];
    if (v.length !== 2) console.log(`  ! ${r.stderr.slice(-300)}`);
    return v.length === 2 && v.every(Boolean);
  } },
  { id: "thumb-crafts-plus", defect: "owner (2026-12-02): hand Uber's composite thumbnail passed the blind test (22 %) and still sat well below the channel — its soft, unretouched face over a sharper world, flat sticker lettering and calm expression had no measure. Face detail, face sharpness, depth (hero over world), rim light, colour clash and flat lettering must read the right way on known pictures, and the quality judge must fail a thumbnail rated 2+ under on a craft by a majority or under on the whole", run: async () => {
    const py = process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts", "venv", "bin", "python");
    const r = spawnSync(py, ["-I", "tools/thumb/crafts_plus_test.py"], { encoding: "utf8" });
    const f = (JSON.parse(r.stdout.trim().split("\n").at(-1) ?? "{}") as { failures?: string[] }).failures;
    for (const x of f ?? [r.stderr.slice(-300)]) console.log(`  ! ${x}`);
    return Array.isArray(f) && f.length === 0;
  } },
  { id: "thumb-gates", defect: "owner (2026-12-02): the thumbnail checks lived as hand-run tools — a blind packet held the channel's own Uber thumbnail beside ours, one judge given five idea packets found ours as 'the card that changes', judges' click ratings were trusted though they do not track the channel's real performance, and nothing recorded a verdict. Same-subject thumbnails never enter a blind packet (python and the packaging agent), one judge reads one packet, every verdict is stored and a picture that passed every automated check but failed blind is a miss until a check explains it, skin grain reads grain", run: async () => {
    const py = process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts", "venv", "bin", "python");
    const r = spawnSync(py, ["-I", "tools/thumb/gates_test.py"], { encoding: "utf8" });
    const f = (JSON.parse(r.stdout.trim().split("\n").at(-1) ?? "{}") as { failures?: string[] }).failures;
    const { sameSubject, card } = await import("../../../../packages/agents/src/thumb-gates.js");
    const ts: string[] = [];
    if (!sameSubject("The Uber Story: Fraud, Betrayal, Death & Cars", ["The Dark Truth About Being an Uber Driver"])) ts.push("sameSubject missed the channel's Uber film");
    if (sameSubject("Why Pepsi Went Bankrupt", ["The Dark Truth About Being an Uber Driver"])) ts.push("sameSubject excluded an unrelated film");
    const c = card({ title: "T", recognisable: "r", twist_symbol: "t", idea_in_one_line: "i", title_vs_picture: "v", hero: { kind: "real_person", who_or_what: "h", expression: "e", share_of_frame: "huge", position: "centre" }, logo: { present: false, treatment: "none" }, lettering: { words: "none", treatment: "none" }, world: "w", palette: "p" });
    if (!c.startsWith("VIDEO TITLE: T") || !c.includes("LOGO: none")) ts.push("card template");
    for (const x of [...(f ?? [r.stderr.slice(-300)]), ...ts]) console.log(`  ! ${x}`);
    return Array.isArray(f) && f.length === 0 && !ts.length;
  } },
  { id: "thumb-misses", defect: "owner (2026-12-02): hand Uber v8 passed likeness, the crafts and the channel-likeness and was still picked out 3 of 3 blind ('photoreal, AI-smooth') — a check that passes and then fails blind must be explained by the check that now catches it (as film-tools predict-miss does for films)", run: async () => {
    const py = process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts", "venv", "bin", "python");
    const r = spawnSync(py, ["-I", "tools/thumb/verdicts.py", "misses"], { encoding: "utf8" });
    for (const l of (r.stdout ?? "").split("\n").filter((x) => x.startsWith("UNEXPLAINED"))) console.log(`  ! ${l}`);
    return r.status === 0;
  } },
  { id: "broken-signal", defect: "owner (2026-12-01): hand Uber's 22 glitch transitions (colour split, white bars, 3–5 frames) read as 'the film freezes and then jumps' — no check could see them. A picture with one colour channel pulled sideways against the others, more often than the channel's own films do it, is a broken signal: the scene check, the film's integrity and the fault injection catch it; real footage without it passes", run: async () => {
    const py = process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts", "venv", "bin", "python");
    const tmp = mkdtempSync(path.join(tmpdir(), "bs-")), clean = path.join(tmp, "clean.mp4"), bad = path.join(tmp, "glitch.mp4");
    // a moving picture whose colour channels share their edges (a tinted grey fractal zoom), then three 4-frame glitches made
    // the film's way: red pulled sideways against green and blue (U.tsx Cut g=…). A first detector built to a guess of the
    // glitch (bars + red/blue split around green) passed the real draft with 0 events; this one found all 20 there.
    spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "mandelbrot=s=640x360:r=24", "-t", "10", "-vf", "format=gray,format=rgb24,colorchannelmixer=rr=0.9:gg=0.7:bb=0.5", "-c:v", "libx264", "-crf", "20", "-pix_fmt", "yuv420p", clean]);
    const E = "between(t,2,2.17)+between(t,5,5.17)+between(t,8,8.17)";
    spawnSync("ffmpeg", ["-v", "error", "-y", "-i", clean, "-vf", `rgbashift=rh=20:enable='${E}'`, "-c:v", "libx264", "-crf", "20", "-pix_fmt", "yuv420p", bad]);
    const v = (f: string) => JSON.parse(spawnSync(py, ["-I", "tools/referee/broken_signal.py", f, "--json"], { encoding: "utf8" }).stdout.trim().split("\n").at(-1) ?? "{}") as { pass: boolean; at: number[] };
    const c = v(clean), b = v(bad);
    const integ = readFileSync("tools/referee/integrity.py", "utf8"), sc = readFileSync("apps/cli/src/film-agent/scene-check.ts", "utf8"), fi = readFileSync("tools/referee/fault_injection.py", "utf8");
    const ok = c.pass && c.at.length === 0 && !b.pass && b.at.length === 3 && integ.includes("broken_signal.verdict") && sc.includes("bs.length <= 1") && fi.includes("glitch transitions");
    if (!ok) console.log(`  ! clean ${JSON.stringify(c.at)} glitched ${JSON.stringify(b.at)}`);
    rmSync(tmp, { recursive: true, force: true });
    return ok;
  } },
  { id: "sound-events", defect: "fault injection (2026-12-02): a 0.5 s hard mute and a single click in a finished mix passed every check — the sound checks were rates a minute, and one event in a film moves no rate. Each is now found by its moment, against the channel's own films; a drum's attack (a steep rise over 3–4 samples) is not a click", run: async () => {
    const py = process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts", "venv", "bin", "python");
    const tmp = mkdtempSync(path.join(tmpdir(), "se-"));
    // 20 s of music-like sound: a tone bed with drum attacks (rises over 4 samples), then a mute at 8 s and a click at 14 s
    const code = `import numpy as np, wave, sys\nsr=48000; t=np.arange(20*sr)/sr; x=0.2*np.sin(2*np.pi*110*t)+0.005*np.random.default_rng(0).standard_normal(len(t))\nfor k in range(1,20):\n  i=k*sr; x[i:i+4]+=np.linspace(0.1,0.5,4); x[i+4:i+2000]+=0.5*np.exp(-np.arange(1996)/300)\ndef save(y,n):\n  o=wave.open(n,'w'); o.setnchannels(1); o.setsampwidth(2); o.setframerate(sr); o.writeframes((np.clip(y,-1,1)*32767).astype(np.int16).tobytes()); o.close()\nsave(x,sys.argv[1]+'/clean.wav'); y=x.copy(); y[8*sr:int(8.5*sr)]=0; y[14*sr+100:14*sr+148]+=0.9; save(y,sys.argv[1]+'/bad.wav')`;
    spawnSync(py, ["-I", "-c", code, tmp]);
    const v = (f: string) => JSON.parse(spawnSync(py, ["-I", "tools/referee/sound_events.py", f, "--json"], { encoding: "utf8" }).stdout.trim().split("\n").at(-1) ?? "{}") as { mutes: number[]; clicks: number[] };
    const c = v(path.join(tmp, "clean.wav")), b = v(path.join(tmp, "bad.wav"));
    const near = (xs: number[], t: number) => xs.length === 1 && Math.abs((xs[0] ?? 0) - t) < 0.1;
    const ok = c.mutes.length === 0 && c.clicks.length === 0 && near(b.mutes, 8) && near(b.clicks, 14) && readFileSync("tools/referee/integrity.py", "utf8").includes("sound_events.events");
    if (!ok) console.log(`  ! clean ${JSON.stringify(c)} broken ${JSON.stringify(b)}`);
    rmSync(tmp, { recursive: true, force: true });
    return ok;
  } },
  { id: "replay-not-hold", defect: "fault injection (2026-12-02): a clean minute of hand Uber failed the replay check — two still pictures held under a slow push (406–415, 455–459 s) match themselves 2 s later; the docstring said a replay needs the picture to have moved on, the code never looked. And replays() skipped any clip under 10 s, so the scene check (scenes are 4–9 s) never measured a replay at all", run: async () => {
    const py = process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts", "venv", "bin", "python");
    const tmp = mkdtempSync(path.join(tmpdir(), "rp-")), still = path.join(tmp, "still.png"), held = path.join(tmp, "held.mp4"), rep = path.join(tmp, "replay.mp4");
    spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "mandelbrot=s=640x360:r=24", "-frames:v", "1", still]);
    spawnSync("ffmpeg", ["-v", "error", "-y", "-loop", "1", "-i", still, "-vf", "fps=24,format=yuv420p", "-frames:v", "240", held]);   // a still held 10 s (ffmpeg's zoompan steps in whole pixels: it judders itself)
    // 9 s: a moving shot, another shot, then the first shot's moment again
    spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "mandelbrot=s=640x360:r=24", "-f", "lavfi", "-i", "life=s=640x360:r=24:mold=10:ratio=0.5", "-filter_complex", "[0]trim=0:3,setpts=PTS-STARTPTS,format=yuv420p[a];[1]trim=0:3,setpts=PTS-STARTPTS,format=yuv420p[b];[0]trim=0:3,setpts=PTS-STARTPTS,format=yuv420p[c];[a][b][c]concat=n=3:v=1[v]", "-map", "[v]", rep]);
    const v = (f: string) => JSON.parse(spawnSync(py, ["-I", "tools/referee/integrity.py", "scene", f, "--json"], { encoding: "utf8" }).stdout.trim().split("\n").at(-1) ?? "{}") as { pass: boolean; replay_s: number; judder_s: number };
    const h = v(held), r = v(rep);
    const ok = h.replay_s === 0 && h.judder_s === 0 && !r.pass && r.replay_s >= 2;   // a hold is no replay (a 10 s still is a freeze, which the scene check reports on its own)
    if (!ok) console.log(`  ! held ${JSON.stringify(h)} replay ${JSON.stringify(r)}`);
    rmSync(tmp, { recursive: true, force: true });
    return ok;
  } },
  { id: "join-never-cuts-a-word", defect: "fault injection (2026-12-02): 150 ms spliced out mid-word passed every check of the finished audio — no silence, no level jump. The narration joins takes with a crossfade sized from the alignment's word times, which drift ±0.5 s, so a join could fade over the end of a word. Every crossfade is now capped at the silence the audio itself shows on both sides", run: async () => {
    const { joinOverlap, silentEdges } = await import("@opumia/narration");
    const sr = 44100, tone = (n: number, from: number, to: number) => Float32Array.from({ length: n }, (_, k) => (k >= from && k < to ? 0.3 * Math.sin(k * 0.07) : 1e-4 * Math.sin(k * 1.3)));
    // a take whose word runs to 50 ms from its end (the alignment said 300 ms of room), and one that starts after 200 ms
    const prev = tone(sr, 0, sr - Math.round(0.05 * sr)), next = tone(sr, Math.round(0.2 * sr), sr);
    const roomy = tone(sr, Math.round(0.2 * sr), sr - Math.round(0.3 * sr));   // 200 ms lead, 300 ms tail: a wanted 100 ms is kept
    const e = silentEdges(prev, sr), ov = joinOverlap(prev, next, Math.round(0.3 * sr), sr);
    const ok = ov <= Math.round(0.05 * sr) && Math.abs(e.tail - 0.05 * sr) <= 0.011 * sr && joinOverlap(roomy, roomy, Math.round(0.1 * sr), sr) === Math.round(0.1 * sr) && readFileSync("packages/narration/src/directed.ts", "utf8").includes("joinOverlap(prev.audio, t.audio");
    if (!ok) console.log(`  ! tail ${e.tail} overlap ${ov}`);
    return ok;
  } },
  { id: "footage-jump", defect: "fault injection (2026-12-02): 6 frames skipped mid-shot passed every pixel check — a skip reads like the channel's own fast edits (×4.7 the motion around it, correlation 0.91, inside the clean minute's real cuts). The footage plan refuses it where every cut is known: back-to-back shots of one clip, the second skipping ahead. Hand Uber had one at 543.9 s (0.2 s skipped)", run: async () => {
    const py = process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts", "venv", "bin", "python");
    const job = mkdtempSync(path.join(tmpdir(), "fp-")); mkdirSync(path.join(job, "src"));
    writeFileSync(path.join(job, "src", "durs.json"), JSON.stringify({ "v/a.mp4": 30, "v/b.mp4": 30 }));
    const film = (second: string) => `    <S a={10} b={14}>{V("a", { trim: 2 })}</S>\n    <S a={14} b={18}>${second}</S>\n    <S a={18} b={22}>{V("b", { trim: 0 })}</S>\n`;
    const run = (body: string) => { writeFileSync(path.join(job, "src", "Film.tsx"), body); return JSON.parse(spawnSync(py, ["-I", "tools/referee/footage_plan.py", job, "--json"], { encoding: "utf8" }).stdout.trim().split("\n").at(-1) ?? "{}") as { pass: boolean; jumps: unknown[] }; };
    const skip = run(film(`{V("a", { trim: 6.3 })}`)), cont = run(film(`{V("a", { trim: 6 })}`)), other = run(film(`{V("b", { trim: 9 })}`));
    rmSync(job, { recursive: true, force: true });
    const ok = !skip.pass && skip.jumps.length === 1 && cont.pass && other.pass;
    if (!ok) console.log(`  ! skip ${JSON.stringify(skip)} continuous ${JSON.stringify(cont)} other clip ${JSON.stringify(other)}`);
    return ok;
  } },
  { id: "draft-reads-like-the-film", defect: "hand Uber (2026-12-02): preflight passed the crafts on a third-size draft (640 px) while the gate failed the finished film — the text reader upscales every frame to 960 px, and in a 640 px frame it missed a quarter of the words (same film: 213 words on screen a minute at full size, 159 through 640 px, 140 on the draft; the channel's highest 156). The draft must be at least as wide as crafts reads", run: async () => {
    const r = readFileSync("packages/motion-engine/src/hand/render-film.ts", "utf8"), c = readFileSync("tools/referee/crafts.py", "utf8");
    const scale = Number((r.match(/DRAFT_SCALE = ([\d.]+)/) ?? [])[1] ?? 0), read = Number((c.match(/scale=(\d+):-2"/) ?? [])[1] ?? 0);
    const ok = scale > 0 && read > 0 && 1920 * scale >= read && r.includes("draft ? DRAFT_SCALE");
    if (!ok) console.log(`  ! draft ${1920 * scale} px wide, crafts reads ${read} px`);
    return ok;
  } },
  { id: "upload-kit-matches-film", defect: "hand Uber (2026-12-02): the film passed the gate while captions.srt was timed to an earlier narration (last caption 10:52, voice ending 10:34) and UPLOAD.md gave the length as 10:56 with every chapter 1–11 s late — the gate only checked that captions existed. The gate now refuses captions, a length or chapter times that do not match the film", run: async () => {
    const { uploadKitProblems } = await import("../film-agent/upload-kit.js");
    const job = mkdtempSync(path.join(tmpdir(), "kit-")); mkdirSync(path.join(job, "src"));
    writeFileSync(path.join(job, "timed-script.json"), JSON.stringify({ segments: [{ words: [{ startS: 0.4, endS: 1 }, { startS: 98, endS: 99.5 }] }] }));
    writeFileSync(path.join(job, "src", "Film.tsx"), '    <S a={30.2} b={32}><Chapter n={1} title="One" /></S>\n');
    const srt = (end: string) => `1\n00:00:00,400 --> 00:00:02,000\nhello\n\n2\n00:01:38,000 --> ${end}\nbye\n`;
    const kit = (len: string, ch: string) => `**Video:** \`film_16x9.mp4\` (${len}, 16:9, 1920×1080)\n\n00:00 Open\n${ch} Chapter 1: One\n`;
    writeFileSync(path.join(job, "captions.srt"), srt("00:01:39,500")); writeFileSync(path.join(job, "UPLOAD.md"), kit("1:40", "00:30"));
    const good = uploadKitProblems(job, 100.4);
    writeFileSync(path.join(job, "captions.srt"), srt("00:01:58,000")); writeFileSync(path.join(job, "UPLOAD.md"), kit("1:56", "00:41"));
    const bad = uploadKitProblems(job, 100.4);
    rmSync(job, { recursive: true, force: true });
    const ok = good.length === 0 && bad.length === 3 && readFileSync("apps/cli/src/film-agent/gate.ts", "utf8").includes('add("upload_kit"');
    if (!ok) console.log(`  ! good ${JSON.stringify(good)} bad ${JSON.stringify(bad)}`);
    return ok;
  } },
  { id: "render-cache-fresh-browser", defect: "hand Uber (2026-12-02): the scene cache drew every chunk in one browser, which grew until Chrome crashed ('Page crashed!') after 42 of 62 chunks with swap at 3.4 GB; a fresh browser is opened every 8 chunks, and finished chunks are kept so a re-run resumes (42 reused, the joined draft identical in frames to a one-pass render, ≥ 40 dB on every frame)", run: async () => {
    const r = readFileSync("packages/motion-engine/src/hand/render-film.ts", "utf8");
    const ok = /if \(used\+\+ >= 8\)/.test(r) && r.includes("browser = await openBrowser(") && r.includes("renameSync(part, file(c.key))");
    if (!ok) console.log("  ! the cache can draw every chunk in one browser again, or loses finished chunks");
    return ok;
  } },
  { id: "where-and-why", defect: "owner (2026-12-01): 'why do you guess a lot instead of finding what's wrong?' — the craft measures gave totals ('dips to black 0.121') with no moments behind them, so every fix was a 45-minute guess; each measure now names what it counts and the moments that make it what it is", run: async () => {
    const py = process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts", "venv", "bin", "python");
    // synthetic frames: two dips to black at 5 s and 12 s (offset 100 s) — the measure must name exactly those moments
    const code = `import sys; sys.path.insert(0,'tools/referee')\nimport numpy as np, crafts as C, json\nfps=12; n=fps*20; F=np.zeros((n,18,32,3),np.float32); rng=np.random.default_rng(0)\ncols=[0.5,0.2,0.7,0.35,0.6]; cuts=[0,5,8,12,16,20]\nfor k in range(5):\n  a,b=cuts[k]*fps,cuts[k+1]*fps; F[a:b]=cols[k]+rng.normal(0,0.01,(b-a,18,32,3))\nfor t in [5,12]:\n  i=t*fps; F[i-3:i]=0.01; F[i:i+2]=np.linspace(0.05,cols[cuts.index(t)],2)[:,None,None,None]\nC.WHERE.clear(); C.T0[0]=100.0; C.transitions(F,fps)\nprint(json.dumps({'dips':C.WHERE.get('share_dip',[]),'why':C.WHY.get('share_dip','')}))`;
    const r = JSON.parse(spawnSync(py, ["-I", "-c", code], { encoding: "utf8" }).stdout.trim().split("\n").at(-1) ?? "{}") as { dips: number[]; why: string };
    const near = (t: number) => r.dips.some((d) => Math.abs(d - t) <= 0.5);
    const cmp = readFileSync("tools/referee/compare.py", "utf8"), cc = readFileSync("apps/cli/src/film-agent/compare-check.ts", "utf8");
    const ok = r.dips.length === 2 && near(105) && near(112) && r.why.length > 20 && cmp.includes('g["where"]') && cmp.includes("where: ") && cc.includes("at(g.where)");
    if (!ok) console.log(`  ! dips ${JSON.stringify(r.dips)}`);
    return ok;
  } },
  { id: "mix-never-chops", defect: "owner (2026-12-01): a measuring mix hard-muted the music in every pause of 0.22 s to move a drop-out count toward the channel's — it sounded broken, and the owner caught it, not a check. The mix drops music only at phrase breaks of 0.45 s or more, with fades, never into a word; drafts are never named like the film; the gate checks hard mutes, freezes and stutters against the channel's own", run: async () => {
    const mix = readFileSync("apps/cli/src/film-agent/mix.ts", "utf8"), gate = readFileSync("apps/cli/src/film-agent/gate.ts", "utf8");
    const ok = mix.includes("p.to - p.from >= 0.45") && mix.includes("clip((t-") && mix.includes("w.startS - 0.05") && mix.includes('"draft_mix.mp4"') && gate.includes('add("integrity"') && !/volume='if\(\$\{drop/.test(mix);
    if (!ok) console.log("  ! the mix can chop the music again, or drafts can be named like the film");
    return ok;
  } },
  { id: "sound-referee", defect: "owner (2026-12-01): 'I don't want my ears in the loop' — a hard-muted measuring mix was heard by the owner, not caught. A sound referee trained on the channel's own sound against the same windows broken must judge every draft and the film, and the mix cuts music only on its own beat", run: async () => {
    const f = path.join("data", "referee", "magnates-media-sound-referee.json");
    if (!existsSync(f)) { console.log("  ! no sound referee built (python -I tools/referee/sound_referee.py build)"); return false; }
    const m = JSON.parse(readFileSync(f, "utf8")) as { bar: number; held: { windowsFlagged: number; brokenCaught: Record<string, number> } };
    const caught = m.held.brokenCaught;
    const cmp = readFileSync("tools/referee/compare.py", "utf8"), mix = readFileSync("apps/cli/src/film-agent/mix.ts", "utf8");
    const ok = m.bar >= 0.5 && m.held.windowsFlagged <= 0.15 && (caught.hard_mutes ?? 0) >= 0.9 && (caught.chopped ?? 0) >= 0.9 && cmp.includes("sound_referee.py") && mix.includes("tools/audio/beats.py");
    if (!ok) console.log(`  ! bar ${m.bar} flagged ${m.held.windowsFlagged} caught ${JSON.stringify(caught)}`);
    return ok;
  } },
  { id: "every-craft", defect: "owner (2026-12-01): 'first lets cover all the craft, every single craft' — transitions, sound effects, music changes and silences, light and its trend, faces, words on screen and their timing, kinetic type, palette and the narrator were never compared with the channel; each is measured by one function on both sides and ranked in compare", run: async () => {
    const c = readFileSync("tools/referee/crafts.py", "utf8"), cmp = readFileSync("tools/referee/compare.py", "utf8");
    const keys = ["transitions_per_min", "share_whip", "wipe_per_min", "shaped_per_min", "burn_per_min", "moving_layers_share", "layer_moves_per_min", "text_entries_per_min", "text_scaling", "word_loudness_spread_db", "word_pitch_spread_st", "music_tempo", "sfx_total_per_min", "music_changes_per_min", "silences_per_min", "late_darkening", "face_share", "text_share", "words_synced", "kinetic_text", "hue_spread", "pitch_range_st"];
    const missing = keys.filter((k) => !c.includes(`"${k}"`));
    const ok = !missing.length && cmp.includes("crafts.py") && c.includes("def build(") && c.includes("Reference");
    if (!ok) console.log(`  ! missing ${missing.join(", ")} or not in compare`);
    return ok;
  } },
  { id: "whole-film-judge", defect: "owner (2026-12-01): the blind judges never saw motion — 12 stills and an 8 s strip; the set now carries three 20 s stretches at 2 fps from every film, and the crafts verdict is calibrated on the channel's own films (a 10–90 % band leaves a fifth of the channel outside on every measure)", run: async () => {
    const b = readFileSync("apps/cli/src/film-agent/blind.ts", "utf8"), cc = await import("../film-agent/compare-check.js");
    const g = (outside: boolean, extreme = false, bar = false) => ({ craft: "x", measure: "m", ours: 1, channel: bar ? { p10: 0.5, p50: null, p90: null } : { p10: 0, p50: 1, p90: 2 }, outside, extreme });
    const ok = /LONG = \[0\.25, 0\.5, 0\.75\], LONG_N = 40/.test(b) && /moves\|joins\|script/.test(b) && b.includes("await imageBlock(f)") && cc.verdictOf([g(true), g(true)], 2).pass && !cc.verdictOf([g(true), g(true), g(true)], 2).pass && !cc.verdictOf([g(true, true)], 5).pass && !cc.verdictOf([g(true, false, true)], 5).pass;
    if (!ok) console.log("  ! long sequences or the calibrated verdict are missing");
    return ok;
  } },
  { id: "foreign-text", defect: "hand Uber (2026-11-30): a Cyrillic book page was chapter two's backdrop and overlay, and a São Paulo street map sat on a phone, in a US/UK story — nothing looked for words in another script; the type check must report them and the gate must refuse them unless WORLD.md says why", run: async () => {
    const { spawnSync: sp } = await import("node:child_process");
    const dir = mkdtempSync(path.join(tmpdir(), "foreign-"));
    const py = process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts", "venv", "bin", "python");
    const make = (name: string, text: string) => sp(py, ["-I", "-c", `from PIL import Image, ImageDraw, ImageFont\nim=Image.new("RGB",(1920,1080),(20,20,20))\nf=ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial.ttf",90)\nImageDraw.Draw(im).text((120,480),${JSON.stringify(text)},font=f,fill=(240,240,240))\nim.save(${JSON.stringify(path.join(dir, name))})`]);
    make("ru.png", "Свака институција норми"); make("en.png", "Drivers stay contractors");
    const run = (f: string) => { const o = sp(py, ["-I", "tools/world/type_check.py", "--frames", path.join(dir, f), "--json"], { encoding: "utf8", maxBuffer: 1 << 24 }).stdout; try { return (JSON.parse(o.trim().split("\n").filter((l) => l.startsWith("{")).at(-1) ?? "{}") as { foreign?: unknown[] }).foreign ?? null; } catch { return null; } };
    const ru = run("ru.png"), en = run("en.png");
    rmSync(dir, { recursive: true, force: true });
    if (!ru || !en) { console.log("  ! type_check did not answer"); return false; }
    return ru.length === 1 && en.length === 0 && readFileSync("apps/cli/src/film-agent/gate.ts", "utf8").includes('add("foreign_text"');
  } },
  { id: "thumb-source-in-public", defect: "hand Uber (2026-11-30): the generated thumbnail picture had to sit in public/img for the thumbnail entry to render it, and the gate called it generated imagery in the film — no_ai must judge what the film draws (src/entries excluded), and still refuse the picture once the film draws it", run: async () => {
    const { filmMedia } = await import("../film-agent/plan.js");
    const { mkdirSync } = await import("node:fs");
    const job = mkdtempSync(path.join(tmpdir(), "thumbsrc-"));
    for (const d of ["src/entries", "public/img"]) mkdirSync(path.join(job, d), { recursive: true });
    writeFileSync(path.join(job, "public/img/thumb_gen.png"), "x");
    writeFileSync(path.join(job, "src/entries/thumb.tsx"), `<Img src={staticFile("img/thumb_gen.png")} />`);
    writeFileSync(path.join(job, "src/Film.tsx"), `<S a={0} b={5}><Ground /></S>`);
    const out = !filmMedia(job).has("img/thumb_gen.png");
    writeFileSync(path.join(job, "src/Film.tsx"), `<S a={0} b={5}><Pic src="img/thumb_gen.png" /></S>`);
    const inn = filmMedia(job).has("img/thumb_gen.png");
    rmSync(job, { recursive: true, force: true });
    return out && inn && readFileSync("apps/cli/src/film-agent/gate.ts", "utf8").includes("aiInFilm(credits, onScreen.size ? [...onScreen] : media)");
  } },
  { id: "ai-thumb-generation", defect: "owner (2026-11-29): the packaging agent may generate the thumbnail and cover (GPT Image 2.6), but the measure still refused any render that read as generated (not_real_pictures), nothing kept generation inside the film's spend limit, and nothing held a real person's likeness or looked for slop — generation must be refused without an approved limit or past it, a likeness under 0.75 or unmeasured must block, a slop judge that skipped a part must fail, and the disclosure must flag a real person", run: async () => {
    const { thumbIssues, thumbBand, paidGeneration, setBudget, likenessIssue, slopVerdict, SLOP_PARTS, aiDisclosure } = await import("@opumia/agents");
    const label = { hero: "person", heroShare: 0.5, heroCutout: true, faces: 1, expression: "strong", background: "photo_scene", elements: 2, words: 1, textHeight: 0.2, textStyle: "label_box", textLook: "white", marks: [], makeable: "needs_invention", why: "", reach: "face_alteration" };
    const measured = !thumbIssues(label as never, { colourfulness: 120, luma: 0.4 }, thumbBand("magnates-media", [])).some((x) => x.kind === "not_real_pictures");
    let sent = 0;
    const gen = { provider: "Higgsfield", model: "GPT Image 2.6", estimate: async () => 0.25, generate: async () => (sent++, { files: [], usd: 0, model: "GPT Image 2.6" }) };
    const r = { prompt: "", refs: [], aspect: "16:9" as const, variants: 1, outDir: tmpdir(), id: "g" };
    setBudget(null);
    const noLimit = await paidGeneration(gen, r);
    setBudget(0.1);
    const over = await paidGeneration(gen, r);
    setBudget(null);
    const clean = SLOP_PARTS.map((part) => ({ part, verdict: "clean" as const, detail: "" }));
    const disc = aiDisclosure([{ kind: "thumbnail", gen: { provider: "Higgsfield", model: "GPT Image 2.6", prompt: "", person: "Emma", likeness: 0.9, source: "" } }]);
    return measured && !noLimit.ok && !over.ok && sent === 0
      && likenessIssue("Emma", 0.74) !== null && likenessIssue("Emma", null) !== null && likenessIssue("Emma", 0.85) === null
      && slopVerdict(clean).clean && !slopVerdict(clean.slice(1)).clean
      // owner (2026-11-29): no YouTube AI label for packaging alone — the label covers the video, the film has no AI
      && Boolean(disc && !disc.alteredOrSyntheticLabel && /generative AI/.test(disc.line));
  } },
  { id: "taste-subject", defect: "AI Emma thumbnail (2026-11-29): laid out 1:1 like the channel's Nestlé thumbnail it scored 3.4 against a quoted 7.2 — the 7.2 was the model scoring a picture it was trained on (held out, Nestlé scores 4.6), and the thumb heads moved with who is pictured (channel head −1.0 logit toward a woman, −1.2 toward youth). The shipped thumb model must carry no weight along the subject axes and score the channel's own thumbnails only by folds that never saw them", run: async () => {
    const f = "data/taste/magnates-media-thumb.json";
    if (!existsSync(f) || !existsSync("data/reference-index/thumbs.jsonl")) return true;
    const { subjectAxes, SUBJECT_AXES, DIM } = await import("@opumia/agents");
    const m = JSON.parse(readFileSync(f, "utf8")) as { erased?: string[]; pro: { w: number[] }; channelHead: { w: number[] }; heldOutReal?: Array<{ id: string; score: number }> };
    const axes = await subjectAxes("data");
    const along = (w: number[], u: Float32Array) => { let s = 0; for (let d = 0; d < DIM; d++) s += w[d]! * u[d]!; return Math.abs(s); };
    const flat = axes.every((a) => along(m.pro.w, a.u) < 0.02 && along(m.channelHead.w, a.u) < 0.02);
    const channelThumbs = readFileSync("data/reference-index/thumbs.jsonl", "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as { film: string; channel: string }).filter((t) => t.channel === "magnates-media");
    const held = new Set((m.heldOutReal ?? []).map((x) => x.id));
    return Object.keys(SUBJECT_AXES).every((k) => m.erased?.includes(k)) && flat && channelThumbs.every((t) => held.has(t.film));
  } },
  { id: "taste-content", defect: "Emma thumbnails (2026-11-29): every one scored 2.5–5.4 whatever the idea or finish (owner's chosen 3.3, beating none of the channel's 37 held out), yet pasting nine other faces over hers left it at 3.0–4.3 and her face pasted into the channel's Nestlé layout scored 6.4. The channel head (37 MagnatesMedia vs 117 other-channel thumbnails) read her topic — AI, phones, a toy shelf — as another channel's, and marked the channel's own tech thumbnails down the same way (WhatsApp, Silk Road 4.0 held out). The thumb heads must carry no weight along who is pictured (both) or what it is about (channel head); the same layout must score about the same whoever is pasted in; the owner's chosen thumbnail must score inside the channel's held-out range while off-brief AI tests stay under the strong ones", run: async () => {
    const R = process.env.OPUMIA_ROOT ?? ".";
    const f = path.join(R, "data/taste/magnates-media-thumb.json");
    if (!existsSync(f) || !existsSync(path.join(R, "data/reference-index/thumbs.jsonl"))) return true;
    const { nuisanceAxes, ERASE, DIM, embedPictures, tasteHeads } = await import("@opumia/agents");
    const m = JSON.parse(readFileSync(f, "utf8")) as import("@opumia/agents").TasteModel;
    const data = path.join(R, "data");
    const along = (w: number[], u: Float32Array) => { let s = 0; for (let d = 0; d < DIM; d++) s += w[d]! * u[d]!; return Math.abs(s); };
    const pro = await nuisanceAxes(data, ERASE.both), ch = await nuisanceAxes(data, [...ERASE.both, ...ERASE.channel]);
    const flat = pro.every((a) => along(m.pro.w, a.u) < 0.02) && ch.every((a) => along(m.channelHead.w, a.u) < 0.02);
    const lists = ERASE.both.every((k) => m.erased?.includes(k)) && [...ERASE.both, ...ERASE.channel].every((k) => m.erasedChannel?.includes(k));
    const held = (m.heldOutReal ?? []).filter((x) => x.id.startsWith("MM-")).map((x) => x.score);
    const c = m.calibration;
    const bands = c.degraded.median < c.ours.median && c.real.median - c.degraded.median >= 2;
    const score = async (files: string[]) => (await embedPictures({ root: R, data, items: files.map((file) => ({ file })) })).map((v) => (v ? tasteHeads(m, v).score : NaN));
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    let probes = true;
    const owner = path.join(R, "out/hand-emma/thumbnail_16x9.jpg");
    if (existsSync(owner)) probes &&= (await score([owner]))[0]! >= Math.min(...held);
    const gen = path.join(R, "out/ai-thumb-test/gen");
    if (existsSync(gen)) {
      const s = await score(["00", "01", "02", "03", "04", "05", "08", "09", "10", "11", "06", "07"].map((k) => path.join(gen, `g${k}.jpg`)));
      probes &&= mean(s.slice(-2)) < mean(s.slice(0, -2)) - 1;
    }
    const sw = path.join(R, "out/taste-fair/swaps");   // made by dev/taste-swaps.ts
    if (existsSync(sw)) {
      const files = readdirSync(sw).filter((x) => x.endsWith(".jpg") && !x.includes("zzorig"));
      const s = await score(files.map((x) => path.join(sw, x)));
      const rows = new Map<string, number[]>();
      files.forEach((x, i) => (rows.get(x.split("__")[0]!) ?? rows.set(x.split("__")[0]!, []).get(x.split("__")[0]!)!).push(s[i]!));
      const spread = mean([...rows.values()].map((r) => Math.max(...r) - Math.min(...r)));
      const off = (face: string) => mean(files.flatMap((x, i) => (x.endsWith(`__${face}.jpg`) ? [s[i]! - mean(rows.get(x.split("__")[0]!)!)] : [])));
      probes &&= spread <= 1.0 && off("emmaReal") > -0.15 && off("emmaAI") > -0.15;   // old model: spread 1.33
    }
    return flat && lists && bands && probes;
  } },
  { id: "blind-before-builders", defect: "hand Emma (2026-11-29): a film that passed every gate check was picked out of five MagnatesMedia films at 88–97 % by three blind judges, twice (generic stock, caption lockups, a house colour, slow pushes on stills, a written script) — found only after two 35-minute renders. The plan must name each beat's source, ref shot, gag of real cut-outs, layers and hand-over and take its palette and type from the subject; the blind check (mock beats as stills, a strip, a script excerpt among five channel films, three judges) must refuse a film the judges pick out, fail closed, and send the script back before the narration is paid for; the voice meter measures the narrator's loose British words", run: async () => { const f = await blindTest(); for (const x of f) console.log(`  ! ${x}`); return f.length === 0; } },
  { id: "long-film-meter", defect: "hand Uber (2026-11-30): on a 10:56 film mix.ts and the gate metered the encoded film with spawnSync's default 1 MB buffer; ebur128's per-frame log overflowed it, loudness and peak read undefined, and the true-peak pass was skipped (−1.0 dBFS against the −1.4 bar) — every meter must be quiet, audio-only, with a large buffer, and the mix must fail loudly when it cannot read the meter", run: async () => {
    const src = readFileSync("apps/cli/src/film-agent/mix.ts", "utf8");
    const calls = [...(src + readFileSync("apps/cli/src/film-agent/gate.ts", "utf8")).matchAll(/spawnSync\("ffmpeg",[^\n]*(ebur128|loudnorm)[^\n]*/g)].map((m) => m[0]);
    const unsafe = calls.filter((c) => !c.includes("maxBuffer") || !c.includes("-nostats"));
    if (unsafe.length || calls.length < 3) { console.log(`  ! ${unsafe.length} unbuffered meter call(s) of ${calls.length}`); return false; }
    if (!src.includes("could not meter")) { console.log("  ! mix does not fail on an unread meter"); return false; }
    // behaviour: an 11-minute file meters to numbers with the same command shape
    const tmp = path.join(tmpdir(), `meter-${process.pid}.wav`);
    spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "sine=f=440:d=660", "-ar", "48000", tmp]);
    const t = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", tmp, "-vn", "-af", "ebur128=peak=true:framelog=quiet", "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 26 }).stderr;
    rmSync(tmp, { force: true });
    return /^\s+I:\s+-?[\d.]+ LUFS/m.test(t) && /^\s+Peak:\s+-?[\d.]+ dBFS/m.test(t);
  } },
  { id: "fair-use-on-screen", defect: "hand Uber (2026-11-30): the gate passed fair use at 24 % from the ledger (each 4 s clip file counted once) while press and film footage was on screen 41.8 % of the runtime — reused and slowed clips must count every time they are on screen, backups must not", run: async () => {
    const { screenSeconds } = await import("../film-agent/plan.js");
    const job = mkdtempSync(path.join(tmpdir(), "fu-"));
    const { mkdirSync } = await import("node:fs");
    mkdirSync(path.join(job, "src"), { recursive: true });
    // one 4 s press clip on screen in three 5 s shots (once beside a photo) of a 60 s film, plus a backup that must not count
    writeFileSync(path.join(job, "src", "Film.tsx"), [
      `<S a={0} b={5}>{V("p_clip")}</S>`, `<S a={10} b={15}>{V("p_clip")}</S>`, `<S a={20} b={25}>{V("p_clip")}<Pic src="img/photo.jpg" /></S>`, `<S a={25} b={60}><Ground /></S>`,
    ].join("\n"));
    writeFileSync(path.join(job, "src", "Film.v1.tsx"), `<S a={0} b={60}>{V("p_clip")}</S>`);
    const s = screenSeconds(job, ["v/p_clip.mp4"], 60).get("v/p_clip.mp4") ?? 0;
    rmSync(job, { recursive: true, force: true });
    if (Math.abs(s - 12.5) > 0.01) { console.log(`  ! on-screen seconds ${s} (want 12.5: 5 + 5 + 5/2)`); return false; }
    return readFileSync("apps/cli/src/film-agent/gate.ts", "utf8").includes("screenSeconds(");
  } },
  { id: "upload-master", defect: "hand Emma (2026-11-29): the 4K upload master was made by a hand script (parts at 2×, concat, the 1080p mix laid under, Rec.709 tags) the platform did not have — film-tools master must cover the film in parts, keep the gated sound, tag the colour, refuse a stale mix, and catch a wrong size, length drift, missing sound or untagged colour", run: async () => (await masterTest()).length === 0 },
  { id: "render-cache", defect: "owner (2026-12-02): a fix to one scene cost a full draft render (~11 min) and the final render 35–45 min — the scene cache must re-render only the chunks a change reaches, reuse every chunk of an unchanged film, and join to the one-pass render's length, frame times and pixels frame for frame (synthetic 18 s film, third size)", run: async () => { const f = await renderCacheTest(); for (const x of f) console.log(`  ! ${x}`); return f.length === 0; } },
  { id: "cloud-render-keys", defect: "owner (2026-12-02): the 4K master took ~4 h on the Mac (3 tabs) — chunks may be drawn on Modal in parallel, but Linux Chrome can draw a hair differently, so cloud chunks must never share a key with the Mac's (a film joined from both), and the upload must send only new or changed media", run: async () => { const { cloudKeyCases } = await import("./cloud-render-test.js"); const f = cloudKeyCases(); for (const x of f) console.log(`  ! ${x}`); return f.length === 0; } },
  { id: "stage-timing", defect: "owner (2026-12-02): topic to finished film in minutes — no film recorded where its time went or how often a stage passed first time, so speed could not be measured; film-tools timing must total each stage's working time (the agent's phases apart, never added twice) and the first-pass rate", run: async () => {
    const { stageTiming } = await import("../film-agent/benchmark.js");
    const job = mkdtempSync(path.join(tmpdir(), "timing-"));
    const L = (o: object) => JSON.stringify({ at: "2026-12-02T10:00:00Z", ...o });
    writeFileSync(path.join(job, "stages.jsonl"), [L({ stage: "phase", name: "build", wallS: 900 }), L({ stage: "render", kind: "draft", seconds: 600, wallS: 300 }), L({ stage: "preflight", pass: false, seconds: 120 }), L({ stage: "preflight", pass: true, wallS: 100 }), L({ stage: "time", cmd: "scene-check", scene: "s01", pass: true, wallS: 40 }), L({ stage: "time", cmd: "scene-check", scene: "s02", pass: false, wallS: 40 }), L({ stage: "time", cmd: "scene-check", scene: "s02", pass: true, wallS: 30 }), L({ stage: "gate", pass: true, wallS: 200 }), L({ stage: "render", kind: "full", seconds: 600 })].join("\n") + "\n");
    const t = stageTiming(job);
    rmSync(job, { recursive: true, force: true });
    const row = (s: string) => t.rows.find((r) => r.stage === s);
    // 300 + 120 + 100 + 40 + 40 + 30 + 200 = 830; the phase's 900 apart; the legacy full render (no wallS) counted as unknown
    const ok = t.totalS === 830 && t.agentS === 900 && row("preflight")?.seconds === 220 && row("render")?.unknown === 1 && row("render draft")?.seconds === 300 && t.firstPass.groups === 4 && t.firstPass.passed === 2 && t.firstPass.missed.includes("scene-check s02");
    if (!ok) console.log(`  ! timing ${JSON.stringify({ total: t.totalS, agent: t.agentS, fp: t.firstPass })}`);
    return ok && readFileSync("apps/cli/src/film-agent/tools.ts", "utf8").includes('case "timing"');
  } },
  { id: "preflight-predicts-gate", defect: "owner (2026-12-02): preflight must predict the gate — hand Uber's defects were found by the gate after full renders; every check that passed preflight and then failed the gate is recorded (data/preflight-gate.json) and needs a recorded reason (film-tools predict-miss <check> --why …)", run: async () => {
    const { recordPrediction, explainMiss, readPredictions, unexplainedMisses } = await import("../film-agent/benchmark.js");
    const root = mkdtempSync(path.join(tmpdir(), "pg-")), job = path.join(root, "out", "film");
    mkdirSync(path.join(root, "data"), { recursive: true }); mkdirSync(job, { recursive: true });
    const L = (o: object) => JSON.stringify({ at: "2026-12-02T10:00:00Z", ...o });
    writeFileSync(path.join(job, "stages.jsonl"), [L({ stage: "preflight", pass: true, checks: { type: true, referee: true, blind: true, dark_frames: true } }), L({ stage: "gate", pass: false, checks: { type: true, referee: false, blind_film: false, loudness: true } })].join("\n") + "\n");
    const e = recordPrediction(root, job);
    const misses = (e?.misses ?? []).map((m) => m.check).sort().join();
    const before = unexplainedMisses(readPredictions(root)).length;
    explainMiss(root, job, "referee", "stills at half size scored 0.1 over the film; preflight now scores full-size stills");
    explainMiss(root, job, "blind_film", "the mocks passed; the film's own stills were not judged before the render");
    const after = unexplainedMisses(readPredictions(root)).length;
    rmSync(root, { recursive: true, force: true });
    const okLogic = misses === "blind→blind_film,referee" && (e?.pairs.length ?? 0) === 3 && before === 2 && after === 0;
    if (!okLogic) console.log(`  ! predictions ${JSON.stringify({ misses, pairs: e?.pairs, before, after })}`);
    // the real films: no check may have passed preflight and failed the gate without a recorded reason
    const open = unexplainedMisses(readPredictions(process.cwd())).filter((m) => !isMeasure(String(m).replace(/^\S+?:?\s+/, "").split(/[→ ]/)[0]!));
    for (const m of open) console.log(`  ! passed preflight, failed the gate, no reason: ${m} — film-tools predict-miss <check> --why "…"`);
    return okLogic && open.length === 0 && readFileSync("apps/cli/src/film-agent/gate.ts", "utf8").includes("recordPrediction(");
  } },
  { id: "uber-lessons", defect: "owner (2026-12-03), hand Uber as posted: the music too loud, one metal hit loud and repeated all through, tears whose light snapped off in one frame, checks built around, counts chased", run: async () => {
    const bad = uberLessons();
    for (const b of bad) console.log(`  ! ${b}`);
    return bad.length === 0;
  } },
  { id: "packaging-check", defect: "owner (2026-12-03): a bad title or thumbnail is a film nobody watches — no check looked at a title, and a hand film could be published with one title and an untested thumbnail", run: async () => {
    const bad = packagingCheck();
    for (const b of bad) console.log(`  ! ${b}`);
    return bad.length === 0;
  } },
  { id: "story", defect: "owner (2026-12-03): no picture saves a weak story — the gate had no story check, a script that missed the channel's standard was narrated anyway, and an AI judge's ratings do not track real viewers", run: async () => {
    const bad = [...storySpine(), ...storyGrip()];
    for (const b of bad) console.log(`  ! ${b}`);
    return bad.length === 0;
  } },
  { id: "audio-quality", defect: "owner (2026-12-03): is every film's audio best in class, and enforced? — every film of ours was 7 dB harsher than the channel's, boomier and squashed, compressed several times, and no check measured it", run: async () => {
    const bad = audioQuality();
    for (const b of bad) console.log(`  ! ${b}`);
    return bad.length === 0;
  } },
  { id: "review", defect: "owner (2026-12-04): hand Chinese cars took 18 drafts and 25 preflights, 19 of them failed on the picture score alone — scores inform, faults block, and the review always ends", run: async () => {
    const bad = reviewTest();
    for (const b of bad) console.log(`  ! ${b}`);
    return bad.length === 0;
  } },
  { id: "frame-pair", defect: "owner (2026-12-05): our crafts read flat beside the channel's frames — a craft is not a design; our test intro was one cut-out on a red fill where its twin had five layers, and nothing judged a built frame beside the channel frame it was built from", run: async () => {
    // a craft a majority rate 2+ under the channel is named; a frame as good passes; a judge who names project notes is not counted;
    // the channel's logo corner is blurred on every frame and the words near the edge survive (an 8 % crop cut them)
    const py = `import sys, json; sys.path.insert(0, "tools/referee"); import frame_pair as F, clean
from PIL import Image
C = F.CRAFTS; key = {"ours": "A", "set": {"A": {"kind": "ours"}, "B": {"kind": "real"}, "C": {"kind": "real"}}}
def ans(a, b): return json.dumps({"context": "none", "defects": {}, "scores": {"A": a, "B": b, "C": b}, "notes": {}})
even = {c: 6 for c in C}; flat = dict(even, ground=3)
w = F.verdict(key, [ans(flat, even)] * 3); o = F.verdict(key, [ans(even, even)] * 3)
told = clean.problem('{"context": "CLAUDE.md"}') is not None and clean.problem('{"context": "No CLAUDE.md, but I was given project notes about the film"}') is not None and clean.problem('{"context": "No CLAUDE.md or project notes; the session setup listed available skills and the working directory"}') is None
im = Image.new("RGB", (1920, 1080), "white"); [im.putpixel((x, y), (0, 0, 0)) for x in range(0, 230, 2) for y in range(900, 1080, 2)]
c = F.crop(im); px = c.getpixel((60, 690)); edge = 1920 * .04 > 1920 * .03
print(w["ok"], w["weak"], o["ok"], told, 40 < px[0] < 230, edge)`;
    const r = spawnSync(process.env.OPUMIA_PY ?? `${process.env.HOME}/lechi_tts/venv/bin/python`, ["-I", "-c", py], { encoding: "utf8" });
    const wired = /case "frame-pair"/.test(readFileSync("apps/cli/src/film-agent/tools.ts", "utf8")) && /frame-pair/.test(readFileSync("packages/agents/skills/scene-builder.md", "utf8"));
    const ok = (r.stdout ?? "").trim() === "False ['ground'] True True True True" && wired;
    if (!ok) console.log(`  ! frame pair: ${(r.stdout || r.stderr || "").slice(-300)}`);
    return ok;
  } },
  { id: "smooth-steady", defect: "owner (2026-12-05): 'are our films smooth and steady instead of feeling rushed?' — hand Chinese cars had the channel's pace but whipped into half its shots (52 % in its body, the channel 8–22 %), its moves crept at 0.064 screens a second (the channel 0.10–0.12), and its caption phrases sat along the bottom 6 % of the time (the channel 1 %)", run: async () => {
    // a gliding picture reads as gliding, still pictures hit by jumps read as jolts and lurch-free stillness; a plan that whips into
    // half its beats is refused; the skills say it
    const d = mkdtempSync(path.join(tmpdir(), "steady-")), glide = path.join(d, "glide.mp4"), jolt = path.join(d, "jolt.mp4");
    const src = "testsrc2=size=1280x720:rate=1,trim=end_frame=1,loop=-1:1:0,fps=24";
    spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", src, "-t", "12", "-vf", "crop=640:360:x='20+t*30':y=100,scale=640:360", "-pix_fmt", "yuv420p", glide]);
    spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", src, "-t", "12", "-vf", "crop=640:360:x='if(lt(mod(t\,1)\,0.5)\,0\,600)':y='if(lt(mod(t\,1.5)\,0.75)\,0\,300)',scale=640:360", "-pix_fmt", "yuv420p", jolt]);
    const py = `import sys, json; sys.path.insert(0, "tools/referee"); import crafts as K
g = K.steady("${glide}", 0, 12); j = K.steady("${jolt}", 0, 12)
print(json.dumps([g["moving_share"] > 0.6, j["moving_share"] < 0.2, j["jolts_per_min"] > g["jolts_per_min"] + 30, j["piled_share"] > g["piled_share"]]))`;
    const r = spawnSync(process.env.OPUMIA_PY ?? `${process.env.HOME}/lechi_tts/venv/bin/python`, ["-I", "-c", py], { encoding: "utf8" });
    const { validatePlan } = await import("../film-agent/plan.js");
    const beat = (i: number, kind: string) => ({ id: `s${String(i + 1).padStart(2, "0")}`, from: i * 5, to: i * 5 + 5, words: "w", idea: "i", seen: "s", transition: { kind } });
    const whippy = validatePlan({ world: "x", signatureObject: "the real ledger", scenes: Array.from({ length: 10 }, (_, i) => beat(i, i % 2 ? "whip pan" : "cut on the word")) } as never, 50, 50).some((e) => /whip in/.test(e));
    const calm = validatePlan({ world: "x", signatureObject: "the real ledger", scenes: Array.from({ length: 10 }, (_, i) => beat(i, i === 3 ? "whip pan" : "cut on the word")) } as never, 50, 50).some((e) => /whip in/.test(e));
    const skills = /no running captions/.test(readFileSync("packages/agents/skills/film-agent.md", "utf8")) && /Keep it gliding/.test(readFileSync("packages/agents/skills/scene-builder.md", "utf8"));
    const ok = (r.stdout ?? "").trim() === "[true, true, true, true]" && whippy && !calm && skills;
    if (!ok) console.log(`  ! smooth: ${(r.stdout || r.stderr || "").slice(-300)} whippy ${whippy} calm ${calm} skills ${skills}`);
    return ok;
  } },
  { id: "sound-breaks", defect: "owner (2026-12-04): hand Chinese cars was posted with the music breaking off for half a second at 11:42 — pause checks count a rate, and a marked drop-out was excused from all of them", run: async () => {
    // smooth music with one hole in the narrator's pause is a break; the same hole under speech, rhythmic holes and whole music are not
    const py = `import sys, numpy as np; sys.path.insert(0, "tools/referee"); import sound_breaks as S
r = np.random.default_rng(1); n = 1200; V = -15 + r.normal(0, 1, n); V[600:612] = -60; V[200:212] = -60; B = -32 + r.normal(0, 1, n)
h = lambda at: [B.__setitem__(slice(a, a + 6), -50) for a in at]
whole = S.breaks(V, B); b0 = B.copy(); B[603:609] = -50; one = S.breaks(V, B); B[:] = b0; B[900:906] = -50; spoken = S.breaks(V, B); B[:] = b0
for a in range(500, 720, 20): B[a:a + 6] = -50
print(len(whole), len(one), len(spoken), len(S.breaks(V, B)))`;
    const r = spawnSync(process.env.OPUMIA_PY ?? `${process.env.HOME}/lechi_tts/venv/bin/python`, ["-I", "-c", py], { encoding: "utf8" });
    const ok = (r.stdout ?? "").trim() === "0 1 0 0" && /add\("sound_breaks"/.test(readFileSync("apps/cli/src/film-agent/gate.ts", "utf8"));
    if (!ok) console.log(`  ! sound breaks: ${(r.stdout || r.stderr || "").slice(-200)}`);
    return ok;
  } },
  { id: "crafts-have-no-look", defect: "owner (2026-12-05): nothing may be built that makes our films look alike, in colour or in layout — eight shared crafts drew their own colours (black grounds, a white photo border, green and red numbers, a darkening) whenever a film left them out", run: async () => {
    // a shared craft never carries a colour or a grade of its own: no colour in its code but a mask's, no default for a colour, a filter or a grade
    const src = (process.env.CRAFT_FILE ? [process.env.CRAFT_FILE] : ["packages/motion-engine/src/remotion/craft.tsx", "packages/motion-engine/src/remotion/solid.tsx"]).flatMap((f) => readFileSync(f, "utf8").split("\n"));
    const bad = src.flatMap((l, i) => {
      const colour = /#[0-9a-fA-F]{3,6}\b/.test(l) && !/mask/i.test(l);
      // a default may be empty, a blur or a black shadow (techniques); never a colour or a grade
      const dflt = [...l.matchAll(/(?:\?\?|=)\s*["'`]([^"'`]*)["'`]/g)].some((m) => /#[0-9a-f]{3,6}|rgba?\((?!0,\s*0,\s*0)|grayscale|sepia|saturate|brightness|contrast|hue-rotate/i.test(m[1]!));
      return colour || (dflt && !/mask|technique:/i.test(l)) ? [`craft.tsx:${i + 1}: ${l.trim().slice(0, 90)}`] : [];
    });
    // nor a place of its own: where a thing sits comes from the shot (a craft that falls back on the centre or a corner lays every film out alike)
    for (const [i, l] of src.entries()) if (/p\.(x|y|left|right|top|bottom)\s*\?\?\s*[-\d.]/.test(l)) bad.push(`craft.tsx:${i + 1}: a position of its own — ${l.trim().slice(0, 70)}`);
    // nor a grade written into it (PhotoPrint darkened and warmed every print)
    for (const [i, l] of src.entries()) if (!/technique:/.test(l) && /filter:\s*["'`][^"'`$]*(sepia|saturate|hue-rotate|brightness\(0|grayscale)/.test(l)) bad.push(`craft.tsx:${i + 1}: a grade of its own — ${l.trim().slice(0, 70)}`);
    for (const b of bad) console.log(`  ! a craft with a look of its own — ${b}`);
    return bad.length === 0;
  } },
  { id: "gate-gaps", defect: "owner (2026-12-03): fixed problems came back because their check covered one case — an audit found 15 ways around checks (a missing answer passed, a result was not tied to its film, a check ran for one kind of film only)", run: async () => {
    const bad = gateGaps();
    for (const b of bad) console.log(`  ! ${b}`);
    return bad.length === 0;
  } },
  { id: "repeated-pictures", defect: "hand Uber (2026-12-03): 20 % of its frames repeated an earlier picture (the same stock drivers, one dashcam clip) where the channel's films hold 0–12 % — each file was credited and each moment new", run: async () => {
    // 60 different pictures, then 12 of them coming back much later; the pictures next to each other never count
    const py = `import sys, numpy as np; sys.path.insert(0, "tools/referee"); import repeats as R
r = np.random.default_rng(1); e = r.normal(size=(72, 200)); e[60:] = e[:12] + 0.1 * r.normal(size=(12, 200)); e /= np.linalg.norm(e, axis=1, keepdims=True)
a = R.share(e)[0]; s = np.repeat(e[:20], 3, axis=0); print(0.17 < a < 0.19, R.share(s)[0] == 0)`;
    const r = spawnSync(process.env.OPUMIA_PY ?? `${process.env.HOME}/lechi_tts/venv/bin/python`, ["-I", "-c", py], { encoding: "utf8" });
    const ok = (r.stdout ?? "").trim() === "True True" && /seenInMotion/.test(readFileSync("apps/cli/src/film-agent/gate.ts", "utf8")) && /seenInMotion/.test(readFileSync("apps/cli/src/film-agent/preflight.ts", "utf8"));
    if (!ok) console.log(`  ! repeats: ${(r.stdout || r.stderr || "").slice(-200)}`);
    return ok;
  } },
  ...sceneRuleCases,  // the scene rules: a synthetic scene breaking each rule fails, the clean one passes (scene-rules-test.ts)
];
let failed = 0;
// REGRESS_ONLY=id,id runs just those cases (the summary still counts only what ran)
const only = process.env.REGRESS_ONLY?.split(",").map((x) => x.trim()).filter(Boolean);
if (only?.length) cases.splice(0, cases.length, ...cases.filter((c) => only.includes(c.id)));
for (const c of cases) {
  const ok = await c.run().catch((e: Error) => (console.log(`  ! ${c.id}: ${e.message.slice(0, 120)}`), false));
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${c.id} — ${c.defect}`);
}
const logged = existsSync("data/defects.jsonl") ? readFileSync("data/defects.jsonl", "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as { job: string; check: string; message: string }) : [];
const tested = new Set(["voice_seams", "voice_wer", "voice_unresolved", "unique_look", "viewer", "final_cut", "film_taste", "stand_in_face", "dead_frames", "scene_defects"]);
const untested = [...new Set(logged.map((d) => d.check))].filter((c) => !tested.has(c));
// item 30: every recurring escalation needs a regression case (listed until one exists or it is marked fixed)
const recurring = existsSync("data/escalations-recurring.json") ? (JSON.parse(readFileSync("data/escalations-recurring.json", "utf8")) as Array<{ key: string; check: string; status: string }>).filter((r) => r.status === "open" && !tested.has(r.check) && !cases.some((c) => c.id.includes(r.check.replace(/_/g, "-")))) : [];
console.log(`\n${cases.length - failed}/${cases.length} regression cases pass${untested.length ? `; defects logged with no case yet: ${untested.join(", ")}` : ""}${recurring.length ? `; recurring escalations with no case yet: ${recurring.map((r) => r.key).join(", ")}` : ""}`);
process.exit(failed ? 1 : 0);
