// Titles and thumbnail before publishing (owner, 2026-12-03). Faults: one title, a promise the film does not keep, a figure it
// never says, a title cut off in the feed, the channel's own title, the thumbnail's words again, one idea in three wordings.
//   npx tsx apps/cli/src/dev/packaging-check-test.ts
import { readFileSync } from "node:fs";
import { filmTitles, titleProblems } from "../film-agent/packaging-check.js";

export function packagingCheck(): string[] {
  const bad: string[] = [], want = (ok: boolean, why: string) => { if (!ok) bad.push(why); };
  const narration = "an uber driver called fawzi filmed his boss on super bowl night uber cut the pay of every driver and in forty seven states drivers borrowed money for cars they could not afford the algorithm decides what each driver will accept and the company made one billion in 2023";
  const good = ["The Dark Truth About Being an Uber Driver", "The Boss Who Got Filmed On Super Bowl Night", "How An Algorithm Decides Your Pay"];
  const p = (titles: string[], more: { thumbWords?: string[]; channel?: string[]; want?: number } = {}) => titleProblems({ titles, narration, ...more }).join(" | ");
  want(p(good) === "", `three sound titles were refused: ${p(good)}`);
  want(/prepare 3/.test(p(good.slice(0, 1))), "one title was enough for a choice");
  want(p(good.slice(0, 1), { want: 1 }) === "", "a short was asked for three titles");
  want(/does not talk about/.test(p([...good.slice(0, 2), "The Secret Recipe Of Coca-Cola"])), "a promise the film does not keep passed");
  want(/never says/.test(p([...good.slice(0, 2), "How Uber Drivers Lost 900 Cars"])), "a figure the film never says passed");
  want(!/never says/.test(p([...good.slice(0, 2), "Drivers Borrowed Money In 47 States"])), "a figure said in words was refused");
  want(/cut off/.test(p([...good.slice(0, 2), "The Very Long And Complete Story Of How Every Uber Driver Got Filmed"])), "a title longer than the feed shows passed");
  want(/channel's own/.test(p(good, { channel: ["The DARK Truth About Being An Uber Driver"] })), "the channel's own title passed");
  want(/repeats the words/.test(p(good, { thumbWords: ["dark", "truth", "uber", "driver"] })), "a title that repeats its thumbnail passed");
  want(/one idea/.test(p([good[0]!, "The Dark Truth Of Uber Drivers", good[2]!])), "one idea in two wordings passed as a choice");
  want(/readyProblems\(o\.root, job\)/.test(readFileSync("apps/cli/src/film-agent/run.ts", "utf8")) && typeof filmTitles === "function", "a film is finished without its titles and thumbnail");
  return bad;
}
if (process.argv[1]?.endsWith("packaging-check-test.ts")) { const f = packagingCheck(); console.log(f.length ? `FAIL\n${f.map((x) => `- ${x}`).join("\n")}` : "packaging: every fault caught, sound titles pass"); process.exitCode = f.length ? 1 : 0; }
