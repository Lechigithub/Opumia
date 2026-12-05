// film-tools: the commands the film agent runs from its shell (the hand-film tools of 2026-11-25/26, packaged).
// Every command works inside the film's workspace (FILM_JOB) and records what it brings in (credits.json,
// fair-use.json), so the gate can prove every picture's source. No Claude API calls here except where noted.
//   npx tsx apps/cli/src/film-agent/tools.ts <command> … (the runner puts a `film-tools` wrapper on the agent's PATH)
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync, appendFileSync, statSync } from "node:fs";
import path from "node:path";
import { frameOf } from "./plan.js";

const ROOT = process.env.OPUMIA_ROOT ?? process.cwd();
// the agents' shell carries no stock or voice keys: film-tools loads them into its own process (the platform's loader)
{ const { loadKeys } = await import("../keys.js"); loadKeys(ROOT); }
const JOB = process.env.FILM_JOB ? path.resolve(process.env.FILM_JOB) : process.cwd();
const CHANNEL = process.env.FILM_CHANNEL ?? "magnates-media";
// a scene builder (parallel film agent) works in scene mode: its downloads, credits and names are its own, so builders
// running at the same time never write the same file
const SCENE = process.env.FILM_SCENE && /^s\d{2}$/.test(process.env.FILM_SCENE) ? process.env.FILM_SCENE : undefined;
const WS = SCENE ? path.join(JOB, "downloads", SCENE) : JOB;
const FR = frameOf(JOB);
const nm = (name: string) => (SCENE && !name.startsWith(`${SCENE}_`) ? `${SCENE}_${name}` : name);
const ledger = (kind: "credits" | "fair-use") => (SCENE ? path.join(JOB, kind, `${SCENE}.json`) : path.join(JOB, `${kind}.json`));
const REF_DIR = path.join(ROOT, "Reference", "MagnatesMedia");
const PY = process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts", "venv", "bin", "python");
const [cmd, ...args] = process.argv.slice(2);
const flag = (k: string) => args.includes(k);
const opt = (k: string) => (args.includes(k) ? args[args.indexOf(k) + 1] : undefined);
const pos = () => args.filter((a, i) => !a.startsWith("--") && !(i > 0 && args[i - 1]!.startsWith("--") && !["--film"].includes(args[i - 1]!)));
const sh = (bin: string, a: string[], o: { env?: Record<string, string>; quiet?: boolean } = {}) => {
  const r = spawnSync(bin, a, { cwd: ROOT, env: { ...process.env, ...(o.env ?? {}) }, encoding: "utf8", maxBuffer: 1 << 28 });
  if (!o.quiet) process.stdout.write((r.stdout ?? "") + (r.status ? (r.stderr ?? "").slice(-3000) : ""));
  // a failed step fails the command (2026-12-02: a draft render crashed — "Page crashed!" — and film-tools exited 0, so a
  // chain mixed and measured the previous draft)
  if (r.status !== 0 && !process.exitCode) process.exitCode = r.status ?? 1;
  return r;
};
const tsx = (script: string, a: string[], env: Record<string, string> = {}) => sh("npx", ["tsx", path.join(ROOT, script), ...a], { env });
const ensure = (d: string) => (mkdirSync(d, { recursive: true }), d);
const jread = <T>(f: string, d: T): T => { try { return JSON.parse(readFileSync(f, "utf8")) as T; } catch { return d; } };
const credit = (e: { file: string; kind: string; source: string; url?: string; license: string; note?: string }) => {
  const f = ledger("credits");
  mkdirSync(path.dirname(f), { recursive: true });
  const all = jread<Array<typeof e>>(f, []).filter((x) => x.file !== e.file);
  writeFileSync(f, JSON.stringify([...all, e], null, 1));
};
const fairUse = (e: { file: string; kind: "press" | "film"; video: string; title: string; channel: string; inS: number; seconds: number }) => {
  const f = ledger("fair-use");
  mkdirSync(path.dirname(f), { recursive: true });
  const all = jread<Array<typeof e>>(f, []).filter((x) => x.file !== e.file);
  writeFileSync(f, JSON.stringify([...all, e], null, 1));
};
/** The no-repeats register: what the OTHER scenes have already brought in (their ledgers). */
const others = <T>(kind: "credits" | "fair-use"): T[] => {
  const dir = path.join(JOB, kind);
  return existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".json") && f !== `${SCENE}.json`).flatMap((f) => jread<T[]>(path.join(dir, f), []).map((x) => ({ ...x, scene: f.replace(/\.json$/, "") }))) : [];
};
/** The referee's held-back films (data/referee/<channel>.json): never shown to an agent, so the referee's test stays
 *  clean. Reference folders are "YYYYMMDD - title", film ids "MM-YYYYMMDD". */
const HELD = new Set((jread<{ holdout?: string[] }>(path.join(ROOT, "data", "referee", `${CHANNEL}.json`), {}).holdout ?? []).map((id) => id.replace(/^[A-Z]+-/, "")));
export const refFilms = (): string[] => (existsSync(REF_DIR) ? readdirSync(REF_DIR).filter((d) => /^\d{8} - /.test(d) && !HELD.has(d.slice(0, 8))).sort() : []);
const dur = (f: string) => Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).toString().trim() || 0);

/** What the channel put on screen under lines like this one: its labelled shots, narrowed by shared words (free), then
 *  the nearest in meaning and role (one small Haiku call); a frame of each, on one sheet, and how each was built. */
async function refSimilar(line: string, n: number) {
  if (!line.trim()) { console.log('film-tools ref similar "<a line of your narration>"'); return; }
  const stop = new Set("the a an and or of to in on for with that this was were is are it its his her their they he she we you i at by from as be been but not so then than into about over after before".split(" "));
  const toks = (s: string) => s.toLowerCase().replace(/[^a-z0-9$%€£ ]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !stop.has(w));
  const q = new Set(toks(line));
  const shots: Array<{ film: string; t0: number; t1: number; line: string; picture: string; overlay: string; motion: number; textArea: number; transitionIn: string }> = [];
  const allowed = new Set(refFilms().map((f) => f.slice(0, 8)));
  for (const l of readFileSync(path.join(ROOT, "data", "reference-index", "shots.jsonl"), "utf8").split("\n")) {
    if (!l.includes(`"channel":"${CHANNEL}"`)) continue;
    const s = JSON.parse(l) as (typeof shots)[number] & { channel: string };
    if (allowed.has(s.film.replace(/^[A-Z]+-/, "")) && s.line && s.line.split(" ").length >= 4) shots.push(s);
  }
  const df = new Map<string, number>();
  for (const s of shots) for (const w of new Set(toks(s.line))) df.set(w, (df.get(w) ?? 0) + 1);
  const scored = shots.map((s, i) => ({ i, v: [...new Set(toks(s.line))].reduce((t, w) => t + (q.has(w) ? Math.log(shots.length / (df.get(w) ?? 1)) : 0), 0) })).sort((a, b) => b.v - a.v);
  // the word match narrows; a spread of story roles is kept even when few words match
  const pool = [...scored.slice(0, 45), ...scored.slice(45).filter((_, k) => k % Math.max(1, Math.floor(scored.length / 15)) === 0).slice(0, 15)].map((x) => shots[x.i]!);
  const { nearestByMeaning } = await import("@opumia/agents");
  const pick = await nearestByMeaning(`a documentary narration line: "${line}"`, pool.map((s) => `"${s.line}" → shown as ${s.picture}${s.overlay !== "none" ? ` + ${s.overlay}` : ""}`), Math.min(n, pool.length), "real shot").catch(() => pool.slice(0, n).map((_, k) => k));
  const out = ensure(path.join(WS, "downloads", "ref-similar"));
  const tag = createHashShort(line);
  const frames: string[] = [];
  for (const [k, idx] of pick.entries()) {
    const s = pool[idx]!;
    const folder = refFilms().find((f) => f.startsWith(s.film.replace(/^[A-Z]+-/, "")));
    const mp4 = folder ? readdirSync(path.join(REF_DIR, folder)).find((f) => f.endsWith(".mp4")) : undefined;
    const fr = path.join(out, `${tag}_${k + 1}.jpg`);
    if (folder && mp4 && !existsSync(fr)) spawnSync("ffmpeg", ["-v", "error", "-y", "-ss", ((s.t0 + s.t1) / 2).toFixed(2), "-i", path.join(REF_DIR, folder, mp4), "-frames:v", "1", "-vf", "scale=640:-2", fr]);
    if (existsSync(fr)) frames.push(fr);
    console.log(`${k + 1}. ${folder ?? s.film} at ${s.t0.toFixed(1)}–${s.t1.toFixed(1)} s — "${s.line.slice(0, 140)}"\n   shown as: ${s.picture}${s.overlay !== "none" ? ` + ${s.overlay}` : ", nothing laid over it"}; motion ${Math.round(s.motion)}; words on ${Math.round(s.textArea * 100)} % of the frame; enters by ${s.transitionIn}\n   frame: ${fr}`);
  }
  if (frames.length > 1) {
    const sheet = path.join(out, `${tag}_sheet.jpg`);
    spawnSync("ffmpeg", ["-v", "error", "-y", ...frames.flatMap((f) => ["-i", f]), "-filter_complex", `${frames.map((_, k) => `[${k}:v]scale=640:360:force_original_aspect_ratio=decrease,pad=640:360:(ow-iw)/2:(oh-ih)/2[f${k}]`).join(";")};${frames.map((_, k) => `[f${k}]`).join("")}xstack=inputs=${frames.length}:layout=${frames.map((_, k) => `${(k % 3) * 640}_${Math.floor(k / 3) * 360}`).join("|")}`, "-frames:v", "1", sheet]);
    if (existsSync(sheet)) console.log(`sheet (in the order above, 3 per row): ${sheet}`);
  }
  console.log("Read the sheet; build your scene the way the channel did it, with this film's own material. Watch a moment with film-tools ref watch.");
}
const createHashShort = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36);

/** Real examples of a technique from the channel's craft inventory: its definition and the stretches where it is seen. */
function refTechnique(q: string, n: number) {
  const dir = path.join(ROOT, "data", "technique-inventory", CHANNEL);
  const tax = jread<Array<{ id: string; name: string; category: string; definition: string; seeIn?: string }>>(path.join(dir, "taxonomy.json"), []);
  const rows = jread<Array<{ film: string; fromS: number; words: string; sheet: string; seen: Record<string, number> }>>(path.join(dir, "rows.json"), []);
  if (!q.trim()) { console.log(`${tax.length} techniques:\n${tax.map((t) => `${t.id} — ${t.name} (${t.category})`).join("\n")}`); return; }
  const qt = q.toLowerCase().split(/\W+/).filter((w) => w.length > 2);
  const best = tax.map((t) => ({ t, v: t.id === q ? 99 : qt.filter((w) => `${t.id} ${t.name} ${t.definition}`.toLowerCase().includes(w)).length })).sort((a, b) => b.v - a.v).filter((x) => x.v > 0).slice(0, 3);
  if (!best.length) { console.log(`no technique matches "${q}" — film-tools ref technique (no words) lists them all`); return; }
  const allowed = new Set(refFilms().map((f) => f.slice(0, 8)));
  for (const { t } of best) {
    const ex = rows.filter((r) => (r.seen[t.id] ?? 0) > 0 && allowed.has(r.film.replace(/^[A-Z]+-/, ""))).sort((a, b) => (b.seen[t.id] ?? 0) - (a.seen[t.id] ?? 0)).slice(0, n);
    console.log(`\n${t.id} — ${t.name} (${t.category})\n  ${t.definition}${t.seeIn ? `\n  look for: ${t.seeIn}` : ""}\n  seen in ${rows.filter((r) => (r.seen[t.id] ?? 0) > 0).length} of ${rows.length} measured stretches of the channel`);
    for (const r of ex) console.log(`  - ${refFilms().find((f) => f.startsWith(r.film.replace(/^[A-Z]+-/, ""))) ?? r.film} at ${r.fromS.toFixed(0)} s: "${r.words.slice(0, 100)}…"\n    sheet: ${r.sheet}  (watch it: film-tools ref watch "${r.film.replace(/^[A-Z]+-/, "")}" ${Math.floor(r.fromS)} ${Math.floor(r.fromS) + 10} --fps 12)`);
  }
}

/** The judges' packets, and what the scorer needs to read their answers. */
function writePackets(ps: Array<{ dir: string; key: Record<string, string> }>, film: string, kind: "film" | "sample") {
  ensure(path.join(JOB, "review"));
  writeFileSync(path.join(JOB, "review", "asked.json"), JSON.stringify({ film, kind, packets: ps.map((p) => ({ key: p.key })) }, null, 1));
  console.log(`${ps.length} packets, one judge each (agent type Explore, told only: read JUDGE.md in its folder and do what it says):\n${ps.map((p) => p.dir).join("\n")}\nSave each answer, then: film-tools review-score <answer 1> … <answer 4>`);
}

async function main() {
  switch (cmd) {
    case "help": case undefined: {
      console.log(readFileSync(path.join(ROOT, "apps/cli/src/film-agent/TOOLS.md"), "utf8"));
      return;
    }
    // ---- the reference
    case "ref": {
      const films = refFilms();
      if (args[0] === "list") { films.forEach((f) => console.log(f)); return; }
      if (args[0] === "similar") { await refSimilar(args.slice(1).filter((a, i, xs) => !a.startsWith("--") && xs[i - 1] !== "--n").join(" "), Number(opt("--n") ?? 6)); return; }
      if (args[0] === "technique") { refTechnique(args.slice(1).filter((a, i, xs) => !a.startsWith("--") && xs[i - 1] !== "--n").join(" "), Number(opt("--n") ?? 4)); return; }
      if (args[0] === "watch") {
        const [, q, from = "0", to = "20"] = args;
        const film = films.find((f) => f.toLowerCase().includes(String(q).toLowerCase()));
        if (!film) { console.log(`no reference film matching "${q}" (film-tools ref list)`); return; }
        const mp4 = readdirSync(path.join(REF_DIR, film)).find((f) => f.endsWith(".mp4"))!;
        const out = ensure(path.join(JOB, "watch", `ref-${film.slice(0, 8)}-${from}-${to}`));
        tsx("apps/cli/src/dev/hand/watch.ts", [out, from, to, `ref=${path.join(REF_DIR, film, mp4)}`], { WATCH_FPS: opt("--fps") ?? "6" });
        console.log(`sheets: ${readdirSync(out).filter((f) => f.includes("_v_")).map((f) => path.join(out, f)).join("\n")}`);
        return;
      }
      if (args[0] === "beats") {
        // the twin film's beat map (tools/world/beats.py): cuts, shot length, brightness, faces, words and silences per
        // window — and ours beside it with --ours, the twin's structure scaled to our length
        const film = films.find((f) => f.toLowerCase().includes(String(args[1] ?? "").toLowerCase()));
        if (!film || !args[1]) { console.log(`no reference film matching "${args[1] ?? ""}" (film-tools ref list)`); return; }
        const ours = opt("--ours");
        const r = spawnSync(PY, ["-I", path.join(ROOT, "tools", "world", "beats.py"), path.join(REF_DIR, film), "--win", opt("--win") ?? "20", ...(ours ? ["--ours", path.resolve(JOB, ours)] : [])], { encoding: "utf8", cwd: ROOT, maxBuffer: 1 << 26 });
        console.log((r.stdout || r.stderr).trim());
        return;
      }
      console.log("film-tools ref list | ref watch <name part> <fromS> <toS> [--fps 6|12] | ref beats <name part> [--win 20] [--ours film_16x9.mp4] | ref similar \"<a line of your narration>\" [--n 6] | ref technique \"<technique name or words>\" [--n 4]");
      return;
    }
    case "watch": {
      const [file, from = "0", to = "20"] = args;
      const out = ensure(path.join(JOB, "watch", `ours-${from}-${to}`));
      const labels = [`ours=${path.resolve(JOB, file!)}`];
      const r = opt("--ref");
      if (r) {
        const film = refFilms().find((f) => f.toLowerCase().includes(r.toLowerCase()));
        if (film) labels.push(`ref=${path.join(REF_DIR, film, readdirSync(path.join(REF_DIR, film)).find((f) => f.endsWith(".mp4"))!)}@${opt("--ref-from") ?? "0"}`);
      }
      tsx("apps/cli/src/dev/hand/watch.ts", [out, from, to, ...labels], { WATCH_FPS: opt("--fps") ?? "12" });
      console.log(`sheets in ${out}: ${readdirSync(out).filter((f) => f.includes("_v_")).join(", ")}`);
      return;
    }
    // ---- real news and film scenes
    case "press": {
      const q = args.filter((a) => !a.startsWith("--"))[0]!;
      const film = flag("--film");
      const n = Number(opt("--n") ?? 8);
      const { pressTitleOk, isNewsChannel } = await import("@opumia/resolver");
      const people = (opt("--person") ?? "").split(",").filter(Boolean);
      const world = (opt("--world") ?? "").split(",").filter(Boolean);
      const j = JSON.parse(execFileSync("yt-dlp", ["--no-warnings", "--flat-playlist", "-J", `ytsearch${n + 4}:${q}`], { maxBuffer: 1 << 26 }).toString()) as { entries: Array<{ id: string; title: string; channel?: string; uploader?: string; duration?: number }> };
      const out = ensure(path.join(WS, "downloads", "news"));
      let k = 0;
      for (const e of j.entries) {
        const ch = `${e.channel ?? e.uploader ?? ""}`;
        const ok = film ? /\b(movie|film|scene|clip)\b/i.test(e.title) && !/\b(documentary|explained|essay|reaction|trailer|review)\b/i.test(e.title)
          : people.length ? people.some((p) => pressTitleOk(e, { name: p, type: "person" }, world))
          // a newsroom's report may not name the company in its title ("Do You Need a $400 Juicer?"): it passes when
          // the title shares a word with the search; everything else must pass the press filter
          : [q.split(" ").slice(0, 2).join(" "), ...world].some((w) => pressTitleOk(e, { name: w, type: "company" }, world)) || (isNewsChannel(ch) && !/\b(reaction|reacts|meme|parody)\b/i.test(e.title) && q.toLowerCase().split(/\W+/).filter((w) => w.length > 3).some((w) => e.title.toLowerCase().includes(w.replace(/o$/, ""))));
        if (!ok) continue;
        if (++k > n) break;
        // a low-resolution copy of the first minutes, tiled one frame per 2 s, so you can SEE where the moment is
        const lo = path.join(out, `lo_${e.id}.mp4`), sheet = path.join(out, `strip_${e.id}.jpg`);
        if (!existsSync(lo)) sh("yt-dlp", ["-q", "--no-warnings", "-f", "bv*[height<=360][ext=mp4]/bv*[height<=360]", "--download-sections", "*0-240", "-o", lo, `https://www.youtube.com/watch?v=${e.id}`], { quiet: true });
        if (existsSync(lo) && !existsSync(sheet)) sh("ffmpeg", ["-v", "error", "-y", "-i", lo, "-vf", "fps=1/2,scale=200:-1,tile=10x12", "-frames:v", "1", sheet], { quiet: true });
        console.log(`${e.id} | ${isNewsChannel(ch) ? "[news] " : ""}${ch} | ${Math.round(e.duration ?? 0)} s | ${e.title}${existsSync(sheet) ? `\n   strip (tile i = second 2i): ${sheet}` : ""}`);
      }
      if (!k) console.log("nothing passed the press filters — change the words (a news library's words: the company, the person's role, the event), or try --film for performed scenes");
      return;
    }
    case "clip": {
      const [id, start, len, rawName] = args.filter((a) => !a.startsWith("--") && a !== opt("--crop"));
      const name = nm(rawName!);
      const seconds = Math.min(8.5, Number(len));
      // the same moment of one video may not appear in two scenes (another moment of it may)
      const taken = others<{ video: string; inS: number; seconds: number; scene: string }>("fair-use").find((x) => x.video.includes(String(id)) && Number(start) < x.inS + x.seconds && x.inS < Number(start) + seconds);
      if (taken) { console.log(`${taken.scene} already uses ${id} at ${taken.inS}–${(taken.inS + taken.seconds).toFixed(1)} s — choose another moment (or another video): the same picture twice reads as a repeat`); process.exitCode = 1; return; }
      // a moment a recent film of ours showed is on cooldown (another moment of the same video is not)
      { const { recentPictures, pressMomentUsed } = await import("./register.js"); const hit = pressMomentUsed(recentPictures(ROOT, JOB), String(id), Number(start)); if (hit) { console.log(`a recent film of ours showed this moment (${hit}) — choose another moment or another video`); process.exitCode = 1; return; } }
      if (Number(len) > 8.5) console.log("note: clips are at most 8.5 s (the channel's practice) — cut to 8.5");
      const crop = opt("--crop") ?? "crop=iw:ih:0:0";
      const parts = ensure(path.join(WS, "downloads", "news", "parts")), part = path.join(parts, `${name}_${id}_${start}_${seconds}.mp4`); // a new moment is a new download
      const s = Number(start);
      sh("yt-dlp", ["-q", "--no-warnings", "--no-playlist", "-f", "bv*[height<=1080][ext=mp4]/bv*[height<=1080]", "--download-sections", `*${s}-${s + seconds + 1}`, "-o", part, `https://www.youtube.com/watch?v=${id}`]);
      const outF = path.join(ensure(path.join(JOB, "public", "v")), `${name}.mp4`);
      sh("ffmpeg", ["-v", "error", "-y", "-i", part, "-t", String(seconds), "-an", "-vf", `${crop},scale=${FR.w}:${FR.h}:force_original_aspect_ratio=increase,crop=${FR.w}:${FR.h},fps=24,format=yuv420p`, "-c:v", "libx264", "-crf", "16", outF]);
      const meta = spawnSync("yt-dlp", ["--no-warnings", "--print", "%(title)s|%(channel)s", `https://www.youtube.com/watch?v=${id}`], { encoding: "utf8" }).stdout.trim().split("|");
      fairUse({ file: `v/${name}.mp4`, kind: flag("--film") ? "film" : "press", video: `https://www.youtube.com/watch?v=${id}`, title: meta[0] ?? "", channel: meta[1] ?? "", inS: s, seconds });
      credit({ file: `v/${name}.mp4`, kind: flag("--film") ? "film clip" : "press clip", source: meta[1] ?? "YouTube", url: `https://www.youtube.com/watch?v=${id}&t=${s}s`, license: "Fair use (short muted excerpt under commentary)" });
      console.log(existsSync(outF) ? `public/v/${name}.mp4 (${seconds} s, muted, ${FR.w}×${FR.h} 24 fps) — logged in fair-use.json; look at it before you use it` : "clip failed");
      return;
    }
    case "screenshot": {
      const [url, rawName] = args;
      const name = nm(rawName!);
      const { screenshotPage } = await import("@opumia/resolver");
      const f = path.join(ensure(path.join(JOB, "public", "img")), `${name}.jpg`);
      const by = others<{ url?: string; scene: string }>("credits").find((c) => c.url === url);
      if (by) console.log(`note: ${by.scene} already shows this page — show a different part of it, or another outlet's report`);
      const ok = await screenshotPage(url!, f).catch(() => false);
      if (ok) credit({ file: `img/${name}.jpg`, kind: "article screenshot", source: new URL(url!).hostname, url: url!, license: "Fair use (screenshot of the cited source)" });
      console.log(ok ? `public/img/${name}.jpg — crop the headline block with ffmpeg if needed` : "screenshot failed (paywall or blocked) — try another outlet reporting the same fact");
      return;
    }
    case "commons": {
      const q = args.filter((a) => !a.startsWith("--")).join(" ");
      const UA = { "User-Agent": "OpumiaFilm/1.0 (documentary research)" };
      const s = await (await fetch(`https://commons.wikimedia.org/w/api.php?action=query&list=search&srnamespace=6&srlimit=8&format=json&srsearch=${encodeURIComponent(q)}`, { headers: UA })).json() as { query: { search: Array<{ title: string }> } };
      const out = ensure(path.join(JOB, "public", "img"));
      const recent = (await import("./register.js")).recentPictures(ROOT, JOB);
      for (const hit of s.query.search.slice(0, Number(opt("--n") ?? 5))) {
        await new Promise((r) => setTimeout(r, 1500));
        const d = await (await fetch(`https://commons.wikimedia.org/w/api.php?action=query&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=1920&format=json&titles=${encodeURIComponent(hit.title)}`, { headers: UA })).json() as { query: { pages: Record<string, { imageinfo?: Array<{ thumburl?: string; url: string; descriptionurl: string; extmetadata?: Record<string, { value: string }> }> }> } };
        const ii = Object.values(d.query.pages)[0]?.imageinfo?.[0];
        if (!ii) continue;
        const by = others<{ url?: string; scene: string }>("credits").find((c) => c.url === ii.descriptionurl);
        if (by) { console.log(`(skipped: ${hit.title} is already in ${by.scene})`); continue; }
        if (recent.has(ii.descriptionurl.replace(/[?#].*$/, ""))) { console.log(`(skipped: ${hit.title} — a recent film of ours used it)`); continue; }
        const name = nm(`commons_${hit.title.slice(5).replace(/[^A-Za-z0-9]+/g, "_").slice(0, 50)}${/\.png/i.test(ii.thumburl ?? ii.url) ? ".png" : ".jpg"}`);
        const f = path.join(out, name);
        if (!existsSync(f)) writeFileSync(f, Buffer.from(await (await fetch(ii.thumburl ?? ii.url, { headers: UA })).arrayBuffer()));
        const lic = ii.extmetadata?.LicenseShortName?.value ?? "see source";
        credit({ file: `img/${name}`, kind: "photo", source: "Wikimedia Commons", url: ii.descriptionurl, license: lic, note: (ii.extmetadata?.Artist?.value ?? "").replace(/<[^>]+>/g, "").slice(0, 100) });
        console.log(`public/img/${name} | ${lic} | ${hit.title}`);
      }
      return;
    }
    case "stock": {
      const qs = args.filter((a) => !a.startsWith("--"));
      tsx("apps/cli/src/dev/hand/stock-look.ts", [ensure(WS), ...qs], flag("--image") ? { KIND: "image" } : {});
      console.log(`sheets: ${path.join(WS, "downloads", "stock-look")}/sheet_*.jpg (4 per row; the .json beside each sheet gives the key at every position)`);
      return;
    }
    case "stock-get": {
      const used = new Map(others<{ file: string; scene: string }>("credits").map((c) => [path.basename(c.file), c.scene]));
      const clash = args.filter((k) => used.has(k));
      if (clash.length) { console.log(`already used by another scene: ${clash.map((k) => `${k} (${used.get(k)})`).join(", ")} — choose other candidates`); process.exitCode = 1; return; }
      {
        // stock a recent film of ours used is on cooldown
        const recent = (await import("./register.js")).recentPictures(ROOT, JOB);
        const before = jread<Record<string, { pageUrl: string }>>(path.join(WS, "downloads", "stock-look", "candidates.json"), {});
        const cool = args.filter((k) => before[k] && recent.has(before[k]!.pageUrl.replace(/[?#].*$/, "")));
        if (cool.length) { console.log(`a recent film of ours used ${cool.join(", ")} — choose other candidates`); process.exitCode = 1; return; }
      }
      tsx("apps/cli/src/dev/hand/stock-get.ts", [ensure(WS), ...args]);
      const cat = jread<Record<string, { provider: string; pageUrl: string; license: string; attributionText?: string }>>(path.join(WS, "downloads", "stock-look", "candidates.json"), {});
      for (const k of args) { const c = cat[k]; if (c) credit({ file: `${path.relative(JOB, path.join(WS, "downloads", "stock"))}/${k}`, kind: "stock", source: c.provider, url: c.pageUrl, license: c.license, note: c.attributionText }); }
      console.log(`downloaded to ${path.relative(JOB, path.join(WS, "downloads", "stock"))}/ — LOOK at each one (ffmpeg a frame) before copying it into public/v/${SCENE ? ` (name it ${SCENE}_<key>.mp4)` : ""}`);
      return;
    }
    case "films": {
      const q = args.filter((a, i) => !a.startsWith("--") && !(i > 0 && args[i - 1] === "--n"));
      sh(PY, ["-I", path.join(ROOT, "apps/cli/src/dev/hand/film-search.py"), ensure(path.join(WS, "downloads", "films")), ...q, "--n", opt("--n") ?? "12"]);
      console.log("public-domain feature films (Library/footage). Cut with ffmpeg from the Library file (read-only) into public/v/, then credit it: film-tools credit <file> film \"<film title> (public domain)\"");
      return;
    }
    case "credit": {
      const [file, kind, source, url = ""] = args.filter((a, i) => !a.startsWith("--") && !(i > 0 && args[i - 1] === "--license"));
      credit({ file: file!, kind: kind!, source: source!, url, license: opt("--license") ?? "see source" });
      console.log(`credited ${file}`);
      return;
    }
    case "cutout": {
      const [inp, outp] = args;
      const { removeBackground } = await import("@opumia/senses");
      const r = await removeBackground(path.resolve(JOB, inp!), path.resolve(JOB, outp!), path.join(ROOT, "data"));
      console.log(`${outp} (subject box ${JSON.stringify((r as { box?: number[] }).box ?? [])})`);
      return;
    }
    case "depth": {
      const [inp, outp] = args;
      sh(PY, ["-I", path.join(ROOT, "tools/depth/depth.py"), path.resolve(JOB, inp!), path.resolve(JOB, outp!)]);
      return;
    }
    // ---- build, look, mix
    case "render": {
      // a scene builder renders its own scene through its own entry (film seconds in, its own stills folder)
      const sc = opt("--scene") ?? SCENE;
      if (sc) {
        const { readPlan, sceneWindow } = await import("./plan.js");
        const plan = readPlan(JOB), i = plan?.scenes.findIndex((x) => x.id === sc) ?? -1;
        if (!plan || i < 0) { console.log(`no scene ${sc} in plan.json`); process.exitCode = 1; return; }
        const len = jread<{ seconds: number }>(path.join(JOB, "src", "length.json"), { seconds: 0 }).seconds;
        const w = sceneWindow(plan, i, len);
        const rest = args.filter((a, k) => a !== "--scene" && args[k - 1] !== "--scene");
        const media = !rest.includes("--stills");
        tsx("packages/motion-engine/src/hand/render-film.ts", [JOB, "--entry", path.join("src", "entries", `${sc}.tsx`), "--offset", String(w.startS), "--stills-dir", path.join("stills", sc), ...(media ? ["--out", `scene_${sc}.mp4`, "--concurrency", "3"] : []), ...rest]);
        console.log(`(${sc} is mounted ${w.startS.toFixed(2)}–${(w.startS + w.frames / 24).toFixed(2)} s; times are film seconds)`);
        return;
      }
      tsx("packages/motion-engine/src/hand/render-film.ts", [JOB, ...args]);
      return;
    }
    case "referee": {
      // the platform's own judge of whether this looks like the channel (proven on held-back channel films)
      const { refereeScore } = await import("../referee/score.js");
      const sc = opt("--scene") ?? SCENE;
      const reference = path.resolve(ROOT, process.env.OPUMIA_REFERENCE_DIR ?? "Reference");
      let v: Awaited<ReturnType<typeof refereeScore>>;
      if (sc && !args.find((a) => a.endsWith(".mp4"))) {
        const dir = path.join(JOB, "stills", sc);
        const stills = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".jpg")).map((f) => path.join(dir, f)) : [];
        if (!stills.length) { console.log(`render stills of ${sc} first: film-tools render --stills …`); process.exitCode = 1; return; }
        v = await refereeScore({ root: ROOT, data: path.join(ROOT, "data"), reference, channel: CHANNEL, stills });
        console.log(`${sc}: ${v.score} (every channel film averages ≥ ${v.bar}) — ${v.score >= v.bar ? "reads like the channel" : "does not read like the channel yet: film-tools ref similar shows how the channel puts a line like this on screen"}`);
        return;
      }
      const file = path.resolve(JOB, args.find((a) => a.endsWith(".mp4")) ?? FR.film);
      v = await refereeScore({ root: ROOT, data: path.join(ROOT, "data"), reference, channel: CHANNEL, video: file });
      for (const s of v.stretches) console.log(`  ${s.from.toFixed(0).padStart(4)}–${s.to.toFixed(0).padEnd(4)} s  ${s.score.toFixed(2)}${s.low ? "  LOW — below the channel's weakest tenth" : ""}`);
      console.log(`${v.pass ? "REFEREE PASSED" : "REFEREE FAILED"}: ${v.score} (the channel's films: ≥ ${v.bar}); weakest: ${v.weakest}`);
      process.exitCode = v.pass ? 0 : 2;
      return;
    }
    case "rank": {
      // the referee on candidate footage before it is chosen (recipe lab, 2026-11-26: the same untouched frames ranged
      // 2.4–6.2; no caption or grade rescues footage that does not read like the channel)
      const files = args.filter((a) => !a.startsWith("--")).flatMap((a) => { const p = path.resolve(JOB, a); return existsSync(p) && statSync(p).isDirectory() ? readdirSync(p).filter((f) => /\.(mp4|mov|webm|jpg|jpeg|png)$/i.test(f)).map((f) => path.join(p, f)) : [p]; }).filter((p) => existsSync(p));
      if (!files.length) { console.log("film-tools rank <clip or photo or folder> … — scores each against the channel"); return; }
      const { refereeModel, refereeConfig } = await import("../referee/score.js");
      const reference = path.resolve(ROOT, process.env.OPUMIA_REFERENCE_DIR ?? "Reference");
      const m = await refereeModel({ root: ROOT, data: path.join(ROOT, "data"), reference, channel: CHANNEL });
      const cfg = refereeConfig(path.join(ROOT, "data"), CHANNEL)!;
      const { embedPictures, tasteOf } = await import("@opumia/agents");
      const items = files.flatMap((f) => (/\.(mp4|mov|webm)$/i.test(f) ? [0.25, 0.5, 0.75].map((k) => ({ file: f, t: Math.max(0.2, dur(f) * k), degrade: "corners" })) : [{ file: f, degrade: "corners" }]));
      const vs = await embedPictures({ root: ROOT, data: path.join(ROOT, "data"), items });
      const by = new Map<string, number[]>();
      items.forEach((it, i) => { if (vs[i]) (by.get(it.file) ?? by.set(it.file, []).get(it.file)!).push(tasteOf(m, vs[i]!)); });
      const rows = [...by].map(([f, xs]) => ({ f, s: xs.reduce((a, b) => a + b, 0) / xs.length })).sort((a, b) => b.s - a.s);
      for (const r of rows) console.log(`${r.s.toFixed(2)} ${r.s >= cfg.filmBar ? "reads like the channel" : r.s >= cfg.stretchLow ? "inside the channel's range" : "below the channel's weakest moments"} | ${path.relative(JOB, r.f)}`);
      console.log(`Choose among the pictures that show the line from the top of this list; a caption or grade does not rescue footage below ${cfg.stretchLow}.`);
      return;
    }
    case "scene-check": {
      const sc = args[0] ?? SCENE;
      const { sceneCheck } = await import("./scene-check.js");
      const r = await sceneCheck(JOB, sc!);
      for (const c of r.checks) console.log(`${c.pass ? "PASS" : "FAIL"} ${c.id}: ${c.detail}`);
      console.log(r.pass ? `SCENE ${sc} PASSED` : `SCENE ${sc} FAILED — fix the FAIL lines`);
      process.exitCode = r.pass ? 0 : 2;
      return;
    }
    case "scene-rules": {
      // the scene rules, read from the source (no render): every violation with its scene, time, line and why
      const { sceneRules, formatRules } = await import("./scene-rules.js");
      const r = sceneRules(JOB, { scene: args.find((a) => !a.startsWith("--")) ?? SCENE });
      console.log(args.includes("--json") ? JSON.stringify(r, null, 1) : formatRules(r, args.includes("--all") ? 1e6 : 60));
      process.exitCode = r.pass ? 0 : 2;
      return;
    }
    case "precheck": {
      // everything checkable before a render, in seconds: the scene rules, caption timing, and the crafts predicted from
      // the source against the channel's bands (only those calibrated to track the draft's measures)
      const { precheck } = await import("./craft-predict.js");
      const { CRAFT_EXEMPT } = await import("./compare-check.js");
      const { formatRules } = await import("./scene-rules.js");
      const r = await precheck(JOB);
      if (args.includes("--json")) { console.log(JSON.stringify(r, null, 1)); process.exitCode = r.pass ? 0 : 2; return; }
      console.log(formatRules(r.rules, args.includes("--all") ? 1e6 : 30));
      console.log(`crafts predicted from source (${r.crafts.filter((c) => c.status === "source").length} calibrated; the rest are render only — film-tools render --draft, then compare):`);
      for (const c of r.crafts.filter((x) => x.status === "source" || args.includes("--all"))) console.log(`  ${c.status === "source" ? (CRAFT_EXEMPT.has(c.measure) ? "exm " : c.outside ? "OUT " : "in  ") : "    "}${c.measure.padEnd(46)} ${String(c.value).padEnd(8)} channel ${c.band ? `${c.band.p10.toFixed(3)}–${c.band.p90.toFixed(3)}` : "—"}${c.status === "source" ? ` (±${c.err === undefined ? "?" : Math.abs(c.err)})` : " render only"}${c.outside && c.where.length ? ` — where: ${c.where.slice(0, 6).join(", ")}` : ""}${c.outside ? ` — ${c.why}` : ""}`);
      console.log(r.line);
      process.exitCode = r.pass ? 0 : 2;
      return;
    }
    case "beds": {
      // ranked by the bed head (how like the channel's own beds a bed sounds, voice-blind; build list 6, G3)
      const taste = jread<{ beds?: Array<{ file: string; score: number }> }>(path.join(ROOT, "data", "audio-profile-bed-taste.json"), {});
      const { recentlyUsed, libraryIds, usableAudio } = await import("./sound-draft.js");
      const used = recentlyUsed(ROOT).music, ids = libraryIds(ROOT), usable = usableAudio(ROOT);
      // only beds with a recorded licence, and none a recent film used
      const rows = (taste.beds ?? []).filter((r) => { const rel = r.file.replace(/^Library\//, ""); return usable.has(rel) && !used.has(ids.get(rel) ?? ""); }).slice(0, Number(opt("--n") ?? 20));
      for (const r of rows) console.log(`${r.score.toFixed(3)} | ${r.file} | ${usable.get(r.file.replace(/^Library\//, ""))!.license}`);
      if (!rows.length) console.log("no ranked beds: list Library/music and listen-measure with film-tools sound <file>");
      return;
    }
    case "sfx": {
      const prof = jread<{ sfx: Record<string, { family: string; seconds: number; attackS: number }> }>(path.join(ROOT, "data", "audio-profile.json"), { sfx: {} });
      const idx = jread<{ assets?: Array<{ id: string; relPath: string }> }>(path.join(ROOT, "data", "library-index.json"), {});
      const byId = new Map((idx.assets ?? []).map((r) => [r.id.slice(0, 16), r.relPath]));
      const fam = args[0];
      const { recentlyUsed, usableAudio } = await import("./sound-draft.js");
      const usable = usableAudio(ROOT), used = recentlyUsed(ROOT).sfx;
      // only effects with a recorded licence, and none a recent film used
      for (const [id, v] of Object.entries(prof.sfx)) if ((!fam || v.family === fam) && v.seconds < 8 && byId.get(id) && usable.has(byId.get(id)!) && !used.has(id)) console.log(`${v.family} | attack ${v.attackS.toFixed(2)} s | Library/${byId.get(id)}`);
      return;
    }
    case "mix": {
      tsx("apps/cli/src/film-agent/mix.ts", [JOB, ...args]);
      return;
    }
    // ---- measures and the gate
    case "type-check": {
      sh(PY, ["-I", path.join(ROOT, "tools/world/type_check.py"), path.join(JOB, args[0] ?? FR.film), "--channel", CHANNEL]);
      return;
    }
    case "world-check": {
      sh(PY, ["-I", path.join(ROOT, "tools/world/world_check.py"), path.basename(JOB), path.join(JOB, args[0] ?? FR.film), path.join(JOB, "timed-script.json"), "--no-save"]);
      return;
    }
    case "blind": {
      // the blind check (hand Emma, 2026-11-29): ours among five of the channel's films, three judges, the same brief
      const { runBlind } = await import("./blind.js");
      const film = opt("--film");
      const times = opt("--times")?.split(",").map(Number).filter((x) => Number.isFinite(x));
      const { plannedLength } = await import("./preflight.js");
      const r = await runBlind({ root: ROOT, job: JOB, channel: CHANNEL, ...(film ? { film: path.resolve(JOB, film) } : {}), ...(times?.length ? { times } : {}), ...(flag("--source") ? { sourceLength: plannedLength(JOB) } : {}), ...(flag("--no-judges") ? { judge: null } : {}), log: console.log });
      console.log(r.report);
      if (r.typeLook) console.log(`type look on these stills: ${r.typeLook.pass ? "PASS" : `TOO CLOSE to ${r.typeLook.tooClose.map((x) => x.film).join(", ")}`}`);
      if (flag("--no-judges") && existsSync(path.join(r.dir, "key.json"))) {
        const { judgePacket } = await import("./blind.js");
        console.log(`judge packet (frames, strips, transcripts and the brief only — no key): ${judgePacket(r.dir)}\nGive JUDGE.md to three independent judges who know nothing of this project (agent type Explore), save each answer, then: film-tools blind-score <answer1> <answer2> <answer3>`);
        process.exitCode = 0;
      } else process.exitCode = r.pass ? 0 : 2;
      return;
    }
    case "blind-score": {
      // judges' answers for the newest built round (from `blind … --no-judges`): verdict.json and BLIND.md
      const { parseJudgement, scoreRound, lookedAtAll } = await import("./blind.js");
      const base = path.join(JOB, "blind", "film");
      const round = opt("--round") ?? (existsSync(base) ? readdirSync(base).filter((d) => /^round-\d+$/.test(d)).sort((a, b) => Number(b.slice(6)) - Number(a.slice(6)))[0] : undefined);
      if (!round) { console.log("no blind round built yet — film-tools blind [--film picture.mp4] --no-judges"); process.exitCode = 1; return; }
      const files = args.filter((a, i) => !a.startsWith("--") && !(i > 0 && args[i - 1]!.startsWith("--")));
      const { judgeProblem, JUDGE_AGENT } = await import("./clean-judge.js");
      const known = files.map((f) => [f, judgeProblem(readFileSync(path.resolve(JOB, f), "utf8"))] as const).filter((x) => x[1]);
      if (known.length) { console.log(`${known.map(([f, w]) => `${path.basename(f)} is not counted: it ${w}`).join("\n")}\nask fresh judges (agent type ${JUDGE_AGENT}, one packet each)`); process.exitCode = 1; return; }
      const js = files.map((f) => parseJudgement(readFileSync(path.resolve(JOB, f), "utf8"))).filter((j): j is NonNullable<typeof j> => Boolean(j));
      const blindTo = js.filter((j) => !lookedAtAll(path.join(base, path.basename(round)), j)).length;
      if (blindTo) { console.log(`${blindTo} judge(s) did not describe every set's joins — they judged on stills; ask them again`); process.exitCode = 1; return; }
      if (js.length < 3) { console.log(`need three judges' answers with a JSON verdict; read ${js.length} of ${files.length}`); process.exitCode = 1; return; }
      const r = scoreRound(JOB, path.join(base, path.basename(round)), js, opt("--judges") ?? "session subagents (no API key)");
      console.log(r.report);
      process.exitCode = r.pass ? 0 : 2;
      return;
    }
    case "type-look": {
      // the gate's type look from 60 stills of the assembled film (no full render)
      const { typeLookStills } = await import("./blind.js");
      const r = typeLookStills(ROOT, JOB);
      if ("error" in r) { console.log(r.error); process.exitCode = 1; return; }
      console.log(r.pass ? `TYPE LOOK PASSED: words set unlike our earlier films (the channel's own films sit ≥ ${r.bar} apart)` : `TYPE LOOK FAILED: set like ${r.tooClose.map((x) => `${x.film} (${x.distance})`).join(", ")} — closer than the channel's own films sit to each other`);
      process.exitCode = r.pass ? 0 : 2;
      return;
    }
    case "preflight": {
      // every gate check that needs no full render, on the source and stills at the gate's own times; a full render
      // refuses to start until it passes for the current sources (PREFLIGHT.md says what to fix)
      const { preflight } = await import("./preflight.js");
      const r = await preflight({ root: ROOT, job: JOB, channel: CHANNEL, log: (s) => console.log(s) });
      { const { verdictLine } = await import("./verdict.js"); for (const c of r.checks) console.log(verdictLine(c)); }
      console.log(r.pass ? `PREFLIGHT PASSED in ${r.seconds} s — the full render may start` : `PREFLIGHT FAILED in ${r.seconds} s — fix the FAIL lines (PREFLIGHT.md), then run it again; no full render until it passes`);
      process.exitCode = r.pass ? 0 : 2;
      return;
    }
    case "story": {
      // the story alone (a script file, or this film's): what viewers came back to, and its spine held to its words
      const { storyCheck, storyText } = await import("./story-check.js"), f = args.find((a) => !a.startsWith("--"));
      const r = storyCheck(ROOT, JOB, f ? readFileSync(path.resolve(JOB, f), "utf8") : storyText(JOB));
      console.log(`${r.pass ? "PASS" : "FAIL"} story: ${r.detail}`);
      process.exitCode = r.pass ? 0 : 2;
      return;
    }
    case "ready": {
      // the last gate before publishing: the film, its titles and its thumbnail
      const { readyProblems, filmTitles, TEST_HOWTO } = await import("./packaging-check.js");
      const bad = await readyProblems(ROOT, JOB);
      console.log(bad.length ? `NOT READY TO PUBLISH:\n${bad.map((b) => `- ${b}`).join("\n")}` : `READY TO PUBLISH\nTitles:\n${filmTitles(JOB).map((t) => `- ${t}`).join("\n")}\n${TEST_HOWTO}`);
      process.exitCode = bad.length ? 2 : 0;
      return;
    }
    case "pictures": {
      // every picture against its line, on the finished picture: a packet for a judge with no API key
      const { picturePacket } = await import("./pictures.js");
      if (!existsSync(path.join(JOB, "picture.mp4"))) { console.log("no picture.mp4 — film-tools render"); process.exitCode = 1; return; }
      const p = picturePacket(JOB);
      console.log(`packet (${p.sheets} sheets, the lines and the brief only): ${p.dir}\nGive CHECK.md to an independent judge who knows nothing of this project (agent type Explore), save the answer, then: film-tools pictures-score <answer> --sheets ${p.sheets}`);
      return;
    }
    case "pictures-score": {
      const { parsePictures, scorePictures, picturesCheck } = await import("./pictures.js");
      const f = args.find((a, i) => !a.startsWith("--") && !(i > 0 && args[i - 1]!.startsWith("--"))), a = f ? parsePictures(readFileSync(path.resolve(JOB, f), "utf8")) : null, n = Number(opt("--sheets") ?? 0);
      if (!a || !n) { console.log("film-tools pictures-score <answer file> --sheets N"); process.exitCode = 1; return; }
      const known = (await import("./clean-judge.js")).judgeProblem(readFileSync(path.resolve(JOB, f!), "utf8"));
      if (known) { console.log(`not counted: the judge ${known} — ask a fresh one (agent type Explore)`); process.exitCode = 1; return; }
      const r = scorePictures(JOB, a, n, opt("--judge") ?? "session subagent (no API key)");
      console.log(r.ok ? picturesCheck(JOB).detail : r.why);
      process.exitCode = r.ok && picturesCheck(JOB).pass ? 0 : 2;
      return;
    }
    case "frame-pair": {
      // a built frame beside the channel frame it was built from (its plan "ref") and two more of that film's built frames, for
      // clean judges: is ours as well made, craft by craft (ground, depth, light, hero, type, texture, finish)?
      const sc = args[0] ?? SCENE, plan = JSON.parse(readFileSync(path.join(JOB, "plan.json"), "utf8")) as { scenes: Array<{ id: string; from: number; to: number; ref?: string }> };
      const s = plan.scenes.find((x) => x.id === sc);
      if (!s?.ref) { console.log(`film-tools frame-pair <scene id> [still.jpg] — the scene needs its plan "ref" (the channel shot it is built like)`); process.exitCode = 1; return; }
      let still = args[1] ? path.resolve(JOB, args[1]) : undefined;
      if (!still) {
        const mid = ((s.from + s.to) / 2).toFixed(2), d = path.join(JOB, "stills", `fp_${sc}`);
        spawnSync("npx", ["tsx", path.join(ROOT, "packages/motion-engine/src/hand/render-film.ts"), JOB, "--stills", mid, "--stills-dir", d], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 26, env: { ...process.env, OPUMIA_ROOT: ROOT } });
        still = readdirSync(d, { recursive: true }).map(String).filter((f) => f.endsWith(".jpg")).map((f) => path.join(d, f))[0];
      }
      if (!still || !existsSync(still)) { console.log("no still of the scene — film-tools render --stills <seconds>"); process.exitCode = 1; return; }
      const r = spawnSync(PY, ["-I", path.join(ROOT, "tools/referee/frame_pair.py"), "build", still, s.ref, path.join(JOB, "judges", `frame-${sc}`)], { cwd: ROOT, encoding: "utf8" });
      console.log((r.stdout + r.stderr).trim());
      console.log(`then: film-tools frame-pair-score ${sc} <answer1> <answer2> <answer3>`);
      process.exitCode = r.status ?? 1;
      return;
    }
    case "frame-pair-score": {
      const sc = args[0], files = args.slice(1).map((f) => path.resolve(JOB, f));
      if (!sc || files.length < 3) { console.log("film-tools frame-pair-score <scene id> <answer1> <answer2> <answer3>"); process.exitCode = 1; return; }
      const r = spawnSync(PY, ["-I", path.join(ROOT, "tools/referee/frame_pair.py"), "score", path.join(JOB, "judges", `frame-${sc}.key.json`), ...files], { cwd: ROOT, encoding: "utf8" });
      console.log((r.stdout + r.stderr).trim());
      process.exitCode = r.status ?? 1;
      return;
    }
    case "listen": {
      // what a stretch of a film sounds like, in words: film-tools listen film_16x9.mp4 60 120
      const [f, t0, t1] = args.filter((a) => !a.startsWith("--"));
      if (!f || !t1) { console.log("film-tools listen <film> <from> <to>  (seconds; a picture of it lands in stills/)"); return; }
      const w = path.join(ensure(path.join(JOB, "stills")), "listen-words.json"), out = path.join(JOB, "stills", `listen_${t0}-${t1}.jpg`);
      writeFileSync(w, JSON.stringify(jread<{ segments?: Array<{ words: Array<{ word: string; startS: number; endS: number }> }> }>(path.join(JOB, "timed-script.json"), {}).segments?.flatMap((s) => s.words.map((x) => ({ word: x.word, start: x.startS, end: x.endS }))) ?? []));
      const r = spawnSync(process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts/venv/bin/python"), ["-I", path.join(ROOT, "tools/referee/ears.py"), "watch", path.resolve(JOB, f), t0!, t1, out, "--words", w], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 26 });
      console.log(r.status === 0 ? `${readFileSync(out.replace(/\.jpg$/, ".txt"), "utf8")}${out}` : `could not listen: ${(r.stderr ?? "").slice(-300)}`);
      process.exitCode = r.status === 0 ? 0 : 1;
      return;
    }
    case "sample": {
      // one minute of the film, finished and watched before the rest is built (owner, 2026-12-04: 18 drafts of a whole film were
      // spent finding what one minute shows): film-tools sample [--at S] [--no-judges]
      const { renderSample } = await import("./sample.js"), rv = await import("./review.js");
      const s = renderSample({ root: ROOT, job: JOB, ...(opt("--at") ? { at: Number(opt("--at")) } : {}), log: (x) => console.log(x) });
      if ("error" in s) { console.log(s.error); process.exitCode = 1; return; }
      console.log(s.file);
      if (args.includes("--render-only")) return;
      const ps = rv.reviewPackets({ root: ROOT, job: JOB, film: s.file, sample: { from: s.from }, log: (x) => console.log(x) });
      writePackets(ps, s.file, "sample");
      return;
    }
    case "review": {
      // the platform watches and listens to its own film beside our last one and the channel's (review.ts). It ends after two
      // rounds of fixes. --keep N puts a round's source back
      const rv = await import("./review.js");
      if (opt("--keep")) { console.log(rv.keepRound(JOB, Number(opt("--keep")))); return; }
      if (args.includes("--next")) { console.log(rv.nextFilmNote(ROOT, JOB) || "nothing left by an earlier film"); return; }
      const { filmPath } = await import("./plan.js");
      const cand = [opt("--film") ? path.resolve(JOB, opt("--film")!) : "", path.join(JOB, "draft_mix.mp4"), filmPath(JOB)].filter((f) => f && existsSync(f));
      const film = opt("--film") ? cand[0] : cand.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
      if (!film) { console.log("no film to review — film-tools render --draft, then mix"); process.exitCode = 1; return; }
      const d = rv.decide(rv.reviewRounds(JOB));
      if (d.next === "done" && !args.includes("--again")) { console.log(`the review of this film is over: ${d.why}`); return; }
      writePackets(rv.reviewPackets({ root: ROOT, job: JOB, film, log: (x) => console.log(x) }), film, "film");
      return;
    }
    case "review-score": {
      // the judges' answers, one file each in the packets' order
      const rv = await import("./review.js"), { judgeProblem } = await import("./clean-judge.js");
      const st = jread<{ film?: string; kind?: "film" | "sample"; packets?: Array<{ key: Record<string, "ours" | "last" | "channel"> }> }>(path.join(JOB, "review", "asked.json"), {});
      const files = args.filter((a) => !a.startsWith("--"));
      if (!st.packets || !files.length) { console.log("film-tools review-score <answer 1> … <answer 4>"); process.exitCode = 1; return; }
      const answers = files.flatMap((f, i) => {
        const t = readFileSync(path.resolve(JOB, f), "utf8"), known = judgeProblem(t), a = known ? null : rv.parseReview(t, st.packets![i]?.key ?? {});
        if (!a) console.log(`not counted: judge ${i + 1} ${known ?? "did not score every film on every craft"}`);
        return a ? [a] : [];
      });
      if (answers.length < 3) { console.log("too few answers count: ask fresh judges (agent type Explore)"); process.exitCode = 1; return; }
      rv.scoreReview({ root: ROOT, job: JOB, film: st.film!, answers, kind: st.kind ?? "film" });
      console.log(readFileSync(path.join(JOB, "REVIEW-CRAFTS.md"), "utf8"));
      return;
    }
    case "gate": {
      const { filmGate } = await import("./gate.js");
      const r = await filmGate({ root: ROOT, job: JOB, channel: CHANNEL });
      { const { verdictLine } = await import("./verdict.js"); for (const c of r.checks) console.log(verdictLine(c)); }
      console.log(r.pass ? "GATE PASSED" : "GATE FAILED — fix the FAIL lines and run the gate again");
      process.exitCode = r.pass ? 0 : 2;
      return;
    }
    case "master": {
      // the upload master at 2× (hand Emma, 2026-11-29): only of the gated film, in parts, resumable
      const { runMaster } = await import("./master.js");
      const r = await runMaster({ root: ROOT, job: JOB, scale: Number(opt("--scale") ?? 2), partS: Number(opt("--part") ?? 150), concurrency: Number(opt("--concurrency") ?? 4), cloud: args.includes("--cloud") });
      console.log(r.ok ? `MASTER READY: ${r.out}` : `MASTER NOT READY: ${r.problems.join("; ")}`);
      process.exitCode = r.ok ? 0 : 2;
      return;
    }
    // ---- memory and spend
    case "taste": {
      // the trained thumbnail taste (packages/agents/src/taste.ts): 0–10 against the channel's real thumbnails
      const files = args.filter((a) => !a.startsWith("--"));
      if (!files.length) { console.log("film-tools taste <thumbnail.jpg> [more.jpg …]"); return; }
      const { scoreTaste, loadTaste } = await import("@opumia/agents");
      const data = path.join(ROOT, "data");
      const m = await loadTaste(data, CHANNEL as never, "thumb");
      if (!m) { console.log("no thumbnail taste model (data/taste/)"); return; }
      const r = await scoreTaste({ root: ROOT, data, channel: CHANNEL as never, kind: "thumb", items: files.map((f) => ({ file: path.resolve(JOB, f) })) });
      console.log(`the channel's real thumbnails: median ${m.calibration.real.median}, lowest tenth ${m.calibration.real.p10}; ours so far median ${m.calibration.ours.median}`);
      r.forEach((x, i) => console.log(x ? `${x.score.toFixed(1)}  ${files[i]} — ${x.verdict}; nearest real: ${x.nearest.slice(0, 2).map((n) => n.what).join("; ")}` : `-  ${files[i]} (could not be read)`));
      return;
    }
    case "lesson": {
      // a lesson counts only with the check that enforces it (hand Uber, 2026-11-30: lessons written as prose were
      // repeated film after film): --check <id> names a gate, preflight, scene-check or regression check; --open "<why>"
      // marks one with no check yet (docs/LESSON-CHECKS.md lists them; the regression suite counts them)
      const check = opt("--check"), open = opt("--open");
      const text = args.filter((a, i) => !a.startsWith("--") && !(i > 0 && ["--check", "--open"].includes(args[i - 1]!))).join(" ").replace(/\s+/g, " ").slice(0, 500);
      if (!check && !open) { console.log('a lesson needs the check that enforces it: --check <check id> (gate, preflight, scene-check or regression), or --open "<why no check exists yet>"'); process.exitCode = 1; return; }
      if (check) { const { checkIdsKnown } = await import("./benchmark.js"); const unknown = check.split(",").map((x) => x.trim()).filter((x) => !checkIdsKnown(ROOT).has(x)); if (unknown.length) { console.log(`no such check: ${unknown.join(", ")} — name a check the code runs`); process.exitCode = 1; return; } }
      const f = path.join(ensure(path.join(ROOT, "data", "agents", "film-agent")), `${CHANNEL}.md`);
      appendFileSync(f, `- (${path.basename(JOB)}${SCENE ? ` ${SCENE}` : ""}, ${new Date().toISOString().slice(0, 10)}) ${text} ${check ? `[check: ${check}]` : `[open: ${open}]`}\n`);
      console.log("lesson saved");
      return;
    }
    case "compare": {
      // the cut, the camera and the sound against the channel's own films (what the still referee cannot see):
      // shots from the film's own beats, picture from draft.mp4 (film-tools render --draft) or the film, sound from
      // the mixed film (or --audio)
      const { beatsOf } = await import("./plan.js");
      const { plannedLength } = await import("./preflight.js");
      const shots = beatsOf(JOB, plannedLength(JOB)).map((b) => [b.a, b.b]);
      const sf = path.join(JOB, "compare.shots.json"); writeFileSync(sf, JSON.stringify(shots));
      const video = opt("--film") ? path.resolve(JOB, opt("--film")!) : ["draft.mp4", "picture.mp4", "film_16x9.mp4", "film_9x16.mp4"].map((f) => path.join(JOB, f)).find(existsSync);
      const audio = opt("--audio") ? path.resolve(JOB, opt("--audio")!) : ["draft_mix.mp4", "film_16x9.mp4", "film_9x16.mp4"].map((f) => path.join(JOB, f)).find(existsSync);
      if (!video) { console.log("no picture yet — film-tools render --draft (a third-size render for measuring, no preflight needed)"); process.exitCode = 1; return; }
      { const { pictureSourceAge, soundSourceAge, stale } = await import("./source-age.js");
        if (stale(video, pictureSourceAge(JOB))) { console.log(`${path.basename(video)} is older than the film's source — render it again (film-tools render --draft): a stale draft measures a film that no longer exists`); process.exitCode = 1; return; }
        if (audio && stale(audio, Math.max(soundSourceAge(JOB), statSync(video).mtimeMs))) { console.log(`${path.basename(audio)} is older than its picture or sound plan — film-tools mix first`); process.exitCode = 1; return; } }
      // a mix older than its picture measures the last picture's sound (hand Uber 2026-12-01: a stale draft_mix.mp4 was
      // compared with a new draft.mp4) — refused
      if (audio && statSync(audio).mtimeMs < statSync(video).mtimeMs) { console.log(`${path.basename(audio)} is older than ${path.basename(video)} — film-tools mix first`); process.exitCode = 1; return; }
      const { spawnSync: sp } = await import("node:child_process");
      const r = sp(process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts/venv/bin/python"), ["-I", path.join(ROOT, "tools/referee/compare.py"), video, ...(existsSync(path.join(JOB, "timed-script.json")) ? ["--words", path.join(JOB, "timed-script.json")] : []), ...(flag("--source-shots") ? ["--shots", sf] : []), ...(audio ? ["--audio", audio] : []), "--json"], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 26 });
      try {
        const rep = JSON.parse((r.stdout ?? "").trim().split("\n").at(-1) ?? "") as { gaps: Array<{ craft: string; measure: string; ours: number; channel: { p10?: number | null; p50?: number | null; p90?: number | null }; outside: boolean }> };
        const { sourceStamp } = await import("../../../../packages/motion-engine/src/hand/stamp.js");
        writeFileSync(path.join(JOB, "COMPARE.json"), JSON.stringify({ ...rep, at: new Date().toISOString(), video: path.basename(video), stamp: sourceStamp(JOB) }, null, 1));
        for (const g of rep.gaps) { const c = g.channel; console.log(`${g.outside ? "OUT" : "in "} ${g.craft.padEnd(8)} ${g.measure.padEnd(50)} ours ${String(g.ours).padEnd(8)} channel ${c.p90 != null ? `${c.p10}–${c.p90} (median ${c.p50})` : c.p10 != null ? `bar ${c.p10}` : `${c.p50}`}`); }
        console.log(`${rep.gaps.filter((g) => g.outside).length} measure(s) outside the channel's own range — COMPARE.json`);
      } catch { console.log(`compare failed: ${(r.stderr ?? "").split("\n").slice(-4).join(" ")}`); process.exitCode = 1; }
      return;
    }
    case "weak-beats": {
      // where the film loses most against the channel: each beat's stills on the referee (PREFLIGHT.referee.json),
      // ranked by shortfall to the bar times the beat's length, with what the beat shows and its credited kind
      const { beatsOf } = await import("./plan.js");
      const { plannedLength } = await import("./preflight.js");
      const sc = jread<Array<{ t: number; score: number }>>(path.join(JOB, "PREFLIGHT.referee.json"), []);
      if (!sc.length) { console.log("no PREFLIGHT.referee.json — run film-tools preflight first"); process.exitCode = 1; return; }
      const bar = Number(opt("--bar") ?? 4.9), credits = jread<Array<{ file: string; kind?: string }>>(path.join(JOB, "credits.json"), []);
      const kind = (m: string) => credits.find((c) => path.basename(c.file) === path.basename(m))?.kind ?? "?";
      const rows = beatsOf(JOB, plannedLength(JOB)).map((b) => { const s = sc.filter((x) => x.t >= b.a && x.t < b.b); const mean = s.length ? s.reduce((t, x) => t + x.score, 0) / s.length : NaN; return { ...b, n: s.length, mean, loss: s.length ? Math.max(0, bar - mean) * (b.b - b.a) : 0 }; }).filter((r) => r.n).sort((x, y) => y.loss - x.loss);
      const total = rows.reduce((t, r) => t + r.loss, 0);
      for (const r of rows.slice(0, Number(opt("--n") ?? 20))) console.log(`${r.a.toFixed(1).padStart(6)}–${r.b.toFixed(1).padEnd(6)} ${r.mean.toFixed(2)} (${r.n}) loss ${r.loss.toFixed(1)}  ${r.media.map((m) => `${path.basename(m)} [${kind(m)}]`).join(", ") || "designed (no media)"}`);
      console.log(`total shortfall ${total.toFixed(1)} beat-seconds under ${bar}; the film mean is ${(sc.reduce((t, x) => t + x.score, 0) / sc.length).toFixed(2)}`);
      return;
    }
    case "licences": {
      // LICENSES.md's pictures section from credits.json, for every picture and clip on screen (the gate's
      // licences_listed check reads it; hand Uber's list went stale while credits.json was right)
      const { filmMedia } = await import("./plan.js");
      const credits = jread<Array<{ file: string; kind?: string; source?: string; license?: string; url?: string; note?: string }>>(path.join(JOB, "credits.json"), []);
      const shown = new Set([...filmMedia(JOB)].map((m) => path.basename(m)));
      const lines = credits.filter((c) => shown.has(path.basename(c.file))).sort((a, b) => a.file.localeCompare(b.file)).map((c) => `- \`${c.file}\` — ${c.source ?? ""} — ${c.license ?? ""} — ${c.url ?? ""} — ${c.note ?? ""}`);
      const f = path.join(JOB, "LICENSES.md"), L = existsSync(f) ? readFileSync(f, "utf8") : "# LICENSES\n\n## Pictures and footage\n";
      const i = L.indexOf("## Pictures and footage"), j = i < 0 ? -1 : L.indexOf("\n## ", i + 5);
      const body = `## Pictures and footage\n\n${lines.join("\n")}\n`;
      const next = i < 0 ? `${L.trimEnd()}\n\n${body}` : `${L.slice(0, i)}${body}${j > 0 ? L.slice(j) : ""}`;
      writeFileSync(`${f}.tmp`, next); (await import("node:fs")).renameSync(`${f}.tmp`, f);
      console.log(`LICENSES.md: ${lines.length} picture(s) and clip(s) on screen listed`);
      return;
    }
    case "benchmark": {
      // this film's record (renders, what each stage caught, the blind verdict) against the films before it
      const { benchmark } = await import("./benchmark.js");
      const r = benchmark(ROOT, JOB, opt("--note"));
      console.log(r.lines.join("\n")); console.log(r.better ? "BENCHMARK: better than every earlier film" : "BENCHMARK: not better than the best earlier film yet");
      return;
    }
    case "timing": {
      // where this film's time went (stages.jsonl) and how many checked stages passed on their first run
      const { stageTiming } = await import("./benchmark.js");
      const t = stageTiming(JOB), m = (x: number) => (x >= 90 ? `${(x / 60).toFixed(1)} min` : `${x} s`);
      if (!t.rows.length) { console.log("no stages recorded yet (stages.jsonl)"); return; }
      for (const r of t.rows) console.log(`  ${r.stage.padEnd(30)} ${String(r.runs).padStart(3)}×  ${r.seconds ? m(r.seconds).padStart(9) : "        —"}${r.unknown ? `  (${r.unknown} run(s) without a time)` : ""}`);
      console.log(`total ${m(t.totalS)} of measured work${t.agentS !== null ? `; the agent's phases ${m(t.agentS)} (they contain the stages above)` : ""}${t.spanS !== null ? `; first to last record ${m(t.spanS)}` : ""}`);
      console.log(`first pass: ${t.firstPass.passed} of ${t.firstPass.groups} checked stages${t.firstPass.rate === null ? "" : ` (${Math.round(t.firstPass.rate * 100)} %)`}${t.firstPass.missed.length ? `; failed first: ${t.firstPass.missed.join(", ")}` : ""}`);
      return;
    }
    case "predict-miss": {
      // a check passed preflight and failed the gate: say why (and what now catches it before the render)
      const check = args.find((a) => !a.startsWith("--")), why = opt("--why");
      if (!check || !why) { console.log('film-tools predict-miss <check> --why "<why preflight passed it, and what now catches it earlier>"'); process.exitCode = 1; return; }
      const { explainMiss } = await import("./benchmark.js");
      if (!explainMiss(ROOT, JOB, check, why)) { console.log(`no recorded miss of ${check} for this film (data/preflight-gate.json)`); process.exitCode = 1; return; }
      console.log(`recorded why ${check} passed preflight and failed the gate`);
      return;
    }
    case "spend": {
      const s = jread<{ before?: number; limit?: number; agentSoFar?: number }>(path.join(JOB, "spend.json"), {});
      console.log(`research + script + narration: $${(s.before ?? 0).toFixed(2)}; agent so far ≈ $${(s.agentSoFar ?? 0).toFixed(2)}; film limit $${(s.limit ?? 0).toFixed(2)}`);
      return;
    }
    default:
      console.log(`unknown command "${cmd}" — film-tools help`);
      process.exitCode = 1;
  }
}
void statSync; void dur; void pos;
// every command ends: a headless browser (screenshot, page reads) or a socket left open would keep the process alive
// and block the agent's shell (found live on 2026-11-26: screenshots that saved their image and never exited)
// every command's working time goes to stages.jsonl (film-tools timing), except the stages that record their own
const SELF_TIMED = new Set(["render", "preflight", "gate", "timing", "benchmark", "spend", "help", "lesson", "predict-miss"]);
const VERDICT = new Set(["scene-check", "type-check", "type-look", "world-check", "frame-pair-score"]);
const T0 = Date.now();
try { await main(); } finally {
  const wallS = Math.round((Date.now() - T0) / 1000);
  const selfTimed = cmd !== undefined && SELF_TIMED.has(cmd) && !(cmd === "render" && (opt("--scene") || SCENE || flag("--stills")));
  if (cmd && !selfTimed && wallS >= 1 && (existsSync(path.join(JOB, "job.json")) || existsSync(path.join(JOB, "src", "Film.tsx")))) {
    const { recordStage } = await import("../../../../packages/motion-engine/src/hand/stamp.js");
    recordStage(JOB, { stage: "time", cmd, wallS, ...(VERDICT.has(cmd) ? { pass: !process.exitCode, ...(cmd === "scene-check" ? { scene: args.find((a) => /^s\d{2}$/.test(a)) ?? SCENE } : {}) } : {}) });
  }
  await import("@opumia/resolver").then((r) => r.closeBrowser()).catch(() => {});
  setTimeout(() => process.exit(process.exitCode ?? 0), 300).unref();
}
