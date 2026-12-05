// The stopping rule and the verdict tiers, offline (owner, 2026-12-04: a score must never hold a film back or loop it).
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { draftBlock, DRAFTS_MAX } from "../../../../packages/motion-engine/src/hand/stamp.js";
import { CRAFTS, decide, parseReview, REVIEW, verdictOf, type Craft, type Review1, type Round } from "../film-agent/review.js";
import { blocks, noFaults, verdictWord } from "../film-agent/verdict.js";

const all = <T>(v: T) => Object.fromEntries(CRAFTS.map((c) => [c, v])) as Record<Craft, T>;
export function reviewTest(): string[] {
  const bad: string[] = [], want = (ok: boolean, why: string) => { if (!ok) bad.push(why); };
  // a score off the channel's range never stops a film; a fault does, and so does a check nobody classified
  const ok = { id: "loudness", pass: true, detail: "" }, score = { id: "referee", pass: false, detail: "" }, fault = { id: "fair_use", pass: false, detail: "" };
  want(noFaults([ok, score]) && !blocks(score) && verdictWord(score) === "NOTE", "a low picture score stopped a film");
  want(!noFaults([ok, fault]) && !noFaults([ok, { id: "something_new", pass: false, detail: "" }]) && !noFaults([]), "a fault, an unclassified check or no checks at all let a film through");
  // the judges' votes
  const j = (n: number, behind = 1, weak: Review1["weak"] = []): Review1 => ({ nearer: all(n), behind: all(behind), weak, sameAsLast: false });
  const v = verdictOf([j(1), j(1), j(0, 2, [{ t: 100, craft: "sound", what: "x" }]), j(1, 2, [{ t: 30, craft: "grade", what: "y" }, { t: 108, craft: "sound", what: "z" }])]);
  want(v.beats && v.crafts.story === "better" && v.vsChannel.story === -1.5 && v.fixes[0]?.craft === "sound", `votes: ${JSON.stringify(v).slice(0, 200)}`);
  want(!verdictOf([j(1), j(-1), j(0), j(0)]).beats, "a tie counted as beating our last film");
  // it always ends
  const r = (n: number, margin: number, x: Partial<Round> = {}): Round => ({ n, at: "", film: "", kind: "film", ...verdictOf([j(0)]), margin, ...x });
  const good = { beats: true, crafts: all("better" as const) };
  want(decide([r(1, 0.5, good)]).next === "done", "a better film was sent back");
  want(decide([r(1, -0.2)]).next === "fix" && decide([r(1, -0.2)]).fixes.length <= REVIEW.fixes, "a weaker film was not sent back with a short list");
  const flat = decide([r(1, -0.2), r(2, -0.15)]);
  want(flat.next === "done" && flat.keep === 2, "a round with no gain did not end it");
  const drop = decide([r(1, 0), r(2, -0.4)]);
  want(drop.next === "done" && drop.keep === 1, "a round that made it worse did not bring the better one back");
  for (let n = 1; n <= 8; n++) { const rs = Array.from({ length: n }, (_, i) => r(i + 1, -2 + i * 0.5)); if (n > REVIEW.fixRounds) want(decide(rs).next === "done", `${n} rounds and still fixing`); }
  // an answer that skips a craft is not counted; letters go back to the right film
  const ans = (nearer: unknown) => JSON.stringify({ context: "none", nearer, behind: { A: all(1), B: all(2) }, weak: { B: [{ t: "1:40", craft: "grade", what: "w" }] }, same_template: false });
  const key = { R: "channel", A: "last", B: "ours" } as const, a = parseReview(`Here: ${ans(all("B"))}`, key);
  want(a?.nearer.story === 1 && a.behind.story === 2 && a.weak[0]?.t === 100, "letters went to the wrong film");
  want(parseReview(ans({ story: "A" }), key) === null, "half an answer was counted");
  // drafts run out
  const d = mkdtempSync(path.join(tmpdir(), "drafts-"));
  const log = (n: number) => writeFileSync(path.join(d, "stages.jsonl"), [...Array.from({ length: n }, () => '{"stage":"draft","frames":"all"}'), '{"stage":"draft","frames":"0-60"}'].join("\n"));
  log(DRAFTS_MAX - 1); want(draftBlock(d) === null, "a draft was refused too early (or a sample counted as one)");
  log(DRAFTS_MAX); want(draftBlock(d) !== null, "drafts never run out");
  rmSync(d, { recursive: true, force: true });
  return bad;
}
if (process.argv[1]?.endsWith("review-test.ts")) { const b = reviewTest(); for (const x of b) console.log(`  ! ${x}`); console.log(b.length ? `REVIEW TEST FAILED (${b.length})` : "review test passed"); process.exitCode = b.length ? 1 : 0; }
