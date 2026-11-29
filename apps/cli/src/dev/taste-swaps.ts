/**
 * Build the face-swap probes for the thumbnail taste (2026-11-29): the same thumbnail layouts with different people
 * pasted over the main face, so taste-fair.ts can show whether who is pictured moves the score. Layouts: the owner's
 * chosen Emma thumbnail, AI tests with invented people and with Emma, and eight of the channel's own thumbnails with a
 * face (read from Reference, never written). Faces: Emma (real frame and AI), the invented people, and the stock faces
 * in out/taste-fair/faces/. Writes out/taste-fair/swaps/ (our workspace; git-ignored). Apple Vision finds the faces.
 *   OPUMIA_ROOT=… npx tsx apps/cli/src/dev/taste-swaps.ts
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const root = process.env.OPUMIA_ROOT ?? process.cwd();
const code = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../../../..");
const out = path.join(root, "out", "taste-fair");
const ai = path.join(root, "out", "ai-thumb-test");
const thumbs = readFileSync(path.join(root, "data", "reference-index", "thumbs.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as { film: string; file: string });
const ref = (film: string) => path.join(root, "Reference", thumbs.find((t) => t.film === film)!.file);
const targets: Record<string, string> = {
  owner: path.join(root, "out", "hand-emma", "thumbnail_16x9.jpg"),
  g00: path.join(ai, "gen", "g00.jpg"), g08: path.join(ai, "gen", "g08.jpg"), g09: path.join(ai, "gen", "g09.jpg"),
  e00: path.join(ai, "likeness_gen", "e00.jpg"), e10: path.join(ai, "likeness_gen", "e10.jpg"),
  mmCoco: ref("MM-20230116"), mmGucci: ref("MM-20230308"), mmNestle: ref("MM-20220920"), mmPonzi: ref("MM-20221214"),
  mmJPM: ref("MM-20230624"), mmHershey: ref("MM-20230201"), mmBoss: ref("MM-20221209"), mmEiffel: ref("MM-20221231"),
};
const faces: Record<string, string> = {
  emmaReal: path.join(ai, "ref", "emma_2.2.png"), emmaAI: path.join(ai, "likeness_gen", "e10.jpg"), claudia: path.join(ai, "ref", "claudia.png"),
  nurseW: path.join(ai, "gen", "g00.jpg"), ponziM: path.join(ai, "gen", "g08.jpg"), oldM: path.join(ai, "gen", "g09.jpg"),
};
const fd = path.join(out, "faces");
if (existsSync(fd)) for (const f of readdirSync(fd).filter((x) => /\.(jpe?g|png)$/i.test(x))) faces[f.replace(/\.[^.]+$/, "")] = path.join(fd, f);
const missing = [...Object.values(targets), ...Object.values(faces)].filter((f) => !existsSync(f));
if (missing.length) throw new Error(`missing: ${missing.join(", ")}`);

const bin = path.join(root, "data", ".cache", "taste", "faces");
mkdirSync(path.dirname(bin), { recursive: true });
if (!existsSync(bin)) {
  const c = spawnSync("swiftc", ["-O", path.join(code, "tools", "taste", "faces.swift"), "-o", bin], { encoding: "utf8" });
  if (c.status !== 0) throw new Error(`swiftc: ${c.stderr.slice(-300)}`);
}
const files = [...new Set([...Object.values(targets), ...Object.values(faces)])];
const det = spawnSync(bin, files, { encoding: "utf8", maxBuffer: 16 << 20 });
if (det.status !== 0) throw new Error(`faces: ${det.stderr.slice(-300)}`);
const boxes = new Map(det.stdout.trim().split("\n").map((l) => JSON.parse(l) as { file: string; faces: number[][] }).map((r) => [r.file, r.faces]));
const largest = (f: string) => { const b = (boxes.get(f) ?? []).sort((a, c) => c[2]! * c[3]! - a[2]! * a[3]!)[0]; if (!b) throw new Error(`no face found in ${f}`); return b; };
const spec = {
  out: path.join(out, "swaps"),
  targets: Object.entries(targets).map(([name, file]) => ({ name, file, box: largest(file) })),
  faces: Object.entries(faces).map(([name, file]) => ({ name, file, box: largest(file) })),
};
const py = process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts", "venv", "bin", "python");
const r = spawnSync(py, ["-I", path.join(code, "tools", "taste", "face_swap.py")], { input: JSON.stringify(spec), encoding: "utf8" });
if (r.status !== 0) throw new Error(`face_swap.py: ${r.stderr.slice(-400)}`);
console.log(`${spec.targets.length} layouts × ${spec.faces.length} faces → ${spec.out}`);
