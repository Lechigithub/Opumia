// Source mix: how much of a film reads as generic stock b-roll, by the channel's own labels (hand Uber, 2026-11-30:
// three blind judges named "generic stock of drivers instead of film and TV clips of the named people and events";
// every picture measure had passed). Each frame is embedded (SigLIP, local) and labelled by its nearest of the
// channel's labelled shots; the share of stock_broll frames is compared with the channel's own films (labels: p50
// 13 %, p95 27 %; leave-one-film-out the nearest-shot labels miss a film's share by 3.5 points on average).
import path from "node:path";
import { readFileSync, existsSync } from "node:fs";

export const SOURCE_MIX = { k: 9, stockBrollMax: 0.27, channelMedian: 0.13 };

export async function sourceMix(o: { root: string; data: string; frames: string[]; channel?: string }): Promise<{ stockBroll: number; stockActor: number; designed: number; real: number; n: number; pass: boolean; bar: number; stockFrames: string[] } | null> {
  const ag = await import("@opumia/agents");
  const ix = await ag.loadReferenceIndex(o.data);
  if (!ix) return null;
  const ch = o.channel ?? "magnates-media";
  const vs = await ag.embedPictures({ root: o.root, data: o.data, items: o.frames.map((file) => ({ file })) });
  const count: Record<string, number> = {}; const stockFrames: string[] = [];
  let n = 0;
  vs.forEach((v, i) => {
    if (!v) return;
    const nn = ag.nearest(ix.shotVec, ix.shotOk, v, SOURCE_MIX.k, (j) => ix.shots[j]!.channel === ch);
    const votes: Record<string, number> = {};
    for (const x of nn) { const p = ix.shots[x.i]!.picture; votes[p] = (votes[p] ?? 0) + 1; }
    const top = Object.entries(votes).sort((a, b) => b[1] - a[1])[0]![0];
    count[top] = (count[top] ?? 0) + 1; n++;
    if (top === "stock_broll") stockFrames.push(path.basename(o.frames[i]!));
  });
  if (!n) return null;
  const share = (k: string) => Math.round(((count[k] ?? 0) / n) * 1000) / 1000;
  const stockBroll = share("stock_broll");
  return { stockBroll, stockActor: share("stock_actor"), designed: share("designed"), real: Math.round((((count.real_footage ?? 0) + (count.real_photo ?? 0)) / n) * 1000) / 1000, n, pass: stockBroll <= SOURCE_MIX.stockBrollMax, bar: SOURCE_MIX.stockBrollMax, stockFrames };
}
void readFileSync; void existsSync;
