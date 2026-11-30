# Hand film 4: "The Disturbing Truth About AI Emma" (16:9, 10:03): the record, what failed, what the platform learned

Built by hand from 2026-11-28 to 2026-11-29 in `out/hand-emma`, using the platform's own tools (`film-tools`, the
Remotion engine, the mix, the gate). It used no Claude API for the film itself; the narration was ElevenLabs only.
This file is the record. **History, not instructions**: what the agents should do is in their skills
(`packages/agents/skills/`) and their lessons (`data/agents/film-agent/magnates-media.md`), which carry what is below.
The FedEx short and Eiffel come before it in `docs/HAND-FILMS-2.md`.

| | v1/v2 (2026-11-28) | v3 | v4 (posted) |
|---|---|---|---|
| Length | 9:44 | 9:45 (584.6 s) | 10:03 (603.1 s) |
| Picture referee (bar 4.9) | 5.28 | 5.31 | 5.1 |
| Type look (bar ≥ 1.906) | 1.794 → 1.990 | pass | 1.856 → 1.887 → 1.902 → 1.972 |
| Fair use | 33 clips, 22 % | — | 25 % (5 reenactment clips added) |
| Script referee (human / channel) | 0.90 / 0.76 | — | new script, v4 narration |
| Voice | 171 wpm, WER 0.6 % | — | 171–180 wpm (natural 169), WER 3.9 %, all digits or homophones |
| Loudness | −12.6 LUFS, −2.0 dB | — | −12.5 LUFS, −1.6 dB |
| Blind test (3 judges, ours among 5 channel films) | — | picked out 3/3 (88–97 %) | picked out 3/3 (88/90/93 %) |
| Gate | passed | passed | passed |

It was the first of our films to pass the picture referee's 4.9 by a margin, and it still read as "a reusable
template" to every blind judge. Both are true, and the second is the one that matters.

## 1. The process, in order

1. **Twin film.** The twin was MagnatesMedia's "Why Red Bull Isn't A Drink Company": a famous face over a company
   that is really selling something else.
   - `film-tools ref beats` mapped its intro, its chapters, its music-only pauses and the brightness of each part.
   - Pace matched the twin: 199 shots at a 2.94 s mean (twin 2.92).
   - Camera moves alternated push, pull and pan both ways. Motion went 0.38 → 0.56 (bar 0.5).
2. **Facts.** Every named subject has real material:
   - the company's own launch film;
   - 1978 Weizenbaum footage;
   - the founder interview;
   - news on FN Meka and Character.AI;
   - the actual articles as receipts (Doc browser windows with the line marked).
3. **Script.** It was written to length at about 166 words a minute. v4 was rewritten after the first blind test
   (looser, more spoken) and narrated again.
4. **Narration** (`apps/cli/src/dev/hand/narrate-paragraphs.ts`).
   - One ElevenLabs take per paragraph at speed 1.0, with the neighbouring paragraphs passed as context so the
     delivery runs on.
   - The v4 narration cost 9,566 characters.
   - Before any picture work, the new take was checked against every fault of the old one: word error, pace,
     pauses and level.
5. **Re-timing the cut to the new narration** (`out/hand-emma/tools/retime.py`, hand tool).
   - The new narration's words were matched to the old one's, giving a warp from old time to new time.
   - That warp was applied to every absolute time in `Film.tsx`: shot bounds, prop times, overlay arrays and relative
     cues.
   - Each clip's rate was refitted so none runs out: rate = min(1, (length − trim − 0.05) / shot).
   - This avoided a rebuild. Only Emma's cut needs it as written, because it reads her own prop names.
6. **World (v4).**
   - A video-call world: Doc receipts as browser windows, Stamps as participant name tags, Captions as live CC,
     chapter cards as a call window, a violet accent from the product's own UI, a warm grade.
   - Five performed reenactments come from feature films (Her; The Congress ×3) and one TV interview, cast to the line
     and logged as fair use.
7. **Stills before renders.**
   - Contact sheets at the gate's own 60 sample times found the type-look overlap in four minutes a try, against
     25 minutes for a render.
   - `film-tools type-look` now does this.
8. **Render.**
   - Four 150 s parts at 1080p (about 7 min each at `--concurrency 4`), joined with concat.
   - Then `mix.ts` and the gate (`out/hand-emma/tools/render_all.sh`).
9. **4K master** (`out/hand-emma/tools/master_4k.sh`, now `film-tools master`).
   - Scale-2 parts, about 37 min per 150 s part, roughly 2.5 h for the film.
   - Joined with `-c copy`, the 1080p mix laid underneath, Rec.709 tagged in the bitstream, faststart: 1.09 GB.
10. **Packaging.**
    - `UPLOAD.md` holds the title, the description in the channel's register and chapters at 00:00 / 00:56 / 04:24 / 07:20.
    - `captions.srt` has 371 entries, built from the v4 timed script with `captionGroups`/`toSrt`.
    - The credits file and `LICENSES.md` are included.
11. **Thumbnail.**
    - About 400 composited variants scored 5.5–6.4 on taste, and the owner judged them generic. Splits with her
      cartoon, pixel and cracked-face hooks and server-rack backgrounds were all tried.
    - Taste itself was wrong: it read who was pictured and what the film was about as "another channel". It was
      refitted with person and topic projected out (commits 1343c3a, 6048087).
    - The owner allowed AI for thumbnails and covers only (2026-11-29; `out/ai-thumb-test/REPORT.md`). GPT Image 2.6
      beat Nano Banana on keeping her likeness.
    - Final: her real face inside a call window, hung on puppet strings from a suited hand, captioned "Emma (AI)".
      This is the channel's idea logic, what everyone recognises fused with one symbol of the twist. It is credited
      as AI-generated and needs no YouTube label.

## 2. Failures and their fixes

| Failure | Root cause | Fix (and where it lives now) |
|---|---|---|
| Blind judges picked ours 3/3, twice, the second time after a full restyle | Stock instead of film/TV clips; caption lockups instead of a gag of real cut-outs per beat; a house colour instead of the subject's brand; slow pushes on stills; a written, news-like script | `film-tools blind` before the builders and before paid narration; every beat built from a channel shot, with a gag, layers and a hand-over; palette and type from the subject (e57cefb; planner, builder and writer skills) |
| The template problem was found after two 35-minute renders | No check of the look before heavy work | The blind check runs on mock stills, a strip and a script excerpt in minutes (e57cefb) |
| Gate: film 584.6 s against 598.7 s of narration | `length.json` not updated after re-narration | Lesson: set the length from the new timed script before rendering |
| Type look 1.887 against agent Juicero (bar 1.906) | All-caps caption lockups and labels set like our earlier film | Captions carry the spoken words in sentence case, labels too → 1.972 (lesson) |
| Type look 1.794 in v1 | Small white lines and article body text like Juicero's | The twin's proportions; measured on stills (lesson, `film-tools type-look`) |
| Ten shots froze at the end | Clips cut shorter than their shots | Check every shot against its clip, trim and rate before the first render (lesson) |
| Doc camera reached the mark in about 1 s, then held | One move only | Moves in beats: start → mark by the time it is said → second framing (lesson) |
| The Black Enterprise screenshot sliced its second line | Paywall; the Wayback capture came back blank | Crop the readable first line and add the quote as a caption (lesson) |
| The Congress clips carried a converter watermark; one archive clip had a large one | Downloaded copies | Crop at full-size inspection, or drop the clip (lesson) |
| On-screen words no longer matched the v4 script | Re-narration changed lines | Reread every on-screen word against the new script before render |
| Blind-test leak: our files had newer timestamps | The set was built from fresh files | `film-tools blind` builds the set itself; equalise timestamps when done by hand |
| The 4K master was a hand script | The platform had no upload master | `film-tools master` (apps/cli/src/film-agent/master.ts) plus the `upload-master` regression case |

## 3. What measurably worked
- **The twin's pace and moves:** motion 0.38 → 0.56.
- **Real material for every named subject** and feature-film reenactments cast to the line. The picture referee
  scored 5.1–5.3, our best yet.
- **Stills at the gate's times:** type-look fixes in minutes, not renders.
- **Paragraph takes with neighbour context:** natural pace with no stretching.
- **Rendering in parts:** no crash near the end of a 10-minute film, and a stopped render resumes.

## 4. What did not work
- **Restyling alone.** Type, colour, captions and a UI skin did not move the blind test. A world is built from the
  subject's real things.
- **Taste sweeps without the channel's idea.** About 400 variants all read as generic.
- **The picture referee as a goal.** At 5.31 the film still read as ours. The referee is a floor, not the judge of
  "would the channel make this".

## 5. Still open
- The blind check has run only with simulated judges inside the platform. The next film is its first real run.
- No agent-made film has yet reached this level on its own; the next film is the test.
- `retime.py` stays a hand tool. The agent narrates before it builds, so it does not need it. A re-narrated agent
  film would.
- The 4K master's speed is not yet improved (cloud rendering was researched, then stopped by the owner).
