// The story check every film passes, agent-written or by hand, before its narration is paid for and again in the gate (owner,
// 2026-12-03: "high quality video cannot save a weak story" — the script checks ran only inside the writer agent, and the gate
// had none). Two halves: what viewers of 120 real films came back to (tools/referee/story_grip.py, against the channel's own
// films) and the story's spine held to its words (packages/agents/src/story-plan.ts).
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { StoryPlan, storyPlanIssues } from "@opumia/agents";

type Grip = { pass: boolean; weak: string[]; overall?: number; measures: Record<string, [number, number, number]>; flattest?: { starts: string; missing: string[] } | null };
export function storyText(job: string): string {
  try { return (JSON.parse(readFileSync(path.join(job, "timed-script.json"), "utf8")) as { segments: Array<{ words: Array<{ word: string }> }> }).segments.flatMap((s) => s.words.map((w) => w.word)).join(" "); } catch { /* not narrated yet */ }
  try { return (JSON.parse(readFileSync(path.join(job, "script.draft.json"), "utf8")) as { segments: Array<{ text: string }> }).segments.map((s) => s.text).join(" "); } catch { return ""; }
}
export function gripOf(root: string, text: string): Grip | { error: string } {
  const dir = mkdtempSync(path.join(tmpdir(), "story-")), f = path.join(dir, "s.txt");
  writeFileSync(f, text);
  const r = spawnSync(process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts/venv/bin/python"), [path.join(root, "tools/referee/story_grip.py"), "check", f, "--json"], { cwd: root, encoding: "utf8", maxBuffer: 1 << 26, timeout: 900_000 });
  rmSync(dir, { recursive: true, force: true });
  try { return JSON.parse((r.stdout ?? "").trim().split("\n").filter((l) => l.startsWith("{")).at(-1) ?? "") as Grip; } catch { return { error: (r.stderr ?? "").split("\n").slice(-3).join(" ").slice(0, 240) }; }
}
export function storyCheck(root: string, job: string, text = storyText(job)): { pass: boolean; detail: string } {
  if (!text) return { pass: false, detail: "no script to check" };
  const pf = path.join(job, "story-plan.json"), plan = existsSync(pf) ? StoryPlan.safeParse(JSON.parse(readFileSync(pf, "utf8"))) : null;
  const spine = !plan ? ["no story-plan.json: name the question, the person, every turn and the answer, each in the script's own words"] : !plan.success ? [`story-plan.json cannot be read: ${plan.error.issues[0]?.path.join(".")} ${plan.error.issues[0]?.message}`] : storyPlanIssues(plan.data, text);
  const g = gripOf(root, text);
  if ("error" in g) return { pass: false, detail: `the story could not be measured: ${g.error}` };
  const said = `stands above ${g.overall} % of the channel's own stretches this long`;
  const weak = g.pass ? "" : `weaker than the channel's films on ${g.weak.join(", ")}${g.flattest ? `; flattest from "${g.flattest.starts}…" (it lacks ${g.flattest.missing.join(", ")})` : ""}`;
  return { pass: g.pass && !spine.length, detail: [weak || said, ...spine].join("; ") };
}
