# Every craft of the reference style, and how the platform measures it

Owner, 2026-12-01: "first lets cover all the craft, every single craft." Every measure here is computed by ONE function on
the channel's own films and on ours (never ours against numbers made another way), and the bar is the channel's own
spread. Where a craft is only partly measured, the limit is written down.

| Craft | Measured as | Where | Limit |
|---|---|---|---|
| Story, structure | story bands, chapters ≈ 3:11, twist mid-film, intro ≈ 50 s | writer, `story-structure.ts` | — |
| Script voice | script referee (human / channel), the narrator's loose words | `script_referee.py`, blind script check | — |
| Pictures (stills) | picture referee vs held-back channel films (bar 4.9) | preflight, gate | stills only |
| Where pictures come from | source mix: generic stock ≤ 27 % by the channel's shot labels | preflight, gate | — |
| Designed beats | designed stills vs the channel's designed shots (p25 4.7) | preflight | — |
| Type | boxed words, size spread, capitals; type look vs our earlier films | preflight, gate | — |
| Words on screen | share of frames, words a minute, words spoken within 4 s | `crafts.py` → compare | OCR misses stylised type |
| Kinetic type, motion graphics | words entering a minute, words animating in, moving layers | `crafts.py` | easing curves and 3D are not measured |
| Visual gags | layers moving over the shot unlike the camera (cut-outs, graphics), a minute and share | `crafts.py` | cannot tell a gag from any graphic |
| Faces | share of frames with a face, face size | `crafts.py` (MTCNN) | — |
| Light and grade | brightness, saturation, contrast, darkening first → last quarter | `crafts.py` | by quarter, not by chapter |
| Palette | spread of hues, of saturation between shots | `crafts.py` | — |
| Cutting rhythm | median shot, holds ≥ 8 s, cuts a minute (one detector, calibrated on the twin) | `compare.py` | — |
| Transitions | hard, dissolve, whip, flash, dip; wipes, shaped wipes (tears, ink), burns | `crafts.py` | heuristic classes |
| Camera | motion referee; pushes vs pulls, pans, whips, holds | `motion3.py` → compare | — |
| Mix | voice over bed, ducking, drop-outs, bed movement, presence | `compare.py` | — |
| Sound (as a whole) | sound referee: the channel's sound vs the same windows broken | `sound_referee.py` → compare | clicks and level jumps ≈ 80 % caught |
| Sound effects | hits by class (whoosh, impact, boom, riser, other) a minute | `crafts.py` (AST) | classes are coarse |
| Music | music changes, silences, tempo, brightness; beds chosen by `bed_rank.py` | `crafts.py`, `audio/` | mood fit per section is a tool, not a gate |
| Narrator | words a minute and pauses (exempt: the voice keeps its own pace), sentence length, pitch range, emphasis (loudness spread across words; pitch spread is measured but exempt — it is the owner's chosen voice, Christopher, 5.2 against the channel's 3.5–4.6, kept 2026-12-01) | `crafts.py` | timbre is not compared |
| Damage | hard mutes, freezes, stutters | `integrity.py`, gate | — |
| The film whole | blind test: 12 stills, an 8 s strip, three 20 s stretches at 2 fps, transcript, among five channel films | preflight (mocks or stills), gate | the judges cannot hear: sound is judged by the measures above |
| Thumbnail, title | thumbnail taste vs held-out channel thumbnails; packaging skill | packaging | — |

The crafts verdict (`compare-check.ts`): a film fails when any measure is far beyond the channel's whole range (half a
band-width past either end) or when it has more measures outside the channel's 10–90 % band than the channel's own films
have (leave one out, `data/referee/magnates-media-crafts.json` → `allowedOutside`).
