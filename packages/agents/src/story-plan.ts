// The story's spine, committed to before a word is written and then held to the finished script, word for word (owner,
// 2026-12-03: hook, curiosity, build, escalation, emotional shift). Story craft, not a measurement: what a listener with no
// picture needs — a question they cannot leave alone, a person it happens to, things getting worse and better, and an answer.
// Each part names the script's own words where it happens, so a plan cannot be written after the fact about nothing.
import * as z from "zod/v4";

export const UP = ["win", "hope", "relief"] as const, DOWN = ["threat", "loss", "betrayal"] as const, SHIFT = ["reveal", "reversal"] as const;
export const TurnKind = z.enum([...UP, ...DOWN, ...SHIFT]);
const words = z.string().describe("6–14 words copied exactly from the script, where this happens");
export const StoryPlan = z.object({
  question: z.string().describe("the one question the listener cannot leave alone"),
  asked: words, person: z.string().describe("the real person (or people) it happens to, as the narrator names them"),
  wants: z.string(), against: z.string().describe("what stands in the way"),
  turns: z.array(z.object({ kind: TurnKind, what: z.string(), words })).describe("each time the situation changes, in order"),
  answered: words,
});
export type StoryPlan = z.infer<typeof StoryPlan>;
/** The plan before writing: the same spine, without the script's words yet. */
export const StoryIntent = z.object({ question: z.string().min(10), person: z.string().min(2), wants: z.string().min(5), against: z.string().min(5), turns: z.array(z.object({ kind: TurnKind, what: z.string().min(8) })).min(2), answer: z.string().min(8) });

export const storyWords = (t: string) => t.toLowerCase().replace(/’/g, "'").replace(/[^a-z0-9$%'£€ ]+/g, " ").split(/\s+/).filter(Boolean);
const findIn = (hay: string[], phrase: string): number => { const n = storyWords(phrase); if (n.length < 4) return -1; for (let i = 0; i + n.length <= hay.length; i++) if (n.every((w, k) => hay[i + k] === w)) return i; return -1; };
/** Turns a story this long needs: one for every minute and a half of telling, never fewer than two. */
export const turnsNeeded = (n: number) => Math.max(2, Math.round(n / 270));

/** What breaks the spine in this script (empty = the story does what it promised). */
export function storyPlanIssues(p: StoryPlan, script: string): string[] {
  const w = storyWords(script), N = w.length, bad: string[] = [], pct = (i: number) => Math.round((100 * i) / Math.max(1, N));
  const asked = findIn(w, p.asked), limit = Math.max(130, N * 0.12);
  if (asked < 0) bad.push(`the question is not raised in the script's own words ("${p.asked}")`);
  else if (asked > limit) bad.push(`the question is raised ${pct(asked)} % of the way in: a listener has left by then — raise it in the first 45 seconds`);
  const names = [...new Set(storyWords(p.person).filter((x) => x.length > 2 && !["and", "the", "his", "her"].includes(x)))];
  const says = w.flatMap((x, i) => (names.includes(x.replace(/'s$/, "")) ? [i] : []));
  const parts = N < 320 ? 2 : 4, inParts = new Set(says.map((i) => Math.min(parts - 1, Math.floor((i * parts) / N))));
  if (!says.length || says[0]! > N * 0.25) bad.push(`${p.person} is not met in the first quarter: there is nobody to follow`);
  else if (inParts.size < parts - 1) bad.push(`${p.person} is dropped: named in ${inParts.size} of ${parts} parts of the story`);
  const at = p.turns.map((t) => findIn(w, t.words)), need = turnsNeeded(N);
  p.turns.forEach((t, i) => { if (at[i]! < 0) bad.push(`the ${t.kind} "${t.what}" is not in the script's own words ("${t.words}")`); });
  const found = at.filter((i) => i >= 0);
  if (found.length < need) bad.push(`${found.length} turn(s) for ${N} words: the situation must change at least ${need} times`);
  if (found.some((x, i) => i && x < found[i - 1]!)) bad.push("the turns are not in the order they happen");
  const edges = [0, ...[...found].sort((a, b) => a - b), N], gap = edges.slice(1).map((x, i) => [x - edges[i]!, edges[i]!] as const).sort((a, b) => b[0] - a[0])[0]!;
  if (found.length >= need && gap[0] > Math.max(420, N * 0.45)) bad.push(`nothing changes for ${gap[0]} words after ${pct(gap[1])} % of the story`);
  const kinds = p.turns.filter((_, i) => at[i]! >= 0).map((t) => t.kind as string), has = (xs: readonly string[]) => kinds.some((k) => xs.includes(k));
  if (found.length >= 2 && !(has(DOWN) && (has(UP) || has(SHIFT)))) bad.push("the feeling never shifts: a story needs something to fear or lose, and something that turns it");
  const ans = findIn(w, p.answered);
  if (ans < 0) bad.push(`the answer is not in the script's own words ("${p.answered}")`);
  else if (ans < N * 0.6) bad.push(`the question is answered ${pct(ans)} % of the way in: nothing holds the listener after it`);
  return bad;
}
