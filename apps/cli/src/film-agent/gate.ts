// The film agent's gate: the hard rules, checked in code before a film counts as done (no model calls).
import { contentId } from "./provenance.js";
import { blocks, noFaults } from "./verdict.js";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, renameSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { sameObject, objectWords, GENERIC_OBJECTS } from "@opumia/agents";
import { versionOf } from "./plan.js";
import { ocrBinary } from "@opumia/senses";
import { filmMedia, drawnObject, frameOf, filmPath, coverPath, screenSeconds } from "./plan.js";

/** The film's ledger plus every scene builder's own (credits/<scene>.json, fair-use/<scene>.json). */
export function ledgers<T>(job: string, kind: "credits" | "fair-use"): T[] {
  const all = [...jread<T[]>(path.join(job, `${kind}.json`), [])];
  const dir = path.join(job, kind);
  // each scene's ledger entries carry their scene (the repeat checks compare scenes)
  if (existsSync(dir)) for (const f of readdirSync(dir).sort()) if (f.endsWith(".json")) all.push(...jread<T[]>(path.join(dir, f), []).map((x) => ({ ...x, scene: f.replace(/\.json$/, "") })));
  return all;
}
/** What the gate must have answered before a film can pass. */
export const GATE_REQUIRED = ["film", "story", "colour", "loudness", "music_level", "audio_quality", "sound_breaks", "foreign_text", "type", "fair_use", "sources", "licences_listed", "no_ai", "not_the_channels_own", "signature_object", "sound_licensed", "referee", "type_look", "source_mix", "voice_pace", "voice_seams", "voice_timing", "voice_words", "pauses", "pictures", "blind_film", "crafts", "integrity", "transition_pops", "repeated_pictures", "upload_kit", "review", "craft_review", "made_from", "scene_rules"] as const;
export interface GateCheck { id: string; pass: boolean; detail: string }
const jread = <T>(f: string, d: T): T => { try { return JSON.parse(readFileSync(f, "utf8")) as T; } catch { return d; } };
const AI = /\b(ai[- ]generated|generative|midjourney|dall-?e|stable diffusion|firefly|higgsfield|sora|runway|imagen|flux|gpt[- ]?image|chatgpt images?|nano ?banana|gemini image|kling|veo ?\d|seedream|seedance|ideogram|recraft|leonardo\.ai|hailuo|wan ?2\.\d|grok image|qwen image)\b/i;
const OWN = /\bmagnates ?media\b/i;
/** Packaging may be generated (owner, 2026-11-29: thumbnails and covers, never the film). */
const PACKAGING = new Set(["thumbnail", "cover"]);
/** Credits whose source is generative and which reach the film: any non-packaging credit, or a packaging credit
 *  whose file is also used in the film's own media. */
export function aiInFilm<C extends { file: string; kind: string; source: string; license: string; note?: string }>(credits: C[], media: string[]): C[] {
  const inFilm = (c: C) => media.some((m) => m.includes(path.basename(c.file).replace(/\.\w+$/, "")));
  return credits.filter((c) => AI.test(`${c.source} ${c.note ?? ""} ${c.license}`) && (!PACKAGING.has(c.kind) || inFilm(c)));
}
const LIFT = /\b(how money works|logically answered|modern mba|moon|big company|business casual|company man|coldfusion|cold fusion|wendover|polymatter|johnny harris|vox)\b/i;

export async function filmGate(o: { root: string; job: string; channel: string; record?: boolean }): Promise<{ pass: boolean; checks: GateCheck[] }> {
  const checks: GateCheck[] = [];
  const add = (id: string, pass: boolean, detail: string) => checks.push({ id, pass, detail });
  const t0 = Date.now();
  const fr = frameOf(o.job), film = filmPath(o.job);
  // the moments every check looks at come from the finished film itself (sample-times.ts): unknown before its render
  const { fileStamp } = await import("./blind.js"), { sampleTimes } = await import("./sample-times.js");
  const seed = process.env.OPUMIA_SAMPLE_SEED = fileStamp(film) || "none";
  const timed = jread<{ durationS?: number }>(path.join(o.job, "timed-script.json"), {});
  if (!existsSync(film)) { add("film", false, `no ${fr.film} — render (film-tools render) and mix (film-tools mix)`); return { pass: false, checks }; }
  const probe = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration:stream=width,height,r_frame_rate,color_space", "-of", "json", film], { encoding: "utf8" }).stdout;
  const pj = JSON.parse(probe) as { format: { duration: string }; streams: Array<{ width?: number; height?: number; r_frame_rate?: string; color_space?: string }> };
  const d = Number(pj.format.duration), v = pj.streams.find((s) => s.width);
  // the narration's length from its audio, never a stored number (hand Uber 2026-12-02: timed-script.json kept 674.2 s
  // from an earlier narration while the voice ran 637.2 s, and the gate failed a complete film)
  {
    const { narrationFile } = await import("./voice-seams.js");
    const nf = narrationFile(o.job), nd = nf ? Number(spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", nf], { encoding: "utf8" }).stdout) : NaN;
    if (Number.isFinite(nd) && nd > 0) {
      if (Math.abs((timed.durationS ?? nd) - nd) > 1) add("timed_length", false, `timed-script.json says the narration runs ${(timed.durationS ?? 0).toFixed(1)} s; its audio (${path.basename(nf!)}) runs ${nd.toFixed(1)} s — re-time the script from the audio`);
      timed.durationS = nd;
    }
  }
  add("film", d >= (timed.durationS ?? 0) - 0.5 && v?.width === fr.w && v?.height === fr.h && v?.r_frame_rate === "24/1", `${d.toFixed(1)} s (narration ${(timed.durationS ?? 0).toFixed(1)} s), ${v?.width}×${v?.height} at ${v?.r_frame_rate} (needs the whole narration, ${fr.w}×${fr.h}, 24 fps)`);
  // an unlabelled film was drawn in BT.601 and plays with its strong colours shifted (hand Uber 2026-12-02); the renderer
  // writes and labels Rec.709 together (proven on pixels by dev/render-cache-test.ts), so the label tells which it is
  add("colour", v?.color_space === "bt709", v?.color_space === "bt709" ? "Rec.709" : `colour matrix "${v?.color_space ?? "none"}", not bt709 — an old render whose colours play shifted: render and mix again`);
  // quiet, audio only, large buffer: a 10-min film's per-frame ebur128 log overflowed the default 1 MB (hand Uber read −99 LUFS)
  const ld = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", film, "-vn", "-af", "ebur128=peak=true:framelog=quiet", "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 26 }).stderr;
  const I = Number(/^\s+I:\s+(-?[\d.]+) LUFS/m.exec(ld)?.[1] ?? -99), P = Number(/^\s+Peak:\s+(-?[\d.]+) dBFS/m.exec(ld)?.[1] ?? 0);
  // the mix must be of the current picture (a rebuilt scene re-renders picture.mp4; the film is only new once mixed again)
  const pic = path.join(o.job, "picture.mp4");
  if (existsSync(pic)) { const stale = statSync(pic).mtimeMs > statSync(film).mtimeMs + 1000; add("current_mix", !stale, stale ? `picture.mp4 is newer than ${fr.film} — run film-tools mix` : "the film is the mix of the current picture"); }
  // a 9:16 film opens on its cover, so the shorts/reels feed shows it (owner, 2026-11-28); the 16:9 thumbnail stays separate
  for (const c of coverCheck(o.job)) add(c.id, c.pass, c.detail);
  add("loudness", I >= -13.5 && I <= -11.5 && P <= -1.4, `${I} LUFS (−12.5 ± 1), peak ${P} dB (≤ −1.5) — film-tools mix sets both`);

  // type: words set like the channel's (boxes, one size, capitals); words on frames is advisory (signage counts)
  const py = process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts", "venv", "bin", "python");
  await ocrBinary(o.root); // type_check.py reads words with the on-device OCR binary
  const tc = spawnSync(py, ["-I", path.join(o.root, "tools/world/type_check.py"), film, "--json", "--channel", o.channel], { cwd: o.root, encoding: "utf8", maxBuffer: 1 << 24 }).stdout;
  const tj = (() => { try { return JSON.parse(tc.trim().split("\n").filter((l) => l.startsWith("{")).at(-1) ?? "{}") as { verdict?: Record<string, { value: number; limit: number; pass: boolean }>; foreign?: Array<[string, string]> }; } catch { return {}; } })();
  // words in a script the story is not in (hand Uber, 2026-11-30: a Cyrillic book page under a US/UK story) — allowed
  // only when WORLD.md says why ("Foreign script: the company's own Chinese signage")
  const fx = tj.foreign ?? [], why = ["WORLD.md", "SCENES.md"].map((f) => path.join(o.job, f)).filter(existsSync).map((f) => readFileSync(f, "utf8")).join("\n").match(/foreign script\s*[:\-—]\s*(.+)/i)?.[1];
  add("foreign_text", fx.length === 0 || fx.every(([, t]) => foreignExcused(t, why)), fx.length ? `${fx.length} sampled frame(s) carry words in another script (${fx.slice(0, 3).map(([f, t]) => `${f} "${t}"`).join("; ")})${why ? ` — allowed: ${why.slice(0, 60)}` : " — remove it, or say why in WORLD.md (\"Foreign script: …\")"}` : "no words in a foreign script");
  const tv = tj.verdict ?? {};
  const typeFails = ["smallBoxed", "sizeSpread", "caps"].filter((k) => tv[k] && !tv[k]!.pass);
  add("type", Object.keys(tv).length > 0 && typeFails.length === 0, Object.entries(tv).map(([k, x]) => `${k} ${x.value} (${x.pass ? "ok" : "OUTSIDE"} ${x.limit})`).join(", ") || "type check did not run");

  // the checks that need only the source, the ledgers and the length — shared with film-tools preflight
  const sc = await sourceChecks(o, d);
  checks.push(...sc.checks);
  const { so, kits } = sc;
  // the referee (proven on held-back channel films it never saw): the film must read like the channel
  try {
    const { refereeConfig, refereeScore } = await import("../referee/score.js");
    if (refereeConfig(path.join(o.root, "data"), o.channel)) {
      const v = await refereeScore({ root: o.root, data: path.join(o.root, "data"), reference: path.resolve(o.root, process.env.OPUMIA_REFERENCE_DIR ?? "Reference"), channel: o.channel, video: film, excludeJob: versionOf(o.job) });
      add("referee", v.pass, `${v.score} against the channel (every held-back channel film ≥ ${v.bar}); weakest: ${v.weakest} — film-tools referee for every stretch, film-tools ref similar for how the channel shows those lines`);
    } else add("referee", false, "the referee has not been built (npx tsx apps/cli/src/dev/referee-build.ts) — the film was not checked");
  } catch (e) { add("referee", false, `the referee could not score the film: ${(e as Error).message.slice(0, 160)}`); }
  // how the words are set, against our earlier films (the channel's own film-to-film spread is the bar)
  {
    const { typeLook } = await import("./checks.js");
    const tl = typeLook(o.root, path.basename(o.job), film, versionOf(o.job));
    add("type_look", tl ? tl.pass : false, tl ? (tl.pass ? `words set unlike our earlier films (nearest farther than the channel's own films sit: ≥ ${tl.bar})` : `words set like ${tl.tooClose.map((x) => `${x.film} (${x.distance})`).join(", ")} — closer than the channel's own films are to each other (≥ ${tl.bar}); set each kind of line the way the channel does, in this film's own world`) : "the type look could not be measured (tools/world/type_look.py; build its band once with `build`)");
  }
  // where the pictures come from, by the channel's own labels: generic stock b-roll no more than the channel's films use
  try {
    const { sourceMix, stockAtFor } = await import("./source-mix.js");
    const tmp = mkdtempSync(path.join(tmpdir(), "mix-")), frames: string[] = [];
    const times = new Map<string, number>(), mixT = sampleTimes(d, 60, `${seed}m`);
    for (let i = 0; i < 60; i++) { const f = path.join(tmp, `f${i}.jpg`), t = mixT[i]!; spawnSync("ffmpeg", ["-v", "error", "-y", "-ss", t.toFixed(2), "-i", film, "-frames:v", "1", "-vf", "scale=960:-2", f]); if (existsSync(f)) { frames.push(f); times.set(f, t); } }
    const m = await sourceMix({ root: o.root, data: path.join(o.root, "data"), frames, isStock: stockAtFor(o.job, d, (f) => times.get(f) ?? 0) });
    rmSync(tmp, { recursive: true, force: true });
    if (m) add("source_mix", m.pass, `${Math.round(m.stockBroll * 100)} % of frames read as generic stock b-roll (the channel's films: median ${Math.round((await import("./source-mix.js")).SOURCE_MIX.channelMedian * 100)} %, at most ${Math.round(m.bar * 100)} %)${m.pass ? "" : " — build those beats from film, TV and press of the named people and events (within fair use) or the subject's own things; stock only where the channel's own shot is stock"}`);
  } catch (e) { add("source_mix", false, `the source mix could not be measured: ${(e as Error).message.slice(0, 160)}`); }
  // the narration: the voice at its own natural pace (owner: never pushed or dragged; ±12 % of its measured pace), the
  // words said as written (word error ≤ 1 %), at most one line the listen-back could not resolve after its retakes
  {
    const rep = jread<{ wer?: number; unresolved?: string[]; audio?: string }>(path.join(o.job, "narration.report.json"), {});
    const ts = jread<{ voice?: { voiceId?: string; modelId?: string }; segments?: Array<{ startS: number; endS: number; words: unknown[] }> }>(path.join(o.job, "timed-script.json"), {});
    const words = (ts.segments ?? []).reduce((n, sg) => n + sg.words.length, 0);
    const span = (ts.segments?.at(-1)?.endS ?? 0) - (ts.segments?.[0]?.startS ?? 0);
    const wpm = span > 5 ? (words / span) * 60 : 0;
    const { storedVoiceMeasure } = await import("@opumia/narration");
    const nat = ts.voice?.voiceId && ts.voice.modelId ? await storedVoiceMeasure(path.join(o.root, "data"), ts.voice.voiceId, ts.voice.modelId).catch(() => null) : null;
    if (nat && wpm) add("voice_pace", wpm >= nat.wpm * 0.88 && wpm <= nat.wpm * 1.12, `${wpm.toFixed(0)} wpm against this voice's natural ${nat.wpm.toFixed(0)} (±12 %) — the voice is never pushed or dragged`);
    { const { voiceSeams } = await import("./voice-seams.js"); const v = voiceSeams(o.root, o.job); add("voice_seams", v.pass, v.detail); }
    { const q = spawnSync(py, ["-I", path.join(o.root, "tools/referee/pause_depth.py"), film, "--json", "--allow", (JSON.parse(existsSync(path.join(o.job, "mix.json")) ? readFileSync(path.join(o.job, "mix.json"), "utf8") : "{}") as { drops?: Array<{ from: number; to: number }> }).drops?.map((d) => `${d.from}-${d.to}`).join(",") ?? ""], { cwd: o.root, encoding: "utf8" });
      try { const v = JSON.parse((q.stdout ?? "").trim().split("\n").at(-1) ?? "") as { pass: boolean; deep_pauses_per_min: number; at: number[] }; add("pauses", v.pass, `${v.deep_pauses_per_min} near-silent pauses a minute in the film${v.pass ? "" : ` at ${v.at.slice(0, 8).join(", ")} s`}`); }
      catch { add("pauses", false, "the film's pauses could not be measured"); } }
  { const { voiceTiming } = await import("./voice-seams.js"); const v = voiceTiming(o.root, o.job); add("voice_timing", v.pass, v.detail); }
    const { narrationFile } = await import("./voice-seams.js");
    if (typeof rep.wer !== "number" || rep.audio !== contentId(narrationFile(o.job))) add("voice_words", false, "the listen-back is missing or of another recording — npx tsx apps/cli/src/dev/hand/listen-back.ts <job>");
    else add("voice_words", rep.wer <= 0.01 && (rep.unresolved?.length ?? 0) <= 1, `word error ${(rep.wer * 100).toFixed(1)} % (≤ 1 %), ${(rep.unresolved ?? []).length} line(s) unresolved after retakes (≤ 1)${rep.unresolved?.length ? `: ${rep.unresolved.slice(0, 2).join("; ")}` : ""}`);
  }
  // every FIX the checks before the finisher found is answered (FIXES.md: the check and scene as a heading, what changed)
  {
    const fixes = jread<Array<{ check: string; scene?: string; severity: string }>>(path.join(o.job, "findings.json"), []).filter((f) => f.severity === "fix");
    const answered = existsSync(path.join(o.job, "FIXES.md")) ? readFileSync(path.join(o.job, "FIXES.md"), "utf8") : "";
    const open = fixes.filter((f) => !answered.includes(`${f.check}${f.scene ? ` ${f.scene}` : ""}`));
    add("findings_answered", open.length === 0, open.length ? `${open.length} FIX finding(s) not answered in FIXES.md: ${open.slice(0, 6).map((f) => `${f.check}${f.scene ? ` ${f.scene}` : ""}`).join(", ")} — fix each, then write it as a heading in FIXES.md with what you changed` : `${fixes.length} FIX finding(s), all answered`);
  }
  // the blind check on the finished picture: judges who see it among five of the channel's films cannot pick it out
  // (the measures are floors; this is the "would the reference make this?" check — hand Uber passed every measure and
  // was picked out by three of three judges)
  {
    const { blindRounds, fileStamp, PACKET } = await import("./blind.js");
    const pic = path.join(o.job, "picture.mp4");
    const film = blindRounds(o.job).find((r) => r.mode === "film" && path.basename(r.film ?? "") === "picture.mp4" && (r.packet ?? 1) >= PACKET);  // judges who saw how its shots join
    const current = Boolean(film && film.film && existsSync(path.join(o.job, film.film)) && fileStamp(path.join(o.job, film.film)) === film.filmStamp && (!existsSync(pic) || path.resolve(o.job, film.film) !== pic || fileStamp(pic) === film.filmStamp));
    add("blind_film", Boolean(film && current && film.verdict.pass), !film ? "no blind check of the finished film — film-tools blind --film picture.mp4 [--no-judges]" : !current ? `the blind verdict (${path.basename(film.dir)}) is of an older picture — judge the current one` : film.verdict.pass ? `judges could not pick it out: ${film.verdict.why}` : `picked out: ${film.verdict.why} — BLIND.md lists the tells`);
  }
  // the cut, the camera and the sound against the channel's own films (what the still referee cannot see)
  {
    const { craftsOfFilm } = await import("./compare-check.js");
    const c = craftsOfFilm(o.root, film);
    add("crafts", c.pass, c.detail);
    const { integrityOfFilm, seenInMotion, musicLevelOfFilm, audioQualityOfFilm, soundBreaksOfFilm } = await import("./compare-check.js");
    { const b = soundBreaksOfFilm(o.root, film); add("sound_breaks", b.pass, b.detail); }
    { const m = musicLevelOfFilm(o.root, film); add("music_level", m.pass, m.detail); }
    { const q = audioQualityOfFilm(o.root, film); add("audio_quality", q.pass, q.detail); }
    for (const c of seenInMotion(o.root, film)) add(c.id, c.pass, c.detail);
    const i = integrityOfFilm(o.root, film);
    add("integrity", i.pass, i.detail);
  }
  {
    const { uploadKitProblems } = await import("./upload-kit.js");
    const kit = uploadKitProblems(o.job, d);
    add("upload_kit", kit.length === 0, kit.length ? kit.join("; ") : "captions and the upload kit describe this film (caption times, length, chapter times)");
  }
  add("review", existsSync(path.join(o.job, "REVIEW.md")), existsSync(path.join(o.job, "REVIEW.md")) ? "REVIEW.md written" : "write REVIEW.md: what worked, what failed, the root cause, what you would do first next time");

  { const { storyCheck } = await import("./story-check.js"), s = storyCheck(o.root, o.job); add("story", s.pass, s.detail); }
  { const { picturesCheck } = await import("./pictures.js"); const p = picturesCheck(o.job); add("pictures", p.pass, p.detail); }
  // somebody watched and listened to it, beside our last film and the channel's, and the review is over (never a score)
  { const { reviewCheck } = await import("./review.js"), r = reviewCheck(o.job); add("craft_review", r.pass, r.detail); }
  // the thumbnail beside a 16:9 film passed its own blind test, as this exact file (a rejected render used to be kept as it)
  if (fr.aspect === "16:9") {
    const t = thumbnailCheck(o.root, o.job);
    if (t) add("thumbnail", t.pass, t.detail);
  }
  // the film is exactly what was rendered, mixed and preflighted, and every check it needs gave an answer
  {
    const { provenanceProblems, missingAnswers, recordGate } = await import("./provenance.js");
    const bad = provenanceProblems(o.job);
    add("made_from", bad.length === 0, bad.length ? bad.join("; ") : "this film is the mix of this picture, drawn from this source, which passed preflight");
    const { sceneRules, rulesDetail } = await import("./scene-rules.js"), sr = sceneRules(o.job);
    add("scene_rules", sr.pass && sr.scenes > 0, sr.scenes ? rulesDetail(sr) : "no shots could be read from the film's source: none of its shot rules were checked");
    checks.push(...missingAnswers(checks, GATE_REQUIRED));
    if (o.record !== false) recordGate(o.job, noFaults(checks));
  }
  const pass = noFaults(checks);
  if (o.record !== false) (await import("../../../../packages/motion-engine/src/hand/stamp.js")).recordStage(o.job, { stage: "gate", pass, fails: checks.filter(blocks).map((c) => c.id), wallS: Math.round((Date.now() - t0) / 1000), checks: Object.fromEntries(checks.map((c) => [c.id, c.pass])) });
  // what preflight said about the same checks (a check that passed preflight and failed here needs a recorded reason)
  if (o.record !== false) (await import("./benchmark.js")).recordPrediction(o.root, o.job);
  if (pass && o.record !== false && so) {
    const f = path.join(o.root, "data", "film-kits.json");
    const all = kits.filter((k) => k.job !== path.basename(o.job));
    // the same fields the art director reads from earlier films (typefaces, colours, concept, devices)
    const plan = jread<{ world?: string; palette?: Record<string, string>; fonts?: { display?: string; body?: string } }>(path.join(o.job, "plan.json"), {});
    const fonts = [plan.fonts?.display, plan.fonts?.body].filter((x): x is string => Boolean(x)).map((x) => x.split(",")[0]!.replace(/["']/g, "").trim());
    writeFileSync(`${f}.tmp`, JSON.stringify([...all, { job: path.basename(o.job), devices: [], fonts, palette: Object.values(plan.palette ?? {}), tokens: plan.palette ?? {}, concept: (plan.world ?? "").slice(0, 300), transition: "", signatureObject: so, agent: "film-agent", at: new Date().toISOString() }], null, 1) + "\n");
    renameSync(`${f}.tmp`, f);
    // the film joins the memory of our films: produced, cooldowns, its type and picture look
    await (await import("./register.js")).registerFilm({ root: o.root, job: o.job });
  }
  return { pass, checks };
}

/**
 * The gate's checks that need no render: fair use ON SCREEN, every picture credited, no generated pixels in the film,
 * nothing of the channel's own, the signature object, every bed and effect licensed. The gate and `film-tools preflight`
 * both run this one function, so a preflight that passes these cannot meet a gate that fails them.
 */
export async function sourceChecks(o: { root: string; job: string; channel: string }, d: number): Promise<{ checks: GateCheck[]; so: string; kits: Array<{ job: string; signatureObject?: string }> }> {
  const checks: GateCheck[] = [];
  const add = (id: string, pass: boolean, detail: string) => checks.push({ id, pass, detail });
  // fair use at the channel's practice
  // only the clips the film draws count (a builder may cut several and use one)
  const onScreen = filmMedia(o.job);
  const fu = ledgers<{ file: string; kind: string; video: string; channel: string; seconds: number }>(o.job, "fair-use").filter((x) => !onScreen.size || onScreen.has(x.file) || [...onScreen].some((m) => m.replace(/_(cut|crop\w*|depth|mask)(\.\w+)$/, "$2") === x.file));
  // the share is what is ON SCREEN (reused or slowed clips count every time), never less than the ledger's seconds
  const scr = screenSeconds(o.job, [...new Set(fu.map((x) => x.file))], d);
  const ledgerS = fu.reduce((t, x) => t + x.seconds, 0), screenS = [...scr.values()].reduce((t, x) => t + x, 0);
  const long = fu.filter((x) => x.seconds > 8.5), share = Math.max(ledgerS, screenS) / Math.max(1, d);
  const lifted = fu.filter((x) => OWN.test(x.channel) || LIFT.test(x.channel));
  // a press or film clip that never went through film-tools press has no ledger entry: it counted as 0 % (audit 2026-12-03)
  const unledgered = unledgeredClips(o.job, onScreen, fu);
  if (unledgered.length) add("fair_use_ledger", false, `${unledgered.length} press or film clip(s) on screen with no fair-use entry (length, source, channel unknown): ${unledgered.slice(0, 5).map((c) => c.file).join(", ")} — cut them with film-tools press / clip`);
  add("fair_use", !long.length && share <= 0.27 && !lifted.length, `${fu.length} clip(s), ${Math.round(share * 100)} % of runtime on screen (≤ 27 %; ledger ${Math.round(ledgerS / Math.max(1, d) * 100)} %), ${long.length} over 8.5 s${lifted.length ? `, ${lifted.length} from a channel never lifted from (${lifted.map((x) => x.channel).join(", ")})` : ""}`);

  // every picture placed has a source
  const credits = ledgers<{ file: string; kind: string; source: string; url?: string; license: string; note?: string }>(o.job, "credits");
  const known = new Set(credits.map((c) => path.basename(c.file)));
  const media: string[] = [];
  for (const sub of ["v", "img"]) { const dir = path.join(o.job, "public", sub); if (existsSync(dir)) for (const f of readdirSync(dir)) if (/\.(mp4|mov|webm|jpg|jpeg|png|webp)$/i.test(f) && !/_depth\.|_cut\.|_crop|_mask/.test(f)) media.push(`${sub}/${f}`); }
  const unknown = media.filter((m) => !known.has(path.basename(m)) && !credits.some((c) => m.includes(path.basename(c.file).replace(/\.\w+$/, ""))));
  add("sources", unknown.length === 0, unknown.length ? `${unknown.length} picture(s) in public/ without a credit: ${unknown.slice(0, 8).join(", ")} — film-tools credit <file> <kind> <source> <url> (derived files: name them *_cut, *_crop, *_depth)` : `${media.length} picture(s), all credited`);
  // LICENSES.md names every picture and clip on screen (hand Uber, 2026-11-30: credits.json had the new footage, the
  // published licence list did not — no check compared them)
  {
    const licF = path.join(o.job, "LICENSES.md"), lic = existsSync(licF) ? readFileSync(licF, "utf8") : "";
    const stem = (m: string) => path.basename(m).replace(/\.\w+$/, "").replace(/_(cut|crop\w*|depth|mask)$/, "");
    const shown = (onScreen.size ? [...onScreen] : media).filter((m) => /\.(mp4|mov|webm|jpg|jpeg|png|webp|svg)$/i.test(m) && existsSync(path.join(o.job, "public", m)));
    const unlisted = [...new Set(shown.filter((m) => !lic.includes(stem(m))))];
    add("licences_listed", Boolean(lic) && !unlisted.length, !lic ? "LICENSES.md is missing — every picture, clip and sound with its source and licence" : unlisted.length ? `${unlisted.length} picture(s) on screen not in LICENSES.md: ${unlisted.slice(0, 8).join(", ")} — list each with its source and licence (from credits.json)` : `${shown.length} picture(s) on screen, all in LICENSES.md`);
  }

  // no generated pixels in the film (its thumbnail and cover may be); never the channel's own material
  const cands: Record<string, { aiGenerated?: boolean }> = { ...jread<Record<string, { aiGenerated?: boolean }>>(path.join(o.job, "downloads", "stock-look", "candidates.json"), {}) };
  const dl = path.join(o.job, "downloads");
  if (existsSync(dl)) for (const d of readdirSync(dl)) if (/^s\d{2}$/.test(d)) Object.assign(cands, jread<Record<string, { aiGenerated?: boolean }>>(path.join(dl, d, "downloads", "stock-look", "candidates.json"), {}));
  const aiStock = credits.filter((c) => c.kind === "stock" && cands[path.basename(c.file).replace(/\.\w+$/, "")]?.aiGenerated);
  // a picture in public/ named after an AI-flagged stock key counts too
  for (const m of media) { const k = Object.keys(cands).find((key) => cands[key]?.aiGenerated && m.includes(key.replace(/\.\w+$/, ""))); if (k) aiStock.push({ file: m, kind: "stock", source: k, license: "" }); }
  // what the FILM draws (filmMedia skips src/entries, where the thumbnail and cover are composed): a thumbnail's
  // generated picture must sit in public/ for its entry to render it, and is not in the film (hand Uber, 2026-11-30)
  const aiText = aiInFilm(credits, onScreen.size ? [...onScreen] : media);
  const own = credits.filter((c) => OWN.test(`${c.source} ${c.url ?? ""} ${c.note ?? ""}`));
  // a generated picture keeps its bytes: anything our generation log made that the film draws is caught by content
  const made = new Set((() => { try { return readFileSync(path.join(o.root, "data", "thumbs", "prompts.jsonl"), "utf8").split("\n").filter(Boolean).flatMap((l) => (JSON.parse(l) as { files?: string[] }).files ?? []); } catch { return []; } })().map((f) => path.resolve(o.root, f)).filter(existsSync).map(contentId));
  for (const m of onScreen) { const f = path.join(o.job, "public", m); if (made.size && /\.(png|jpe?g|webp)$/i.test(m) && existsSync(f) && made.has(contentId(f))) aiText.push({ file: m } as (typeof aiText)[number]); }
  add("no_ai", !aiStock.length && !aiText.length, aiStock.length || aiText.length ? `generated imagery: ${[...aiStock, ...aiText].map((c) => c.file).join(", ")}` : "no generated imagery among the credited sources");
  add("not_the_channels_own", !own.length, own.length ? `MagnatesMedia material: ${own.map((c) => c.file).join(", ")}` : "nothing from MagnatesMedia");

  // originality: the signature object is this film's own
  const world = ["WORLD.md", "SCENES.md"].map((f) => path.join(o.job, f)).filter(existsSync).map((f) => readFileSync(f, "utf8")).join("\n");
  const so = /signature object\s*[:\-—]\s*(.+)/i.exec(world)?.[1]?.trim() ?? "";
  const kits = jread<Array<{ job: string; signatureObject?: string }>>(path.join(o.root, "data", "film-kits.json"), []);
  const prior = versionOf(o.job);
  const clash = kits.find((k) => k.job !== path.basename(o.job) && k.job !== prior && k.signatureObject && sameObject(so, k.signatureObject));
  const generic = GENERIC_OBJECTS.find((g) => objectWords(so).includes(g.replace(/s$/, "")));
  const drawn = so ? drawnObject(so) : null;
  add("signature_object", Boolean(so) && !clash && !generic && !drawn, !so ? 'name it in SCENES.md: "Signature object: …"' : clash ? `"${so}" is ${clash.job}'s — choose a thing THIS story owns` : generic ? `"${generic}" is a generic money symbol` : drawn ? drawn : `"${so.slice(0, 80)}" — its own`);
  // every bed and effect in the mix has a recorded licence (the library's licences.csv / catalogue)
  {
    const { soundLicences } = await import("./register.js");
    const sl = soundLicences(o.root, o.job);
    add("sound_licensed", sl.unlicensed.length === 0, sl.unlicensed.length ? `no licence recorded for ${sl.unlicensed.join(", ")} — choose from film-tools beds / film-tools sfx (licensed only)` : `${sl.rows.length} bed(s) and effect(s), all licensed`);
  }
  return { checks, so, kits };
}

/** The thumbnail beside a 16:9 film: its own blind test, for these exact bytes (none yet: nothing to judge). */
export function thumbnailCheck(root: string, job: string): { pass: boolean; detail: string } | null {
  const th = ["thumbnail_16x9.jpg", "thumbnail.jpg"].map((f) => path.join(job, f)).find(existsSync);
  if (!th) return null;
  const id = contentId(th), name = path.basename(th), rows = (() => { try { return readFileSync(path.join(root, "data", "thumbs", "verdicts.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as { gate: string; sha: string | null; passed: boolean; numbers?: { clean?: boolean; channelLikeness?: number | null; bar?: number | null; repeats?: string[] } }); } catch { return []; } })();
  // two questions, both on this exact picture and by judges who knew nothing (2026-12-03: earlier judges had read our notes):
  // does it pass for the channel's current thumbnails, small and large (blind); is it as well made as them, with no defect (quality)
  const last = (g: string) => rows.filter((x) => x.sha === id && x.gate === g && x.numbers?.clean).at(-1);
  // the channel's style, measured: the judges passed an Emma thumbnail 0 of 6 that the owner refused as off style; the measure had it at 0.14 (2026-12-03)
  const craft = rows.filter((x) => x.sha === id && x.gate === "crafts").at(-1)?.numbers, like = craft?.channelLikeness;
  const style = typeof like !== "number" ? "has no style score" : like < (craft?.bar ?? 0.6) ? `is not in the channel's style (${like.toFixed(2)}, needs ${(craft?.bar ?? 0.6).toFixed(2)})` : craft?.repeats?.length ? `repeats our earlier thumbnails (${craft.repeats.join("; ")})` : "";
  const blind = last("blind"), quality = last("quality"), bad = [style, !blind ? "has no blind test by clean judges" : blind.passed ? "" : "was picked out in its blind test", !quality ? "has no quality test" : quality.passed ? "" : "is below the channel's quality or has a defect"].filter(Boolean);
  return { pass: bad.length === 0, detail: bad.length ? `${name} ${bad.join(" and ")}` : "is in the channel's style, repeats none of ours, and passed its blind test (small and large) and its quality test" };
}
/** Press and film clips on screen that never entered the fair-use ledger. */
export function unledgeredClips(job: string, onScreen: Iterable<string>, fu: Array<{ file: string }>): Array<{ file: string }> {
  const stemOf = (f: string) => path.basename(f).replace(/\.\w+$/, "").replace(/_(cut|crop\w*|depth|mask)$/, ""), shown = [...onScreen].filter((m) => /\.(mp4|mov|webm)$/i.test(m)).map(stemOf);
  return ledgers<{ file: string; kind: string; license: string }>(job, "credits").filter((c) => /press|film|tv|broadcast|advert|documentary|trailer/i.test(c.kind) && !/cut-out|photo|screenshot/i.test(c.kind) && !/public domain|cc0|creative commons/i.test(c.license ?? "") && shown.includes(stemOf(c.file)) && !fu.some((x) => stemOf(x.file) === stemOf(c.file)));
}

/** Words in another script are allowed only when WORLD.md's "Foreign script:" line quotes them: naming nothing excuses nothing. */
export const foreignExcused = (text: string, why?: string): boolean => Boolean(why) && text.split(/\s+/).some((w) => w.length >= 3 && why!.includes(w));

/** A 9:16 film's frame one must be its cover (cover_9x16.jpg, made frame one by mix.ts); a 16:9 film needs nothing. */
export function coverCheck(job: string): Array<{ id: string; pass: boolean; detail: string }> {
  const fr = frameOf(job), film = filmPath(job);
  if (fr.aspect !== "9:16") return [];
  const cover = coverPath(job);
  if (!cover) return [{ id: "cover_first_frame", pass: false, detail: "no cover_9x16.jpg — the packaging makes the 9:16 cover; film-tools mix makes it frame one" }];
  if (!existsSync(film)) return [{ id: "cover_first_frame", pass: false, detail: `no ${fr.film} yet — film-tools mix` }];
  const err = spawnSync("ffmpeg", ["-hide_banner", "-i", film, "-i", cover, "-lavfi", "[0:v]trim=end_frame=1[a];[1:v][a]scale2ref[b][a2];[a2][b]ssim", "-f", "null", "-"], { encoding: "utf8" }).stderr;
  const ssim = Number(/All:([\d.]+)/.exec(err)?.[1] ?? 0);
  const out = [{ id: "cover_first_frame", pass: ssim >= 0.9, detail: ssim >= 0.9 ? `frame one is the cover (SSIM ${ssim.toFixed(3)})` : `frame one is not the cover (SSIM ${ssim.toFixed(3)}) — run film-tools mix` }];
  if (statSync(cover).mtimeMs > statSync(film).mtimeMs + 1000) out.push({ id: "current_mix", pass: false, detail: `cover_9x16 is newer than ${fr.film} — run film-tools mix` });
  return out;
}
