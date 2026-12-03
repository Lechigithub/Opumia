// The blind check and the plan's beat fields on made-up films (no model, no API: the judges are mocked). Hand Emma
// (2026-11-29) passed every gate check and was picked out of five channel films at 88–97 % by three judges, twice —
// found only after two 35-minute renders. These cases hold the checks that now run before the money is spent.
//   npx tsx apps/cli/src/dev/blind-test.ts
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, statSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { validatePlan, beatErrors, refErrors, transitionKind, type FilmPlan, type ScenePlan, type RefShot } from "../film-agent/plan.js";
import { blindVerdict, buildSet, excerpt, mockErrors, mockStillTimes, runBlind, runScriptBlind, type Judge, type Judgement, type RefFilm } from "../film-agent/blind.js";
import { voiceStats, voiceOff, type VoiceBand } from "@opumia/agents";

/** A beat built the way the plan now requires (each value a slot, not a look). */
export const beat = (id: string, from: number, to: number, o: Partial<ScenePlan> = {}): ScenePlan => ({
  id, from, to, words: "w", idea: "i", seen: "s", pictures: [{ need: "n", how: "film scene: a banker counting cash / stock: man counting money desk lamp" }],
  ref: "20230116 412", source: { kind: "film", what: "a 1980s film scene of a trader" },
  gag: { idea: "a fist of cash grabbing the logo", cutouts: ["a fist of banknotes cut from a photo", "the company logo from its SVG"] },
  layers: [{ what: "the film clip", move: "drifts left" }, { what: "the cut-out fist", move: "drops in on the word" }],
  transition: { kind: "ink splatter" }, ...o,
});

export async function blindTest(): Promise<string[]> {
  const fails: string[] = [];
  const ok = (name: string, c: boolean, d = "") => { if (!c) fails.push(`${name}${d ? `: ${d}` : ""}`); };

  // ---- the plan's beat fields
  const good: FilmPlan = { world: "w", signatureObject: "the Juicero press in Bloomberg's teardown footage", title: "Juicero",
    palette: { primary: "#fff", from: "the Juicero press's white plastic and its green juice packs" }, fonts: { display: "X", from: "the type on Juicero's packs" },
    scenes: [beat("s01", 0, 4), beat("s02", 4, 8, { transition: { kind: "hard cut" } }), beat("s03", 8, 12, { gag: { none: "plays clean, as the channel's ref shot" }, transition: { kind: "whip pan" } }),
      beat("s04", 12, 16, { transition: { kind: "film burn" } }), beat("s05", 16, 20, { source: { kind: "photo", what: "the founder's 2014 portrait" }, transition: { kind: "cut on the word" } })] };
  ok("beats: a plan built the channel's way passes", beatErrors(good).length === 0, beatErrors(good).join(" | "));
  const bare: FilmPlan = { world: "w", signatureObject: "the real ledger", scenes: [{ id: "s01", from: 0, to: 5, words: "w", idea: "i", seen: "s" }] };
  const be = beatErrors(bare);
  ok("beats: a plan without them names every field", ["palette.from", "fonts.from", "\"source\"", "\"ref\"", "\"gag\"", "\"layers\"", "\"transition\""].every((k) => be.some((e) => e.includes(k))), be.join(" | "));
  ok("beats: validatePlan carries them", validatePlan(bare, 5, 5).some((e) => e.includes("\"gag\"")));
  const house = { ...good, palette: { ...good.palette, from: "dark moody cinematic" } };
  ok("beats: a house look for the palette is refused", beatErrors(house).some((e) => e.includes("palette.from") && e.includes("mood")));
  const stranger = { ...good, fonts: { from: "a bold condensed sans" } };
  ok("beats: type from nothing of the story is refused", beatErrors(stranger).some((e) => e.includes("fonts.from")));
  const pushes = { ...good, scenes: good.scenes.map((s) => (s.id === "s05" ? { ...s, layers: [{ what: "the portrait", move: "slow push in" }, { what: "words", move: "zoom in" }] } : s)) };
  ok("beats: every layer pushing in on a still is refused", beatErrors(pushes).some((e) => e.includes("s05") && e.includes("pushes in")));
  const oneLayer = { ...good, scenes: good.scenes.map((s) => (s.id === "s05" ? { ...s, layers: [{ what: "the portrait", move: "pulls out" }] } : s)) };
  ok("beats: one layer on a still is refused", beatErrors(oneLayer).some((e) => e.includes("s05") && e.includes("one layer")));
  const drawn = { ...good, scenes: good.scenes.map((s) => (s.id === "s01" ? { ...s, gag: { idea: "x", cutouts: ["a money bag icon"] } } : s)) };
  ok("beats: a gag of icons is refused", beatErrors(drawn).some((e) => e.includes("icon")));
  const cuts = { ...good, scenes: good.scenes.map((s) => ({ ...s, transition: { kind: "cut" } })) };
  ok("beats: one hand-over on every beat is refused", beatErrors(cuts).some((e) => e.startsWith("transitions:")));
  ok("beats: hand-overs fold into families", transitionKind("hard cut") === "cut" && transitionKind("Ink splatter wipe") === "ink" && transitionKind("whip pan") === "whip");
  const noGags = { ...good, scenes: good.scenes.map((s) => ({ ...s, gag: { none: "clean" } })) };
  ok("beats: a film with no gags is refused", beatErrors(noGags).some((e) => e.startsWith("gags:")));
  const stockOnly = { ...good, scenes: good.scenes.map((s) => (s.id === "s02" ? { ...s, source: { kind: "stock" as const, what: "a man at a desk" }, pictures: [{ need: "n", how: "stock: man counting money desk lamp" }] } : s)) };
  ok("beats: stock with no film or press search first is refused", beatErrors(stockOnly).some((e) => e.includes("s02") && e.includes("film, TV")));
  // stock only where the channel itself used stock (its labelled shots)
  const shots = new Map<string, RefShot[]>([["20230116", [{ film: "20230116", t0: 410, t1: 415, picture: "real_footage" }, { film: "20230116", t0: 600, t1: 604, picture: "stock_actor" }]]]);
  const stockAt = (ref: string) => ({ ...good, scenes: good.scenes.map((s) => (s.id === "s02" ? { ...s, ref, source: { kind: "stock" as const, what: "a man at a desk" } } : s)) });
  ok("refs: stock where the channel used real footage is refused", refErrors(stockAt("20230116 412"), shots).some((e) => e.includes("s02") && e.includes("real_footage")));
  ok("refs: stock where the channel used stock passes", refErrors(stockAt("20230116 602"), shots).length === 0, refErrors(stockAt("20230116 602"), shots).join(" | "));
  ok("refs: a film the agents may not see, or no shot there, is refused", refErrors({ ...good, scenes: [beat("s01", 0, 4, { ref: "20990101 5" }), beat("s02", 4, 8, { ref: "20230116 900" })] }, shots).length === 2);

  // ---- the verdict: the bar
  const J = (pick: string, p: Record<string, number>, tells: Record<string, string[]> = {}): Judgement => ({ pick, p, tells });
  const emma = [J("C", { A: 2, B: 2, C: 92, D: 2, E: 1, F: 1 }, { C: ["generic stock and website screenshots"] }), J("C", { C: 88, A: 12 }, { C: ["a reusable template"] }), J("C", { C: 97, B: 3 })];
  const ve = blindVerdict(emma, "C");
  ok("verdict: the Emma test (3 of 3 at 88–97 %) fails", !ve.pass && ve.picked === 3 && ve.medianP >= 88 && ve.tells.length === 2, JSON.stringify(ve));
  ok("verdict: two of three picking ours fails", !blindVerdict([J("C", { C: 40, A: 60 }), J("C", { C: 45, A: 55 }), J("A", { C: 10, A: 90 })], "C").pass);
  ok("verdict: one of three, median below 50 %, passes", blindVerdict([J("C", { C: 60, A: 40 }), J("A", { C: 20, A: 80 }), J("B", { C: 10, B: 90 })], "C").pass);
  ok("verdict: one pick but a median on ours of 50 % or more fails", !blindVerdict([J("C", { C: 70, A: 30 }), J("A", { C: 50, A: 50 }), J("B", { C: 55, B: 45 })], "C").pass);
  ok("verdict: no judge answering fails closed", !blindVerdict([], "C").pass);
  ok("verdict: probabilities are normalised", blindVerdict([J("A", { A: 3, C: 1 })], "C").pOurs[0] === 25);

  // ---- the set and the gating, with mocked judges and made-up films
  const root = mkdtempSync(path.join(tmpdir(), "blind-"));
  const vid = (f: string, src: string) => { execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `${src}=s=640x360:d=40:r=24`, "-pix_fmt", "yuv420p", f]); return f; };
  const talk = "and so whilst everyone was watching the share price he was basically quietly moving a lot of money to a company in his own name which is literally the oldest trick there is";
  const refs: RefFilm[] = ["20200101 - One", "20200202 - Two", "20200303 - Three", "20200404 - Four", "20200505 - Five"].map((folder, i) => {
    const d = path.join(root, "ref", folder); mkdirSync(d, { recursive: true });
    return { folder, mp4: vid(path.join(d, "x.mp4"), i % 2 ? "testsrc" : "smptebars"), script: Array.from({ length: 12 }, () => talk).join(" ") };
  });
  const job = path.join(root, "job"); mkdirSync(path.join(job, "src"), { recursive: true });
  writeFileSync(path.join(job, "src", "length.json"), JSON.stringify({ seconds: 40 }));
  writeFileSync(path.join(job, "script.draft.json"), JSON.stringify({ segments: [{ text: "In 2016, the company reported revenue of $1.2 billion. Analysts said the figures were strong. The board approved the plan." }] }));
  const film = vid(path.join(job, "picture.mp4"), "rgbtestsrc");
  // a judge that sees through us (it is told the key) and one that cannot tell
  const sharp: Judge = async (set) => ({ pick: set.ours, p: Object.fromEntries(set.letters.map((L) => [L, L === set.ours ? 90 : 2])), tells: { [set.ours]: ["caption lockups instead of gags"] } });
  const lost: Judge = async (set, k) => { const other = set.letters.filter((L) => L !== set.ours)[k % 5]!; return { pick: other, p: Object.fromEntries(set.letters.map((L) => [L, L === other ? 30 : 14])), tells: {} }; };
  const caught = await runBlind({ root, job, film, refs, judge: sharp });
  const set = path.join(caught.dir, "set");
  const files = readdirSync(set);
  ok("set: stills, moves, joins and script for each of six films", ["stills", "moves", "joins", "script"].every((k) => files.filter((f) => f.startsWith(`${k}_`)).length === 6), files.join(","));
  ok("set: every file has the same timestamp", new Set(files.map((f) => statSync(path.join(set, f)).mtimeMs)).size === 1);
  ok("set: the key is kept out of the set", !files.some((f) => /key|ours/i.test(f)) && JSON.parse(readFileSync(path.join(caught.dir, "key.json"), "utf8")).ours.length === 1);
  ok("set: the excerpts are ASR-style and the same length", files.filter((f) => f.startsWith("script_")).every((f) => { const t = readFileSync(path.join(set, f), "utf8").trim(); return t === t.toLowerCase() && !/[.,]/.test(t); }));
  ok("gating: a film the judges pick out does not pass, and BLIND.md carries their tells", !caught.pass && readFileSync(path.join(job, "BLIND.md"), "utf8").includes("caption lockups"), caught.report);
  const fooled = await runBlind({ root, job, film, refs, judge: lost });
  ok("gating: a film the judges cannot pick out passes", fooled.pass, fooled.report);
  const failing: Judge = async () => { throw new Error("no key"); };
  ok("gating: judges that cannot answer fail closed", !(await runBlind({ root, job, film, refs, judge: failing })).pass);
  ok("gating: no mocks, no blind check — the plan does not go to the builders", !(await runBlind({ root, job, refs, judge: lost })).pass);
  const planned: FilmPlan = { ...good, scenes: [beat("s01", 0, 10), beat("s02", 10, 20), beat("s03", 20, 30), beat("s04", 30, 40)] };
  writeFileSync(path.join(job, "plan.json"), JSON.stringify(planned));
  const me = mockErrors(job, planned, 40);
  ok("mocks: the planner is told what to mock (count and the strip window)", me.some((e) => e.includes("mock 4 beats")) && me.some((e) => e.includes("8 s strip")), me.join(" | "));
  mkdirSync(path.join(job, "src", "mocks"), { recursive: true });
  for (const id of ["s01", "s02", "s03", "s04"]) writeFileSync(path.join(job, "src", "mocks", `${id}.tsx`), "export default () => null;\n");
  ok("mocks: listed in plan.json", mockErrors(job, planned, 40).some((e) => e.includes("\"mocks\"")) && mockErrors(job, { ...planned, mocks: ["s01", "s02", "s03", "s04"] }, 40).length === 0);
  const ts = mockStillTimes(planned, new Set(["s02", "s03"]));
  ok("mocks: still times spread over the mocked beats only", ts.length === 12 && ts.every((t) => t >= 10 && t <= 30), ts.join(","));

  // ---- the script before the narration
  const news = "In 2016, the company reported revenue of $1.2 billion. Analysts said the figures were strong. The board approved the plan.";
  ok("script: the excerpt is lowercase, unpunctuated", excerpt(news, 220) === "in 2016 the company reported revenue of $1 2 billion analysts said the figures were strong the board approved the plan");
  const sc = await runScriptBlind({ root, job, text: news, refs, judge: sharp });
  ok("script: a written script the judges pick out goes back to the writer", !sc.pass && Boolean(sc.verdict?.tells.length));
  ok("script: one they cannot pick out goes to the narrator", (await runScriptBlind({ root, job, text: talk, refs, judge: lost })).pass);
  const built = buildSet({ dir: path.join(root, "s2"), aspect: "16:9", ours: { script: news }, refs, seed: "x" });
  ok("script: a script set has only excerpts", readdirSync(built.dir).every((f) => f.startsWith("script_")) && built.kind === "script");

  // ---- the writer's loose voice
  ok("voice: the loose British words are measured", voiceStats(talk).loose > 5 && voiceStats(news).loose === 0);
  const band = { sentence: { lo: 0, mid: 0, hi: 99 }, long: { lo: 0, mid: 0, hi: 1 }, figures: { lo: 0, mid: 0, hi: 1 }, questions: { lo: 0, mid: 0, hi: 1 }, present: { lo: 0, mid: 0, hi: 1 }, connectors: { lo: 0, mid: 0, hi: 99 }, stepping: { lo: 0, mid: 0, hi: 99 }, loose: { lo: 0.333, mid: 0.667, hi: 1.333 } } as VoiceBand;
  ok("voice: a script with none is flagged", voiceOff(voiceStats(news), band).includes("loose") && !voiceOff(voiceStats(talk.split(" ").slice(0, 30).join(" ") + " " + news), band).includes("loose"));
  const { loose: _drop, ...oldBand } = band;
  ok("voice: a band saved before the measure still reads", !voiceOff(voiceStats(news), oldBand as VoiceBand).includes("loose"));
  return fails;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const f = await blindTest();
  for (const x of f) console.log(`FAIL ${x}`);
  console.log(f.length ? `${f.length} failing` : "blind test: all pass");
  process.exit(f.length ? 1 : 0);
}
