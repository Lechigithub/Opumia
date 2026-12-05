# Opumia — autonomous documentary production

Opumia makes finished documentaries, topic to rendered, checked and packaged film, in the style of one reference
channel (MagnatesMedia today), in **16:9 and 9:16, at any length**. This file describes the platform as it is now.
How it got here (the old `produce` pipeline, every measurement and dead end) is in `docs/HISTORY.md`; the hand-built
FedEx short and Eiffel film, whose method the agents' skills now carry, are recorded in `docs/HAND-FILMS-2.md`, the AI Emma film (16:9, 10 min, blind-tested) in `docs/HAND-FILMS-3.md`; the audit that
retired the old pipeline is `docs/PLATFORM-AUDIT.md`. History is never instructions.

## Owner decisions (current; older ones are in docs/HISTORY.md and no longer apply)

- **The one question behind every decision: how would the reference make this?** It covers the story angle, title,
  script, structure, scenes, words, cut, sound, thumbnail and cover. Answer it from the channel's twin (the nearest
  story turn), then make ours that way. Measures and scores are floors, never the designer.
- **What "perfect" means** (owner, 2026-12-04): story and script, voice and sound, pictures, grade, style and treatment are right, the channel's
  crafts are used the way the channel uses them, the film is not a template, and it **beats our last film**. Never a number to reach. Faults
  block a film (broken sound, a wrong picture or fact, slop, a copyright risk); scores are reported and never chased
  (`film-agent/verdict.ts`). At most two rounds of fixes, three things each; the rest goes to the next film. The owner is not in the
  approval loop: the platform watches and listens itself (`film-tools review`).
- **Match the reference style 1:1**, using everything the reference uses where available: how it writes and
  structures, its typefaces, layouts, grades, cutting, sound, thumbnail and title formulas. Any topic is open.
- **Originality between our films** = vary what the channel varies between its own films, as much as it does —
  measured against the channel's own film-to-film spread, never a stricter rule of ours.
- **Never reused:** the channel's name; its actual material (sentences, frames, graphics, music files, thumbnails);
  its logo, corner bug, intro/outro; a clone of its narrator's voice.
- **AI-generated pictures: thumbnails and covers only, never the film** (owner, 2026-11-29, after a test:
  `out/ai-thumb-test/REPORT.md`). The film stays real pictures: deterministic edits of real pictures (filters,
  compositing, retouching) only. A thumbnail or cover may be generated, with GPT Image 2.6 (it beat Nano Banana,
  which whitened a face, shaved a head and added unasked text):
  - **No AI slop is acceptable.** Every image is inspected at full size (faces, eyes, teeth, hands, lettering, logos,
    crowds); a faked logo is replaced with the real one; anything off-brief is regenerated, never shipped.
  - **A real person** is generated only from their real frame as the reference, keeps their likeness (face match
    ≥ 0.75 to their real frames: the channel's own score 0.64–0.88; quality and style come first, owner 2026-12-03) and is generated with their own skin tone, features and hair. The channel's thumbnail
    finish may then restyle the whole picture, the face included, as the channel does: painterly retouch, colour grade,
    rim light (owner, 2026-12-02, after hand Uber's photoreal thumbnail was picked out by 3 of 3 blind judges). The
    finish never changes features or hair, and the likeness must still hold after it.
  - **The idea is the channel's** (what everyone recognises, fused with one symbol of the twist — see the packaging
    skill), never a layout of parts.
  - **Credited, not labelled:** the thumbnail's credit is marked AI-generated (kind `thumbnail` or `cover`; the gate
    refuses any generated picture used in the film). YouTube's altered or synthetic content label covers the video,
    and AI help with a thumbnail needs no disclosure, so it stays off for a film with no AI, and the YouTube
    description carries no AI line (owner, 2026-11-29). The thumbnail must not
    mislead about what the film delivers (YouTube's spam and clickbait policy).
  - A 9:16 film opens on its cover, so an AI cover is that film's first frame.
- Audio may be generated; it is marked as such in the credits.
- **Fair use at the channel's measured practice:** press and film clips ≤ 8.5 s, real footage ≤ 27 % of the runtime,
  several clips per source allowed, source audio never used, every use logged. A named person is shown with real
  material when it exists; otherwise a performed reenactment (the name over it is allowed).
- **Voice:** the owner's only voice rule — every voice speaks at its own natural pace (speed 1.0, never stretched or
  pushed toward the reference narrator). Everything else about the voice is engineering judgement against the
  reference. MagnatesMedia's voice: Christopher on Eleven v4.
- **Covers:** a 9:16 film's cover is its first frame (baked in, so the shorts/reels feed shows it with no upload); a
  16:9 film has a separate thumbnail. Both are made the way the channel makes its thumbnails, at its measured level.
- **Speed and cost are priorities:** targets ≈ $3 and 30 min for a 90 s film, $2 per minute of film.
- **One production path: the film agent.** Retired code is deleted, superseded instructions are removed.
- **The reference is the judge**, never the owner's eye. **Every paid run needs the owner's approval.**
- Models: Sonnet and Haiku; Opus 5.5 writes scripts for films with chapters (≥ 5 min). 3D through Three.js inside
  Remotion. No Storyblocks. Single user (the owner's channels) first.

## Secrets (non-negotiable, applies to every agent session)

- **Where keys live:** macOS Keychain, generic password, service `opumia`, account = the variable name
  (e.g. `opumia / ELEVENLABS_API_KEY`). CI uses GitHub Actions secrets.
- **How code gets them:** `pnpm opumia …` loads them into its own process at startup (`apps/cli/src/keys.ts`):
  environment first, then Keychain, then the legacy file `~/.opumia_keys` while it still exists.
  Just run the commands. Agents never need to see a key.
- **Check availability:** `pnpm opumia keys` prints names and sources only, never values.
- **Agents must never:** read, print, log, copy or echo a key value; open `~/.opumia_keys` or any `.env`;
  run `security` (Keychain) commands; dump the environment (`env`, `printenv`, `set`); write a key into
  any file, URL, commit, artifact or chat message; ask the user to paste a key into the chat.
  User-level deny rules in `~/.claude/settings.json` enforce most of this.
- **Adding or changing a key:** add the name to `.env.example` (and to code that reads it), then tell the
  user to run this in macOS Terminal, outside the Claude app, and paste the key at the hidden prompt:
  `security add-generic-password -U -s opumia -a NAME -w`
- **If a key may have leaked** (printed, committed, pasted), tell the user immediately to rotate it at the provider.
- Names: `OPUMIA_ANTHROPIC_KEY` (Claude), `ELEVENLABS_API_KEY`, `HF_API_KEY_ID` + `HF_API_KEY_SECRET` (Higgsfield,
  generated thumbnails and covers only), the stock/archive keys (`.env.example` lists them).

## Data safety (non-negotiable)

- **`Library/` and `Reference/` are read-only to all code.** Never write, move, rename, delete or "clean up" anything
  in them (`.DS_Store`, logs, locks and caches included). The film agent's guard refuses writes there, any use of
  `Library/moments`, `bank`, `thumb_cache`, and any cut or copy from `Reference/` into a film.
- `Library/bank/` files are used by another tool: read without locks; if `items.json` is mid-write, retry, then skip.
- Never overwrite `Library/bugspot_cache.json` or `Library/wiki_ipa_cache.json`; our caches go in `data/.cache/`.
- Writes are atomic (temp file, then rename). ffprobe read-only, `-v error`, only on files whose size|mtime changed.
- `data/` holds generated outputs and memories; `out/<job>/` is each film's workspace (git-ignored).

## The production path: `pnpm opumia film-agent`

```bash
pnpm opumia film-agent --topic "…" [--duration 70] [--aspect 16:9|9:16] [--max-usd N] [--parallel 4] [--solo] [--dry-run]
```
A paid run (owner approval first). Re-running the same command resumes: every finished stage is cached in `out/<job>/`.
Code: `apps/cli/src/film-agent/`. The default spend limit scales with length (today ≈ $9 per 70 s, see Limits).

1. **Story** (`story.ts`, in-process): research → script → narration, each cached.
   - **Researcher** (`agents/research-agent.ts`, skill `research.md`): web search, pages read live / from the archive /
     PDFs / YouTube captions, every claim checked word for word on its page → `facts.json`.
   - **Writer** (`agents/writer-agent.ts`, `writer.md`): writes to the channel's measured story bands and structure
     (`story-structure.ts`: intro ≈ 50 s, chapters ≈ 3:11, twist mid-film), checked by the script referee (below);
     long films get a parallel first draft. Can ask the researcher for facts → `script.draft.json`. The voice meter
     includes the narrator's loose British words (`loose`: "whilst", "basically", "a lot of"…, channel median 0.67 per
     100 words, ours mostly 0).
   - **Blind script check** (`blind.ts:runScriptBlind`, before the paid narration): an ASR-style excerpt among five
     channel narrations, three judges; picked out → back to the writer with the tells (3 rounds, then the run stops).
   - **Voice** (`narration/directed.ts`, voice director `voice.md`): one take per sentence, listen-back (Whisper +
     phoneme check), retakes of failing lines, lines that still fail reworded for speech; length fitted by pauses
     and rewording, never by speed; cold open shaped (pauses ≤ 0.6 s; a title breath for long films)
     → `narration.mp3`, `timed-script.json`, `narration.report.json`.
   - **Story check** (`story-check.ts`, `film-tools story [script.txt]`; before the paid narration, in preflight and in the
     gate, for every film): what viewers of 120 real films went back to (YouTube's replay graphs, five channels:
     `tools/referee/story_grip.py` — people, earned surprise, figures; rank correlation 0.16 on unseen films, so a floor, never
     the designer), a story whose order matters (against its own shuffled copy), no part that does not belong; and its spine
     (`story-plan.json`, `packages/agents/src/story-plan.ts`): the question, the person, every turn and the answer, each in the
     script's own words. The writer plans with `plan_story` first and studies `read_replayed_moments`. A script that fails is
     rewritten once, then the run stops: it is never narrated with a warning. AI judges do not rate stories: theirs did not track
     views or replays (they put our openings first of 49).
2. **Planner** (one Sonnet session, `film-planner.md`): watches the reference, checks the pictures exist, writes
   `WORLD.md`, `src/world.tsx` (the film's look as code) and `plan.json` (a scene per idea against the word times,
   the signature object, chapter scenes). `plan.ts:validatePlan` refuses an unusable plan; `process.ts` refuses a plan
   made without watching the reference or searching for real material of every named subject. Every beat names its
   `source` (film/TV/advert/press first; stock only where its `ref` channel shot is stock), `ref` (the channel shot it
   is built like), `gag` of real cut-outs (or none, why), `layers` and `transition`; `palette.from` / `fonts.from` name
   the subject's own things. The planner mocks ≥ 6 beats in `src/mocks/<id>.tsx`.
1b. **How a film moves now** (2026-12-04; hand Chinese cars took 16 h, 18 drafts and 25 preflights, 19 failed on the picture score alone):
   script → voice → a real picture for every line → **one finished minute** (`film-tools sample`, 2½ min: built, watched, its lessons
   written into WORLD.md before the other scenes are built) → the film → **review** (`review.ts`, `tools/referee/ears.py`): four judges
   get our film and our last one as timelines (a frame a second, voice, music, words, what is heard), a channel film as the standard. The
   ears (music mood, how far under the voice, the voice's movement, sounds) are local; held out AUC 0.86 dark–hopeful, 0.92
   calm–driving; through a narration 8 of 11 moods right (ambiguous tunes miss). **Limit, proven** (`dev/review-control.ts`): the judges
   rank our own films and find weak moments, but with a real channel film posing as ours eight of eight preferred ours — so distance from
   the channel decides nothing. Where the text below says a measure must pass, it is now a NOTE (the list is `verdict.ts:MEASURES`).
2b. **Blind check** (`blind.ts:runBlind`, `film-tools blind`): the mocks as 12 stills + an 8 s strip + a script
   excerpt among five channel films (anonymised, equal timestamps), three Sonnet judges; the builders start only when
   ours is not a majority's first pick and the median probability on it is < 50 % (3 rounds with the planner, then
   the run stops). The type look runs on the same stills. A film (a draft or the finished picture) is shown as stills, three 20 s stretches and **joins** (eight joins frame by frame at full speed); a judge who does not describe every set's joins is not counted, and every frame loses 8 % a side so the channel's corner logo never gives ours away. Why: posted hand Uber passed 0 of 3 on the old packet (its judges opened a third of the images); on this one 3 of 3 picked it out, each naming its broken tear. Why: hand Emma passed every gate and was picked out at
   88–97 %, found only after two 35-minute renders.
3. **Prefetch** (code): every scene's planned searches run at once into `downloads/<id>/PREFETCH.md`.
4. **Scene builders** (one session per scene, 4 at once, `scene-builder.md`): find their pictures, build
   `src/scenes/<id>.tsx` until `film-tools scene-check <id>` passes. **A craft is not a design** (2026-12-05): a frame we build
   is made from its channel twin (its plan `ref`) layer for layer — a ground that belongs to the subject, texture, light only
   where the subject is, the hero big and cropped at the chest, words that state a fact — with this film's own material, then
   judged beside the twin by clean judges (`film-tools frame-pair`; fix crafts rated 2+ under and every named defect, never
   chase the score). The finish crafts (`LightPool`, `Bloom`, `Embers`, `Grain`, `Plane3D`, `Float`, `CleanEdge`) carry no
   colour, amount or place of their own (`crafts-have-no-look`). Proof: our flat test intro (one cut-out on a red fill) rebuilt
   from its twin scored 8 overall to the twin's 7 (`out/_crafts-finish/`).
5. **Preflight, then render** (`preflight.ts`, `film-tools preflight`): every gate check that needs no render — the
   gate's own source checks (`gate.ts:sourceChecks`: fair use on screen, credits, licences listed, no AI, signature
   object, licences), type, foreign script, type look (stills must clear the bar by 0.02), dark frames, the referee,
   the **source mix** (`source-mix.ts`: share of frames that read as generic stock b-roll by the channel's own shot
   labels and show media credited as stock, ≤ 27 %) on 120 stills at moments drawn new each run (`sample-times.ts`; the gate draws its own from the finished film, so no film can be built around them), and a **passing blind check** (mocks or stills) — in
   minutes. **A full film render refuses to start until a preflight passed for the current sources** (`stamp.ts`;
   `--no-preflight "<reason>"` is logged). The agent never renders on a failed preflight: the planner's session fixes
   it at the source (two tries), else the run stops. Then the render (`packages/motion-engine/src/hand/render-film.ts`)
   → `picture.mp4`, through the **scene cache** (`hand/chunks.ts`, `<job>/render-cache/`): a whole film (draft or
   final) is cut into chunks of ≥ 8 s at scene starts; each chunk is keyed by everything its frames depend on (render
   settings, the shared code and craft components, the `Film.tsx` scene lines and scene files whose window ± 1 s
   reaches it, the media their code names by path, stem or template prefix, size|mtime); only changed chunks are drawn
   — each over its frame range of the WHOLE composition, so crossfades, whips and tears across a cut are drawn exactly
   as in one pass — and all are joined by stream copy (concat demuxer, a keyframe at every chunk start), frame count
   checked. Proof (`dev/render-cache-test.ts`): the join matches a one-pass render frame for frame (≥ 65 dB at crf 1;
   ≥ 50 dB at crf 18, the two encodes' own noise), an edited scene re-draws only its chunks. A picture swapped under a
   name the code never spells is not seen: `--fresh`. `--plan` says what would be drawn; `--one-pass` is the old
   render; concurrency is capped at 3. `--cloud` draws the missing chunks on Modal in parallel (`tools/cloud/modal_render.py`, its own venv `~/.opumia/modal-venv`; keys `MODAL_TOKEN_ID`/`MODAL_TOKEN_SECRET`; paid, the owner's word first; `film-tools master --cloud` for the 4K master); cloud chunks have keys of their own. Offline proof: `dev/cloud-render-test.ts [--render]` (`--cloud-local` runs the same flow here). **Proven on Modal** (2026-12-02, `dev/cloud-render-proof.ts`): 6 chunks drawn in parallel join to the one-pass film frame for frame (53–72 dB), a re-run reuses them all, $0.01 a run. Fonts must be loaded by the film (Google Fonts / files): a system font renders differently on Modal's Linux. **Spend guard**: a run is refused over $3 (`OPUMIA_MODAL_RUN_MAX_USD`) or past $30 a month (`OPUMIA_MODAL_MONTHLY_USD`, the account's free allowance; the month's total is Modal's own bill plus runs it does not show yet), cancelled mid-run when the most it can have cost (hung chunks included) reaches either, logged in `data/modal-spend.json` before it starts. Measured: 28 s of film at 4K = $0.13; a full 10:40 4K master ≈ $3.0–3.4, so it needs the run cap raised on the owner's word. **Colour**: every render is Rec.709, pixels and label together (`colorSpace`; Remotion's default is unlabelled BT.601, which plays with shifted colours — hand Uber's posted film); the master never rewrites the label, the gate's `colour` check refuses an old render. A draft `mix.json` from the plan's marks and builders' hit points (`sound-draft.ts`). **Hand films
   follow the same order** (plan, mocks, blind, scenes, preflight, one render, gate) — hand Uber skipped the blind
   check on mocks and was picked out by three of three judges after three renders. Every lesson names the check that
   enforces it (`film-tools lesson … --check <id>` or `--open "<why>"`; the regression suite refuses an untagged one);
   audit: `docs/LESSON-CHECKS.md`. Every render, preflight, gate run and blind verdict is logged in
   `<job>/stages.jsonl` with its working time (`wallS`; also the story stages, the agent's phases and every other
   film-tools command), and each preflight and gate run with every check's verdict. `film-tools timing` prints time
   per stage, the total and the **first-pass rate** (checked stages whose first run passed). After each gate run
   `data/preflight-gate.json` pairs its verdicts with the last preflight's on the same checks; a check that passed
   preflight and failed the gate needs `film-tools predict-miss <check> --why "…"` (the regression suite fails on an
   unexplained one). `film-tools benchmark` records the film (with its time and first-pass rate) in `data/benchmarks.json` against the best earlier one
   (baseline: hand Uber, seven full renders, blind failed at 45 %). A rebuild names the film it replaces in `job.json`
   (`"versionOf"`): the signature, type look and referee then leave that film out (its shared footage is not scored
   in-sample). A hand film's mocks: `film-tools blind --source` (its source as stills at the judged times). The still checks cannot see
   the cut, the camera or the sound: `film-tools render --draft` (half size, 960 px — the size crafts reads; no preflight) then `film-tools compare`
   against the channel's own films; preflight needs the last comparison inside the channel's range. A draft's mix is
   `draft_mix.mp4`, never named like the film. No ears in the loop: the **sound referee** (`tools/referee/sound_referee.py`, AST embeddings of the channel's
   own sound against the same windows broken — hard mutes, chopped music, clicks, level jumps, pumping; held-back films
   ≥ 0.74, bar 0.70) judges every draft and the finished film (a measuring mix that hard-muted the music scored 0.12, the
   real film 0.95). The mix cuts music only on its own beat (`tools/audio/beats.py`).
6. **Checks before the finisher** (`checks.ts` → `FINDINGS.md`), then the **finisher** (the planner's session
   resumed, `film-finisher.md`): watches the film whole beside the reference, sends scenes back (`REBUILD.json`, up to
   three rounds), fixes seams, mixes, answers every FIX in `FIXES.md`, runs the gate.
7. **Fresh eyes** (`after.ts`, in parallel): the viewer QA agent (`qa.md`), the picture referee, the packaging agent
   (`packaging.md`: title, thumbnail composited from real pictures or generated with GPT Image 2.6 via Higgsfield
   (`agents/thumb-generate.ts`: inside the film's spend limit, a real person's likeness ≥ 0.75 by FaceNet
   `tools/thumb/likeness.py`, every image inspected full size for slop, credited in our own files; no AI line in the YouTube description), description, tags,
   pinned comment). Their issues go back to
   the finisher once (`TELLS.md`). Every thumbnail render is **taste-polished** (`thumb-polish.ts`, no model): hero
   size, mirroring, glow and the channel's finish (`tools/thumb/finish.py`), kept only where the trained thumbnail taste
   rises; a 9:16 cover takes its thumbnail's mirroring, glow and finish. Proof: `dev/thumb-polish-test.ts` (Eiffel draft
   5.9 → 6.9; the hand-made Eiffel thumbnail with the same moves 7.5 — the original's "7.2" was in-sample; held out it
   scores 6.0).
   **Ready to publish** (`packaging-check.ts`, `film-tools ready`; the last gate, every film): three titles with three different
   promises the film keeps, each short enough to be read whole, not the channel's own, not the thumbnail's words again; a thumbnail
   that passed its own blind test; a description. **No click prediction** (2,971 real titles and thumbnails of 12 channels,
   2026-12-03: wording, subject and look pick the better of two 50–53 % of the time on an unseen channel; `tools/thumb/titles.py`):
   YouTube's own test of up to 3 titles and 3 thumbnails lets real viewers choose, by watch time.
8. **Gate passes → the film is registered** (`register.ts`): `data/produced.json`, `asset-usage.json` (pictures by
   source, beds, effects — the cooldown), `film-kits.json`, its type look and world profile, music credits in
   `LICENSES.md`.

`--solo` runs one session for every role (`film-solo.md`). Every session's tools go through `run.ts:guard`: no keys
or environment, no Keychain, no git, writes only in the workspace (a builder only its own scene's files), Library and
Reference read-only, no other film's workspace, nothing posted out.

### Instructions the agents read (`settingSources: []` — they never see this file)
`packages/agents/skills/`: `film-agent.md` (shared playbook) + `film-planner.md`, `scene-builder.md`,
`film-finisher.md`, `film-solo.md`; `research.md`, `writer.md`, `voice.md`; `qa.md`, `packaging.md`. Also the
`CRAFT_TOOLS` list in `packages/motion-engine/src/remotion/craft.tsx` (techniques with no look of their own: every
colour, type, case and camera move is set by the film) and each agent's lessons in `data/agents/<agent>/`
(`film-agent/magnates-media.md`, last 40 lines; writer and voice, last 30). A skill or lesson must never prescribe one
look for every film or name an earlier film of ours as the model.

### `film-tools` (the agents' commands, `tools.ts`, `TOOLS.md`)
`ref` (list / watch / similar / technique / beats — the channel's real shots, held-back films hidden; `beats` maps a twin film and sets ours beside it), `watch`, `press`,
`clip` (≤ 8.5 s, muted, logged; a moment a recent film used is refused), `screenshot`, `commons`, `stock`,
`stock-get`, `films` (public-domain), `credit`, `cutout`, `depth`, `render`, `referee`, `rank`, `scene-check`,
`beds` / `sfx` (licensed and off cooldown only), `mix`, `type-check`, `type-look` (the gate's 60 times from stills), `world-check`, `blind` (`--no-judges` writes a judge packet for judges with no API key) / `blind-score`, `preflight` (no full render until it passes), `gate`, `benchmark` (the film against the best earlier one), `timing` (time per stage, first-pass rate), `predict-miss` (why a check passed preflight and failed the gate), `pictures` / `pictures-score` (pictures against their lines), `master` (the 2× upload master, only of the gated film and its source, compared with it frame by frame, on the owner's word), `taste` (thumbnail taste), `frame-pair` / `frame-pair-score` (a built frame beside the channel frame it was built from, clean judges craft by craft), `lesson`, `spend`.

### Checks
| Where | Checks |
|---|---|
| Narration (`story.ts` → `voice-seams.ts`, seconds, before planning; the mix refuses it too) | **voice seams** (`tools/referee/voice_seams.py`: digital silence inside speech, a word cut off, a stray fragment of a word, dead air of 0.7–2 s inside a chapter) and **word timing** (`voice_timing.py`: ≥ 90 % of sentence starts on their real onset — ElevenLabs' character timing drifts ±0.5 s; take times from the audio). Mix, check and listen-back all read one file: `voice-seams.ts:narrationFile` |
| Plan (`plan.ts`, `process.ts`) | every beat's source, ref shot (real, non-held-back; stock only where the channel's shot is stock), gag (≥ 25 % of beats, real cut-outs), layers (≥ 2 on stills, not all push-ins), hand-over (one kind ≤ 80 %), palette/type from the subject; ≥ 1 ref similar/technique per 3 beats; mocks; scene count and lengths, scenes touch end to end, signature object is a real thing (no drawn instrument), a person-performing search where nothing real exists, each chapter opened by a `chapter` scene; the planner watched ≥ 3 reference stretches from ≥ 2 films and searched for every named subject |
| Source, seconds (`scene-rules.ts`, `film-tools scene-rules`; first in scene-check and preflight, no render) | correctness only, never a look: no colour-channel split outside a blurred fast move, no `brightness()` > 1 over footage (curves only), every clip fits its shot at ≥ 0.85× with no replay, skip or loop, no black open > 0.3 s unless a marked dip, no transition longer than its shots or chosen by a formula on the time (`formula_transition`), effects as the channel uses them (`effects`: ≤ 3.9 hits a minute, no one sound over and over, each with the `why` it lands on), beds run to the next (≥ 0.3 s overlap) or a marked drop, no drop edge inside a word, no caption after its sentence or on top of another — each with a fault case in `dev/scene-rules-test.ts`; `film-tools precheck` adds the crafts predicted from source (`craft-predict.ts`, only those calibrated against a measured draft) |
| Scene (`scene-check.ts`, `footage.ts`) | **motion** (a quarter-size render of the scene: no freeze in footage, judder ≤ 1 s, no replayed moment, ≤ 1 broken-signal frame (one colour channel pulled sideways — hand Uber's glitch transitions), no burnt or washed-out stretch of 2 s — `integrity.py scene`), built, own media only, every file credited, renders, not blank, not too dark (channel's darkest 5 %), fair-use share so far ≤ 27 %, the builder looked at its stills and studied the reference, real material searched first, picture referee ≥ the channel's weakest tenth (4.57), best footage used, footage shows through, no burned-in text, searched enough |
| Before the finisher (`checks.ts`, FIX or look) | captions.srt, LICENSES.md, figures on screen vs narration and facts, period of footage vs the line's year, a stranger's face where the real person's material exists, repeats, dark stretches, closing title over the strongest footage, **type look** vs our earlier films, motion (advisory), world check (advisory) |
| Preflight extras (`preflight.ts`, no full render) | **current draft** (draft, mix and comparison newer than the source — `source-age.ts`), **footage plan** (`tools/referee/footage_plan.py`: no moment of a clip replayed within 60 s, no clip too short for its shot, no clip without a length, no jump inside the footage: back-to-back shots of one clip skipping ahead — by pixels a skip reads like the channel's own fast edits, so the plan refuses it), **burnt frames** (≤ 5 % of stills over 5 % pure white), **pauses** on the draft's mix (`pause_depth.py`: near-silent pauses a minute ≤ the channel's p90, 1.9) |
| Gate (`gate.ts`) | whole narration at the film's frame and 24 fps; a 9:16 film opens on its cover (`cover_9x16.jpg`, made frame one by `mix.ts`); −12.5 ± 1 LUFS, peak ≤ −1.4 dB; the mix is of the current picture; type checks; fair use (≤ 8.5 s clips, ≤ 27 %, never a documentary or reference channel); every picture credited; no AI; nothing of the channel's own; signature object not reused or generic; **type look**; voice pace ±12 % of natural, word error ≤ 1 %, ≤ 1 unresolved line; every bed and effect licensed; every FIX answered; picture referee ≥ 4.9; every picture on screen in LICENSES.md; **source mix** (generic stock ≤ 27 % of frames); **blind check passed on the current picture**; **crafts** (every craft against the channel's own films — `docs/CRAFTS.md`; nothing far beyond its range and no more measures outside its 10–90 % band than its own films have, `compare-check.ts`; fewer devices than the channel — hits, whips, wipes — never counts against a film: filling those counts made hand Uber's metal hit and formula tears); **repeated pictures** (`repeats.py`: frames like one shown ≥ 20 s earlier, no more than the channel's films of that length); **integrity** (no hard mutes, freezes or stutters beyond the channel's own, `tools/referee/integrity.py`; single events by their moment: hard mutes and clicks `sound_events.py`, broken-signal frames `broken_signal.py`, burnt or washed-out stretches `picture_events.py`, light that snaps off in one frame `wash_pop.py` (`transition_pops`, on the draft too) — each calibrated on 16 channel films, streamed frame by frame); REVIEW.md. **No way around** (audit 2026-12-03, `dev/gate-gaps-test.ts`): a check that gives no answer is a failure (`GATE_REQUIRED`); every render, mix, preflight and verdict is stamped and the gate accepts only an unbroken chain source → picture → film (`provenance.ts`); the source rules run again in the gate; **pictures** — every shot's end beside its line, judged for wrong figures, period or a stranger's face on any kind of film (`pictures.ts`, `film-tools pictures` / `pictures-score` with no API key); the thumbnail's own blind test; single long freezes, stutters and the worst minute of sound have limits of their own |

**Fault injection** (`tools/referee/fault_injection.py <job> --at S --len 60`): a clean minute of the film is broken in 15
known ways (voice, sound, picture, plan) and every check runs on each copy; the clean minute must pass every check. Today
14 of 15 are caught; a word cut mid-word is prevented where it is made instead (`directed.ts:joinOverlap` caps every
narration crossfade at the silence both takes show in their audio). A detector is built from the real defect's frames,
never a guess of it (the first broken-signal detector, built to a guess, found 0 of the draft's 22 glitches).

### The mix (`mix.ts`)
**The narrator's finish is measured, never fixed** (`tools/audio/voice_finish.py`): every voice gets the channel's speech tone (`audio_quality.py`, 37 films), words evened against their own sentence, the slow movement kept; one steady master gain and a true-peak limiter (no loudness rider); lossless until one AAC encode at 320 kb/s; the gate's `audio_quality` refuses a film outside the channel's range on harshness, sharp s, boom, mud, air, movement, peaks, width or distortion (hand Uber as posted: 7 dB too harsh, squashed). Voice at −16 LUFS; room tone 27 dB under it; beds **not ducked** (the channels duck
0.2 dB), **19.9 dB under the voice, each track measured and set by the mix itself** (`levels.ts`; a film's `gainDb` only balances its tracks ± 2 dB against each other, a passage closer than 4 dB over the level is ridden down; hand Uber's +4 dB on every bed made the posted film's music too loud), and the gate measures the finished film however its sound was made (`music_level.py`: ≥ 17.5 dB over the film, no 30 s under 12); every effect at the channel's level for its kind (± 3 dB); the bed **carries the narrator's pauses**:
unchanged under speech, lifted 6 dB in every pause of 0.2 s or more (eased over 120 ms), applied sample by sample in
code (ffmpeg's `amultiply` silenced the music in 3 runs of 5); **no automatic drop-outs** (only marked ones — dropping
the bed in every pause made the film stop dead at each line); cues and drop-outs from `mix.json`; the mix measures
its own pauses (`pause_depth.py`) and fails when they fall silent;
master −12.5 LUFS, limiter, and up to three oversampled (4×) limiter passes after encoding while AAC lifts the true peak over −1.5 dB. Only beds and effects with a recorded licence in `data/library-index.json` (56 of 127 beds).

## Referees and measures (the reference decides; built locally, no model at scoring time)
- **Picture referee** (`apps/cli/src/referee/`, `data/referee/magnates-media-taste.json`): SigLIP heads; film bar 4.9,
  weak-stretch bar 4.57; 8 channel films held back. It rewards a family of dark cinematic documentaries, not fit to
  the line — a floor, not the goal. Build/prove: `npx tsx apps/cli/src/dev/referee-build.ts`.
- **Thumbnail taste** (`agents/taste.ts`, `data/taste/<channel>-thumb.json`, `film-tools taste`): pro head (real vs ours
  and degraded) × channel head (this channel vs the other four), on 154 real thumbnails (it still reads the channel's 2023–25 ones, unseen, at a median 6.3). Both heads are fitted with
  who is pictured projected out (gender, skin tone, age and a bank of people attributes); the channel head also with
  what it is about (topics, objects, places), since from 37 thumbnails it read topic as channel. Proof: the same
  layout with 11 faces pasted in (`dev/taste-swaps.ts`, `dev/taste-fair.ts`). Never compare against a channel
  thumbnail's own score (memorised): use `heldOutReal` (the channel's 37 by folds: 3.7–7.9, p10 5.0, median 5.9;
  Nestlé 5.9). AI tests prompted on a channel thumbnail are near-copies of it: score them with that film held out.
- **Thumbnail crafts and quality** (`tools/referee/thumb_crafts.py`, `tools/thumb/thumb_pair.py`): besides layout and
  colour, face retouch, face sharpness, depth (hero sharper than its world), rim light, colour clash, flat vs built-in
  lettering; and (2026-12-02, `thumb_more.py`, subject masks by `tools/thumb/masks.ts`, style probes
  `tools/thumb/style_probe.py`) outline halo, fringe and hardness, light match, side crop, fire over the subject, mouth,
  letter gradient/stroke/glow, colour regions, painted vs photo, seamless vs pasted, arrows, busyness. A measure added
  then gates only once `tools/thumb/craft_calibrate.py` proves it separates the channel's 37 from our 58 (proven:
  painted, coloured edge light, letter glow; the rest advisory; expression is advisory — it read a shouting face
  calmest). The same script fits one **channel-likeness** score over the separating measures (leave-one-film-out AUC
  0.80; bar = the channel's lower quarter, 0.45; it names the measures pulling a thumbnail down). Our cut-out
  composites plateau near 0.20 on it: "seamless" and "painted" read how a picture is made, not its grade.
  **How they conceive one** (`tools/thumb/recipes.py`, `data/referee/magnates-media-thumb-recipes.json`): the channel's
  37 thumbnails as recipes (idea type, what is recognised, the twist symbol, hero, logo, lettering, how made), each
  with its film's age-adjusted views; `nearest "<story>"` gives the twin recipes. **Idea check before pixels**
  (`tools/thumb/idea_blind.py`): our concepts as text cards among the channel's, one judge per packet (a judge shown
  several packets finds ours as the card that changes). Hand Uber: the boss-over-burning-logo idea passed (0 of 3,
  8 %); clever metaphors (puppet strings, piggy-bank car) failed as "designed to a brief" — the channel is blunt.
  **Judges cannot predict clicks** (`tools/thumb/click_validate.py`): on the channel's 36 films their click ratings did
  not track age-adjusted views (Spearman +0.10 cards, +0.04 pictures) — never rank by them. **Self-improvement**
  (`tools/thumb/verdicts.py`, `data/thumbs/`): every blind, quality, idea, crafts and likeness verdict is stored with its
  tells; a picture that passed every automated check and failed blind is a miss the suite refuses (`thumb-misses`)
  until a check explains it; `tells` ranks what still needs a measure; `benchmark` per film; every generation is logged
  with its prompt (`prompts.jsonl`). **In the packaging agent** (`packages/agents/src/thumb-gates.ts`): no render before
  the concept passed `idea_check`; no submit unless the crafts and channel-likeness pass; its blind test never holds a
  same-subject thumbnail. The generation prompt no longer says "photographic" (it made the AI-smooth face).
  **"Made like the channel"** (`tools/thumb/made_like.py`) is ADVISORY, not a gate: a learned SigLIP measure trained
  against our blind-picked generations — all Uber pictures — so it learned the Uber topic (`made_like_probe.py`: finish
  changes move it ≤ 0.02; it passes 94 % of the other channels' thumbnails and fails the channel's own Uber thumbnail).
  Rebuilt (v2) against the other channels and all our films: AUC 0.73 vs ours, and 68 % of ours still pass its bar —
  it gates only when retraining meets its own rule (AUC ≥ 0.85, < 30 % of ours and of other channels pass).
  No automated check yet predicts the blind test; three Uber thumbnails that passed every check failed it (open misses).
  **The reference is the channel's current thumbnails** (`tools/thumb/refs.py`, its newest 47; `Reference/` stops in mid-2023 and its
  look has changed): crafts, recipes, blind and quality tests and the packaging agent all read that one list. **Only judges who know nothing
  count** (`tools/referee/clean-judge.json`, `clean.py`, `clean-judge.ts`): earlier judges were subagents that had read this file, so every
  verdict before 2026-12-03 is void (films: `PACKET` 3). Judges are agent type `Explore`, one packet each; a judge must say what it was
  given, and each picture carries its letter. A judge whose only context is the app's own setup (its skill or tool list, the folder name) counts; anything about the project disqualifies it (owner, 2026-12-05). The gate needs both, on the exact file: `thumb_blind.py` (six judges: small in a feed and large) and
  `thumb_pair.py` (as well made, no defect). **Every film its own concept and layout, built in layers**: only the element no real picture gives is generated (`cutoutPrompt`, cut out, at most two images), the
  rest is real pictures. Whole generated scenes fail the blind test at full size; hand Uber's layered one passed both tests on one image. **The trained finish** (2026-12-03, `tools/cloud/style_train.py`
through `apps/cli/src/dev/style-train.ts`): a LoRA on Qwen-Image-Edit trained on Modal from the channel's current thumbnails and their plain versions; it adds the finish and
no money, fire or layout (proven on 8 held back). `style-train.ts apply <dir> <out> 1.0 step-300.safetensors`, about $0.11 a run. With it one whole generated image passed
(Chinese cars film: likeness 1.00, 1 of 6 blind judges, quality 8 against 7). Not yet a tool of the packaging agent. Its layout was then
  fixed into the platform and Emma came out as a template of it (owner, 2026-12-03): the crafts check refuses a thumbnail laid out like an earlier one of
  ours (`same_layout.py`, bar = the channel's own closest pairs) or showing money, fire, blood or skulls one of our last three already shows (`same_elements.py`,
  read against the channel's recipes: AUC ≥ 0.91). The blind test asks "could it pass as
  theirs?"; the quality judge asks "is it as well made?" — ours among the channel's nearest thumbnails, rated craft by
  craft; pass = overall within 0.5 and no craft 2+ under by a majority (hand Uber's composite passed blind at 22 % and
  was still well below the channel's craft).
- **Script referee** (`tools/referee/script_referee.py`, `agents/script-referee.ts`): two measures on topic-free
  features — human (bars 0.70 under 600 words / 0.90 whole; blocks short scripts only) and channel (0.50 / 0.75).
- **Type look** (`tools/world/type_look.py`): how a film sets its words (size, position, letter width, capitals,
  colour, glow, stacked lines) vs our earlier films; bar = the channel's own film-to-film spread (p05 1.906 over 30
  films). Caught MoviePass vs the Juicero rebuild (1.623); scene-sized checks proved unreliable, so it runs on the film.
- **Type check** (`tools/world/type_check.py`): boxed words, size spread, capitals vs the channel's band.
- **World check** (`tools/world/world_check.py`): line fit, word look and pictures vs our films (advisory).
- **Motion** (`tools/referee/motion3.py`, advisory): camera moves vs the channel (it pulls out as often as it pushes in).
- **Sound** (`tools/referee/motion_sound2.py`, Demucs voice/bed): used to set the mix levels.

## Repository
```
apps/cli/src/            CLI (index.ts), keys, publish.ts (packaging), referee/, audio-profile.ts, exemplars.ts
  film-agent/            run, story, plan, process, prefetch, tools (film-tools), checks, footage, scene-check, gate,
                         register, mix, sound-draft, after; template/ (each film's Remotion project)
  dev/                   offline tests and data builders (regressions.ts runs the suite); dev/hand/ = the tools
                         film-tools calls (watch, stock-look, stock-get, film-search) and text band builders
packages/contracts/      Zod schemas (FactSheet, ScriptDraft, TimedScript, Storyboard, FilmDesignSystem, …)
packages/agents/         llm.ts (models, budget), research, writer, voice director, story/structure/voice measures,
                         script referee, qa agent, packaging agent, publishing, fingerprint, lessons, skills/
packages/narration/      ElevenLabs takes, alignment, directed narration, names, pause refit, voice measure
packages/resolver/       press (YouTube news, screenshots, period/face checks), stock + archive adapters, thumbnail tools
packages/motion-engine/  remotion/craft.tsx (@craft), remotion/thumb/ (thumbnail), hand/render-film.ts, captions, watch
packages/senses/         ffmpeg helpers, eyes/ears, ASR, phonemes, cutout, OCR build, outside-failure pause/resume
packages/ingest/         Library indexer, reference status, style analysis, reference shot index
tools/                   Python/Swift measures: referee/, world/, siglip/, depth/, audio/, ocr/
data/                    generated data, bands, caches, agents' memories (rebuildable)
Library/  Reference/     read-only sources
```

## Commands
```bash
pnpm install
pnpm typecheck
pnpm opumia keys                          # names and sources only
pnpm opumia film-agent --topic "…" …      # a film (paid; owner approval first)
pnpm opumia index-library                 # → data/library-index.json (incremental)
pnpm opumia profile-audio                 # → data/audio-profile.json
pnpm opumia build-reference-index         # → data/reference-index/ (SigLIP, ~4 h)
pnpm opumia build-exemplars --channel magnates-media
npx tsx apps/cli/src/dev/regressions.ts   # the regression suite (offline, no API; REGRESS_ONLY=id,id for some)
npx tsx apps/cli/src/dev/render-cache-test.ts [--keys | --force]   # the scene cache (one small third-size render)
npx tsx apps/cli/src/dev/film-agent-test.ts
npx tsx apps/cli/src/dev/thumb-generate-test.ts  # generated packaging, mocked generator (offline)
~/lechi_tts/venv/bin/python -I tools/world/type_look.py check <name> <film.mp4>
```
Python tools run with `~/lechi_tts/venv/bin/python -I` (or `OPUMIA_PY`), from the repository root. The likeness
check for generated packaging (`tools/thumb/likeness.py`) runs in its own venv, `~/.opumia/face-venv` (or
`OPUMIA_FACE_PY`), because facenet-pytorch pins torch 2.2 and the project's tools run torch 2.6. To rebuild it:
`python3.11 -m venv ~/.opumia/face-venv && ~/.opumia/face-venv/bin/pip install facenet-pytorch==2.6.0`.

## Library map (what the indexer understands)

| Folder | Contents | Metadata merged into `AssetRecord` |
| --- | --- | --- |
| `music/` | mp3 beds | `licenses.csv`, `<name>.json` (generation prompt, seconds) |
| `sfx/` | mp3 one-shots | `licenses.csv`, `catalogue.json` |
| `objects/` | png cut-outs (+ `_src` originals) | `licenses.csv` |
| `overlays/` | light leaks, dust, burns, smoke, paper, textures | `licenses.csv` |
| `cinematic/`, `era/` | mood and decade clips | `index.csv`, `restored/provenance.csv` |
| `footage/` | public-domain feature films + SigLIP shot index | `licenses.csv`, `meta/*.json`, `index/shots.jsonl` |
| `moments/` | the reference channels' technique clips — **never in a film** | `<channel>/index.json` |
| `icons/`, `maps/` | icons, geojson and relief | filename / — |
| `thumb_cache/`, `bank/` | thumbnail stills; a remote catalogue — **never in a film** | summarised only |

## Reference corpus
Six channels: `MagnatesMedia` (the style), `Logically Answered`, `Big Company`, `Modern MBA`, `How Money Works`, `Moon`.
Five share `<channel>/<YYYYMMDD - title>/` with `<ytid>.mp4`, `.info.json`, `pretrain.json` (words, shots, look),
`sound.json` (Demucs voice/bed) and `sheet.jpg`; Big Company uses `Videos/NN - title/`. `.analysis/` holds per-film
meta, story, motion, text and words (prefixes MM, LA, MBA, HMW, MOON). Done files (`done*.txt`) list analysed videos.

## Conventions
- Node ≥ 20, pnpm workspaces, ESM, TypeScript strict + `noUncheckedIndexedAccess`, run with `tsx`. Zod at every I/O
  boundary; every schema has a `schemaVersion`.
- **24 fps** everywhere; 16:9 = 1920×1080 (`film_16x9.mp4`), 9:16 = 1080×1920 (`film_9x16.mp4`), from `job.json`.
- Keep CLI output short; details go to files. Never print keys; never put user data in URLs.
- A change is kept only if the reference-calibrated measures say it helps; every defect a film shows becomes a case
  in `dev/regressions.ts`. Commit code and docs, not `data/` or `out/`.

## Limits (true today, 2026-11-30)
- **Blind judges without an API key are this session's subagents.** They see only the judge packet, but they load
  the project's instructions; on hand Uber two of three named the topic. A verdict they give is recorded as theirs.
- **Cost and time are not low yet.** The last agent film (Juicero, 60 s) cost $14.43 and took 121 min; the target is
  ≈ $3 and 30 min. The default limit scales at today's rate (≈ $9 per 70 s) until cost work lands.
- **Not yet run on a real film:** the in-process story stage, 9:16, long films with chapters, registration, the
  cooldowns, licence checks and type look inside a production. Each needs a paid run.
- No agent film has passed the picture referee's 4.9 (agent Juicero 4.64); hand-built films with the same tools
  have (Juicero rebuild 5.05, MoviePass 4.96 — MoviePass used two unlicensed beds and copied Juicero's treatment).
- The picture referee judges stills against a family of dark documentaries, not fit to the line or motion; the
  motion measure is advisory; 9:16 has no channel band of its own (the reference is long-form 16:9).
- 71 of 127 Library music beds have no recorded licence and cannot be used.
