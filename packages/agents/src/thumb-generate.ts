/**
 * Generated packaging (owner, 2026-11-29): a film's thumbnail and cover may be generated, the film never. No AI slop.
 *
 *  generator    GPT Image 2.6 through Higgsfield's API (not Nano Banana: it whitened a face, shaved a head and added
 *               unasked text in the owner's test, out/ai-thumb-test/REPORT.md). Reference images are uploaded first
 *               (a real person is generated only from their real frames).
 *  spend        every generation is estimated before it is sent and refused when the film's approved spend limit
 *               (llm.ts setBudget) cannot carry it; what it cost goes in the same ledger (recordExternal).
 *  likeness     a real person's generated face must match their real frames (FaceNet cosine ≥ 0.75,
 *               tools/thumb/likeness.py). A face that cannot be checked fails.
 *  inspection   every image is looked at full size (quadrants at source resolution) by a judge with the slop
 *               checklist: faces, eyes, teeth, hands, lettering, logos, crowds, skin tone, off-brief additions.
 *  disclosure   the credit (kind thumbnail / cover, marked AI-generated), kept in our own files; nothing in the
 *               YouTube description and no AI label (owner, 2026-11-29).
 *
 * Keys: HF_API_KEY_ID, HF_API_KEY_SECRET (names in .env.example, values from Keychain via apps/cli/src/keys.ts). They are
 * read from the environment at call time, sent only in the Authorization header, and never logged.
 */
import { spawn, spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type Anthropic from "@anthropic-ai/sdk";
import * as z from "zod/v4";
import { agentLeft, filmLimit, plain, recordExternal, ROLE_MODEL, structured } from "./llm.js";
import { run } from "@opumia/senses";

export const GEN_PROVIDER = "Higgsfield";
export const GEN_MODEL_NAME = "GPT Image 2.6";
/** Higgsfield's catalog id for GPT Image 2.6 (its MCP catalog, 2026-11-29). The REST path is not in Higgsfield's public
 *  docs; OPUMIA_HIGGSFIELD_MODEL overrides it if the first approved run is answered 404. */
export const HIGGSFIELD_MODEL = () => process.env.OPUMIA_HIGGSFIELD_MODEL ?? "gpt_image_2_6";
/** Clearly the same person; quality and style come first (owner, 2026-12-03). The channel's own thumbnails score 0.64–0.88 on this
 *  measure against real footage in its films; at 0.85 we paid for retries and softened a face that had passed everything else. */
export const LIKENESS_BAR = 0.75;
/** At most this many generated images per packaging run (each is paid). */
export const MAX_GENERATIONS = 2;

export interface GenerateRequest { prompt: string; refs: string[]; aspect: "16:9" | "9:16"; variants: number; outDir: string; id: string; /** a cut-out on an empty background, to be layered (heroPrompt, layerThumb) */ transparent?: boolean }
export interface GenerateResult { files: string[]; usd: number; model: string; requestId?: string }
/** A paid image generator. `estimate` answers what `generate` would cost, without sending anything paid. */
export interface ImageGenerator {
  provider: string;
  model: string;
  estimate: (r: GenerateRequest) => Promise<number>;
  generate: (r: GenerateRequest) => Promise<GenerateResult>;
}

export const hasHiggsfieldKeys = () => Boolean(process.env.HF_API_KEY_ID && process.env.HF_API_KEY_SECRET);

/** Fallback price per image when Higgsfield's estimate endpoint does not answer (USD; set to the account's real rate). */
const usdPerImage = () => Number(process.env.OPUMIA_IMAGE_USD ?? 0.25) || 0.25;

class GenError extends Error {}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** GPT Image 2.6 through Higgsfield's REST API (submit → poll status → download). */
export function higgsfieldGenerator(o: { base?: string; fetch?: typeof fetch; timeoutS?: number } = {}): ImageGenerator {
  const base = (o.base ?? process.env.OPUMIA_HIGGSFIELD_URL ?? "https://api.higgsfield.ai").replace(/\/$/, "");
  const f = o.fetch ?? fetch;
  const auth = () => {
    if (!hasHiggsfieldKeys()) throw new GenError("HF_API_KEY_ID / HF_API_KEY_SECRET are not set (pnpm opumia keys)");
    return { Authorization: `Key ${process.env.HF_API_KEY_ID}:${process.env.HF_API_KEY_SECRET}` };
  };
  // errors carry the status and a slice of the body, never the request headers
  const call = async (url: string, init: RequestInit): Promise<unknown> => {
    const res = await f(url, init);
    const text = await res.text();
    if (!res.ok) throw new GenError(`${init.method ?? "GET"} ${url.replace(base, "")} → ${res.status}: ${text.slice(0, 200)}${res.status === 404 ? " (set OPUMIA_HIGGSFIELD_MODEL to the account's model path)" : ""}`);
    try {
      return text ? JSON.parse(text) : {};
    } catch {
      return {};
    }
  };
  const json = (body: unknown) => ({ method: "POST", headers: { ...auth(), "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const body = (r: GenerateRequest, urls: string[]) => ({ prompt: r.prompt, aspect_ratio: r.aspect, resolution: "2k", quality: "high", batch_size: Math.max(1, Math.min(4, r.variants)), output_format: "png", ...(r.transparent ? { background: "transparent" } : {}), ...(urls.length ? { image_urls: urls } : {}) });
  const upload = async (file: string): Promise<string> => {
    const type = /\.png$/i.test(file) ? "image/png" : /\.webp$/i.test(file) ? "image/webp" : "image/jpeg";
    const u = (await call(`${base}/files/generate-upload-url`, json({ content_type: type }))) as { public_url?: string; upload_url?: string; upload_headers?: Record<string, string> };
    if (!u.upload_url || !u.public_url) throw new GenError("upload URL missing in Higgsfield's answer");
    // the presigned URL gets only its own headers, never our credentials
    const put = await f(u.upload_url, { method: "PUT", headers: u.upload_headers ?? { "Content-Type": type }, body: await readFile(file) });
    if (!put.ok) throw new GenError(`reference upload failed: ${put.status}`);
    return u.public_url;
  };
  return {
    provider: GEN_PROVIDER,
    model: GEN_MODEL_NAME,
    estimate: async (r) => {
      const fallback = usdPerImage() * Math.max(1, r.variants);
      if (!hasHiggsfieldKeys()) return fallback;
      const e = (await call(`${base}/estimate/${HIGGSFIELD_MODEL()}`, json(body(r, []))).catch(() => null)) as { usd?: string | number } | null;
      const usd = Number(e?.usd);
      return Number.isFinite(usd) && usd > 0 ? Math.max(usd, fallback * 0.5) : fallback;
    },
    generate: async (r) => {
      const urls: string[] = [];
      for (const ref of r.refs.slice(0, 10)) urls.push(await upload(ref));
      const sub = (await call(`${base}/${HIGGSFIELD_MODEL()}`, json(body(r, urls)))) as { request_id?: string; status_url?: string };
      if (!sub.request_id) throw new GenError("no request id in Higgsfield's answer");
      const statusUrl = sub.status_url ?? `${base}/requests/${sub.request_id}/status`;
      const until = Date.now() + (o.timeoutS ?? 300) * 1000;
      let wait = 2000;
      let st: { status?: string; images?: Array<{ url?: string }> } = {};
      while (Date.now() < until) {
        await sleep(wait + Math.random() * 400);
        wait = Math.min(10_000, wait * 1.5);
        st = (await call(statusUrl, { headers: auth() }).catch((e: Error) => (/→ (401|404)/.test(e.message) ? Promise.reject(e) : {}))) as typeof st;
        if (st.status && ["completed", "failed", "nsfw", "canceled"].includes(st.status)) break;
      }
      if (st.status !== "completed") throw new GenError(`generation ${sub.request_id} ended ${st.status ?? "in a timeout"}`);
      await mkdir(r.outDir, { recursive: true });
      const files: string[] = [];
      for (const [k, im] of (st.images ?? []).entries()) {
        if (!im.url) continue;
        const res = await f(im.url);
        if (!res.ok) continue;
        const out = path.join(r.outDir, `${r.id}_${k}.png`);
        await writeFile(out, Buffer.from(await res.arrayBuffer()));
        files.push(out);
      }
      if (!files.length) throw new GenError("the generation finished without an image");
      // the estimate is what is booked: Higgsfield's status carries no price
      return { files, usd: usdPerImage() * files.length, model: GEN_MODEL_NAME, requestId: sub.request_id };
    },
  };
}

/** The one generated layer of a thumbnail: the hero, cut out, presenting one object (2026-12-03). The channel builds in layers; every
 *  version of ours generated as a whole scene was picked out by blind judges, the first built this way was not (hand Uber w2: 1 of 6,
 *  quality 7 against the channel's 5, likeness 0.90 on the first image). */
export function heroPrompt(o: { person?: string; hero: string; object: string; expression: string }): string {
  return `A single cut-out subject on a fully transparent background, to be layered into a thumbnail: ${o.hero}, waist-up crop, with one raised hand presenting ${o.object}. Nothing else in the picture: no background, no floor, no shadow, no glow, no outline.

${o.person ? `IDENTITY: exactly ${o.person}, the person in the reference photos: same face proportions, eyes, eyebrows, nose, mouth, ears, hairline, hair and skin tone. Keep the first photo's own expression and straight-on camera angle${o.expression ? ` (${o.expression})` : ""}.` : `EXPRESSION: ${o.expression}.`}

FRAMING: the face exactly in the horizontal centre, square to the camera, eyes into the lens. Very large: the top of the hair touches the top edge, the chin is at 78% of the height, the shoulders run off the bottom edge.

HAND AND OBJECT: on the right side, close to the cheek, one natural hand comes up from the bottom edge and presents ${o.object} to the viewer, upright and tilted a little, normal size, held by its lower half with the fingertips, as if showing evidence. The whole object is visible. If it has a screen, label or printed face, that face is one flat pure magenta (#FF00FF) area with clear corners and no finger over it. Five natural fingers.

RETOUCH, as a YouTube thumbnail artist does it in Photoshop: smooth airbrushed skin with only the big creases, hair strands drawn sharp, hard white flash from both sides so the forehead, nose, cheekbones and the edges of the face burn out to pure white, deep black shadows under the brow, nose and jaw, strong warm saturated skin colour. Sharp edges everywhere. Not cinematic, not evenly textured, no pores all over.

No text, no logos.`;
}
export interface Layers { wall: string; hue: string; glow: string; screen?: string; blood?: boolean; money?: string }
/** Real pictures laid behind and into the generated hero (tools/thumb/layers.py). Null when it was built, else why not. */
export function layerThumb(root: string, hero: string, out: string, l: Layers): string | null {
  const py = process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts", "venv", "bin", "python");
  const r = spawnSync(py, ["-I", path.join(root, "tools/thumb/layers.py"), hero, out, "--wall", l.wall, "--hue", l.hue.replace("#", ""), "--glow", l.glow.replace("#", ""), ...(l.screen ? ["--screen", l.screen, ...(l.blood ? ["--blood", "1"] : [])] : []), ...(l.money ? ["--money", l.money] : [])], { cwd: root, encoding: "utf8", timeout: 180_000 });
  return r.status === 0 && existsSync(out) ? null : (r.stderr || r.stdout || "no answer").trim().split("\n").at(-1)!.slice(0, 200);
}

/** The prompt sent: the agent's idea, plus the rules the owner's test proved necessary. */
export function generationPrompt(o: { prompt: string; person?: string; words: string[]; aspect: "16:9" | "9:16" }): string {
  const rules = [
    o.person ? `The person is ${o.person}, exactly as in the reference images: keep their face, skin tone, features, hair and build unchanged. Do not lighten, darken or recolour their skin; do not change their hair.` : "",
    o.words.length ? `The only text in the image is: ${o.words.map((w) => `"${w}"`).join(", ")}, spelled exactly. No other words, letters, captions or titles.` : "No text, letters, captions or titles anywhere in the image.",
    "Real logos and emblems appear only as in the reference images; never invent a logo, emblem or brand mark.",
    // not "photographic": hand Uber's generated thumbnail was picked out 3 of 3 as "photoreal, AI-smooth" (2026-12-02);
    // the channel's heroes are painted — heavy retouch, visible texture and grain, HDR crunch, graphic contrast
    "A painted, heavily retouched digital illustration in the style of a YouTube business-documentary thumbnail: visible skin texture and grain, crunchy HDR detail, graphic contrast and saturated colour; not a smooth, clean, photoreal render.",
    o.aspect === "9:16" ? "Vertical frame; keep every word in the top third, nothing important in the bottom fifth or the right tenth." : "Wide 16:9 frame.",
  ].filter(Boolean);
  return `${o.prompt.trim()}\n\n${rules.join(" ")}`;
}

export type Likeness = (refs: string[], tests: string[]) => Promise<Array<number | null>>;

/** FaceNet likeness (tools/thumb/likeness.py): cosine of the largest face in each test image to the mean of the
 *  reference faces. Needs facenet-pytorch: OPUMIA_FACE_PY, else ~/.opumia/face-venv (its own venv: facenet pins torch
 *  2.2, the project's tools run torch 2.6), else OPUMIA_PY; without it every score is null (fails). */
export function facePython(): string {
  const own = path.join(process.env.HOME ?? "", ".opumia", "face-venv", "bin", "python");
  return process.env.OPUMIA_FACE_PY ?? (existsSync(own) ? own : process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts", "venv", "bin", "python"));
}
export function faceLikeness(root: string): Likeness {
  return async (refs, tests) => {
    const py = facePython();
    const out = await new Promise<string>((resolve) => {
      const p = spawn(py, ["-I", path.join(root, "tools/thumb/likeness.py"), "--json", "--ref", ...refs, "--test", ...tests], { cwd: root, stdio: ["ignore", "pipe", "ignore"] });
      let s = "";
      p.stdout.on("data", (d: Buffer) => (s += d.toString()));
      p.on("close", () => resolve(s));
      p.on("error", () => resolve(""));
    });
    try {
      const j = JSON.parse(out.trim().split("\n").at(-1) ?? "{}") as { ok?: boolean; results?: Array<{ score: number | null }> };
      if (!j.ok || !j.results) return tests.map(() => null);
      return tests.map((_, k) => j.results![k]?.score ?? null);
    } catch {
      return tests.map(() => null);
    }
  };
}

/** Pass/fail for a real person's likeness: unmeasured fails. */
export const likenessIssue = (person: string, score: number | null): { kind: string; detail: string } | null =>
  score === null ? { kind: "likeness_unchecked", detail: `${person}'s face could not be measured against their real frames (no face found, or the FaceNet check is not installed: OPUMIA_FACE_PY). A real person's generated face ships only with a likeness of ${LIKENESS_BAR}+.` }
  : score < LIKENESS_BAR ? { kind: "likeness_low", detail: `${person}'s likeness is not held: the generated face matches their real frames at ${score.toFixed(2)} (needs ${LIKENESS_BAR}+). Regenerate from sharper, larger real frames, and keep the face big.` }
  : null;

/**
 * Spend before a generation: estimated, refused when the film's approved limit cannot carry it; booked in the ledger.
 * Without an approved spend limit (setBudget), nothing is generated.
 */
export async function paidGeneration(gen: ImageGenerator, r: GenerateRequest, log: (s: string) => void = () => {}): Promise<{ ok: true; result: GenerateResult } | { ok: false; why: string }> {
  const est = await gen.estimate(r);
  // the stage's own work inside the film's hard limit (a ladder rung: the repair pool), like the agent's own turns
  const left = filmLimit() === null ? null : (agentLeft() ?? 0);
  if (left === null) return { ok: false, why: "no approved spend limit is set for this film: generation is paid and runs only inside the owner's approved limit" };
  if (left < est) return { ok: false, why: `the film's approved spend limit has $${left.toFixed(2)} left; this generation would cost about $${est.toFixed(2)}` };
  let res: GenerateResult;
  try {
    res = await gen.generate(r);
  } catch (e) {
    return { ok: false, why: `generation failed: ${String((e as Error).message ?? e).slice(0, 240)}` };
  }
  recordExternal("publish.generate", `${gen.provider.toLowerCase()}:${HIGGSFIELD_MODEL()}`, res.files.length, res.usd);
  // the prompt library: every generation with its prompt and files; its outcomes join it by file in data/thumbs/verdicts.jsonl
  try {
    const dir = process.env.OPUMIA_THUMBS_DIR ?? path.join(process.cwd(), "data", "thumbs");   // tests point it elsewhere
    mkdirSync(dir, { recursive: true });
    appendFileSync(path.join(dir, "prompts.jsonl"), JSON.stringify({ at: new Date().toISOString().slice(0, 19), provider: gen.provider, model: HIGGSFIELD_MODEL(), prompt: r.prompt, aspect: r.aspect, refs: r.refs, files: res.files, usd: res.usd }) + "\n");
  } catch { /* the library is a record, never a reason to lose a paid generation */ }
  log(`    generated ${res.files.length} image(s) with ${gen.model} ($${res.usd.toFixed(2)})`);
  return { ok: true, result: res };
}

/** Full-size tiles for inspection: the whole image and its four quadrants at source resolution. */
export async function inspectionTiles(file: string, dir: string, id: string): Promise<string[]> {
  await mkdir(dir, { recursive: true });
  const crops: Array<[string, string]> = [["full", "scale='min(1600,iw)':-2"], ["tl", "crop=iw/2:ih/2:0:0"], ["tr", "crop=iw/2:ih/2:iw/2:0"], ["bl", "crop=iw/2:ih/2:0:ih/2"], ["br", "crop=iw/2:ih/2:iw/2:ih/2"]];
  const out: string[] = [];
  for (const [k, vf] of crops) {
    const t = path.join(dir, `${id}_${k}.jpg`);
    await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", file, "-vf", `${vf},scale='min(1600,iw)':-2`, "-q:v", "2", "-frames:v", "1", "-update", "1", t]);
    out.push(t);
  }
  return out;
}

export const SLOP_PARTS = ["faces", "eyes", "teeth", "hands", "lettering", "logos", "crowds", "skin_tone", "off_brief"] as const;
export interface SlopVerdict { clean: boolean; checks: Array<{ part: (typeof SLOP_PARTS)[number]; verdict: "clean" | "defect" | "absent"; detail: string }>; defects: string[] }
export type SlopCheck = (i: { tiles: string[]; brief: string; words: string[]; person?: string; cover: boolean }) => Promise<SlopVerdict>;

const SlopSchema = z.object({
  checks: z.array(z.object({
    part: z.enum(SLOP_PARTS),
    verdict: z.enum(["clean", "defect", "absent"]),
    detail: z.string().describe("what exactly is wrong and where, or why it is clean"),
  })),
});

/** An independent judge looks at every tile with the slop checklist (Sonnet; the agent that made it does not judge it). */
export const slopJudge: SlopCheck = async (i) => {
  const blocks: Anthropic.Beta.BetaContentBlockParam[] = [];
  const names = ["the whole image", "top-left quarter at full size", "top-right quarter at full size", "bottom-left quarter at full size", "bottom-right quarter at full size"];
  for (const [k, t] of i.tiles.entries()) blocks.push({ type: "text", text: names[k] ?? `tile ${k}` }, { type: "image", source: { type: "base64", media_type: "image/jpeg", data: (await readFile(t)).toString("base64") } });
  blocks.push({ type: "text", text: `BRIEF: ${i.brief}\nALLOWED WORDS: ${i.words.length ? i.words.map((w) => `"${w}"`).join(", ") : "none"}${i.person ? `\nREAL PERSON SHOWN: ${i.person} (their skin tone, features and hair must be unchanged from life)` : ""}${i.cover ? "\nTHIS IS A 9:16 COVER: words in the bottom fifth or the right tenth are off-brief (the feed covers them)." : ""}` });
  const res = await structured({
    stage: "publish.inspect",
    model: ROLE_MODEL.finalCutJudge,
    system: [plain(`You inspect a YouTube thumbnail at full size for AI-generation defects before anyone sees it. Be strict: the owner accepts no slop. For every part give clean, defect or absent:
faces (melted, asymmetric, waxy, doubled, a stranger's face), eyes (mismatched, wrong gaze, extra irises), teeth (merged, too many), hands (extra or fused fingers, broken wrists), lettering (misspelled, garbled, or ANY word that is not in the allowed words), logos (an invented or scribbled emblem or brand mark, a wrong real logo), crowds (melted or repeated faces), skin_tone (a real person's skin lightened, darkened or recoloured, hair or features changed), off_brief (anything the brief did not ask for: a title written across it, extra objects, a different idea).
Judge only what you see. Small invisible micro-text (bill serials) is not a defect.`)],
    user: blocks,
    schema: SlopSchema,
    effort: "medium",
    maxTokens: 3000,
  });
  return slopVerdict(res.data.checks);
};

export function slopVerdict(checks: SlopVerdict["checks"]): SlopVerdict {
  const defects = checks.filter((c) => c.verdict === "defect").map((c) => `${c.part}: ${c.detail}`);
  const seen = new Set(checks.map((c) => c.part));
  // a judge that skipped a part did not inspect it
  const missing = SLOP_PARTS.filter((p) => !seen.has(p));
  return { clean: defects.length === 0 && missing.length === 0, checks, defects: [...defects, ...missing.map((p) => `${p}: not inspected`)] };
}

/** A generated thumbnail or cover, as the packaging report carries it. */
export interface GeneratedInfo { provider: string; model: string; prompt: string; person?: string; personRefs?: string[]; likeness?: number | null; source: string; requestId?: string }

/** Credit ledger entries for generated packaging (film-agent credits/packaging.json): kind thumbnail / cover, marked
 *  AI-generated, so the gate passes them as packaging and refuses them if they reach the film. */
export function aiPackagingCredits(items: Array<{ kind: "thumbnail" | "cover"; file: string; gen: GeneratedInfo }>): Array<{ file: string; kind: string; source: string; license: string; note: string }> {
  return items.map((x) => ({
    file: x.file,
    kind: x.kind,
    source: `${x.gen.provider} (${x.gen.model})`,
    license: "AI-generated (the account's own generated output)",
    note: `AI-generated ${x.kind}${x.gen.person ? `; shows ${x.gen.person}, generated from their real frames (likeness ${x.gen.likeness?.toFixed(2) ?? "?"})` : ""}${x.gen.requestId ? `; request ${x.gen.requestId}` : ""}`,
  }));
}

/** An internal record of the generated packaging (kept in publish.json, never put in the YouTube description), and
 *  whether YouTube's altered or synthetic content label is needed (never for packaging alone: the label covers the
 *  video, and the film has no generated pixels). */
export function aiDisclosure(items: Array<{ kind: "thumbnail" | "cover"; gen: GeneratedInfo }>): { line: string; alteredOrSyntheticLabel: boolean } | null {
  if (!items.length) return null;
  const what = [...new Set(items.map((x) => x.kind))].join(" and ");
  const people = [...new Set(items.map((x) => x.gen.person).filter((p): p is string => Boolean(p)))];
  return {
    line: `The ${what} of this video ${items.length > 1 && what.includes(" and ") ? "were" : "was"} made with generative AI (${items[0]!.gen.model})${people.length ? `, showing ${people.join(" and ")} from real footage of them` : ""}. The film itself uses only real footage and pictures.`,
    // owner (2026-11-29): YouTube's label covers the video, and AI help with a thumbnail or cover is exempt; the
    // packaging is never in the film, so the label stays off for a film with no AI
    alteredOrSyntheticLabel: false,
  };
}
