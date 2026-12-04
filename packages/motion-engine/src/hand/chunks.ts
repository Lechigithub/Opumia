// The scene-level render cache (2026-12-02): a full-film render is made of chunks cut at scene starts; each chunk is
// keyed by everything its frames depend on, an unchanged chunk is reused, and the chunks are joined losslessly
// (stream copy, concat demuxer) into the same draft.mp4 / picture.mp4 a one-pass render writes. Why: a fix to one scene
// cost a full draft render (~11 min) and the final render 35–45 min on the one Mac — the owner wants minutes.
//
// Correct whatever the transitions: every chunk renders the WHOLE composition over its frame range, so a frame inside
// a crossfade, whip or torn-in shot is drawn exactly as the one-pass render draws it. The cut points only decide what
// a chunk depends on; nothing has to avoid them.
//
// What a chunk depends on (its key):
//   - global: the render settings (size, fps, length, scale, crf, codec, Remotion version, this file's format), every
//     source file the composition imports that is not one scene's own (src/index.ts → Root → Film → world, U.tsx …),
//     the shared craft components (packages/motion-engine/src/remotion/), and the media those name;
//   - Film.tsx with every single-line scene element whose window (± a margin for lead-ins, tears and whips) misses the
//     chunk replaced by a placeholder: `<Sequence from={N} durationInFrames={M}…>` (agent films, frames) or
//     `<S a={x} b={y}…>` (hand films, seconds);
//   - the files only those scene lines import (agent films: src/scenes/sNN.tsx and what it imports alone), and the
//     media (public/, size|mtime) their code names — by path, by stem (V("clip") → v/clip.mp4) or by a template
//     prefix (`img/c_tk_${i}.jpg` → img/c_tk_*).
// A picture whose name never appears in the code cannot be tracked: render with --fresh after swapping such a file.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

/** Bump when the chunk format or what a key covers changes: every cached chunk is then re-rendered once. */
export const CHUNK_FORMAT = 1;
const FPS = 24;
const CODE = /\.(tsx?|jsx?|json|css)$/;
const BACKUP = /\.(v\d+|bak|old)\.(tsx?|jsx?)$|\.(before|split|smooth)[\w-]*\.tsx?$/;

export interface Window { line: number; from: number; to: number }
export interface Chunk { i: number; from: number; to: number }  // frames [from, to)
export interface RenderSettings { width: number; height: number; fps: number; durationInFrames: number; scale: number; crf: number; codec: string; remotion: string; host?: string; colorSpace?: string }

/** The single-line scene elements of Film.tsx and the frames each covers (± marginS for what reaches past its window). */
export function filmWindows(filmCode: string, marginS = 1): Window[] {
  const out: Window[] = [];
  filmCode.split("\n").forEach((l, line) => {
    const t = l.trim();
    // one element, opened and closed on this line
    const open = /^<([A-Z]\w*)\b/.exec(t);
    if (!open || !(t.endsWith(`</${open[1]}>`) || t.endsWith("/>"))) return;
    const seq = /^<\w+\b[^>]*?\bfrom=\{(\d+)\}[^>]*?\bdurationInFrames=\{(\d+)\}/.exec(t);
    const ab = /^<\w+\b[^>]*?\ba=\{([\d.]+)\}[^>]*?\bb=\{([\d.]+)\}/.exec(t);
    let from: number, to: number;
    if (seq) { from = Number(seq[1]); to = from + Number(seq[2]); }
    else if (ab) { from = Math.round(Number(ab[1]) * FPS); to = Math.round(Number(ab[2]) * FPS); }
    else return;
    const m = Math.round(marginS * FPS);
    out.push({ line, from: from - m, to: to + m });
  });
  return out;
}

/** Cut the film into chunks at scene starts, each at least minS long (the last one may be shorter only when the film is). */
export function chunkPlan(filmCode: string, durationInFrames: number, o: { minS?: number; fallbackS?: number } = {}): Chunk[] {
  const minF = Math.round((o.minS ?? 8) * FPS), fallF = Math.round((o.fallbackS ?? 15) * FPS);
  // scene starts (without the margin): where one scene hands over to the next
  const starts = [...new Set(filmWindows(filmCode, 0).map((w) => w.from).filter((f) => f > 0 && f < durationInFrames))].sort((a, b) => a - b);
  const cuts = starts.length ? starts : Array.from({ length: Math.ceil(durationInFrames / fallF) - 1 }, (_, k) => (k + 1) * fallF);
  const out: Chunk[] = [];
  let from = 0;
  for (const c of cuts) if (c - from >= minF && durationInFrames - c >= minF) { out.push({ i: out.length, from, to: c }); from = c; }
  out.push({ i: out.length, from, to: durationInFrames });
  return out;
}

const sha = (...parts: Array<string | Buffer>) => { const h = createHash("sha256"); for (const p of parts) h.update(p).update("\0"); return h.digest("hex").slice(0, 20); };

/** Local imports of a piece of code: identifiers and the resolved file. */
function imports(file: string, code: string): Array<{ names: string[]; file: string }> {
  const out: Array<{ names: string[]; file: string }> = [];
  for (const m of code.matchAll(/import\s+(?:type\s+)?([\s\S]*?)\s+from\s+["']([^"']+)["']/g)) {
    const spec = m[2]!;
    if (!spec.startsWith(".")) continue;
    const r = resolveLocal(path.dirname(file), spec);
    if (!r) continue;
    const names = [...m[1]!.matchAll(/(?:\bas\s+)?([A-Za-z_$][\w$]*)/g)].map((x) => x[1]!).filter((n) => !["as", "type"].includes(n));
    out.push({ names, file: r });
  }
  for (const m of code.matchAll(/(?:^|[^\w.])(?:import|require)\(\s*["']([^"']+)["']\s*\)/g)) { const r = m[1]!.startsWith(".") ? resolveLocal(path.dirname(file), m[1]!) : null; if (r) out.push({ names: [], file: r }); }
  return out;
}
function resolveLocal(dir: string, spec: string): string | null {
  const base = path.resolve(dir, spec);
  for (const c of [base, ...[".tsx", ".ts", ".jsx", ".js", ".json"].map((e) => base + e), ...["index.tsx", "index.ts"].map((e) => path.join(base, e))]) if (existsSync(c) && statSync(c).isFile()) return c;
  return null;
}
/** Every file a set of roots imports, transitively (only files with code extensions, backups never). */
function closure(roots: string[], skip: Set<string> = new Set()): Set<string> {
  const seen = new Set<string>(), todo = [...roots];
  while (todo.length) {
    const f = todo.pop()!;
    if (seen.has(f) || skip.has(f) || !CODE.test(f) || BACKUP.test(f)) continue;
    seen.add(f);
    if (/\.json$/.test(f)) continue;
    for (const i of imports(f, readFileSync(f, "utf8"))) todo.push(i.file);
  }
  return seen;
}

/** Media in public/ a piece of code names: by path, by stem, or by a template-literal prefix. */
export function mediaNamed(publicFiles: string[], code: string): string[] {
  const stems = new Set<string>([...code.matchAll(/[A-Za-z0-9_][\w.-]*/g)].map((m) => m[0]));
  // `img/c_tk_${i}.jpg` names every img/c_tk_* file; `v/${src}.mp4` names none by itself (its stem is in the call)
  const prefixes = [...code.matchAll(/`([^`$]*)\$\{/g)].map((m) => m[1]!).filter((p) => p.replace(/^.*\//, "").length >= 3);
  return publicFiles.filter((rel) => {
    const stem = path.basename(rel).replace(/\.\w+$/, "");
    if (code.includes(rel) || stems.has(stem) || stems.has(path.basename(rel))) return true;
    return prefixes.some((p) => rel.startsWith(p) || (!p.includes("/") && path.basename(rel).startsWith(p)));
  });
}

function publicList(job: string): string[] {
  const out: string[] = [], root = path.join(job, "public");
  const walk = (d: string, rel: string) => { if (!existsSync(d)) return; for (const e of readdirSync(d, { withFileTypes: true })) { if (e.name.startsWith(".")) continue; const r = rel ? `${rel}/${e.name}` : e.name; if (e.isDirectory()) walk(path.join(d, e.name), r); else out.push(r); } };
  walk(root, "");
  return out.sort();
}
const mediaStamp = (job: string, rels: string[]) => rels.map((r) => { try { const s = statSync(path.join(job, "public", r)); return `${r}:${s.size}:${Math.round(s.mtimeMs)}`; } catch { return `${r}:missing`; } }).join("\n");

const WALKS = /Object\.(keys|values|entries|fromEntries)\(|\bfor\s*\([^)]*\sin\s/;
/** A flat JSON object whose every key is a media path, or null. */
function mediaTable(text: string): Record<string, unknown> | null {
  try { const t = JSON.parse(text) as unknown; return t && typeof t === "object" && !Array.isArray(t) && Object.keys(t).length > 0 && Object.keys(t).every((k) => /^[\w./ -]+\.(mp4|webm|mov|jpe?g|png|webp)$/i.test(k)) ? t as Record<string, unknown> : null; } catch { return null; }
}

export interface KeyedChunk extends Chunk { key: string; scenes: number; media: number; files: string[] }

/** Each chunk's key: a hash of everything its frames depend on (see the head of this file). */
export function chunkKeys(job: string, chunks: Chunk[], settings: RenderSettings, o: { craftDir?: string; marginS?: number; entry?: string } = {}): KeyedChunk[] {
  const src = path.join(job, "src"), filmFile = path.join(src, "Film.tsx");
  const entry = path.resolve(job, o.entry ?? path.join("src", "index.ts"));
  const film = existsSync(filmFile) ? readFileSync(filmFile, "utf8") : "";
  const lines = film.split("\n");
  const windows = filmWindows(film, o.marginS ?? 1);
  const winLine = new Set(windows.map((w) => w.line));
  // Film.tsx's local imports: a file is one scene's own when its names are used only inside scene lines
  const own = new Map<string, number[]>();  // file → the scene lines that use it
  const filmImports = existsSync(filmFile) ? imports(filmFile, film) : [];
  for (const imp of filmImports) {
    if (!imp.names.length) continue;
    const used = (n: string) => { const re = new RegExp(`(?<![\\w$.])${n.replace(/\$/g, "\\$")}(?![\\w$])`); return lines.map((l, k) => (re.test(l) && !/^\s*import\b/.test(l) ? k : -1)).filter((k) => k >= 0); };
    const at = imp.names.flatMap(used);
    if (at.length && at.every((k) => winLine.has(k))) own.set(imp.file, [...new Set(at)]);
  }
  // the global files: everything the entry reaches without going through a scene's own file; Film.tsx is split below
  const global = closure([entry], new Set([filmFile]));
  for (const imp of filmImports) if (!own.has(imp.file)) for (const f of closure([imp.file], new Set([filmFile]))) global.add(f);
  for (const f of [...own.keys()]) if (global.has(f)) own.delete(f);  // a shared file reaches it: it is global
  // a scene's own file imports: what it alone reaches (a shared file it also reaches is global already)
  const ownClosure = new Map([...own.keys()].map((f) => [f, [...closure([f], global)].sort()]));
  const craftDir = o.craftDir;
  const craft = craftDir && existsSync(craftDir) ? readdirSync(craftDir, { recursive: true }).map(String).filter((f) => /\.(tsx?|css)$/.test(f)).sort().map((f) => path.join(craftDir, f)) : [];
  const pub = publicList(job);
  const filmShared = lines.filter((_, k) => !winLine.has(k)).join("\n");
  // a JSON table keyed by media path (clip lengths, brightness) names every clip of the film: each chunk depends only on the
  // rows of the media it shows (hand Chinese cars: swapping one clip redrew all 73 chunks, 20 minutes a time). Only where the
  // film's own shared code never walks a table whole.
  const walks = [...global].some((f) => /\.[jt]sx?$/.test(f) && WALKS.test(readFileSync(f, "utf8"))) || WALKS.test(film);
  const tables = new Map<string, Record<string, unknown>>();
  if (!walks) for (const f of global) { const t = /\.json$/.test(f) ? mediaTable(readFileSync(f, "utf8")) : null; if (t) tables.set(f, t); }
  const rows = (media: string[]) => [...tables].sort().map(([f, t]) => path.relative(job, f) + JSON.stringify(media.map((m) => [m, t[m] ?? null]))).join("\n");
  for (const f of tables.keys()) global.delete(f);
  const globalCode = [...global].sort().map((f) => readFileSync(f, "utf8")).join("\n") + "\n" + filmShared;
  const globalMedia = mediaNamed(pub, globalCode);
  const globalKey = sha(JSON.stringify({ CHUNK_FORMAT, ...settings }), rows(globalMedia), ...[...global].sort().flatMap((f) => [path.relative(job, f), readFileSync(f)]), ...craft.flatMap((f) => [path.basename(f), readFileSync(f)]), mediaStamp(job, globalMedia));
  return chunks.map((c) => {
    const inside = windows.filter((w) => w.from < c.to && w.to > c.from).map((w) => w.line);
    const inSet = new Set(inside);
    // Film.tsx as this chunk sees it: scene lines elsewhere collapse to one placeholder per run
    const view: string[] = [];
    lines.forEach((l, k) => { if (winLine.has(k) && !inSet.has(k)) { if (view.at(-1) !== "…") view.push("…"); } else view.push(l); });
    const files = [...own].filter(([, at]) => at.some((k) => inSet.has(k))).flatMap(([f]) => ownClosure.get(f) ?? []);
    const code = inside.map((k) => lines[k]).join("\n") + "\n" + files.map((f) => readFileSync(f, "utf8")).join("\n");
    const media = mediaNamed(pub, code);
    return { ...c, key: sha(globalKey, String(c.from), String(c.to), view.join("\n"), ...files.flatMap((f) => [path.relative(job, f), readFileSync(f)]), rows(media), mediaStamp(job, media)), scenes: inside.length, media: media.length, files: [...new Set([...globalMedia, ...media])] };
  });
}
