/**
 * Does the thumbnail taste judge who is pictured? Trains the thumb heads with and without the subject axes projected
 * out (taste.ts SUBJECT_AXES), writes both models to <outDir> (not to data/taste), and prints for each: held-out AUCs,
 * calibration, the channel's own thumbnails scored by folds that never saw them, and how far each head moves along each
 * subject axis. Also how the training sets lean on each axis (zero-shot, SigLIP's text tower).
 *   OPUMIA_ROOT=… npx tsx apps/cli/src/dev/taste-subject.ts <outDir> [channel]
 * Then: taste-probe.ts <probe dir> <outDir>/before.json <outDir>/after.json
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { ChannelId } from "@opumia/contracts";
import { DIM, SUBJECT_AXES, conceptVectors, embedPictures, loadReferenceIndex, ourWork, row, subjectAxes, trainTaste, type TasteModel } from "@opumia/agents";

const root = process.env.OPUMIA_ROOT ?? process.cwd();
const data = path.join(root, "data");
const reference = path.join(root, "Reference");
const outDir = process.argv[2];
if (!outDir) throw new Error("taste-subject <outDir> [channel]");
const channel = (process.argv[3] ?? "magnates-media") as ChannelId;
mkdirSync(outDir, { recursive: true });
const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => { let s = 0; for (let d = 0; d < DIM; d++) s += a[d]! * b[d]!; return s; };

// how the training sets lean on each subject axis
const ix = (await loadReferenceIndex(data))!;
const axes = await subjectAxes(data);
const concepts: Record<string, string[]> = { person: ["a photo of a person", "a portrait of a person's face"] };
for (const [n, [a, b]] of Object.entries(SUBJECT_AXES)) { concepts[`${n}:a`] = a; concepts[`${n}:b`] = b; }
const t = await conceptVectors(data, concepts);
const ours = ourWork(root, "thumb");
const ov = await embedPictures({ root, data, items: ours.map((x) => ({ file: x.file })) });
const sets: Record<string, Float32Array[]> = { [channel]: [], "other channels": [], "ours (negatives)": ov.filter((v): v is Float32Array => !!v) };
ix.thumbs.forEach((th, i) => { if (ix.thumbOk[i]) sets[th.channel === channel ? channel : "other channels"]!.push(Float32Array.from(row(ix.thumbVec, i))); });
console.log("training sets, zero-shot: share leaning to A on each axis (A − B text similarity > 0), and mean position on the picture axis");
for (const [name, vs] of Object.entries(sets)) {
  const parts = Object.keys(SUBJECT_AXES).map((n) => {
    const lean = vs.filter((v) => dot(v, t[`${n}:a`]!) > dot(v, t[`${n}:b`]!)).length / vs.length;
    const pos = vs.reduce((s, v) => s + dot(v, axes.find((a) => a.name === n)!.u), 0) / vs.length;
    return `${n} ${(100 * lean).toFixed(0)}% / ${pos.toFixed(3)}`;
  });
  console.log(`  ${name.padEnd(18)} n ${String(vs.length).padStart(3)}  ${parts.join("   ")}`);
}

const report = (name: string, m: TasteModel) => {
  const c = m.calibration;
  console.log(`\n${name}: pro AUC ${m.pro.auc} (${m.pro.n.pos}+/${m.pro.n.neg}-), channel AUC ${m.channelHead.auc}; held-out real median ${c.real.median} p10 ${c.real.p10} · ours median ${c.ours.median} p90 ${c.ours.p90} · degraded median ${c.degraded.median} (n ${c.degraded.n})`);
  const ho = (m.heldOutReal ?? []).filter((x) => ix.thumbs.find((th) => th.film === x.id)?.channel === channel).map((x) => x.score).sort((a, b) => a - b);
  if (ho.length) console.log(`  ${channel}'s ${ho.length} thumbnails, scored by folds that never saw them: min ${ho[0]} · p10 ${ho[Math.floor(ho.length * 0.1)]} · median ${ho[Math.floor(ho.length / 2)]} · max ${ho.at(-1)}`);
  for (const a of axes) console.log(`  logit change per unit along ${a.name.padEnd(6)} pro ${dot(m.pro.w, a.u).toFixed(2).padStart(6)}  channel ${dot(m.channelHead.w, a.u).toFixed(2).padStart(6)}`);
};
const log = (s: string) => console.log(s);
const before = await trainTaste({ root, data, reference, channel, kind: "thumb", erase: [], write: false, log });
writeFileSync(path.join(outDir, "before.json"), JSON.stringify(before));
report("before (nothing erased)", before);
const after = await trainTaste({ root, data, reference, channel, kind: "thumb", write: false, log });
writeFileSync(path.join(outDir, "after.json"), JSON.stringify(after));
report(`after (erased: ${after.erased?.join(", ")})`, after);
