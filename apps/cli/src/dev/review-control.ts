// Can the review's judges be trusted? A real channel film poses as "ours" beside our last film: it must win (a judge that prefers
// our film to the channel's own, with another channel film as the standard, judges something else). Prints packets and their key.
//   npx tsx apps/cli/src/dev/review-control.ts <job> [--poser 20230624]
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { refFilmsForBlind } from "../film-agent/blind.js";
import { channelFilm, reviewPackets } from "../film-agent/review.js";
import { spawnSync } from "node:child_process";
const root = process.cwd(), job = path.resolve(process.argv[2]!), p = process.argv.includes("--poser") ? process.argv[process.argv.indexOf("--poser") + 1]! : "";
const std = channelFilm(root, job)!, f = refFilmsForBlind(root).reverse().find((x) => x.mp4 !== std.file && x.folder.startsWith(p))!;
const length = Number(spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f.mp4], { encoding: "utf8" }).stdout);
const words = (JSON.parse(readFileSync(path.join(path.dirname(f.mp4), "pretrain.json"), "utf8")) as { words: Array<{ word: string; start: number; end: number }> }).words;
const ps = reviewPackets({ root, job, film: f.mp4, as: { ours: { file: f.mp4, words, length } }, log: (s) => console.log(s) });
writeFileSync(path.join(path.dirname(ps[0]!.dir), "key.json"), JSON.stringify({ poser: f.folder, standard: path.basename(path.dirname(std.file)), keys: ps.map((x) => x.key) }, null, 1));
console.log(`poser: ${f.folder}; standard: ${path.basename(path.dirname(std.file))}\n${ps.map((x) => `${x.dir} (${readdirSync(x.dir).length} files)`).join("\n")}`);
