# Lesson checks: which lessons are enforced in code, and which are only prose

Audit of 2026-11-30. Sources read: the assistant's memory files (`~/.claude/projects/-Users-lechi-Opumia/memory/*.md`),
`data/agents/*/magnates-media.md`, `packages/agents/skills/*.md`, `docs/HAND-FILMS-2.md`, `docs/HAND-FILMS-3.md` and
`out/hand-uber/REVIEW.md`. Enforcement code searched: `apps/cli/src/film-agent/` (gate, checks, scene-check, footage,
plan, process, run guard, mix, blind, tools), `tools/world/*.py`, `packages/agents/src/` (thumb-generate,
packaging-agent, research-agent, script-referee) and `apps/cli/src/dev/regressions.ts`.

A lesson counts as **enforced** only where code refuses the work: a gate FAIL, a plan or scene-check refusal, a tool
that will not do it, or a FIX finding that the gate requires to be answered. **Partial** means the code covers some
instances, or only reports them (severity `look`, advisory, or an answer that only needs to be written down). **NONE**
means no code was found. This is history and an audit, not instructions.

Where written: MEM = memory file, LES = `data/agents/<agent>/magnates-media.md`, SK = skill, HF2/HF3 =
`docs/HAND-FILMS-2/3.md`, UBER = `out/hand-uber/REVIEW.md`. Paths below are relative to `apps/cli/src/film-agent/`
unless they name another place.

## Enforced since this audit (2026-11-30, same day)

- **Preflight before any full render** (`preflight.ts`, `film-tools preflight`; render refusal in
  `packages/motion-engine/src/hand/stamp.ts` + `render-film.ts`; reg `preflight-before-render`): the gate's own source
  checks (`gate.ts:sourceChecks`, one function for both), type, type look, dark frames and the referee on 120 stills at
  the gate's sample times. Moves classes A (text on screen), B (dark frames), F (fair use on screen) and the referee
  from the finished film to minutes before the render. The agent's failed preflight becomes FIX findings (`checks.ts`).
- **Foreign script on screen** (class A): `type_check.py` reports it, the gate refuses it unless WORLD.md says why
  (`gate.ts` foreign_text; reg `foreign-text`); preflight looks on all 120 stills, so the film's end is covered too.
  Letters that look Latin (Cyrillic о, Greek ο …) never count: OCR reads digits as them.
- **Fair use on screen at scene-check** (row 4): `scene-check.ts` now uses `plan.ts:screenSeconds` like the gate.
- **Loudness meters on long films** (class F): `mix.ts`, `gate.ts` (reg `long-film-meter`).

- **Text on every asset** (class A): preflight's `asset_text` reads 3 frames of every clip and every picture.
- **Type look on stills with a margin**: stills must clear the bar by 0.02 (they read slightly unlike the encoded film;
  hand Uber 1.906+ on stills, 1.898 at the gate) — reg `type-look-margin`.
- **Licences listed** (`gate.ts` licences_listed, in preflight too; reg `licences-listed`): every picture on screen is
  named in LICENSES.md; backups (`Film.v1.tsx`) are not the film.
- **The blind check gates the render and the film** (`preflight.ts` blind, `gate.ts` blind_film; reg
  `blind-gates-the-film`): judges with no API key through `film-tools blind --no-judges` + `blind-score`.
- **Source mix** (`source-mix.ts`, preflight and gate source_mix; reg `source-mix`): generic stock b-roll ≤ 27 % of
  frames by the channel's own shot labels (hand Uber 53 %; the channel's films median 13 %, max 31 %).
- **No agent render on a failed preflight** (`run.ts`; reg `no-render-on-failed-preflight`).
- **Lessons are checks** (`film-tools lesson --check|--open`, `benchmark.ts:lessonAudit`; reg `lessons-are-checks`).
- **Benchmark ledger** (`stages.jsonl` per film, `film-tools benchmark`, `data/benchmarks.json`; reg `benchmark-ledger`).
- Tried and dropped: a palette-drift measure (frames' colour casts against the film's median cast) did not separate
  hand Uber (32.6) from the channel's own films (median 32.3), so it is no check.

Still open from section 3: frame integrity (black/frozen frames; the `qa.ts` the QA agent cites is gone), line fit,
repeats inside one film, figures on screen and their units against the line (hand Uber's vote bar: an open lesson),
the thumbnail concept check, and "one type world from the subject" (judges named one kinetic-type template; the type
look compares only against our earlier films).

## 1. Every distinct lesson

| # | Lesson | Where written | Enforced by | Stage | Class |
|---|---|---|---|---|---|
| 1 | No generated pixels in the film; thumbnail and cover may be | MEM product, SK packaging | `gate.ts:83-94` no_ai; reg `ai-packaging-only`, `thumb-source-in-public` | gate | K |
| 2 | Never the channel's own material, never lift from documentary channels | SK film-agent:95, CLAUDE | `gate.ts:72-73,93-95`; guard `run.ts:52` (moments, bank, thumb_cache) | guard, gate | K |
| 3 | Press and film clips ≤ 8.5 s, muted, logged | MEM product, SK film-agent:59 | `tools.ts:198` (cut capped), `gate.ts:71` | tool, gate | K |
| 4 | Real footage ≤ 27 % of runtime, measured on screen, not from the ledger | UBER, MEM acceptance | `gate.ts:66-73` + `plan.ts:108` screenSeconds; reg `fair-use-on-screen`. Scene-check still uses ledger seconds (`scene-check.ts:72-78`) | gate (scene-check by proxy) | K, F |
| 5 | Every picture credited | SK builder | `scene-check.ts:65-68`, `gate.ts:76-81` | scene-check, gate | K |
| 6 | Every bed and effect licensed and off cooldown | CLAUDE, mix | `tools.ts:370-385`, `gate.ts:133-137`; reg `wiring` | tool, gate | I |
| 7 | Pictures and moments a recent film used are on cooldown | SK film-agent:102 | `tools.ts:203,242,266` | tool | E |
| 8 | One source, moment or file never in two scenes | LES film-agent (juicero-3), SK builder:31 | `tools.ts:201,261`; `scene-check.ts:59-62` own_media; `checks.ts:117-123` FIX | tool, scene-check, pre-finisher | E |
| 9 | Adjacent shots never the same picture or framing on a hard cut | LES qa (Nokia, Theranos) | NONE | never | E |
| 10 | A device or chart template is not repeated through the film (chart ×4, money ×2, torn labels) | LES qa, MEM pictures-must-show-the-line | Partial: boxed small labels only, `gate.ts:61` smallBoxed; reg `bl6-type-template` | gate | E |
| 11 | Signature object: a real thing this story owns, not generic, not drawn, not reused | SK planner:42-48 | `plan.ts:281-282`, `gate.ts:97-104`; reg `originality` | plan, gate | E |
| 12 | Words set unlike our earlier films (type look ≥ channel spread 1.906) | CLAUDE, HF3 | `checks.ts:210-215` FIX, `gate.ts:114-118`, on mocks `blind.ts:258`; reg `type-look` | mock-blind, gate | E |
| 13 | Never copy an earlier film's treatment; no template | MEM build-like, one-path | Partial: world check `checks.ts:201-207` (FIX only when its text says FAIL/too close), plus #12 | pre-finisher | E |
| 14 | One hand-over kind ≤ 80 %; ≥ 2 layers on stills, not all push-ins | SK planner:37-38 | `plan.ts:222-233` | plan | G |
| 15 | ≥ 25 % of beats carry a gag of real cut-outs, never icons | SK planner, HF3 | `plan.ts:213-220,234` | plan | G |
| 16 | Palette and type taken from the subject's own things | SK planner:34, HF3 | `plan.ts:201-204` | plan | G |
| 17 | Every beat built from a real channel shot; stock only where that shot is stock | SK planner:24-26 | `plan.ts:212,260-270` | plan | G |
| 18 | Planner watches ≥ 3 stretches of ≥ 2 films, reads sheets, ≥ 1 ref search per 3 beats | SK planner:10 | `process.ts:30-41` via `run.ts:256` | plan | G |
| 19 | Search real material of every named subject before stock; a person search where nothing real exists | SK planner:49,90 | `process.ts:43-45,64-71`; `plan.ts:171-175,300` | plan, scene-check | C |
| 20 | Blind check on mock stills before any builder (≥ 6 mocks, not a majority's pick, median < 50 %) | HF3, CLAUDE | `blind.ts:36-45,108-119`, `run.ts:266-275`; reg `blind-before-builders` | mock-blind | G |
| 21 | Blind script check before the paid narration | CLAUDE | `story.ts:148-155` | script | G |
| 22 | Builder looks at its stills, studies the ref, ranks candidates | SK builder:41 | `process.ts:50-63` | scene-check | G |
| 23 | Use the best footage found; the treatment must not bury it | SK builder:47,69-70 | `footage.ts:107-122` best_footage, footage_shows | scene-check | C |
| 24 | Lift weak stretches with footage, never with grade (scene ≥ 4.57, film ≥ 4.9) | SK film-agent:115, finisher | `scene-check.ts:105-118,131-134`, `gate.ts:105-112` | scene-check, gate | C |
| 25 | No stranger's face under a named person | SK film-agent:33, LES qa (Theranos ×2, Kodak, Juicero) | Partial: `checks.ts:169-178` FIX only when real material of that person is already in the film's credits | pre-finisher | C |
| 26 | Footage period matches the line's year | HF2 FedEx, SK finisher:8 | Partial: `checks.ts:164-168` FIX, only lines before 2009, never press | pre-finisher | C |
| 27 | Cast reenactments like the real person (age, sex, ethnicity, era) | LES film-agent (eiffel), SK planner:101 | NONE (only #26's period) | never | C |
| 28 | Every shot shows its line; no mood stand-ins | MEM pictures-must-show-the-line | Partial: world check line fit, advisory (`checks.ts:201-207`); the referee is not fit to the line (CLAUDE) | pre-finisher | C |
| 29 | Film/TV/press before stock | SK planner, HF3 | `plan.ts:211` (stock needs a film/press search), `plan.ts:270` | plan | C |
| 30 | No drawn instrument (gauge, dial, timer, counter) in any scene | SK film-agent:41-46 ("refused in code"), builder:67 | Partial: only the signature object (`plan.ts:151-162`) and gag cut-outs (`plan.ts:218`); scene code unchecked | plan | G |
| 31 | No invented UI cards, dashboards or app panels where real screenshots exist | MEM acceptance, SK builder:25,67 | NONE | never | G |
| 32 | No words in a foreign script on screen | UBER | Partial: `gate.ts:56-59` via `tools/world/type_check.py:64-82`; 60 frames of the first 600 s only (`type_check.py:41`); reg `foreign-text` | gate | A |
| 33 | Zoom into every texture and backdrop for text before a render | MEM acceptance, UBER | NONE (only #32's sample of the finished film) | never | A |
| 34 | No garbled or pseudo lettering anywhere | MEM acceptance | Partial: generated packaging only, model judge `packages/agents/src/thumb-generate.ts:221-230`; film: NONE | packaging | A, L |
| 35 | Broadcaster captions and logos cropped out of clips | SK builder:71 | Partial: `footage.ts:79-96,123-127` on 3 stills, OCR boxes of ≥ 3 words, real clips only | scene-check | A |
| 36 | Converter and MOVIECLIPS watermarks cropped or the clip dropped | HF2 Eiffel, LES film-agent (emma) | Partial: #35 only; a one-word mark is skipped (`footage.ts:90`) | scene-check | A |
| 37 | Never a real masthead or brand on a designed record | LES film-agent (eiffel), SK builder:86 | NONE | never | A |
| 38 | Never a line sliced in half from a paywalled capture | LES film-agent (emma) | NONE | never | A |
| 39 | Chart labels inside the frame; caption contrast ≥ 3:1 | LES qa (Theranos ×3) | NONE | never | A |
| 40 | No partial logo in a product shot's corners | LES qa (Nokia) | NONE | never | A |
| 41 | A figure on screen is the figure the voice says, shown only once it is said | LES film-agent (juicero-3), LES qa (Juicero ×2) | Partial: `checks.ts:125-149` value only, severity `look` (not gated); timing NONE | pre-finisher (advisory) | D |
| 42 | Reread every on-screen word against a new script after re-narration | HF3 | NONE | never | D |
| 43 | A data graphic's direction matches its line | LES qa (Quibi) | NONE | never | D |
| 44 | Words on ≤ ~69 % of frames | MEM openings, LES film-agent (emma) | Partial: measured as textFrames but left out of the gate (`gate.ts:61`) | never | E |
| 45 | Type inside the channel's band (boxed, size spread, capitals) | HF2, HF3 | `gate.ts:60-62`; reg `bl6-type-template` | gate | E |
| 46 | Dark but never invisible: no stretch ≥ 2 s below the channel's darkest 5 % | SK film-agent:47 | `scene-check.ts:93-96`, `checks.ts:195-199` FIX | scene-check, pre-finisher | B |
| 47 | No blank frame at a scene's start, middle or end | SK builder | `scene-check.ts:91-92` (3 stills) | scene-check | B |
| 48 | No blank card longer than ~1.5 s under narration | LES qa (Nikola ×2, Quibi) | Partial: only if it is also dark for ≥ 2 s (#46) | pre-finisher | B |
| 49 | No black frame between shots, no whip or tear onto black, no white flash | HF2 FedEx, LES film-agent (emma), UBER | NONE. `packages/agents/src/qa-agent.ts:2-3` cites black/frozen checks in `motion-engine/src/qa.ts`, which no longer exists | never | B |
| 50 | Word cards stand on footage, not bare grounds | UBER (≈ 37 cards) | Partial: only through the referee's score (#24) | gate | B |
| 51 | No shot longer than its clip (trim, rate), or it freezes | LES film-agent (emma) | NONE | never | M |
| 52 | Set the length from the new timed script before rendering | LES film-agent (emma), HF3 | Partial: `gate.ts:40` checks film ≥ narration after the render | gate (late) | M, F |
| 53 | Stills before renders (30–40 points; type look on the gate's 60 times) | SK film-agent:113, LES film-agent | NONE (the tool exists, nothing requires it) | never | F |
| 54 | Loudness −12.5 ± 1 LUFS, true peak ≤ −1.4 dB, metered fail-loud | HF2, UBER | `gate.ts:41-49`, `mix.ts:94-105`; reg `long-film-meter` | mix, gate | I |
| 55 | Beds not ducked, set 17.3/20.6 dB under the voice, room tone | CLAUDE | `mix.ts:33` (by construction) | mix | I |
| 56 | Closing music holds the body's level; no dead tail or drop at the end | LES qa (Nikola ×2, Juicero) | NONE (integrated loudness only) | never | I |
| 57 | The mix is of the current picture | CLAUDE | `gate.ts:44-46` | gate | M |
| 58 | A 9:16 film opens on its cover | MEM covers | `mix.ts:87-90`, `gate.ts:162-173`; reg `cover-first-frame` | mix, gate | L |
| 59 | Voice at its natural pace ±12 % | MEM product, SK voice | `gate.ts:129` | gate | J |
| 60 | Word error ≤ 1 %, ≤ 1 unresolved line | SK film-agent:104 | `gate.ts:130` | gate | J |
| 61 | Cold open pauses ≤ 0.6 s, title breath | CLAUDE | narration `shapeColdOpen`; reg `cold-open` | narration | J |
| 62 | Rising statement ends fixed; hear lines before retakes | LES voice (Kodak…Juicero) | `packages/narration/src/directed.ts:528` unresolved, gated by #60; reg `bl5-voice-delivery` | narration, gate | J |
| 63 | Write for speech: few commas and fillers ("actually" ×6) | UBER | Partial: the loose-word band in the writer's meter; repeats of one filler and comma stops NONE | script | J |
| 64 | No fact, cause or quote outside the fact sheet; claims word for word | SK writer:106, research:50-53 | `packages/agents/src/research-agent.ts:30,180` (claim checked on its page); reg `cause-caught` | story | J |
| 65 | Script referee bars (human 0.70/0.90, channel 0.50/0.75) | CLAUDE | `packages/agents/src/script-referee.ts`; reg `script-referee` | script | J |
| 66 | Write to length; never compress a passed script | LES writer (eiffel), HF2 | Partial: only the referee re-run catches the damage | script | J |
| 67 | A 9:16 short opens on its stakes in the first line | LES writer (fedex), HF2 | NONE (the owner caught it) | never | G |
| 68 | The opening is its own designed world ending in the title | MEM openings, LES film-agent (emma) | NONE | never | G |
| 69 | Each chapter opens on a chapter scene | SK film-agent:88 | `plan.ts:304-312` | plan | G |
| 70 | Scenes touch, 1.2–12 s, count fits the length | SK planner | `plan.ts:285-299` | plan | M |
| 71 | A real person's generated likeness ≥ 0.85; skin, features and hair unchanged | MEM ai-thumbnail-test, SK packaging:20 | `packages/agents/src/thumb-generate.ts:33,171-172`; `packaging-agent.ts:441` | packaging | L |
| 72 | Every generated image inspected at full size for slop | MEM acceptance, SK packaging:18 | `thumb-generate.ts:221-230` (model judge), `packaging-agent.ts:477-488` | packaging | L |
| 73 | Never ask the generator for lettering; real wordmark set on top | MEM acceptance, SK packaging:153 | Partial: the prompt says so (`thumb-generate.ts:132`); no OCR of the result | packaging | L, A |
| 74 | Thumbnail concept from the twin and ≥ 6 view-ranked channel thumbnails, before any pixel | MEM thumbnail-how, LES film-agent (emma), LES packaging | Partial: view-ranked titles listed (`packaging-agent.ts:416`); nothing checks the concept was built from them | never | G, L |
| 75 | Never real cut-outs pasted on a generated plate (reads as pasted) | SK packaging:128-131, MEM thumbnail-how | NONE | never | L |
| 76 | Thumbnail words ≤ 6, no figure the film never says, no stand-in face | SK packaging:43,218,247 | `packaging-agent.ts:441` blockers (stand_in_face, unspoken_figure, repeats_title, no_words) | packaging | L, D |
| 77 | Taste is a floor; score held out, never against a memorised thumbnail | CLAUDE | `packages/agents/src/taste.ts:430` heldOutReal; reg `taste-subject`, `taste-content` | packaging | F |
| 78 | Mirroring reverses sign text; polish never covers a drawn tag | LES film-agent (emma) | Partial: polish ordering, reg `thumb-polish`; reversed text NONE | packaging | L, A |
| 79 | A document at its own aspect; its proof marked on a gridded crop | SK builder:80-81, HF2 Eiffel | NONE | never | H |
| 80 | A mark from its cleanest source; never a small JPG upscaled; sharpness | SK builder:82, HF2 FedEx | NONE (sharpness check retired with the old pipeline, HF2 open item) | never | H |
| 81 | Every FIX answered in FIXES.md | SK finisher:10-11 | `gate.ts:138-144` | gate | G |
| 82 | Every outside tell answered in TELLS.md | SK finisher | Partial: `process.ts:76-82` word overlap ≥ 30 %, `run.ts:376-380`; not gated | finisher | G, F |
| 83 | Secrets unseen; Library/Reference read-only; no other film's workspace; no git | CLAUDE | `run.ts:31-96` guard; reg `film-agent` | every action | N |

**Counts:** 83 distinct lessons. **43 enforced**, 21 partial, 19 with no check.

## 2. Defect classes

| Class | Lessons | Whole class covered? | Cheapest stage for a whole-class check |
|---|---|---|---|
| **A. Unchecked pixels: text on screen** (foreign script, garble, burned-in captions, watermarks, mastheads, sliced lines, off-frame labels, partial logos) | 32–40, 73, 78 | No. Instances only: foreign script at the gate on 60 frames of the first 600 s; ≥ 3-word burned captions on 3 stills per scene. Nobody OCRs the assets themselves. | **Source code / assets**: OCR every file in `public/` at native size (and 3 frames of each clip) before any render; the film's 2 fps OCR (`checks.ts:130`) for what compositing adds |
| **B. Black, blank, frozen or empty frames** | 46–50 | No. Only stretches dark for ≥ 2 s, and 3 stills per scene. Sub-second black frames, flashes, freezes and bright blank cards are unchecked; the old black/frozen QA was deleted. | **Short segment render** (each scene's own window at 24 fps), plus a source check for #51 |
| **C. Picture does not show the line** (stranger under a name, wrong period, miscast, mood stock) | 19, 23–29 | Partial. Strong process checks (search first, rank, referee floor), but fit to the line is advisory, faces are checked only when real material is already in the film, period only before 2009. | **Stills of ~60 frames**: each scene's check stills against its words |
| **D. On-screen words and figures against the narration** | 41–43, 76 | No. The figure check exists but only reports (`look`), never checks timing, never checks words. | **Source code**: string literals in `src/scenes/*.tsx` against the timed script; OCR timing at pre-finisher |
| **E. Repeats and sameness** (in the film and across films) | 7–13, 44, 45 | Across films yes (cooldowns, signature object, type look). Inside a film only file-level repeats; adjacent look-alike shots and device or card overuse are unchecked. | **Source code** (component use per scene) + **stills** (adjacent scenes' similarity) |
| **F. Proxy measured instead of the output** | 4, 52, 53, 77, 82 | No. Fixed case by case after it bit (fair-use ledger, the meter buffer); the scene-check still uses the ledger, length is checked only after the render, stills-before-render is not required. | **Plan / source**: each check reads the artifact it judges; stale inputs refused before the render |
| **G. Judgement skipped: not built from the reference** | 14–18, 20–22, 30, 31, 67–69, 74, 81, 82 | For the film, mostly (plan refusals, process logs, the blind check on mocks). For openings, the short's hook, drawn UI in scenes and the thumbnail concept, no. | **Plan** (planner and packaging tool logs, plan fields) |
| **H. Asset quality** (resolution, aspect, cut-out edges, logo source) | 79, 80 | No. | **Source code**: native pixels against the size the code shows them at |
| **I. Sound** (levels, sections, licence) | 6, 54–56 | Whole-film levels and licences yes; sections (the close, the teaser) no. | **Mix** (meter the stems by section) |
| **J. Voice and script** | 59–66 | Mostly (pace, word error, delivery, referee, facts). Speech rhythm (filler repeats, comma stops) and over-compression no. | **Script** (before the paid narration) |
| **K. Fair use and sources** | 1–5 | Yes, at the gate on screen; the scene-check counts the ledger. | Source code (already there, needs `screenSeconds` in the scene-check) |
| **L. Generated packaging** (likeness, slop, concept) | 34, 58, 71–78 | Likeness and slop yes (a model judge for slop). Lettering garble is left to that judge, not OCR. Pasted composites and the concept's origin are unchecked. | **Packaging**, before generation (concept) and on each image (OCR) |
| **M. Render and timing integrity** | 51, 52, 57, 70 | Partial. Mix freshness and scene timing yes; clip run-out and stale length no. | **Source code** |
| **N. Platform safety** | 83 | Yes (guard). | Every action |

## 3. Top 10 unenforced or late-enforced classes, by recurrence

Ranked by the number of films the class recurred in (agent films from the agents' lessons, hand films from HF2/HF3/UBER).

**1. The thumbnail concept not built from the channel (G, L).** Eleven films: Kodak (9 runs), Theranos (4), Nokia,
Quibi, Nikola, FTX, Juicero (2) (LES packaging), Eiffel, Emma (about 400 taste-swept variants judged generic), Uber
(four rounds rejected, UBER). Likeness and slop are checked; the concept is not.
*Check (`packagingProcess`, like `plannerProcess`):* inputs are the packaging tool log, the concept text and
`data/thumbnail-profile`. It requires (a) a sheet of ≥ 6 channel thumbnails read before the first generation, (b) the
concept naming its archetype from the view-ranked list (Uber: villain brand icon 12.1M > founder over money 4.4M),
(c) no pasted cut-outs on a generated plate (a render flagged both generated and composited is refused), and (d) a
blind test with one sheet per judge. Bar: pick rate ≤ chance (12.5 % among 8, as Uber reached at 5–12 %). Stage:
packaging, before any paid generation.

**2. The picture does not show the line (C).** Eight films: Kodak (staged actress), Theranos (stock crying actress,
twice), Quibi, Juicero (lower third over a stranger), Wirecard v3/v5 (mood stock), FedEx (modern pictures for 1973),
Eiffel (miscast reenactments), Emma (stock in place of film/TV). Partly checked; the fit to the line is advisory.
*Check:* a SigLIP text-to-image score of each scene's check stills against its `words`, as a FIX in the scene-check.
Bar: the channel's own p10 line fit, measured on `Reference/*/pretrain.json` words against their shots. Two
extensions: run `periodCheck` for every year, not only before 2009; and for a named person with no real material, ask
`reviewPictures` for age, sex and era against the plan's casting fields. Stage: stills (scene-check).

**3. Black, blank and frozen frames (B).** Seven films: Theranos (1.5 s black gap), Quibi (blank cards), Nikola (5–7 s
blank card, twice), agent Juicero (a near-black room, now caught), FedEx (a black frame, a white flash), Emma (ten
frozen shots, whips onto black), Uber (tears onto black, about 37 cards on bare grounds).
*Check:* ffmpeg `blackdetect` (any frame, pix_th 0.10) and `freezedetect` (≥ 0.5 s, footage scenes) on each scene's
own segment render; a flash is the mean luma jumping > 100 within 2 frames. A bare card is a frame with OCR text and
little else lit (non-text luma spread under the channel's p5) for more than 1.5 s. Bars come from the Reference films:
the black/freeze rate inside narration, expected zero. Add a source-code check that every shot's length is
≤ (clip length − trim) / rate (#51). Stage: source code + short segment render; seams on the picture before the
finisher.

**4. Unchecked text pixels (A).** Six films: Theranos (labels off the frame, 3 runs), Nokia (a cut-off "MTR" logo),
FedEx (burned-in "…700 aircraft", a cut logo), Eiffel (MOVIECLIPS bug, a PARIS-SOIR masthead), Emma (converter
watermark, a sliced Black Enterprise line), Uber (a Cyrillic page, a São Paulo map, garbled micro-text on a generated
banknote). The one check (foreign script) runs at the gate, on 60 frames of the first 600 s (`type_check.py:41`):
a 10:56 film's last 56 s are never sampled.
*Check (`asset text audit`):* OCR every image in `public/` at native resolution, in tiles, and 3 frames of each clip.
Flag foreign script; tokens that are neither dictionary words nor the scene's own literals, the narration or the facts
(garble); domain tokens and watermark brands (`.com`, MOVIECLIPS), including one-word boxes; masthead names from a
list of real outlets on `designed` sources; and text boxes within 1 % of a frame edge on the check stills. Each is a FIX
unless `notes/<id>.md` says why. Run the same OCR on every generated thumbnail before it is shown. Stage: source and
assets, before any render.

**5. Repeats and device overuse inside a film (E).** Six films: Nokia (the same phone twice in a row, one chart
template 4 times in 15 s), FedEx (green money twice in 42 s), Eiffel (portrait repeats), Wirecard v6 (torn labels line
after line), FTX and Wirecard (money rain), Emma (one type template).
*Check:* the SigLIP cosine between the last check still of each scene and the first of the next. Over the channel's
p95 for adjacent shots on a hard cut, it is a FIX. Count each `@craft` component and each designed card per minute
across `src/scenes/*.tsx` against the channel's device rate. Stage: source code (counts) + stills (adjacency).

**6. On-screen figures and words against the voice (D).** Five films: Juicero (a $114M card against "about one
hundred twenty million", a 0:54 timer before "about two minutes"), Nokia (the final figure), Quibi (a rising line
under "sliding down"), FedEx (a counter showing "1979"), Emma (words left over from the old script). The check exists
(`checks.ts:125-149`) but is only `look`.
*Check:* make the figure finding a FIX. Add timing: the OCR frame time of a figure ≥ the start of the word that says
it, minus 0.3 s. Compare every string literal in `src/scenes/*.tsx` with the timed script: names and figures must be
spoken in the scene, and a quote must match a fact. Run it again whenever `timed-script.json` changes. Stage: source
code (literals), pre-finisher (OCR timing).

**7. Proxies measured instead of the output (F).** Four films: FedEx (fair use 32 % from shown seconds only after
trimming the ledger by hand), Eiffel (a true peak of −0.6 dB after the limiter), Emma (a stale `length.json`; the
referee at 5.31 while the blind judges still picked the film out), Uber (fair use 24 % in the ledger against 41.8 %
on screen; −99 LUFS read from an overflowed buffer). Fixed only where it bit.
*Check:* the scene-check's `fair_use_share` uses `screenSeconds` (`plan.ts:108`), not ledger seconds. The render
refuses when `src/length.json` ≠ timed-script duration + closing title. A full render requires a passing
`type-look --as-film` on the gate's 60 stills. A TELLS answer counts only with a changed file or an explicit "stays
because". As a rule for gate checks, each reads an artifact no older than `picture.mp4`. Stage: plan and source,
before the render.

**8. Asset quality (H).** Four films: FedEx (a 948 px keyed JPG logo, a cut-out shown 1.6× its size), Eiffel
(documents assumed 4:3), Juicero thumbnail (ragged cut-outs), Emma (a sliced screenshot).
*Check:* from the scene code's sizes and transforms, the shown pixel size of each file against its native pixels.
Over 1.25× is a FIX. Add a Laplacian-variance sharpness measure on the check stills against the channel's p10 (the
retired `senses/craft.ts` measure), and a `Doc` element's `ar` against the scan's measured aspect. Stage: source code +
stills.

**9. Sound in sections: the close and the cold open (I).** Three films: Nikola (twice: the close dropped to −14.2
LUFS with zero range), Juicero (music near-silent after the narration), FedEx (teaser −16 to −29 LUFS short-term).
*Check:* short-term loudness (3 s) of the mix over the first 15 s and the last 10 s against the body. The bed is
present to the final frame (Demucs bed energy, `tools/referee/motion_sound2.py`). Bars: the channel's own section
deltas from `sound.json`. Stage: mix.

**10. Speech rhythm (J).** Four films: Nikola, FTX and Wirecard (stops mid-line, LES voice), Uber (choppy at commas,
"actually" ×6). Pace and word error are gated; rhythm is not.
*Check:* in the script, no single filler or loose word more often than the channel's maximum per film, and commas per
sentence inside the channel's band. In the narration, mid-sentence pauses over 0.4 s per minute from
`timed-script.json` against the channel's pause distribution (`pretrain.json` word times). Stage: script, before the
paid narration; narration report.

**Late enforcement worth moving earlier (already checked, but only on the finished film):** foreign script and the
type band (gate only, 60 frames; the stills tool could run them before any render). The type look (pre-finisher and
gate; it runs on mocks in the blind check, but not on the built scenes before the full render). The film length against
the narration (gate only, after a 25–35 min render).
