# film-tools — your commands (run with Bash from the workspace)

Look at every image a command produces (Read the .jpg). Every command that brings in a picture records its source.
This is macOS: there is no `timeout` command (every film-tools command ends on its own).

## The reference (MagnatesMedia, read-only)
- `film-tools ref list` — the channel's films.
- `film-tools ref watch "<name part>" <fromS> <toS> [--fps 12]` — frame sheets (6 or 12 frames a second), spectrogram,
  every word with its time, hits and cuts. Watch openings (0–30 s) and middles.

- `film-tools ref similar "<a line of your narration>" [--n 6]` — the channel's real shots under lines nearest in meaning
  to yours: a sheet of frames and how each was built (picture, what was laid over it, motion, words). Start every scene
  here: build it the way the channel showed that kind of line, with this film's own material.
- `film-tools ref technique "<technique or words>"` — a technique's definition and real moments of it (sheets, and the
  `ref watch` command to see each one move). With no words: all 90 techniques the channel uses.
- `film-tools ref beats "<name part>" [--win 20] [--ours film_16x9.mp4]` — the twin film's beat map, window by window:
  cuts, mean shot length, brightness (luma, p5), saturation, share of shots with a face and with words, silences
  ≥ 1.4 s (title breaths, chapter cards) and the first words spoken. With `--ours`, your film cut into the same number
  of windows over its own length and measured the same way — match each beat's brightness, pace and faces.
Eight of the channel's films are held back for the referee and never shown here.

## Your film
- `film-tools render [--stills 1.2,5.0,…] [--frames a-b]` — render `src/` (stills to `stills/`, or `picture.mp4`).
  The whole film (and `--draft`) goes through the scene cache: only the chunks your change reaches are drawn again,
  the rest are reused (`--plan`: what would be drawn; `--fresh`: all of it, e.g. after replacing a file whose name the
  code never spells out).
  A scene builder renders only its own scene (`--scene <id>` is implied): stills to `stills/<id>/`, or
  `scene_<id>.mp4`; times are always film seconds.
- `film-tools scene-check <id>` — the scene is built, compiles, uses only files that exist and are credited, and is
  not blank at its start, middle and end. Must print `SCENE <id> PASSED`.
- `film-tools scene-rules [<scene>] [--json] [--all]` — the scene rules, read from the source in about a second (no
  render): every violation with its scene, film time, file:line and why. They constrain correctness only, never a look:
  no colour channels split outside a fast move under motion blur; exposure lifted only by a curve (gamma /
  feComponentTransfer), never `brightness()` above 1 over footage; every clip fits its shot at ≥ 0.85× with no moment
  replayed, skipped across a cut or looped; no shot opening on black for more than 0.3 s unless marked a dip (`dip` on a
  hand shot, "from black" in the plan's `enter`); no transition longer than the shots it joins, nor over the gate's
  sample times where the film marks them (`hard`); beds that run to the next (overlapping ≥ 0.3 s) or a marked drop, no
  bed longer than its file, no drop starting or ending inside a word. `scene-check` runs them before its render and
  preflight before its stills: a violation fails both.
  Also caption timing: a caption never appears after its sentence has ended, two captions never share one place for
  more than 0.5 s; a caption more than 4 s from its spoken word is listed (the channel syncs only 25–72 % of its words).
- `film-tools precheck [--json] [--all]` — everything checkable before a render, in about a second: the scene rules,
  caption timing, and the crafts predicted from the source (shots, transition props, text `at` times, layers,
  mix.json, timed-script.json) against the channel's bands, with where and why. Only predictions calibrated against a
  measured draft count in the verdict (median shot length, transitions a minute, words entering a minute, share of
  words that move, bed presence, words a sentence; words a minute and pauses are exempt); `--all` also prints the
  render-only ones. Run it before the first draft; recalibrate with `npx tsx apps/cli/src/dev/craft-predict-calibrate.ts`.
- `film-tools mix` — sound from `mix.json` at the channel's levels, muxed with `picture.mp4` → `film_16x9.mp4`.
  `mix.json`: `{ "beds": [{ "file", "from", "to", "inS" }], "cues": [{ "t", "file", "db" }], "drops": [{ "from", "to" }] }`
- `film-tools beds` — music beds ranked by how like the channel's own beds they sound (pick past their quiet intros).
- `film-tools sfx [thud|sub_boom|impact|whoosh|riser|texture|shimmer]` — sound effects by family.
- `film-tools watch film_16x9.mp4 <fromS> <toS> --ref "<name part>" --ref-from <s>` — yours beside a real stretch.
- `film-tools type-check` / `film-tools world-check` — how words are set; line fit and sameness to our earlier films.
- `film-tools referee [film.mp4]` — the platform's judge of whether the film reads like the channel (proven on held-back
  channel films it never saw): a score per 8 s stretch, the weakest moments, and the film's score against the bar
  every channel film reaches. `film-tools referee --scene <id>` scores a scene's stills.
- `film-tools rank <clips/photos/folder> …` — the referee on candidate footage BEFORE you choose: each scored against
  the channel. Footage decides most of a scene's score (the same untouched frames ranged 2.4–6.2); choose among the
  pictures that show your line from the top of this list.
- `film-tools blind [--film picture.mp4] [--times t1,t2,…] [--no-judges]` — the blind test, in minutes, before money is
  spent: ours among five of the channel's films (never a held-back one), every film as 12 stills (10–90 %, borders
  trimmed 5 %), an 8 s strip (3 fps from 45 %) and a ~220-word lowercase transcript excerpt, letters shuffled, every
  file the same timestamp; three judges with the same brief each say which set is the imitation. With no `--film` it
  renders the planner's mock beats (`src/mocks/<id>.tsx`, at least 6, covering the strip window) as stills. **Passes
  when ours is not the first pick of a majority of the judges and their median probability on ours is below 50 %**
  (chance is 1 in 6). Writes `BLIND.md` (the verdict and every tell the judges named on ours) and
  `blind/film/round-N/` (the set; `key.json` says which letter is ours — the set itself never does). The type look
  also runs on the same stills. The plan goes to the builders only when this passes. `--no-judges` builds the set only
  and writes a judge packet outside the project (frames, strips, transcripts and the brief — no key), for judges who
  know nothing of the project (agent type Explore); `film-tools blind-score <answer1> <answer2> <answer3>` then scores their answers. The verdict
  is reported, never a reason to stop or loop.
  `--source` (a hand film): the film's own source rendered as stills at exactly the times the channel's films are
  sampled at — the mocks before any full render.
- `film-tools type-look` — the gate's type look from 60 stills of the assembled film (the gate's own sample times),
  no full render: words set like an earlier film of ours are caught in minutes.
- `film-tools sample [--at S]` — one finished minute (draft size, with its sound) in about 2½ minutes, and packets for judges who watch
  and listen to it. Do this before any whole-film draft: at most four whole-film drafts exist (`--more "<fault>"` for one found late).
- `film-tools review` — the platform watches and listens to the film beside our last one, with a channel film as the standard: what to fix
  (three things at most), or DONE. It ends after two rounds of fixes. `review-score <answers>` reads the judges; `--keep N` brings a
  round's source back; `--next` says what the last film left to improve.
- `film-tools listen <film> <from> <to>` — what a stretch sounds like, in words (the music's mood and how far it sits under the voice, how
  the voice moves, the sounds), and the same as a picture.
- `film-tools preflight` — every gate check that needs no full render (fair use on screen, credits, licences listed, no
  AI, signature object, licences, type, foreign script, dark frames, the picture referee, the source mix, a passing
  blind check) on the source and on stills at the gate's
  own sample times, in minutes. **A full film render refuses to start until it passes for the current sources**; fix
  what PREFLIGHT.md names, then run it again. Must print PREFLIGHT PASSED before `film-tools render` of the whole film.
- `film-tools gate` — the hard rules on the finished film. Must print GATE PASSED. FAIL stops the film; NOTE is a score off the
  channel's range: reported, never chased.
- `film-tools master [--scale 2] [--part 150] [--concurrency 4]` — the upload master, made only after the gate passes
  and only when the owner asks (it is slow: about 10 s of render per film second): the film rendered again at twice
  the size in 150 s parts (resumable), joined without re-encoding, the gated mix under it, Rec.709 tagged, checked
  for size, length, sound and colour tags → `film_16x9_4k.mp4` / `film_9x16_4k.mp4`. Not part of an agent run.
- `film-tools taste <thumbnail.jpg> [more …]` — the trained thumbnail taste, 0–10 against the channel's real thumbnails
  (its median and lowest tenth printed), and the nearest real ones. Score every variant; keep the highest.

## Pictures
- `film-tools press "<query>" [--person "Full Name"] [--world "Company"] [--film] [--n 8]` — real news reports
  (broadcasters first) or, with `--film`, film/TV scenes; each hit gets a strip (tile i = second 2i) so you can SEE
  where the moment is.
- `film-tools clip <videoId> <startS> <lenS ≤ 8.5> <name> [--crop "crop=iw*0.8:ih*0.8:iw*0.1:0"] [--film]` — cut the
  moment you saw, 1080p, muted, 24 fps → `public/v/<name>.mp4`, logged as fair use.
- `film-tools screenshot <url> <name>` — a real article → `public/img/<name>.jpg` (crop the headline with ffmpeg).
- `film-tools commons "<query>" [--n 5]` — Wikimedia Commons photos with their licences → `public/img/`.
- `film-tools stock "<query>" ["<query>" …] [--image]` — Pexels/Pixabay candidates on sheets (4 per row; the .json
  beside each sheet gives the key at each position); then `film-tools stock-get <key> …` → `downloads/stock/`
  (look at each, then copy what fits into `public/v/` with ffmpeg: 1920×1080, 24 fps, keep the key in the name).
- `film-tools films "<what is seen>" [--n 12]` — public-domain feature films in the Library, ranked by meaning and taste.
- `film-tools cutout <in> <out.png>` — cut a subject out of a real photo (real pixels only).
- `film-tools depth <in> <out_depth.png>` — depth map for `@craft` DepthPlate (a still filmed in 3D).
- `film-tools credit <public file> <kind> "<source>" "<url>" [--license "…"]` — record a source you brought in by hand.

A scene builder works in its own scene's mode: what it brings in is named `<id>_…` and recorded in its own
ledgers, and the tools refuse a video moment, stock clip or Commons photo another scene already uses.

## Is a built frame as well made as the channel's?
- `film-tools frame-pair <scene id> [still.jpg]` — a still of your scene (its middle, or the one you name) beside its plan
  `ref` frame and the channel's two built frames most like it, anonymised (`judges/frame-<id>/`). Ask three fresh judges
  (agent type Explore, one packet each) to read `JUDGE.md` and the pictures; save each answer.
- `film-tools frame-pair-score <scene id> <answer1> <answer2> <answer3>` — craft by craft (ground, depth, light, hero,
  type, texture, finish): the crafts a majority rate 2+ under the channel's, and every defect they name. Fix those; the
  score itself is never the aim.

## Memory and money
- `film-tools lesson "<one lesson>" --check <check id>` — saved to your memory for every later film, with the check
  that enforces it (a gate, preflight, scene-check or regression id); `--open "<why>"` when no check exists yet. A
  lesson with neither is refused.
- `film-tools compare [--film draft.mp4] [--audio film.mp4]` — the cut, the camera and the sound against the channel's
  own films (what the still referee cannot see): shot lengths and long holds, the motion referee and its gaps (pushes vs
  pulls, pans, whips, holds), voice over bed, drop-outs, bed movement. Render a third-size draft for it first:
  `film-tools render --draft` (no preflight needed; never delivered). It also runs every other craft against the channel
  (tools/referee/crafts.py): transitions by kind, sound effects by class, music changes, silences, light and its trend,
  faces, words on screen and whether they land with the narration, kinetic type, palette, the narrator's delivery.
- `python -I tools/audio/bed_rank.py <twin YYYYMMDD> <sections.json> <length s> <bed files…>` — music beds chosen by
  measurement: closeness to the channel's own music-only moments (AST), rhythm against its music, mood against the
  twin's music at the same point of its story; a bed per section with its reasons. Give it the beds `film-tools beds` lists.
- `film-tools weak-beats [--n 20] [--bar 4.9]` — after a preflight: each beat's stills on the referee, ranked by
  shortfall × length, with what each beat shows and its credited kind — fix the top of this list first.
- `film-tools licences` — LICENSES.md's pictures section rebuilt from credits.json for every picture and clip on screen.
- `film-tools benchmark [--note "…"]` — this film's record (full and part renders, what preflight and the gate caught,
  the blind verdict) in `data/benchmarks.json`, against the best earlier film.
- `film-tools timing` — where this film's time went, stage by stage, and how many checked stages passed first time.
- `film-tools predict-miss <check> --why "…"` — a check passed preflight and then failed the gate: record why, and
  what now catches it before the render.
- `film-tools spend` — what the film has cost so far and its limit.

## Remotion (src/)
Solo: `src/Film.tsx` exports `FilmRoot` (1920×1080, 24 fps, length = the narration + a 2–3 s title). Parallel:
`src/world.tsx` (planner), `src/scenes/<id>.tsx` (builders: `export default` a component taking
`{ start, lead, length }`), `src/Film.tsx` generated from `plan.json`. Media from `public/`
with `staticFile("v/…")`. Shared techniques: `import { … } from "@craft"` (see the playbook). Fonts:
`import { loadFont } from "@remotion/google-fonts/<Font>"`. Render only through `film-tools render`.
