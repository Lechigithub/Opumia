// Only judges who know nothing count (tools/referee/clean-judge.json says why; the Python half is tools/referee/clean.py).
import { readFileSync } from "node:fs";

const C = JSON.parse(readFileSync(new URL("../../../../tools/referee/clean-judge.json", import.meta.url), "utf8")) as { ask: string; agent: string; told: string };
export const CLEAN_ASK = C.ask;
export const JUDGE_AGENT = C.agent;
/** Null when the judge knew nothing, else why its answer does not count. */
export function judgeProblem(text: string): string | null {
  const said = [...text.matchAll(/"context"\s*:\s*"([^"]*)"/g)].at(-1)?.[1];
  if (said === undefined) return "did not say whether it had been given project notes";
  if (!/^\s*none\b/i.test(said)) return `had been given: ${said.slice(0, 120)}`;
  const t = new RegExp(C.told, "i").exec(text.replace(CLEAN_ASK, "").replace(/"context"\s*:\s*"[^"]*"/g, ""));
  return t ? `knows the project (${t[0]})` : null;
}
