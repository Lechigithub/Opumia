// The review: the platform watches and listens to its own film and says, craft by craft, whether it is good (owner, 2026-12-04: "the
// platform should have advanced eyes and ears to watch and listen to what it's creating to better judge the film", nobody in the
// approval loop). Four judges who know nothing get a film of the CHANNEL'S as the standard, and two unnamed ones: this film and OUR LAST ONE.
// Each is a timeline — a frame a second, the voice and the music as they were heard, the words (tools/referee/ears.py) — and for every
// craft they say which of the two is made more the way the standard is, and how far behind it each still is. (Asked for marks out
// of ten with the channel's film unnamed among ours, three judges of three put the real one last: 2026-12-04.)
// WHAT THESE JUDGES CAN AND CANNOT SAY (dev/review-control.ts): they prefer our Chinese cars film to our Uber film, as earlier judges did, and
// found Uber's too-loud music on their own; but with a real channel film posing as ours, eight of eight preferred our Uber film to it. So
// they decide only which of OUR films is better and which moments are weak; how far a film is from the channel decides nothing. "Good" is the owner's
// definition: story, voice, sound, pictures, grade, style and treatment right, no template, and better than our last film. Never a
// number to reach: at most two rounds of fixes, three things each, and a round that brings no gain ends it with the better version
// kept. What is left is written down for the next film (data/next-film.json).
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { CLEAN_ASK, judgeProblem } from "./clean-judge.js";
import { refFilmsForBlind, shuffle } from "./blind.js";
import { filmPath, versionOf } from "./plan.js";
import { recordStage } from "../../../../packages/motion-engine/src/hand/stamp.js";

export const CRAFTS = ["story", "voice", "sound", "pictures", "grade", "style", "treatment"] as const;
export type Craft = (typeof CRAFTS)[number];
export const REVIEW = { judges: 4, fixRounds: 2, fixes: 3, stretchS: 60, at: [0, 0.45, 0.8], gain: 0.15 } as const;
type Who = "ours" | "last" | "channel";
export interface Weak { t: number; craft: Craft; what: string }
/** One judge: which film is nearer the standard (1 ours, −1 our last, 0 the same), how far ours is behind it (0 level … 3 far). */
export interface Review1 { nearer: Record<Craft, number>; behind: Record<Craft, number>; weak: Weak[]; sameAsLast: boolean }
export interface Verdict { crafts: Record<Craft, "better" | "equal" | "worse">; vsChannel: Record<Craft, number>; margin: number; beats: boolean; template: boolean; fixes: Weak[]; judges: number }
export interface Round extends Verdict { n: number; at: string; film: string; kind: "film" | "sample" }
export interface Decision { next: "fix" | "done"; keep: number; why: string; fixes: Weak[] }

// ---- the verdict (pure, tested offline)
const med = (x: number[]) => { const s = [...x].sort((a, b) => a - b); return s.length ? (s[(s.length - 1) >> 1]! + s[s.length >> 1]!) / 2 : 0; };
export function verdictOf(js: Review1[]): Verdict {
  const votes = (c: Craft) => js.map((j) => j.nearer[c]);
  const crafts = Object.fromEntries(CRAFTS.map((c) => { const d = votes(c), sum = d.reduce((x, y) => x + y, 0); return [c, sum > js.length / 2 ? "better" : sum < -js.length / 2 ? "worse" : "equal"]; })) as Verdict["crafts"];
  const all = CRAFTS.flatMap(votes), margin = all.length ? Math.round((all.reduce((x, y) => x + y, 0) / all.length) * 100) / 100 : 0;
  const n = (k: string) => Object.values(crafts).filter((x) => x === k).length;
  // what several judges saw at the same moment comes first, then each judge's worst
  const seen = js.flatMap((j, k) => j.weak.map((w, i) => ({ ...w, i, k })));
  const agree = (w: Weak & { k: number }) => new Set(seen.filter((x) => x.craft === w.craft && Math.abs(x.t - w.t) <= 15).map((x) => x.k)).size;
  const fixes: Weak[] = [];
  for (const w of [...seen].sort((a, b) => agree(b) - agree(a) || a.i - b.i)) if (!fixes.some((f) => f.craft === w.craft && Math.abs(f.t - w.t) <= 15)) fixes.push({ t: w.t, craft: w.craft, what: w.what });
  return { crafts, vsChannel: Object.fromEntries(CRAFTS.map((c) => [c, 0 - med(js.map((j) => j.behind[c]))])) as Verdict["vsChannel"], margin, beats: margin > 0 && n("better") > n("worse"), template: js.filter((j) => j.sameAsLast).length * 2 > js.length, fixes, judges: js.length };
}
/** What happens next. It always ends: after two rounds of fixes, or as soon as a round brings no gain. */
export function decide(rounds: Round[]): Decision {
  const r = rounds.filter((x) => x.kind === "film"), now = r.at(-1);
  if (!now) return { next: "fix", keep: 0, why: "not reviewed yet", fixes: [] };
  const best = r.reduce((a, b) => (b.margin > a.margin ? b : a)), before = r.slice(0, -1).reduce<Round | null>((a, b) => (a && a.margin >= b.margin ? a : b), null);
  const worse = CRAFTS.filter((c) => now.crafts[c] === "worse");
  const end = (keep: number, why: string): Decision => ({ next: "done", keep, why, fixes: [] });
  if (now.beats && !worse.length && !now.template) return end(now.n, "better than our last film and no craft worse");
  if (r.length > REVIEW.fixRounds) return end(best.n, `${REVIEW.fixRounds} rounds of fixes used: round ${best.n} is the film; the rest goes to the next one`);
  if (before && now.margin < before.margin + REVIEW.gain) return end(best.n, `the last fixes brought no real gain: round ${best.n} is the film`);
  return { next: "fix", keep: now.n, why: [now.beats ? "" : "not yet better than our last film", worse.length ? `worse than it on ${worse.join(", ")}` : "", now.template ? "made like a copy of it" : ""].filter(Boolean).join("; "), fixes: now.fixes.slice(0, REVIEW.fixes) };
}
/** One judge's answer, its letters turned back into films. Null when it did not judge every film on every craft. */
export function parseReview(text: string, key: Record<string, Who>): Review1 | null {
  for (let i = text.indexOf("{"); i >= 0; i = text.indexOf("{", i + 1)) {
    let j: { nearer?: Partial<Record<Craft, string>>; behind?: Record<string, Partial<Record<Craft, number>>>; weak?: Record<string, Weak[]>; same_template?: boolean };
    try { j = JSON.parse(text.slice(i, text.lastIndexOf("}") + 1)); } catch { continue; }
    if (!j.nearer) continue;
    const L = Object.keys(key).find((k) => key[k] === "ours")!, O = Object.keys(key).find((k) => key[k] === "last")!, of = { [L]: 1, [O]: -1, same: 0 } as Record<string, number>;
    if (CRAFTS.some((c) => of[j.nearer![c] ?? ""] === undefined || typeof j.behind?.[L]?.[c] !== "number")) return null;
    return { nearer: Object.fromEntries(CRAFTS.map((c) => [c, of[j.nearer![c]!]!])) as Review1["nearer"], behind: j.behind![L] as Review1["behind"], weak: (j.weak?.[L] ?? []).filter((w) => CRAFTS.includes(w.craft) && w.what).map((w) => ({ ...w, t: clock(w.t) })), sameAsLast: j.same_template === true };
  }
  return null;
}
const clock = (t: unknown): number => { const m = /^(\d+):(\d+)/.exec(String(t)); return m ? Number(m[1]) * 60 + Number(m[2]) : Number(t) || 0; };

// ---- the films on the timeline
const read = <T>(f: string, d: T): T => { try { return JSON.parse(readFileSync(f, "utf8")) as T; } catch { return d; } };
const length = (f: string) => Number(spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], { encoding: "utf8" }).stdout) || 0;
export interface Source { file: string; words: Array<{ word: string; start: number; end: number }>; length: number; offset?: number }
const oursWords = (job: string) => read<{ segments?: Array<{ words: Array<{ word: string; startS: number; endS: number }> }> }>(path.join(job, "timed-script.json"), {}).segments?.flatMap((s) => s.words.map((w) => ({ word: w.word, start: w.startS, end: w.endS }))) ?? [];
/** Our last finished film of the same shape (the newest in the benchmark ledger that is not this film or the one it replaces). */
export function lastFilm(root: string, job: string): string | null {
  const own = new Set([path.basename(job), versionOf(job)]), shape = path.basename(filmPath(job));
  const led = read<Array<{ job: string }>>(path.join(root, "data", "benchmarks.json"), []).map((x) => x.job).reverse();
  return [...new Set(led)].filter((j) => !own.has(j)).map((j) => path.join(root, "out", j)).find((d) => existsSync(path.join(d, shape)) && existsSync(path.join(d, "timed-script.json"))) ?? null;
}
/** One of the channel's films the agents may see: the story's twin when job.json names it ("twin": "20230604"). */
export function channelFilm(root: string, job: string): Source | null {
  const all = refFilmsForBlind(root), twin = read<{ twin?: string }>(path.join(job, "job.json"), {}).twin;
  const f = (twin && all.find((x) => x.folder.startsWith(twin))) || shuffle(all.slice(-8), path.basename(job))[0];
  return f ? { file: f.mp4, length: length(f.mp4), words: read<{ words?: Source["words"] }>(path.join(path.dirname(f.mp4), "pretrain.json"), {}).words ?? [] } : null;
}
const SPONSOR = /\b(sponsor\w*|shopify|squarespace|skillshare|nordvpn|surfshark|brilliant\.?org|audible|incogni|odoo|free trial|discount|promo|link (is )?(in|below)|description below|sign up|subscribe|dot com slash)\b/i;
/** The minute of story nearest to a moment: never a sponsor read, a logo card or a stretch where nobody speaks (four judges of four put
 *  a real channel film behind ours for its Shopify advert: 2026-12-04). */
export function storyMinute(words: Source["words"], want: number, len: number, film: number): number {
  const ok = (a: number) => { const w = words.filter((x) => x.start >= a && x.start < a + len); return w.length > len && !SPONSOR.test(w.map((x) => x.word.trim()).join(" ")) && w.every((x, i) => x.start - (i ? w[i - 1]!.end : a) < 6) && a + len - w.at(-1)!.end < 6; };
  for (let d = 0; d < film; d += 5) for (const a of [want + d, want - d]) if (a >= 0 && a + len <= film - 1 && ok(a)) return a;
  return Math.max(0, Math.min(want, film - len - 1));
}
/** One stretch as a picture and its text (cached: a channel film and our last film never change). */
function stretch(root: string, s: Source, t0: number, t1: number): string {
  const st = statSync(s.file), off = s.offset ?? 0, tool = path.join(root, "tools/referee/ears.py"), dir = path.join(root, "data", ".cache", "review");
  mkdirSync(dir, { recursive: true });
  const out = path.join(dir, `${createHash("sha1").update(`${s.file}:${st.size}:${Math.round(st.mtimeMs)}:${t0}:${t1}:${readFileSync(tool, "utf8")}`).digest("hex").slice(0, 16)}.jpg`);
  if (!existsSync(out)) {
    const w = path.join(tmpdir(), `words-${process.pid}.json`);
    writeFileSync(w, JSON.stringify(s.words.map((x) => ({ ...x, start: x.start - off, end: x.end - off }))));
    const py = process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts/venv/bin/python");
    const r = spawnSync(py, ["-I", tool, "watch", s.file, String(t0 - off), String(t1 - off), out, "--words", w, "--offset", String(off)], { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 });
    if (r.status !== 0 || !existsSync(out)) throw new Error(`the film could not be watched at ${t0}–${t1} s: ${(r.stderr ?? "").slice(-300)}`);
  }
  return out;
}
export const REVIEW_BRIEF = (n: number) => `You are a documentary editor with sharp eyes and ears. In this folder are three films as timelines, ${n} one-minute stretch${n > 1 ? "es" : ""} of each: R1.jpg … (the STANDARD: a film that millions watched, made the way these films should be made), and A1.jpg …, B1.jpg … (two films by another team working in that style). The same thing in words is in R1.txt, A1.txt, B1.txt …
A picture is a timeline: one frame a second, left to right then down. Under each row: the voice (white) and the music and effects (orange) as loud as they are heard, what is said (yellow), and what is heard (blue: the music's mood, how the voice moves, the sounds).
Open every picture and every text, R first: work out how its makers do each craft. Then, for each craft, which film does it more the way the standard does, and as well: A, B, or "same"?
- story: a question that pulls on, turns, surprising figures, sentences a person would say
- voice: the narrator's delivery and life, as heard
- sound: music that suits the moment and changes with it, the voice clear over it, effects that land on something
- pictures: what is said is shown, the way the standard shows it
- grade: colour and light
- style: words on screen, cutting, movement, layouts
- treatment: made for this story, not a design that could hold any
Then say how far behind the standard each film still is on each craft (0 level with it, 1 a little, 2 clearly, 3 far), and for each film its three weakest moments: the time, the craft, what is wrong, and how the standard would do it. Name a moment only for what you can see or read here; what the standard does itself is never a fault.
Last: are A and B copies of each other's design beyond what the standard's style explains (the same layouts with the subject changed)?`;
const ANSWER = `End with exactly one JSON object:
{"context": "none", "nearer": {${CRAFTS.map((c) => `"${c}": "A" | "B" | "same"`).join(", ")}}, "behind": {"A": {${CRAFTS.map((c) => `"${c}": n`).join(", ")}}, "B": {…the same}}, "weak": {"A": [{"t": "m:ss", "craft": "pictures", "what": "…"}], "B": […]}, "same_template": true | false}`;

export interface Packet { dir: string; key: Record<string, Who>; n: number }
/** One packet a judge. */
export function reviewPackets(o: { root: string; job: string; film: string; sample?: { from: number }; as?: Partial<Record<Who, Source>>; log?: (s: string) => void }): Packet[] {
  const last = lastFilm(o.root, o.job), ch = channelFilm(o.root, o.job);
  if (!last) throw new Error("no earlier film of ours to compare with (data/benchmarks.json)");
  if (!ch) throw new Error("no channel film to compare with (Reference/MagnatesMedia)");
  const lf = path.join(last, path.basename(filmPath(o.job))), full = read<{ durationS?: number }>(path.join(o.job, "timed-script.json"), {}).durationS ?? length(o.film);
  const S: Record<Who, Source> = { ours: { file: o.film, words: oursWords(o.job), length: o.sample ? full : length(o.film), ...(o.sample ? { offset: o.sample.from } : {}) }, last: { file: lf, words: oursWords(last), length: length(lf) }, channel: ch, ...o.as };
  const spots = o.sample ? [o.sample.from / full] : S.ours.length < 180 ? [0] : [...REVIEW.at];
  const pics = {} as Record<Who, string[]>;
  for (const w of ["ours", "last", "channel"] as const) {
    o.log?.(`  watching and listening to ${w === "ours" ? "this film" : w === "last" ? `our last film (${path.basename(last)})` : "the channel's film"}…`);
    pics[w] = spots.map((p) => { const len = Math.min(REVIEW.stretchS, Math.floor(S[w].length / 10) * 10), a = w === "ours" && o.sample ? o.sample.from : storyMinute(S[w].words, Math.floor(S[w].length * p), len, S[w].length); return stretch(o.root, S[w], a, a + len); });
  }
  const base = path.join(tmpdir(), `films-${Math.random().toString(36).slice(2, 10)}`);
  return Array.from({ length: REVIEW.judges }, (_, j) => {
    const dir = path.join(base, String(j + 1)), who: Who[] = ["channel", ...(j % 2 ? ["last", "ours"] as const : ["ours", "last"] as const)], L = ["R", "A", "B"];  // each film is A for half the judges
    mkdirSync(dir, { recursive: true });
    who.forEach((w, i) => pics[w].forEach((f, k) => { copyFileSync(f, path.join(dir, `${L[i]}${k + 1}.jpg`)); copyFileSync(f.replace(/\.jpg$/, ".txt"), path.join(dir, `${L[i]}${k + 1}.txt`)); }));
    writeFileSync(path.join(dir, "JUDGE.md"), `${REVIEW_BRIEF(spots.length)}\n\nUse nothing else: no other file, folder or search.\n\n${CLEAN_ASK}\n\n${ANSWER}\n`);
    return { dir, key: Object.fromEntries(who.map((w, i) => [L[i]!, w])), n: spots.length };
  });
}

// ---- the rounds
const stateF = (job: string) => path.join(job, "review", "rounds.json");
export const reviewRounds = (job: string): Round[] => read<Round[]>(stateF(job), []);
const KEPT = ["src", "public", "mix.json", "credits.json", "fair-use.json", "timed-script.json", "WORLD.md", "SCENES.md"];
/** Keep a verdict, the source it judged (a copy costs nothing on this disk), and say what happens next. */
export function scoreReview(o: { root: string; job: string; film: string; answers: Review1[]; kind?: "film" | "sample" }): { round: Round; decision: Decision } {
  const all = reviewRounds(o.job), kind = o.kind ?? "film", n = all.filter((r) => r.kind === kind).length + 1;
  const round: Round = { ...verdictOf(o.answers), n, at: new Date().toISOString(), film: path.basename(o.film), kind };
  mkdirSync(path.join(o.job, "review"), { recursive: true });
  writeFileSync(stateF(o.job), JSON.stringify([...all, round], null, 1));
  if (kind === "film") { const d = path.join(o.job, "review", `round-${n}`); mkdirSync(d, { recursive: true }); spawnSync("cp", ["-Rcp", ...KEPT.map((k) => path.join(o.job, k)).filter(existsSync), d]); }
  const decision = kind === "sample" ? { next: "done" as const, keep: n, why: "a sample: build the rest with its fixes", fixes: round.fixes.slice(0, REVIEW.fixes) } : decide([...all, round]);
  writeFileSync(path.join(o.job, "REVIEW-CRAFTS.md"), reviewText(round, decision));
  recordStage(o.job, { stage: "review", kind, round: n, beats: round.beats, margin: round.margin, next: decision.next });
  if (kind === "film" && decision.next === "done") forNextFilm(o.root, o.job, [...all, round].filter((r) => r.kind === "film")[decision.keep - 1] ?? round);
  return { round, decision };
}
export function reviewText(r: Round, d: Decision): string {
  const list = (k: string) => CRAFTS.filter((c) => r.crafts[c] === k).join(", ") || "none", at = (t: number) => `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, "0")}`;
  return [`# Review ${r.kind === "sample" ? "of the sample" : `round ${r.n}`} — ${d.next === "done" ? "DONE" : "FIX THESE, THEN REVIEW ONCE MORE"}`, "", `Against our last film: better on ${list("better")}; equal on ${list("equal")}; worse on ${list("worse")} (${r.margin >= 0 ? "+" : ""}${r.margin}, from −1 to 1). Weakest moments are in: ${weakest(r).join(", ") || "no one craft"}.`, d.why, "",
    ...(d.fixes.length ? ["Fix only these:", ...d.fixes.map((f) => `- ${at(f.t)} ${f.craft}: ${f.what}`)] : []), ""].join("\n");
}
/** The two crafts with the most weak moments the judges named. */
const weakest = (r: Round): Craft[] => { const n = (c: Craft) => r.fixes.filter((f) => f.craft === c).length; return CRAFTS.filter((c) => n(c) > 0).sort((a, b) => n(b) - n(a)).slice(0, 2); };
/** What this film leaves for the next one: those crafts, and exactly what was seen. */
function forNextFilm(root: string, job: string, r: Round): void {
  const f = path.join(root, "data", "next-film.json"), improve = weakest(r);
  const all = read<Array<{ from: string }>>(f, []).filter((x) => x.from !== path.basename(job));
  writeFileSync(`${f}.tmp`, JSON.stringify([...all, { from: path.basename(job), at: r.at, improve, seen: r.fixes.slice(0, 6).map((x) => `${x.craft}: ${x.what}`) }], null, 1));
  renameSync(`${f}.tmp`, f);
}
/** What the last film left to improve, for the next film's planner ("" when nothing). */
export function nextFilmNote(root: string, job: string): string {
  const x = read<Array<{ from: string; improve: string[]; seen: string[] }>>(path.join(root, "data", "next-film.json"), []).filter((y) => y.from !== path.basename(job)).at(-1);
  return x?.improve.length ? `Improve on our last film (${x.from}) in ${x.improve.join(" and ")}. What judges saw there:\n${x.seen.map((s) => `- ${s}`).join("\n")}` : "";
}
/** Put a round's source back (the current one is moved aside, nothing is deleted). */
export function keepRound(job: string, n: number): string {
  const d = path.join(job, "review", `round-${n}`);
  if (!existsSync(d)) return `no saved round ${n}`;
  const aside = path.join(job, "review", `replaced-${Date.now()}`); mkdirSync(aside, { recursive: true });
  for (const k of readdirSync(d)) { if (existsSync(path.join(job, k))) renameSync(path.join(job, k), path.join(aside, k)); if (spawnSync("cp", ["-Rcp", path.join(d, k), job]).status !== 0) cpSync(path.join(d, k), path.join(job, k), { recursive: true }); }
  return `round ${n}'s source is back (what was there: ${path.relative(job, aside)}); render and mix it`;
}
/** The gate's question: was the film reviewed, and is the review over? It never asks for a score. */
export function reviewCheck(job: string): { pass: boolean; detail: string } {
  const r = reviewRounds(job), d = decide(r);
  return r.some((x) => x.kind === "film") ? { pass: d.next === "done", detail: d.next === "done" ? `reviewed: ${d.why}` : `${d.why} — fix the ${d.fixes.length} things in REVIEW-CRAFTS.md, then film-tools review (round ${r.filter((x) => x.kind === "film").length} of at most ${REVIEW.fixRounds + 1})` } : { pass: false, detail: "nobody has watched and listened to this film — film-tools review" };
}
/** The agent's path: the same packets judged on Sonnet (paid; part of a film run). */
export async function runReview(o: { root: string; job: string; film: string; sample?: { from: number }; log?: (s: string) => void; judge?: (p: Packet) => Promise<string> }): Promise<{ round: Round; decision: Decision; usd: number } | null> {
  let usd = 0;
  const ask = o.judge ?? (async (p: Packet) => {
    const { structured, MODELS } = await import("@opumia/agents"), z = await import("zod/v4"), each = <T>(t: T) => Object.fromEntries(CRAFTS.map((c) => [c, t]));
    const weak = z.array(z.object({ t: z.string(), craft: z.enum(CRAFTS), what: z.string() })), n = z.object(each(z.number()));
    const schema = z.object({ nearer: z.object(each(z.enum(["A", "B", "same"]))), behind: z.object({ A: n, B: n }), weak: z.object({ A: weak, B: weak }), same_template: z.boolean() });
    const content: Array<Record<string, unknown>> = [{ type: "text", text: REVIEW_BRIEF(p.n) }];
    for (const f of readdirSync(p.dir).filter((x) => x.endsWith(".jpg")).sort()) content.push({ type: "text", text: `${f}:\n${readFileSync(path.join(p.dir, f.replace(".jpg", ".txt")), "utf8")}` }, { type: "image", source: { type: "base64", media_type: "image/jpeg", data: readFileSync(path.join(p.dir, f)).toString("base64") } });
    const { data, usage } = await structured({ stage: "review", model: MODELS.sonnet, system: [{ type: "text", text: "You are a documentary editor with sharp eyes and ears. Answer only from what you see and read." }], user: content as never, schema, effort: "medium", maxTokens: 6000 });
    usd += usage.usd;
    return JSON.stringify({ context: "none", ...data });
  });
  const ps = reviewPackets(o), answers = (await Promise.all(ps.map((p) => ask(p).then((t) => (judgeProblem(t) ? null : parseReview(t, p.key)), () => null)))).filter((x): x is Review1 => Boolean(x));
  if (answers.length < 3) return null;
  return { ...scoreReview({ root: o.root, job: o.job, film: o.film, answers, kind: o.sample ? "sample" : "film" }), usd };
}
