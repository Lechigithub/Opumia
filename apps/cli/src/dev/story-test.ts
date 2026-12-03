// The story check (owner, 2026-12-03): a story must hang together, keep its people and keep its promise. Faults: no plan, a
// question nobody asks, a person dropped, a flat middle, an answer too early, a shuffled story, a lecture hidden inside one.
//   npx tsx apps/cli/src/dev/story-test.ts [--fast]   (--fast: the spine only, no local model)
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { storyPlanIssues, type StoryPlan } from "@opumia/agents";

const PY = process.env.OPUMIA_PY ?? `${process.env.HOME}/lechi_tts/venv/bin/python`;
const fill = (n: number, tag: string) => Array.from({ length: n }, (_, i) => `${tag}${i % 37} went on`).join(" ").split(" ").slice(0, n).join(" ");
export function storySpine(): string[] {
  const bad: string[] = [], want = (ok: boolean, why: string) => { if (!ok) bad.push(why); };
  const at = { ask: "why would a man sell the same tower twice", loss: "the police finally broke down his hotel door", win: "the second buyer handed him every franc", end: "he died without ever telling them his real name" };
  const script = `Victor Lustig arrived in Paris. ${fill(20, "a")} ${at.ask}. ${fill(120, "b")} Lustig smiled. ${at.win}. ${fill(110, "c")} Lustig ran. ${at.loss}. ${fill(110, "d")} Lustig waited and ${at.end}. ${fill(10, "e")}`;
  const plan: StoryPlan = { question: "Why twice?", asked: at.ask, person: "Victor Lustig", wants: "money", against: "the police", turns: [{ kind: "win", what: "he is paid", words: at.win }, { kind: "loss", what: "he is caught", words: at.loss }], answered: at.end };
  const issues = (p: Partial<StoryPlan>, t = script) => storyPlanIssues({ ...plan, ...p }, t).join(" | ");
  want(issues({}) === "", `a sound story was refused: ${issues({})}`);
  want(/question is not raised/.test(issues({ asked: "a question that is never asked here" })), "a question nobody asks passed");
  want(/raised/.test(issues({ asked: at.loss })), "a question raised late passed");
  want(/dropped/.test(issues({}, script.replace(/Lustig (ran|waited|smiled)/g, "then"))), "a person dropped after the opening passed");
  want(/not met/.test(issues({ person: "Robert Miller" })), "a story with nobody to follow passed");
  want(/turn\(s\)/.test(issues({ turns: [plan.turns[0]!] })), "one change in a whole story passed");
  want(/never shifts/.test(issues({ turns: plan.turns.map((t) => ({ ...t, kind: "win" as const })) })), "a story with nothing to lose passed");
  want(/answered/.test(issues({ answered: at.ask })), "an answer in the opening passed");
  const gate = readFileSync("apps/cli/src/film-agent/gate.ts", "utf8"), pre = readFileSync("apps/cli/src/film-agent/preflight.ts", "utf8"), story = readFileSync("apps/cli/src/film-agent/story.ts", "utf8");
  want(/add\("story"/.test(gate) && /"story"/.test(/GATE_REQUIRED = \[[^\]]*\]/.exec(gate)?.[0] ?? "") && /add\("story"/.test(pre), "the gate or preflight has no story check");
  want(!/narrated anyway/.test(story) && /before the narration was paid for/.test(story), "a weak story is narrated anyway");
  return bad;
}
/** The measured half, on a real channel narration (local models, about two minutes). */
export function storyGrip(): string[] {
  const r = spawnSync(PY, ["-c", `import sys, glob, random
sys.path.insert(0, "tools/referee"); import story_grip as G
w = G.transcript(sorted(glob.glob("Reference/MagnatesMedia/*How A Kid With*/pretrain.json"))[0])[0][:1600]
e = G.transcript(sorted(glob.glob("Reference/Modern MBA/*/pretrain.json"))[6])[0][1500:1800]
s = [w[i:i + 12] for i in range(0, len(w), 12)]; random.Random(1).shuffle(s)
print("ANSWER", G.check(w)["pass"], G.check([x for a in s for x in a])["pass"], G.check(w[:700] + e + w[700:])["pass"])`], { encoding: "utf8", maxBuffer: 1 << 26 });
  const a = /ANSWER (.*)/.exec(r.stdout ?? "")?.[1];
  return a === "True False False" ? [] : [`real story, shuffled, with a hidden lecture: ${a ?? (r.stderr ?? "").slice(-200)} (want True False False)`];
}
if (process.argv[1]?.endsWith("story-test.ts")) { const f = [...storySpine(), ...(process.argv.includes("--fast") ? [] : storyGrip())]; console.log(f.length ? `FAIL\n${f.map((x) => `- ${x}`).join("\n")}` : "story: every fault caught, the sound story passes"); process.exitCode = f.length ? 1 : 0; }
