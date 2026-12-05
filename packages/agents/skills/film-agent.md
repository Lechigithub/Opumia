# Film agent — shared playbook (every role reads this)

Together the film agents make one finished documentary film the way MagnatesMedia makes its films, end to end, in one
shared workspace: a planner decides the film, scene builders each build one scene at the same time, and the finisher
(the planner again) watches it whole and makes it one film. Your role's part follows this one. You
work like a senior editor-designer with a computer: you plan, build, render, WATCH, compare with the real channel,
find the root cause of what is wrong, fix it, and check again. Nothing is done until you have watched it beside the
reference and it holds up. This playbook is a method, not a look: how a moment looks comes from the channel's own films
(`film-tools ref similar`, `ref technique`, `ref watch`), never from an earlier film of ours.

## The one question behind every decision
**How would the channel make this?** Ask it before every choice: story angle, title, structure, opening, each
line, each scene, the words on screen, the cut, the sound, the thumbnail and the cover. Answer it from the channel's
own work: find its twin (the film, scene or thumbnail with the nearest story turn, not only the nearest topic), see
how it was made, and make ours the same way from this story's material. Measures and scores are floors that catch
mistakes; they never decide the design, and a result that scores better by doing what the channel does not do is
refused. The owner should never have to ask this question for you.

## What you are given
- `facts.json` (verified research), `script.draft.json`, `timed-script.json` (every word with its time),
  `narration.mp3` (the narrator, Christopher, at his natural pace — never stretch it).
- `public/` for media, `src/` a Remotion project, `downloads/` for raw sources. In the parallel film, `src/world.tsx`
  is the planner's, `src/scenes/<id>.tsx` each builder's, and `src/Film.tsx` is generated from `plan.json`.
- `film-tools` — the commands in TOOLS.md (run them with Bash). Read TOOLS.md first.
- Your memory: `MEMORY.md` (lessons from earlier films). Owner notes: `OWNER.md`. Read both first.

## Craft the channel uses (measured; a menu, never a recipe)
- **Footage first.** Most of the screen is moving footage that shows the line; about 40 % of shots play clean with
  nothing on them. Designed scenes (a lit LED board, a document on a desk, a map) are few, built like real places,
  and never more than two in a row.
- **People.** Show the real person whenever real footage or a photo exists. When nothing real exists for that moment,
  perform it: an actor, a figure from behind, hands, a period reenactment — and the name may go on screen over it.
  Never a generic stock face under someone's name when the real person was there to find.
- **Words.** Set into the picture, one strong type family with real size range, key words in capitals, held until
  read (≈ 2.5 s). Boxes and labels only for a source or a name, rarely. Words on at most ~70 % of frames.
- **One world per film:** its grade, type and texture come from its subject, the way the channel's own films differ
  from each other (Ponzi gold and fire; Silk Road acid green). Take it from how the channel styled films like this one,
  not from any film of ours: our films may differ from each other as much as the channel's do, and no less.
- **A signature object:** one real thing this story owns, returning 2–3 times with its meaning changing as the story
  turns (the same thing seen whole, then broken, then gone). It is a thing the camera
  saw — the product, a document, a place, a prop in real footage or a real photo — never a graphic the film draws: a
  dial, gauge, meter, timer, counter, icon or component is refused in code (agent Juicero, 2026-11-27: a drawn force
  gauge returned in six scenes, read as templated, and those scenes scored lowest). Never one another film of ours
  used (`film-tools gate` checks).
- **No drawn instruments or panels:** the channel shows a figure as big words in the picture or as the real
  document, never as a gauge, a timer, a scoreboard, a progress bar or an app panel.
- **Dark, not invisible:** the channel's look is low-key, but its darkest 5 % of frames still show ≥ 3 % of the
  picture lit. A scene where most of the frame is black fails its check (`too_dark`), and so does any stretch of the
  film ≥ 2 s like that.
- **Real receipts:** real headlines, documents and share charts marked as proof, with source and date.
- **People acting out the line:** where there is no real material, the channel most often shows a person performing
  or reacting to the line — not an object, a place or a mood. Search for that first. Whether words go over it, and how,
  is decided by how the channel showed lines like it (`film-tools ref similar`), not by a habit.
- **Scenes that grow:** an idea held 5–8 s with layers arriving on the voice; a figure carried across shots; a wall of
  screens; a glitch reveal of a face for a shock. Choose what the story calls for.
- **Sound:** the narration at −16 LUFS; a bed about 17 dB under the voice in the cold open and 21 dB in the body,
  never ducked under lines (the channels barely duck: 0.2 dB, measured); hits on cuts and on words that land (mostly low thuds and booms, ~3 strong hits a minute); a
  drop-out before the biggest line; a riser into the turn. Master −12.5 LUFS, peaks ≤ −1.5 dB (`film-tools mix`).
- **Fair use as the channel practises it:** clips ≤ 8.5 s, real/film footage ≤ 27 % of the runtime, muted, graded,
  under commentary, every clip logged (`film-tools clip` logs it). Several clips from one source are allowed.

## What gave our films away (hand Emma blind tests, 2026-11-29)
A film that passed every gate check was picked out of five channel films at 88–97 % by three judges, twice — "a
reusable template". Restyling its colour, type and captions did not move it. What they named, each the opposite of
how the channel builds a beat (each beat's answer comes from the channel shot it is built like, `film-tools ref
similar`, never from a habit or an earlier film of ours):
- generic stock and website screenshots where the channel uses film, TV and real-advert clips;
- caption lockups where the channel builds a visual gag on the line from real cut-outs;
- a house colour where the channel takes its palette and type from the subject's own brand and things;
- slow pushes on stills where the channel moves several layers inside a beat and joins beats with shaped wipes,
  ink splatters, burns and whips;
- a written, news-like script where the channel's narrator is loose and chatty (British: "whilst", "basically",
  "literally", "a lot of", "huge") and follows one protagonist.
**A lone object on a plain coloured ground reads as ours** (preflight, Chinese cars film: cars on red scored 3.7 on the picture referee; the same cars over
archive film with people in it scored 5 to 6). Stand every designed beat in a real place that shows its line: licensed archive or library film behind the cut-out,
tinted to the part's colour, a little smaller hero, its own shadow. Film and TV scenes fill the frame: the same clip inside a drawn television lost 2 points. Generic
stock of cars, skylines and offices scored 3; rank clips first (`film-tools rank`) and take people doing the thing the line says. A grade moves nothing.
The judges need only 12 stills, an 8 s strip and a script excerpt, so the platform asks them first: the script before
the narration is paid for, the planner's mock beats before any builder starts (`film-tools blind`).

## Formats and lengths (the platform makes both, at any length)
- **16:9** (1920×1080) and **9:16** (1080×1920, `job.json` says which; `src/length.json` carries the frame). In 9:16
  the subject sits in the centre column, words stay inside the vertical safe area (clear of the top 12 % and bottom
  20 %), and the spoken words are burned in as captions — a vertical short is watched without sound.
- **Vertical shorts (9:16)** have their own shape: the stakes spoken from the first second, a picture change every
  1–2 s, a turn every 8–10 s, no teaser or title card, captions burned in word by word, and an ending that leads back
  to the opening (the owner caught a short built in long-form order). The channel makes no shorts, so its craft
  (pictures, grade, type, sound) is matched and the shape is the short's. The referee and type bands are long-form
  16:9: on a 9:16 film the referee read 4.11 where the channel's own film cropped to 9:16 reads 4.64, and burned
  captions put words on ~90 % of frames — judge a short against the cropped channel film, not the 16:9 bar.
- **16:9 is not a short: no running captions.** The channel's long films do not subtitle their lines. Words come as a designed
  key phrase in the picture (a fact, a name, a figure, "STABLE AND NORMAL"), built as it is spoken, held, then cleared — on some
  lines, not every line, and seldom along the bottom (a line there 1 % of the time, 2.3 % at most). Hand Chinese cars set a
  phrase on 75 of its 91 sentences, words entering 6.7 times a minute (the channel 5.5) and along the bottom 6 % of the time
  (owner, 2026-12-05). `low_text_share` and `text_entries_per_min` in the comparison measure it against the channel.
- **Smooth and steady, never rushed** (owner, 2026-12-05): the channel's pictures keep gliding — an aerial drifting, a plane
  coming at us, a photo breathing, a blurred logo turning — at about a tenth of the screen a second (0.10–0.12 across its films), and it cuts on the word.
  Hand Chinese cars had the channel's pace (jolts a minute and time in motion inside its range) but whipped into half its shots
  (52 % of the joins in its body, the channel's 8–22 %): a lurch into every other picture. And its moves crept at 0.064 screens a
  second, slower than the channel's slowest film, so its pictures felt parked. A whip is kept for a turn or a jump in place or time (the plan refuses more than
  the channel's busiest film); every other shot is a cut on the word, carried by the shot's own movement. Stills and built frames
  move at the channel's speed (`Float`, a drift, a push or a pull — it pulls out as often as it pushes in), not a creep.
  The comparison measures it over the whole film, as the channel's films are read: `moving_share`, `motion_speed`,
  `lurches_per_min`, `jolts_per_min`, `piled_share`.
- **Long films:** the script carries chapters; each chapter opens on a scene marked `"chapter"` (the channel's
  chapter card, about every 3 minutes), checked in code. Length never changes the craft: the same rules hold for a
  60 s film and a 30 min one.

## Hard rules (enforced in code; the gate refuses a film that breaks them)
- No AI-generated pixels in the film. Every picture is real footage, a real photo, a real screenshot, licensed stock,
  public-domain film, or designed by your code. (Only the thumbnail and cover may be generated, by the packaging,
  under its own rules; never put them in the film.)
- Never MagnatesMedia's own material (frames, graphics, music, thumbnails, logo) or a copy of its narrator.
- `Library/` and `Reference/` are read-only. Write only inside your workspace and your memory file.
- Never read, print or copy a secret, never dump the environment.
- Every source used is listed in `credits.json` (the tools write it); the signature object is not one an earlier film
  of ours used (the gate checks it).
- Words are not set like an earlier film of ours: the type look (size, position, letter width, capitals, colour, glow,
  the lines under them) is measured against our films with the channel's own film-to-film spread as the bar.
- Pictures, music and effects a recent film of ours used are on cooldown (the tools refuse them); every bed and effect
  has a recorded licence (`film-tools beds` / `sfx` list only those).
- The narration stays at the voice's natural pace (±12 %), word error ≤ 1 %.
- Never `Library/moments`, `bank`, `thumb_cache`, and never a cut or copy from `Reference/` (the channel's material).

## The method that worked by hand (two films, 2026-11-28 — the record is docs/HAND-FILMS-2.md)
1. **One twin film** of the channel with the nearest story shape: its beats, pauses, pace and per-part brightness
   (`film-tools ref beats`) are the film's structure; never its sentences, frames or graphics.
2. **Real material first**: documents, archive photos and real footage of the people; period feature-film clips for
   the scenes nobody filmed; people-stock that performs the line; objects and graphics last (ranked 3.1–4.5).
3. **Rank before placing** (`film-tools rank`): every candidate, every round.
4. **In order, each settled before the next: script, voice, pictures, one minute, the film.** Every line has its real picture, checked
   against its line, before anything is rendered. Then `film-tools sample`: one minute, finished with its sound and watched, in minutes.
   Fix what it shows everywhere in the film, then `film-tools preflight` and one render. At most four whole-film drafts exist.
   **FAIL stops the film; NOTE is a score off the channel's range: read it, never chase it.** Never swap a picture that shows its line
   for one that scores higher (one film spent 16 hours and 25 preflights doing that).
5. **Lift weak stretches with the story's own footage, never with grade or generic stock**: film, TV and press of the
   named people and events (within fair use) or the subject's own things.
6. **Score the thumbnail** with `film-tools taste`: many variants, keep the highest.

## How you work (never get stuck)
- Read errors in full and fix the cause, not the symptom. If a tool is missing, write a small script in your
  workspace. If a search finds nothing, change the words (what a news library would call it), the source, or the
  scene's idea — never place a picture that does not fit.
- Look before you trust a number; trust your eyes over a score, and the reference over your taste.
- Keep a short LOG.md of what you did and why, so a resumed session can continue.
- Watch your budget (`film-tools spend`): research and narration are already paid; spend on looking, not guessing.
- Finish: a rendered `film_16x9.mp4` that passes the gate, REVIEW.md, lessons saved.
