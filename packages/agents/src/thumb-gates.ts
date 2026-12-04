// Thumbnail gates the packaging agent cannot skip (owner, 2026-12-02: "built in the platform", "best in class self
// improvement"). Each is the platform form of a tool proven by hand on hand Uber:
//   - ideaImposter   the blind idea check (tools/thumb/idea_blind.py): our concept as a recipe card among the channel's
//                    real ones (data/referee/<channel>-thumb-recipes.json), one judge per packet, before any render
//   - sameSubject    a blind packet never holds the channel's own thumbnail of the same subject (the channel's Uber
//                    thumbnail beside ours made judges compare two Ubers)
//   - craftsCheck    every measured craft and the calibrated channel-likeness (tools/referee/thumb_crafts.py)
//   - recordVerdict  every verdict into data/thumbs/verdicts.jsonl (tools/thumb/verdicts.py: misses, tells, labels)
// What is NOT a gate: a judge's "would you click" rating — on the channel's own 36 films it did not track real
// performance (Spearman +0.10 for cards, +0.04 for pictures; tools/thumb/click_validate.py).
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import * as z from "zod/v4";
import { MODELS, plain, structured } from "./llm.js";

export interface RecipeCard {
  title: string;
  idea_type?: string;
  recognisable: string;
  twist_symbol: string;
  idea_in_one_line: string;
  title_vs_picture: string;
  hero: { kind: string; who_or_what: string; expression: string; share_of_frame: string; position: string };
  logo: { present: boolean; treatment: string };
  lettering: { words: string; treatment: string };
  world: string;
  props?: string[];
  devices?: string[];
  palette: string;
  seconds?: number | null;
  performance?: number | null;
}

/** The card every concept is judged as — the same template for theirs and ours, so no writer's style shows. */
export function card(c: RecipeCard): string {
  const h = c.hero, l = c.logo, w = c.lettering;
  return [
    `VIDEO TITLE: ${c.title}`,
    `IDEA: ${c.idea_in_one_line}`,
    `WHAT EVERYONE RECOGNISES: ${c.recognisable}`,
    `THE TWIST, IN THE PICTURE: ${c.twist_symbol}`,
    `WHAT THE PICTURE SAYS THAT THE TITLE DOES NOT: ${c.title_vs_picture}`,
    `HERO: ${h.who_or_what} (${h.kind.replace(/_/g, " ")}), ${h.expression}, ${h.share_of_frame}, ${h.position}`,
    `LOGO: ${l.present ? l.treatment : "none"}`,
    `WORDS ON IT: ${w.words} (${w.treatment})`,
    `WORLD: ${c.world}`,
    `PROPS: ${(c.props ?? []).join(", ") || "none"}`,
    `DEVICES: ${(c.devices ?? []).join(", ") || "none"}`,
    `PALETTE AND LIGHT: ${c.palette}`,
  ].join("\n");
}

const STOP = new Set(["story", "truth", "dark", "about", "being", "their", "with", "from", "that", "this", "what", "when", "money", "company", "logo", "insane", "real", "made", "created", "history", "disturbing", "secret"]);
/** True when a channel item is about the same subject as our film (shares a distinctive word of its title or names). */
export function sameSubject(itemTitle: string, ours: string[]): boolean {
  const words = new Set(ours.flatMap((s) => (s.toLowerCase().match(/[a-z]{4,}/g) ?? [])).filter((w) => !STOP.has(w)));
  const t = itemTitle.toLowerCase();
  return [...words].some((w) => t.includes(w));
}

export function loadRecipes(dataDir: string, channel: string): RecipeCard[] {
  const f = path.join(dataDir, "referee", `${channel}-thumb-recipes.json`);
  if (!existsSync(f)) return [];
  const j = JSON.parse(readFileSync(f, "utf8")) as { recipes: RecipeCard[] };
  return j.recipes.filter((r) => (r.seconds ?? 0) >= 300);
}

/** One blind idea check: ours among `n` channel cards (never the same subject), one judge, one packet. */
export async function ideaImposter(o: { channel: string; ours: RecipeCard; recipes: RecipeCard[]; subject: string[]; seed: number; n?: number }): Promise<{ spotted: boolean; p: number; tells: string[]; usd: number }> {
  const pool = o.recipes.filter((r) => !sameSubject(`${r.title} ${r.recognisable}`, o.subject));
  const n = o.n ?? 5, pick: RecipeCard[] = [];
  for (let k = 0; pick.length < Math.min(n, pool.length); k++) { const r = pool[(o.seed * 7 + k * 11) % pool.length]!; if (!pick.includes(r)) pick.push(r); }
  const all = pick.map((c) => ({ c, ours: false }));
  all.splice(o.seed % (all.length + 1), 0, { c: o.ours, ours: true });
  const letters = all.map((_, i) => String.fromCharCode(65 + i));
  const { data, usage } = await structured({
    stage: "publish.idea",
    model: MODELS.sonnet,
    system: [plain(`You judge ideas for YouTube documentary thumbnails, described in words. ${all.length - 1} cards describe real thumbnails of one channel, from the finished pictures; one is a new concept written by an imitator. Which is the imitation? Judge the IDEA — what it shows, what it makes you feel and want to know, how it plays against its title — not the wording (every card is written from the same form).`)],
    user: [{ type: "text", text: all.map((x, i) => `## ${letters[i]}\n${card(x.c)}`).join("\n\n") }],
    schema: z.object({ pick: z.string().describe("the letter of the imitation"), p: z.number().describe("your probability (0–1) that your pick is the imitation"), tells: z.array(z.string()) }),
    effort: "medium",
    maxTokens: 2500,
  });
  const idx = data.pick.trim().toUpperCase().charCodeAt(0) - 65;
  const spotted = all[idx]?.ours === true;
  return { spotted, p: spotted ? Math.max(0, Math.min(1, data.p)) : 0, tells: spotted ? data.tells.slice(0, 5) : [], usd: usage.usd };
}

export interface CraftsVerdict { pass: boolean; channelLikeness: number | null; likenessBar: number | null; pulledDownBy: string[]; outside: string[]; extreme: string[]; /** earlier thumbnails of ours it is laid out like, and things it shows that they already show */ repeats: string[] }
/** The measured crafts and the calibrated channel-likeness of a thumbnail (no model call; local, about a minute). */
export function craftsCheck(file: string, root = process.cwd()): CraftsVerdict | { error: string } {
  const py = process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts", "venv", "bin", "python");
  const r = spawnSync(py, ["-I", path.join(root, "tools", "referee", "thumb_crafts.py"), "check", file, "--json"], { cwd: root, encoding: "utf8", maxBuffer: 1 << 24, timeout: 600_000 });
  const line = (r.stdout ?? "").trim().split("\n").filter((l) => l.startsWith("{")).at(-1);
  if (!line) return { error: (r.stderr ?? "").slice(-300) || "crafts check gave no answer" };
  const j = JSON.parse(line) as CraftsVerdict & { templateOf?: string[] };
  return { pass: j.pass, channelLikeness: j.channelLikeness, likenessBar: j.likenessBar, pulledDownBy: j.pulledDownBy ?? [], outside: j.outside ?? [], extreme: j.extreme ?? [], repeats: [...(j.templateOf ?? []).map((t) => `laid out like ${t}`), ...(j.repeats ?? [])] };
}

/** Append one verdict to the store tools/thumb/verdicts.py reads (same row shape). */
export function recordVerdict(dataDir: string, v: { gate: string; passed: boolean; numbers: Record<string, unknown>; file?: string; concept?: string; film?: string; tells?: string[] }): void {
  const dir = path.join(dataDir, "thumbs");
  mkdirSync(dir, { recursive: true });
  const sha = v.file && existsSync(v.file) ? createHash("sha1").update(readFileSync(v.file)).digest("hex").slice(0, 16) : null;
  const row = { at: new Date().toISOString().slice(0, 19), gate: v.gate, passed: v.passed, numbers: v.numbers, file: v.file ? path.relative(process.cwd(), v.file) : null, sha, concept: v.concept ?? null, film: v.film ?? null, tells: v.tells ?? [], packet: null };
  appendFileSync(path.join(dir, "verdicts.jsonl"), JSON.stringify(row) + "\n");
}
