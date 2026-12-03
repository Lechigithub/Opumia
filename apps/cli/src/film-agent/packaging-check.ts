// What people see before the film: its titles and its thumbnail (owner, 2026-12-03: "a bad title and thumbnail could still be a
// film nobody watches"). Nothing predicts clicks well enough to choose by (tools/thumb/titles.py: 2,971 real titles and
// thumbnails), so the platform does not pretend to: it prepares up to three truly different choices that keep their promise,
// and YouTube's own test lets real viewers pick by watch time. A film is ready to publish only with all of it (film-tools ready).
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { thumbnailCheck } from "./gate.js";
import { ocrBinary } from "@opumia/senses";
import { frameOf } from "./plan.js";
import { gatedProblem } from "./provenance.js";
import { storyText } from "./story-check.js";

/** The channel's longest title since 2021 (median 41, 95 % within 56). */
export const TITLE_MAX = 63;
const STOP = new Set("a an and are as at be by did do does for from got had has have he her his how in is it its my not of on or our out she so that the their they this to was we were what when where which who whose why will with you your being ever just more than".split(" "));
const stem = (w: string) => w.replace(/'s$/, "").replace(/(ing|ed|es|s)$/, "");
export const titleWords = (t: string) => t.toLowerCase().replace(/’/g, "'").replace(/[^a-z0-9$%']+/g, " ").split(" ").filter((w) => w.length > 1 && !STOP.has(w)).map(stem);
const alike = (a: string, b: string) => { const A = new Set(titleWords(a)), B = new Set(titleWords(b)); return [...A].filter((x) => B.has(x)).length / Math.max(1, Math.min(A.size, B.size)); };
const UNITS = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"], TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const said = (n: number): string => (n < 20 ? UNITS[n]! : n < 100 ? `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${UNITS[n % 10]}` : ""}` : n < 1000 ? `${UNITS[Math.floor(n / 100)]} hundred${n % 100 ? ` and ${said(n % 100)}` : ""}` : "");

/** What is wrong with these titles for this film (its narration), its thumbnail's words and the channel's own titles. */
export function titleProblems(o: { titles: string[]; narration: string; thumbWords?: string[]; channel?: string[]; want?: number }): string[] {
  const bad: string[] = [], want = o.want ?? 3, spoken = new Set(titleWords(o.narration)), text = ` ${o.narration.toLowerCase().replace(/[^a-z0-9]+/g, " ")} `;
  if (o.titles.length < want) bad.push(`${o.titles.length} title(s): prepare ${want}, so real viewers can choose`);
  for (const t of o.titles) {
    const w = titleWords(t);
    if (t.length > TITLE_MAX) bad.push(`"${t}" is ${t.length} characters (the channel's longest: ${TITLE_MAX}) — it is cut off in the feed`);
    if (w.filter((x) => spoken.has(x)).length < Math.max(1, Math.ceil(w.length * 0.4))) bad.push(`"${t}" promises what the film does not talk about`);
    for (const m of t.matchAll(/\d[\d,.]*/g)) { const n = Number(m[0].replace(/[,.]$/, "").replace(/,/g, "")), w2 = Number.isInteger(n) && n < 1000 ? said(n) : ""; if (n !== 0 && !text.includes(` ${m[0].replace(/[,.]/g, " ").trim()} `) && !text.includes(` ${n} `) && !(w2 && text.includes(` ${w2} `))) bad.push(`"${t}" gives a figure the film never says (${m[0]})`); }
    const own = (o.channel ?? []).find((c) => titleWords(c).length > 1 && titleWords(c).join(" ") === w.join(" "));
    if (own) bad.push(`"${t}" is the channel's own title ("${own}")`);
    if (o.thumbWords?.length && w.length && w.filter((x) => o.thumbWords!.includes(x)).length / w.length > 0.6) bad.push(`"${t}" only repeats the words on the thumbnail: the two must each add something`);
  }
  // three wordings of one idea test nothing
  o.titles.forEach((a, i) => o.titles.slice(i + 1).forEach((b) => { if (alike(a, b) > 0.75) bad.push(`"${a}" and "${b}" are one idea in two wordings — a real choice needs another promise`); }));
  return bad;
}
/** The film's titles: titles.json, else what the packaging agent left (its choice first, then candidates that differ). */
export function filmTitles(job: string): string[] {
  try { return (JSON.parse(readFileSync(path.join(job, "titles.json"), "utf8")) as string[]).slice(0, 3); } catch { /* none yet */ }
  try {
    const p = JSON.parse(readFileSync(path.join(job, "publish.json"), "utf8")) as { title: string; titleCandidates?: Array<string | { title: string; ok?: boolean }> }, out = [p.title];
    for (const c of p.titleCandidates ?? []) { const t = typeof c === "string" ? c : c.ok === false ? "" : c.title; if (t && out.length < 3 && out.every((x) => alike(x, t) <= 0.75)) out.push(t); }
    writeFileSync(path.join(job, "titles.json"), JSON.stringify(out, null, 1));
    return out;
  } catch { return []; }
}
async function wordsOn(root: string, file: string): Promise<string[]> {
  const ocr = await ocrBinary(root);
  if (!ocr) return [];
  return (spawnSync(ocr, [file], { encoding: "utf8" }).stdout ?? "").split("\n").flatMap((l) => { try { return (JSON.parse(l) as { boxes: Array<{ text: string }> }).boxes.flatMap((b) => titleWords(b.text)); } catch { return []; } });
}
/** Everything between this film and the upload button (empty = publish it). */
export async function readyProblems(root: string, job: string): Promise<string[]> {
  const bad: string[] = [], g = gatedProblem(job), wide = frameOf(job).aspect === "16:9";
  if (g) bad.push(`${g} — film-tools gate`);
  const th = ["thumbnail_16x9.jpg", "thumbnail.jpg"].map((f) => path.join(job, f)).find(existsSync), t = thumbnailCheck(root, job);
  if (wide && !th) bad.push("no thumbnail");
  else if (wide && t && !t.pass) bad.push(`thumbnail: ${t.detail}`);
  const channel = (() => { try { return (JSON.parse(readFileSync(path.join(root, "data", "taste", "magnates-media-titles.json"), "utf8")) as Array<{ title: string }>).map((x) => x.title); } catch { return []; } })();
  bad.push(...titleProblems({ titles: filmTitles(job), narration: storyText(job), channel, want: wide ? 3 : 1, ...(wide && th ? { thumbWords: await wordsOn(root, th) } : {}) }));
  if (!["UPLOAD.md", "youtube-description.txt"].some((f) => existsSync(path.join(job, f)))) bad.push("no description or tags");
  return bad;
}
export const TEST_HOWTO = "In YouTube Studio, use the A/B test on the video's details page: add these titles and any extra thumbnails (up to 3 of each). YouTube shows them to real viewers and keeps the one with the most watch time. It is not available for Shorts.";
