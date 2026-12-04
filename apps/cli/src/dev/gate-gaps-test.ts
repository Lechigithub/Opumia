// The 15 ways around a check that the 2026-12-03 audit found, one case each: the way through must be shut, the right film
// must still pass. Most shared three causes: a missing answer counted as a pass, a result not tied to the film it judged,
// a check that ran for one kind of film only.  npx tsx apps/cli/src/dev/gate-gaps-test.ts
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileId, pictureStamp } from "../../../../packages/motion-engine/src/hand/stamp.js";
import { blindVerdict } from "../film-agent/blind.js";
import { verdictOf } from "../film-agent/compare-check.js";
import { CLEAN_ASK, judgeProblem } from "../film-agent/clean-judge.js";
import { aiInFilm, foreignExcused, GATE_REQUIRED, thumbnailCheck, unledgeredClips } from "../film-agent/gate.js";
import { parsePictures, picturesCheck, scorePictures } from "../film-agent/pictures.js";
import { contentId, gatedProblem, missingAnswers, provenanceProblems, recordGate, stampFilm } from "../film-agent/provenance.js";
import { stockAtFor } from "../film-agent/source-mix.js";

export function gateGaps(): string[] {
  const bad: string[] = [], want = (ok: boolean, why: string) => { if (!ok) bad.push(why); };
  const root = mkdtempSync(path.join(tmpdir(), "gaps-")), job = path.join(root, "out", "film");
  const w = (f: string, x: unknown) => { const p = path.join(job, f); mkdirSync(path.dirname(p), { recursive: true }); writeFileSync(p, typeof x === "string" ? x : JSON.stringify(x)); };
  const src = (f: string) => readFileSync(path.join("apps/cli/src/film-agent", f), "utf8");
  try {
    // 1 stock footage credited in a scene's own ledger, or only by its name, is still stock
    w("src/Film.tsx", '<S a={0} b={5}>{V("s01_night")}</S>\n<S a={5} b={9}>{V("clip_pexels_77")}</S>\n<S a={9} b={12}>{V("news")}</S>\n');
    for (const f of ["s01_night", "clip_pexels_77", "news"]) w(`public/v/${f}.mp4`, f);
    w("credits/s01.json", [{ file: "v/s01_night.mp4", kind: "stock" }]); w("credits.json", [{ file: "v/news.mp4", kind: "press clip", license: "fair use" }]);
    const isStock = stockAtFor(job, 12, (f) => Number(f));
    want(isStock("2") && isStock("7") && !isStock("10"), `stock recognised: ${isStock("2")}, ${isStock("7")}; press called stock: ${isStock("10")}`);
    // 14 a press clip with no ledger entry
    const on = ["v/s01_night.mp4", "v/news.mp4"];
    want(unledgeredClips(job, on, []).length === 1 && unledgeredClips(job, on, [{ file: "v/news.mp4" }]).length === 0, "a press clip without a fair-use entry was not caught");
    // 6, 8, 10 the film is the mix of this picture, drawn from this source, preflighted; anything changed breaks it
    w("job.json", { aspect: "16:9" }); w("mix.json", { beds: [] }); w("narration.mp3", "voice"); w("timed-script.json", {});
    const pic = path.join(job, "picture.mp4"), film = path.join(job, "film_16x9.mp4");
    w("picture.mp4", "picture"); w("film_16x9.mp4", "film");
    want(provenanceProblems(job).length >= 3, "a film with no record of how it was made passed");
    const chain = () => { w("picture.stamp.json", { source: pictureStamp(job), picture: fileId(pic) }); w("PREFLIGHT.json", { pass: true, picture: pictureStamp(job) }); stampFilm(job, film, pic); };
    chain();
    want(provenanceProblems(job).length === 0, `an unbroken chain was refused: ${provenanceProblems(job).join("; ")}`);
    want(Boolean(gatedProblem(job)), "a film that never passed the gate could have a master"); recordGate(job, true);
    want(gatedProblem(job) === null, `a gated film was refused a master: ${gatedProblem(job)}`);
    w("credits.json", [{ file: "v/news.mp4", kind: "press clip", license: "fair use", note: "x" }]);
    want(provenanceProblems(job).length === 0, "writing a credit asked for a new render");
    w("mix.json", { beds: [], cues: [{ t: 1, file: "x" }] }); want(provenanceProblems(job).some((p) => p.includes("mix.json")), "effects changed after the mix were not seen"); chain();
    w("src/Film.tsx", '<S a={0} b={5}>{V("s01_night")}</S>\n');
    want(provenanceProblems(job).some((p) => p.includes("source changed")) && Boolean(gatedProblem(job)), "a clip taken out of the code passed with the old picture");
    want(/sceneRules\(o\.job\)/.test(src("gate.ts")) && /sr\.scenes > 0/.test(src("gate.ts")), "the gate does not run the source rules, or passes a film whose shots cannot be read");
    // 2 pictures against their lines, on this exact picture, by a judge who looked at every sheet
    want(!picturesCheck(job).pass, "unchecked pictures passed");
    const a = parsePictures('text {"sheets": {"1": "taxis at night", "2": "x"}, "problems": []}')!;
    want(!scorePictures(job, a, 2, "t").ok && scorePictures(job, a, 1, "t").ok && picturesCheck(job).pass, "a judge who skipped a sheet counted, or a clean answer did not");
    scorePictures(job, { ...a, problems: [{ t: 9, kind: "figure", why: "2,011 is a year" }] }, 1, "t"); want(!picturesCheck(job).pass, "a wrong figure passed");
    scorePictures(job, a, 1, "t"); w("picture.mp4", "another picture"); want(!picturesCheck(job).pass, "a verdict on an older picture passed");
    // 3 a listen-back of another recording, and any check with no answer
    want(/rep\.audio !== contentId\(narrationFile\(o\.job\)\)/.test(src("gate.ts")), "the misread-words report is not tied to its recording");
    want(missingAnswers([{ id: "a", pass: true, detail: "" }], ["a", "b"]).map((c) => c.id).join() === "b" && (GATE_REQUIRED as readonly string[]).includes("voice_words") && /missingAnswers\(checks, GATE_REQUIRED\)/.test(src("gate.ts")) && /missingAnswers\(checks, PREFLIGHT_REQUIRED\)/.test(src("preflight.ts")), "a check that gave no answer passes");
    want(!/add\("[a-z_]+", true, "[^"]*not (checked|built)/.test(src("gate.ts")), "a gate check passes when it could not run");
    // 4 a thumbnail without its own passing blind test
    want(thumbnailCheck(root, job) === null, "no thumbnail yet is not a fault"); w("thumbnail_16x9.jpg", "thumb");
    const v = (passed: boolean, clean = true, gates = ["blind", "quality"], like = 0.8, repeats: string[] = []) => { mkdirSync(path.join(root, "data", "thumbs"), { recursive: true }); writeFileSync(path.join(root, "data/thumbs/verdicts.jsonl"), gates.map((gate) => JSON.stringify({ gate, sha: contentId(path.join(job, "thumbnail_16x9.jpg")), passed, numbers: { clean } }) + "\n").join("") + JSON.stringify({ gate: "crafts", sha: contentId(path.join(job, "thumbnail_16x9.jpg")), passed: true, numbers: { channelLikeness: like, bar: 0.6, repeats } }) + "\n"); };
    want(thumbnailCheck(root, job)?.pass === false, "an untested thumbnail passed"); v(false); want(thumbnailCheck(root, job)?.pass === false, "a thumbnail picked out blind passed"); v(true); want(thumbnailCheck(root, job)?.pass === true, "a thumbnail that passed was refused");
    v(true, false); want(thumbnailCheck(root, job)?.pass === false, "a verdict from judges who knew the project counted"); v(true, true, ["blind"]); want(thumbnailCheck(root, job)?.pass === false, "a thumbnail with no quality test passed");
    v(true, true, ["blind", "quality"], 0.14); want(thumbnailCheck(root, job)?.pass === false, "an off-style thumbnail the judges liked passed (Emma, 2026-12-03)"); v(true, true, ["blind", "quality"], 0.8, ["money"]); want(thumbnailCheck(root, job)?.pass === false, "a thumbnail repeating an earlier one of ours passed");
    // judges who were given project notes, or never said, are refused (2026-12-03: every earlier judge had read ours)
    want(judgeProblem('{"context": "none", "pick": "A"}') === null && judgeProblem('{"context": "none (no CLAUDE.md, no memory)"}') === null && judgeProblem(`${CLEAN_ASK} {"context":"none"}`) === null, "a clean judge was refused");
    want(Boolean(judgeProblem('{"pick": "A"}')) && Boolean(judgeProblem('{"context": "CLAUDE.md of a film project"}')) && Boolean(judgeProblem('The project notes say hand Uber. {"context": "none"}')), "a judge who knew the project was counted");
    want(/CLEAN_ASK/.test(src("blind.ts")) && /judgeProblem/.test(src("tools.ts")) && /"label", out/.test(src("blind.ts")), "the film's judges are not asked, checked or shown lettered sheets");
    want(/thumbnail\.rejected\.jpg/.test(readFileSync("apps/cli/src/publish.ts", "utf8")), "a rejected render is still saved as the thumbnail");
    // 7 blind: three answers, the newest verdict, on the film itself
    const J = { pick: "A", p: { A: 90, C: 10 }, tells: {} };
    want(!blindVerdict([J, J], "C").pass && blindVerdict([J, J, J], "C").pass, "two judges were enough");
    want(/rs\[0\]\?\.verdict\.pass/.test(src("preflight.ts")) && /=== "picture\.mp4" && \(r\.packet \?\? 1\) >= PACKET/.test(src("gate.ts")), "an old blind pass, or one on a draft, still counts");
    // 9 a measuring tool that crashed
    want(!verdictOf([{ craft: "x", measure: "sound hits referee: could not be measured", ours: 0, channel: { p10: 1, p50: null, p90: null }, outside: true, extreme: true }], 14).pass, "a crashed measure was left out of the verdict");
    // 12 foreign words: only what is named is excused
    want(!foreignExcused("Привіт світ", "none") && !foreignExcused("Привіт світ", undefined) && foreignExcused("Привіт світ", "the shop sign Привіт"), "a line that names nothing excused foreign words");
    // 13 generators by the names they go by today
    for (const s of ["GPT Image 2.6", "Nano Banana Pro", "Kling 3", "Veo 3"]) want(aiInFilm([{ file: "img/a.jpg", kind: "photo", source: s, license: "", url: "" } as never], ["img/a.jpg"]).length === 1, `a picture credited to ${s} was not called generated`);
    for (const s of ["BBC News", "Wikimedia Commons", "Pexels", "OpenAI press room"]) want(aiInFilm([{ file: "img/a.jpg", kind: "photo", source: s, license: "", url: "" } as never], ["img/a.jpg"]).length === 0, `${s} was called generated`);
    // 15, 5 limits that let single events through
    want((JSON.parse(readFileSync("data/referee/magnates-media-wash-pop.json", "utf8")) as { bar: number }).bar <= 0.5, "ten broken transitions in ten minutes still pass");
    want(/longest_freeze_s/.test(readFileSync("tools/referee/integrity.py", "utf8")), "one long freeze hides in a rate a minute");
  } finally { rmSync(root, { recursive: true, force: true }); }
  return bad;
}
if (process.argv[1]?.endsWith("gate-gaps-test.ts")) { const f = gateGaps(); console.log(f.length ? `FAIL\n${f.map((x) => `- ${x}`).join("\n")}` : "gate gaps: every way through is shut, right films pass"); process.exitCode = f.length ? 1 : 0; }
