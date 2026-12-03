// Source mix: how much of a film reads as generic stock b-roll, by the channel's own labels (hand Uber, 2026-11-30:
// three blind judges named "generic stock of drivers instead of film and TV clips of the named people and events";
// every picture measure had passed). Each frame is embedded (SigLIP, local) and labelled by its nearest of the
// channel's labelled shots; the share of stock_broll frames is compared with the channel's own films (labels: p50
// 13 %, p95 27 %; leave-one-film-out the nearest-shot labels miss a film's share by 3.5 points on average).
import path from "node:path";
import { readFileSync, readdirSync } from "node:fs";
import { mediaAt } from "./plan.js";

export const SOURCE_MIX = { k: 9, stockBrollMax: 0.27, channelMedian: 0.13 };
/** The channel's designed shots on the picture referee, held-back films only (out of sample, 1 537 shots): p10 4.2,
 *  p25 4.7, median 5.3. Its own designed beats are not what the referee marks down — weak ones are (hand Uber's
 *  rebuild: maps, documents and cards at 3.3–4.1 against the twin's 5.0–6.8). */
export const DESIGNED_BAND = { p10: 4.2, p25: 4.7, median: 5.3 };

export async function sourceMix(o: { root: string; data: string; frames: string[]; channel?: string; /** a frame counts as stock b-roll only when what is on screen then is credited as stock */ isStock?: (frame: string) => boolean }): Promise<{ stockBroll: number; stockActor: number; designed: number; real: number; n: number; pass: boolean; bar: number; stockFrames: string[]; labels: Record<string, string> } | null> {
  const ag = await import("@opumia/agents");
  const ix = await ag.loadReferenceIndex(o.data);
  if (!ix) return null;
  const ch = o.channel ?? "magnates-media";
  const vs = await ag.embedPictures({ root: o.root, data: o.data, items: o.frames.map((file) => ({ file })) });
  const count: Record<string, number> = {}; const stockFrames: string[] = []; const labels: Record<string, string> = {};
  let n = 0;
  vs.forEach((v, i) => {
    if (!v) return;
    const nn = ag.nearest(ix.shotVec, ix.shotOk, v, SOURCE_MIX.k, (j) => ix.shots[j]!.channel === ch);
    const votes: Record<string, number> = {};
    for (const x of nn) { const p = ix.shots[x.i]!.picture; votes[p] = (votes[p] ?? 0) + 1; }
    const top = Object.entries(votes).sort((a, b) => b[1] - a[1])[0]![0];
    const label = top === "stock_broll" && o.isStock && !o.isStock(o.frames[i]!) ? "real_footage" : top;
    count[label] = (count[label] ?? 0) + 1; n++; labels[path.basename(o.frames[i]!)] = label;
    if (label === "stock_broll") stockFrames.push(path.basename(o.frames[i]!));
  });
  if (!n) return null;
  const share = (k: string) => Math.round(((count[k] ?? 0) / n) * 1000) / 1000;
  const stockBroll = share("stock_broll");
  return { stockBroll, stockActor: share("stock_actor"), designed: share("designed"), real: Math.round((((count.real_footage ?? 0) + (count.real_photo ?? 0)) / n) * 1000) / 1000, n, pass: stockBroll <= SOURCE_MIX.stockBrollMax, bar: SOURCE_MIX.stockBrollMax, stockFrames, labels };
}

/** isStock for a job's frames: what is on screen at the frame's film time is credited as stock (credits.json). */
export function stockAtFor(job: string, lengthS: number, timeOf: (frame: string) => number): (frame: string) => boolean {
  // every ledger (an agent film's scenes keep their own), matched without folder, extension or a cut-out's suffix, and a
  // file that names its stock library is stock whatever its credit says (audit 2026-12-03: 0 of Emma's 46 were recognised)
  const credits = ["credits.json", ...(() => { try { return readdirSync(path.join(job, "credits")).map((f) => path.join("credits", f)); } catch { return []; } })()].flatMap((f) => { try { return JSON.parse(readFileSync(path.join(job, f), "utf8")) as Array<{ file: string; kind: string; source?: string; url?: string }>; } catch { return []; } });
  const stem = (f: string) => path.basename(f).replace(/\.\w+$/, "").replace(/_(cut|crop\w*|depth|mask)$/, "").replace(/^s\d{2}_/, "").replace(/^s_/, "");
  const LIB = /pexels|pixabay|videvo|mixkit|coverr|unsplash|shutterstock|getty ?stock|storyblocks/i;
  const stock = new Set(credits.filter((c) => c.kind === "stock" || LIB.test(`${c.source ?? ""} ${c.url ?? ""}`)).map((c) => stem(c.file)));
  const at = mediaAt(job, lengthS);
  return (frame) => at(timeOf(frame)).some((m) => stock.has(stem(m)) || LIB.test(path.basename(m)));
}
