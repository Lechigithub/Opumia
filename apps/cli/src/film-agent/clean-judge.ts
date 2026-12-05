// Only judges who know nothing count (tools/referee/clean-judge.json says why; the Python half is tools/referee/clean.py).
import { readFileSync } from "node:fs";

const C = JSON.parse(readFileSync(new URL("../../../../tools/referee/clean-judge.json", import.meta.url), "utf8")) as { ask: string; agent: string; told: string; app: string; denies: string };
export const CLEAN_ASK = C.ask;
export const JUDGE_AGENT = C.agent;
const NEG = /\b(no|not|nor|never|without|none|nothing|didn't|did not)\b/i;
/** A mention of the project that is not denied in its own sentence ("no CLAUDE.md" is an honest no). */
function told(text: string): string | null {
  for (const m of text.matchAll(new RegExp(C.told, "gi"))) {
    const before = text.slice(Math.max(0, m.index! - 100), m.index!).split(/[.;\n(]/).at(-1) ?? "";
    if (!NEG.test(before)) return m[0];
  }
  return null;
}
/** The judge denies having project notes and names only the app's own setup (its skill or tool list, the folder name) —
 *  owner, 2026-12-05: every judge sees that list and it says nothing of our films. Same rule as tools/referee/clean.py. */
function appOnly(said: string): boolean {
  if (!new RegExp(C.denies, "i").test(said) || told(said)) return false;
  const m = /\b(but|only|however|did (include|contain|list)|included|listed|contained|was given|were given|had)\b/i.exec(said);
  const rest = m ? said.slice(m.index + m[0].length) : "";
  return !/\b(notes?|memory|memories|conversation|brief|film|channel|thumbnail|uber|emma|opumia project)\b/i.test(rest.replace(new RegExp(C.app, "gi"), ""));
}
/** Null when the judge knew nothing, else why its answer does not count. */
export function judgeProblem(text: string): string | null {
  const said = [...text.matchAll(/"context"\s*:\s*"([^"]*)"/g)].at(-1)?.[1];
  if (said === undefined) return "did not say whether it had been given project notes";
  if (!/^\s*none\b/i.test(said) && !appOnly(said)) return `had been given: ${said.slice(0, 120)}`;
  const t = told(text.replace(CLEAN_ASK, "").replace(/"context"\s*:\s*"[^"]*"/g, ""));
  return t ? `knows the project (${t})` : null;
}
