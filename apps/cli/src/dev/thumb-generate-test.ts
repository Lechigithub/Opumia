// Offline proof of generated packaging (owner, 2026-11-29: thumbnails and covers may be generated, the film never):
// a MOCKED generator, likeness and slop judge drive the packaging agent's real tools through a scripted loop.
//   npx tsx apps/cli/src/dev/thumb-generate-test.ts
// No paid API is called: OPUMIA_NO_CLAUDE makes every Claude call fail, the Higgsfield client gets a fake fetch.
// Writes out/_thumb-generate-test/.
process.env.OPUMIA_NO_CLAUDE = "1";
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import {
  aiDisclosure, aiPackagingCredits, faceLikeness, filmSpent, generationPrompt, higgsfieldGenerator, likenessIssue, packagingAgent, paidGeneration, recordExternal, setBudget, slopVerdict, SLOP_PARTS, thumbBand, thumbIssues,
  type AgentTool, type ImageGenerator, type PackagingPicture, type SlopVerdict,
} from "@opumia/agents";
import { run } from "@opumia/senses";
import { aiInFilm } from "../film-agent/gate.js";
import { tmpdir } from "node:os";
// a test never writes the real prompt library (data/thumbs/prompts.jsonl)
process.env.OPUMIA_THUMBS_DIR ??= path.join(tmpdir(), "opumia-thumbs-test");

const dir = path.resolve("out/_thumb-generate-test");
await rm(dir, { recursive: true, force: true });
await mkdir(dir, { recursive: true });
let failed = 0;
const check = (name: string, ok: boolean, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};
const picture = async (file: string, src: string, size: string) => {
  await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", `${src}=size=${size}:rate=1`, "-frames:v", "1", "-update", "1", file]);
  return file;
};

// a mocked GPT Image 2.6: writes a 2K test picture per variant, counts its calls
let generated = 0;
const mock: ImageGenerator = {
  provider: "Higgsfield",
  model: "GPT Image 2.6",
  estimate: async (r) => 0.25 * r.variants,
  generate: async (r) => {
    generated++;
    await mkdir(r.outDir, { recursive: true });
    const files: string[] = [];
    for (let k = 0; k < r.variants; k++) files.push(await picture(path.join(r.outDir, `${r.id}_${k}.png`), "testsrc2", "2048x1152"));
    return { files, usd: 0.25 * files.length, model: "GPT Image 2.6", requestId: `req-${generated}` };
  },
};
const req = { prompt: "p", refs: [], aspect: "16:9" as const, variants: 1, outDir: path.join(dir, "gen0"), id: "g0" };

// 1. spend: nothing is generated without an approved limit, or past it; what it costs is booked
setBudget(null);
const noLimit = await paidGeneration(mock, req);
check("no approved spend limit → refused, nothing sent", !noLimit.ok && generated === 0, noLimit.ok ? "" : noLimit.why);
setBudget(1.0);
recordExternal("test.spent", "earlier", 1, 0.9);
const over = await paidGeneration(mock, req);
check("past the film's limit → refused", !over.ok && generated === 0, over.ok ? "" : over.why);
setBudget(5.0);
const before = filmSpent();
const ok = await paidGeneration(mock, req);
check("inside the limit → generated and booked in the film's ledger", ok.ok && generated === 1 && Math.abs(filmSpent() - before - 0.25) < 1e-6, `spent ${(filmSpent() - before).toFixed(2)}`);

// 2. the prompt carries the rules the owner's test proved necessary
const pr = generationPrompt({ prompt: "her face sealed in toy packaging", person: "Emma", words: ["EMMA"], aspect: "16:9" });
check("prompt keeps a real person's skin tone, features and hair, and forbids other words", /skin tone/.test(pr) && /recolour/.test(pr) && /"EMMA"/.test(pr) && /No other words/.test(pr));

// 3. likeness: 0.75 or it cannot be shipped; an unmeasured face fails
check("likeness bar", likenessIssue("Emma", 0.74)?.kind === "likeness_low" && likenessIssue("Emma", null)?.kind === "likeness_unchecked" && likenessIssue("Emma", 0.76) === null);
const ref = await picture(path.join(dir, "ref.png"), "testsrc", "640x480");
process.env.OPUMIA_FACE_PY = "/nonexistent/python";
const fl = await faceLikeness(process.cwd())([ref], [ref]);
delete process.env.OPUMIA_FACE_PY;
check("likeness without FaceNet fails closed (null, never a pass)", fl.length === 1 && fl[0] === null);

// 4. slop: a judge that skipped a part did not inspect it
const allClean = SLOP_PARTS.map((part) => ({ part, verdict: "clean" as const, detail: "ok" }));
check("slop verdict", slopVerdict(allClean).clean && !slopVerdict(allClean.slice(1)).clean && !slopVerdict([...allClean.slice(1), { part: "faces", verdict: "defect", detail: "melted" }]).clean);

// 5. the measure no longer refuses a thumbnail that reads as generated
const band = thumbBand("magnates-media", []);
const label = { hero: "person", heroShare: 0.5, heroCutout: true, faces: 1, expression: "strong", background: "photo_scene", elements: 2, words: 1, textHeight: 0.2, textStyle: "label_box", textLook: "white on red", marks: [], makeable: "needs_invention", why: "a scene no photo shows", reach: "face_alteration" } as const;
check("measure: no not_real_pictures refusal", !thumbIssues(label as never, { colourfulness: 120, luma: 0.4 }, band).some((x) => x.kind === "not_real_pictures"));

// 6. credit and disclosure: kind thumbnail / cover, marked AI-generated; the gate passes it as packaging only
const gen = { provider: "Higgsfield", model: "GPT Image 2.6", prompt: "p", person: "Emma", likeness: 0.93, source: "g.png", requestId: "req-1" };
const credits = aiPackagingCredits([{ kind: "thumbnail", file: "thumbnail.jpg", gen }, { kind: "cover", file: "cover_9x16.jpg", gen: { ...gen, person: undefined } as never }]);
check("credits are kind thumbnail/cover and marked AI-generated", credits.length === 2 && credits[0]!.kind === "thumbnail" && credits[1]!.kind === "cover" && credits.every((c) => /AI-generated/.test(c.license) && /AI-generated/.test(c.note)));
check("the gate passes generated packaging, refuses it in the film", aiInFilm(credits, ["img/real.jpg"]).length === 0 && aiInFilm(credits, ["img/real.jpg", "img/thumbnail.jpg"]).length === 1);
const disc = aiDisclosure([{ kind: "thumbnail", gen }]);
check("description line, and no altered/synthetic label for packaging (it covers the video; owner 2026-11-29)", Boolean(disc && /generative AI/.test(disc.line) && /GPT Image 2.6/.test(disc.line) && /real footage and pictures/.test(disc.line) && !disc.alteredOrSyntheticLabel) && aiDisclosure([{ kind: "cover", gen: { ...gen, person: undefined } as never }])?.alteredOrSyntheticLabel === false && aiDisclosure([]) === null);

// 7. the Higgsfield client: credentials only in the Authorization header to Higgsfield, never to the upload URL or in a URL
{
  process.env.HF_API_KEY_ID = "test-id";
  process.env.HF_API_KEY_SECRET = "test-secret";
  const calls: Array<{ url: string; auth?: string; body?: string }> = [];
  const fake = (async (url: string, init?: RequestInit) => {
    const h = (init?.headers ?? {}) as Record<string, string>;
    calls.push({ url, ...(h.Authorization ? { auth: h.Authorization } : {}), ...(typeof init?.body === "string" ? { body: init.body } : {}) });
    const j = (o: unknown) => new Response(JSON.stringify(o), { status: 200 });
    if (url.endsWith("/files/generate-upload-url")) return j({ public_url: "https://cdn.test/ref.png", upload_url: "https://s3.test/put?sig=1", upload_headers: { "Content-Type": "image/png" } });
    if (url.startsWith("https://s3.test/")) return new Response("", { status: 200 });
    if (url.endsWith("/gpt_image_2_6")) return j({ request_id: "r1", status_url: "https://api.test/requests/r1/status" });
    if (url.endsWith("/requests/r1/status")) return j({ status: "completed", images: [{ url: "https://cdn.test/out.png" }] });
    if (url === "https://cdn.test/out.png") return new Response(new Uint8Array([137, 80, 78, 71]), { status: 200 });
    return new Response("{}", { status: 404 });
  }) as typeof fetch;
  const hf = higgsfieldGenerator({ base: "https://api.test", fetch: fake });
  const r = await hf.generate({ prompt: "x", refs: [ref], aspect: "16:9", variants: 1, outDir: path.join(dir, "hf"), id: "h" });
  const submit = calls.find((c) => c.url.endsWith("/gpt_image_2_6"));
  const body = JSON.parse(submit?.body ?? "{}") as { image_urls?: string[]; aspect_ratio?: string; quality?: string };
  check("Higgsfield client: upload → submit with references → poll → download", r.files.length === 1 && body.image_urls?.[0] === "https://cdn.test/ref.png" && body.aspect_ratio === "16:9" && body.quality === "high");
  check("Higgsfield client: key only in Higgsfield's Authorization header", calls.filter((c) => c.url.startsWith("https://api.test")).every((c) => c.auth === "Key test-id:test-secret") && calls.filter((c) => !c.url.startsWith("https://api.test")).every((c) => !c.auth) && calls.every((c) => !c.url.includes("test-secret")));
  delete process.env.HF_API_KEY_ID;
  delete process.env.HF_API_KEY_SECRET;
}

// 8. the packaging agent's own tools, driven by a scripted loop
{
  const face = await picture(path.join(dir, "emma_frame.png"), "testsrc", "1280x720");
  const pics: PackagingPicture[] = [
    { slot: 0, pub: "pic/emma.png", file: face, depicts: "Emma, real frame", kind: "photo", aspect: 16 / 9, width: 1280, face: true, named: true },
    { slot: 1, pub: "pic/stranger.png", file: face, depicts: "a stock face", kind: "photo", aspect: 16 / 9, width: 1280, face: true, named: false },
  ];
  const likenesses = [0.62, 0.93];
  const verdicts: SlopVerdict[] = [slopVerdict([...allClean.filter((c) => c.part !== "logos"), { part: "logos", verdict: "defect", detail: "an invented emblem on the box" }]), slopVerdict(allClean)];
  const out: Record<string, string> = {};
  const say = (x: unknown) => (typeof x === "string" ? x : (x as Array<{ type: string; text?: string }>).filter((b) => b.type === "text").map((b) => b.text).join("\n"));
  const script: Array<[string, string, unknown]> = [
    ["fake_person", "generate_thumbnail", { conceptId: "B", concept: "her face sealed in toy packaging", prompt: "a toy box", words: ["EMMA"], referenceSlots: [], person: { name: "Emma", slots: [1] } }],
    ["low", "generate_thumbnail", { conceptId: "B", concept: "her face sealed in toy packaging", prompt: "a toy box", words: ["EMMA"], referenceSlots: [], person: { name: "Emma", slots: [0] } }],
    ["submit_low", "submit_package", { title: "The AI Girlfriend", id: "r1", why: "t" }],
    ["good", "generate_thumbnail", { conceptId: "B", concept: "her face sealed in toy packaging", prompt: "a toy box", words: ["EMMA"], referenceSlots: [], person: { name: "Emma", slots: [0] } }],
    ["inspect_slop", "inspect_full_size", { id: "r2" }],
    ["submit_slop", "submit_package", { title: "The AI Girlfriend", id: "r2", why: "t" }],
    ["inspect_clean", "inspect_full_size", { id: "r2" }],
    ["submit_clean", "submit_package", { title: "The AI Girlfriend", id: "r2", why: "t" }],
  ];
  const gen0 = generated;
  let tools: AgentTool[] = [];
  const report = await packagingAgent({
    channel: "magnates-media", jobDir: dir, band, craft: null, quality: null, references: [],
    facts: { claims: [], summary: "an AI companion", topic: "Emma", sources: [], story: { characters: [{ name: "Emma", role: "the AI" }] } } as never,
    script: { title: "AI Emma", segments: [{ text: "Emma is an AI.", role: "twist", startS: 0, claims: [] }] } as never,
    design: { palette: { primary: "#ff0000", accent: "#ffff00" } } as never,
    pictures: { pics, brief: (p: PackagingPicture) => `[${p.slot}] ${p.depicts}`, slotMap: () => ({}), takeDirty: () => false, filmShots: () => [], searchLibrary: () => [], addGenerated: async (i: { file: string; depicts: string; face: boolean }) => { const p: PackagingPicture = { slot: pics.length, pub: "pic/g.png", file: i.file, depicts: i.depicts, kind: "photo", aspect: 16 / 9, face: i.face, named: false }; pics.push(p); return p; } } as never,
    render: async () => {},
    generate: mock,
    likeness: async () => [likenesses.shift() ?? null],
    slopCheck: async () => verdicts.shift()!,
    loop: (async (o: { tools: AgentTool[] }) => {
      tools = o.tools;
      for (const [k, name, input] of script) out[k] = say(await tools.find((t) => t.name === name)!.run(input as never));
      return { turns: script.length, calls: {}, stopped: "done", usd: 0 };
    }) as never,
  });
  check("generate tool offered only with a generator", tools.some((t) => t.name === "generate_thumbnail") && tools.some((t) => t.name === "inspect_full_size"));
  check("a real person only from their verified frames (a stranger's picture refused, nothing sent)", /NOT GENERATED/.test(out.fake_person ?? "") && /real frames/.test(out.fake_person ?? ""));
  check("two generations sent through the mocked GPT Image 2.6", generated - gen0 === 2);
  check("likeness 0.62 → blocked at submit", /0\.62/.test(out.low ?? "") && /likeness/i.test(out.submit_low ?? "") && /NOT ACCEPTED/.test(out.submit_low ?? ""));
  check("nothing generated is submitted uninspected", /inspect r1 full size first/.test(out.submit_low ?? ""));
  check("full-size inspection finds the faked emblem → blocked", /SLOP/.test(out.inspect_slop ?? "") && /failed the full-size inspection/.test(out.submit_slop ?? ""));
  check("clean and likeness 0.93 → only the title and blind test remain", /CLEAN/.test(out.inspect_clean ?? "") && !/likeness|inspect/i.test(out.submit_clean ?? "") && /imposter_test/.test(out.submit_clean ?? ""), (out.submit_clean ?? "").replace(/\n/g, " ").slice(0, 160));
  check("the generated image is a picture too (to composite the real logo over it)", pics.some((p) => /^GENERATED|toy packaging/.test(p.depicts) && p.slot >= 2));
  const kept = report.thumbnail;
  check("an unsubmitted package never keeps an uninspected or unlike generated render", !kept || (kept.generated?.likeness ?? 1) >= 0.75, kept ? kept.id : "none kept");
}

console.log(`\n${failed ? `${failed} FAILED` : "all pass"}`);
process.exit(failed ? 1 : 0);
