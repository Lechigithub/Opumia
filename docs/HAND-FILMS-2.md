# Hand films 2 and 3: FedEx (9:16 short) and Eiffel (16:9, 6 min) — the method, the record, what the platform learned

Two films were built by hand on 2026-11-28 with the platform's own tools (`film-tools`, the Remotion engine, the mix,
the gate), no Claude API, ElevenLabs only, each a bar-for-bar remake of one MagnatesMedia film in our own words and
pictures. This file is the record. **History, not instructions**: what the agents should do is in their skills
(`packages/agents/skills/`), which carry the distilled method below.

| | FedEx short (out/hand-fedex-short) | Eiffel (out/hand-eiffel) |
|---|---|---|
| Twin | "Why FedEx Bet Their Entire Company In A Casino" | "The Scammer Who Sold The Eiffel Tower (Twice)" |
| Format | 9:16, 42.6 s | 16:9, 6:03, 4 chapters |
| Script referee (human / channel) | 1.00 / 0.91 | 0.94 / 0.86 |
| Voice | 175 wpm, WER 6.6 % (numbers only) | 158 wpm gate, WER 0.8 % |
| Picture referee (bar 4.9) | 4.11 (the twin cropped to 9:16: 4.64) | 4.85 |
| Fair use | 7 clips, 21 % | 20 clips, 19 % |
| Loudness | −12.6 LUFS, −2.3 dB | −12.6 LUFS, −2.2 dB |
| Thumbnail taste (twin's own) | 6.6 (7.6) | 7.5 (7.2) |
| Gate | all pass but type (captions) and referee | all pass but referee |
| Time | one long session | ≈ 7 h |

## The method (now in the skills)
1. **Twin film**: the channel film with the nearest story shape; its beats, music-only pauses, pace and per-part
   brightness are the structure (`film-tools ref beats "<twin>" [--ours film.mp4]`, new). Planner skill.
2. **Write to length**: ≈ 166 words a minute plus card time; never compress sentences after the script passes
   (0.94 → 0.87 human). A short opens on its stakes and loops (owner). Writer skill.
3. **Real material first; rank before placing**: film clips with people 6.1–7.9, people stock 6.0–6.4, period photos
   4.9–5.6, objects/graphics 3.1–4.5. Reenactments cast like the real person. Planner, builder skills.
4. **Stills before renders**; render `--concurrency 4`. Playbook.
5. **Lift LOW stretches with footage, not grade** (4.43 → 4.85 in eight rounds of swaps; darkening did nothing).
   Finisher skill.
6. **Per-part exposure from the twin** (`expo` in plan.json, pictures only). Plan schema, skills.
7. **Thumbnail: score variants** (`film-tools taste`, new; the packaging agent's polish, commit ed32102).

## Platform changes from these films
- `film-tools ref beats` (tools/world/beats.py) and `film-tools taste`.
- `mix.ts`: a true-peak pass after encoding (both films needed it by hand: −0.6/−0.7 dB → −2.2 dB).
- Packaging: taste polish of every thumbnail; 9:16 covers carry it; cover as frame one (f1051f9).
- plan.json `expo`.

## Still open
- No valid 9:16 judge (referee and type bands are long-form 16:9); burned captions fail the type band.
- `film-tools cutout` crashes when called twice in one process run back to back (run one per call).
- A per-picture sharpness check in scene-check (the FedEx logo was a 948 px JPG blown up).
- Commons keyword search returns junk; exact-title / category queries with backoff worked (out/hand-eiffel/tools/commons.py).
- Section-level narration takes with neighbour context (scratchpad narrate-eiffel.mts) vs the platform's per-sentence
  directed takes: not compared.
- The Eiffel thumbnail's hero is a performed period con man, not Lustig (the channel's own used an anonymous masked
  figure); whether a performed figure may lead a thumbnail when the real person's photo exists is the owner's call.

---

# Appendix A — FedEx short, the full record

Workspace: /Users/lechi/Opumia/out/hand-fedex-short (job.json `{"topic":"FedEx short","channel":"magnates-media","aspect":"9:16","durationS":55}`).
Original: Reference/MagnatesMedia/20221230 - Why FedEx Bet Their Entire Company In A Casino/weHYzzDXca0.mp4
(1185 s, 1920×1080, 23.976 fps; pretrain.json = words 4214 + shots 218; sound.json = voice/bed dB per 100 ms).
No Claude API used. Paid spend: ElevenLabs only (2 narration takes). Owner task, verbatim:
> "copy one film made by magnatesmedia and reproduce that exact film as a short in the same style, the same editing, and
> the same quality ... as a short 9:16 30 to 60 film in this session without the claude api ... only differences been the
> voice, and the footage/image's"

Timeline of passes: v1 (55.2 s, long-form shape) → v2 (58 s, teaser rebuilt to original order, vector logo, Rain Man,
measured grade) → v3 (58 s, six shots rebuilt) → v4 restructure hook-first (42.6 s) → cover/thumbnail v1 → thumbnail v2
→ final pass (real Fred Smith portrait, front-quarter 777 hero). Final files: film_9x16.mp4 (42.6 s), film_9x16_phone.mp4
(720×1280 CRF 26), cover_9x16.jpg (= frame one), thumbnail_16x9.jpg, REVIEW.md, SCENES.md, FACTS.md, credits.json,
fair-use.json, mix.json.

---------------------------------------------------------------------------------------------------------------------
## 1. The process, in order

### 1a. Studying the reference film
- Read pretrain.json directly with python: `words` (Whisper word times; the first word "FedEx" spans 0.0–10.66 = the
  music-only teaser), `shots` (t0, t1, f{faces, face_h, yaw, sat, grey, luma, contrast}, m = motion, text[] OCR boxes).
  Found beat times by keyword: "term paper" 94.1, "Federal Express" 358.4, "1973" 405.3, "Memphis" 409.5, "fuel" 473.0,
  "bank" 629.8, "Vegas" 649.6, "blackjack" 671.6, "today" 1138.2. Dumped transcript windows 94–160, 330–420, 440–500,
  600–760, 1080–1186 to choose the stretches a short retells.
- Frame-by-frame watch with the platform watcher:
  `WATCH_FPS=6 npx tsx apps/cli/src/dev/hand/watch.ts out/hand-fedex-short/watch/hook 0 30 "orig=$O"` (hook)
  `WATCH_FPS=3 npx tsx apps/cli/src/dev/hand/watch.ts out/hand-fedex-short/watch/vegas 640 736 "orig=$O"` (Vegas chapter)
  Output: orig_v_*.jpg frames, orig.wav, report.md with WORDS, CUTS, ONSETS (bright sound hits, dB), LOUDNESS per 0.25 s.
  Measured: hook cuts at 1.83, 9.08, 9.33, 9.50, 25.33; teaser onsets +6…+12 dB every ~0.9 s (1.83, 2.70, 3.58, 5.30…);
  teaser −21…−26 LUFS short-term, voice entry at 10.4 s lifts to −17. Vegas chapter: 15 cuts in 96 s, onsets up to +24 dB.
  Frames vstacked with ffmpeg into sheets and viewed (scratchpad vegas1-3.jpg).
- sound.json at 0–12.5 s: voice −75…−80 dB / bed −18…−25 dB (music only) until 10.5 s, then voice −14 / bed −26…−32
  (≈ 12 dB bed drop when the voice enters).
- Shot stats from pretrain.json: 218 shots, median 2.94 s (mean 5.44); first minute 16 shots, median 2.15 s; body median
  2.96 s; shots with OCR text 100 %; shots with faces 40 %.
- Cut rate (scene changes, first 60 s): `ffmpeg -t 60 -i F -vf "scale=160:-2,select='gt(scene,0.3)',showinfo"` →
  original 22/min, ours v1 33/min.
- Grade stats: improvised scratchpad/look.py (4 fps, 180×320 centre crop of the original): luma mean, p5, p95, saturation,
  warmth (R−B), green. Original: teaser luma 0.257 / p5 0.068 / p95 0.638 / sat 0.394 / warm +0.126; hook (10.4–33 s)
  0.343 / 0.033 / 0.841 / 0.421 / +0.070; Vegas (640–735) 0.298 / 0.069 / 0.793 / 0.366 / +0.119.
- Sharpness (Laplacian, 2 fps, 1080×1080 crops): original p99 median 22.0, ours 34.0 (ours sharper).
- Later (final pass) re-listed every original shot in 0–40 s and 600–740 s (41 shots) to see the Vegas chapter's
  material: office, airport silhouettes, ATM, Las Vegas sign, cards, calculator, feature-film clips with stars (Casino
  Royale, The Hangover), "$5,000 → $27,000" money graphics, and the real Fred Smith three times (portrait cut-out at
  619.7 s on blue bokeh). (Note: ffmpeg here has no `drawtext` filter — the labelled contact sheet failed.)

### 1b. Facts
- A web-fetch subagent read en.wikipedia.org/wiki/Frederick_W._Smith and /wiki/FedEx → FACTS.md: ~452,000 employees,
  $94.7 B revenue (FY2026), 1973 Memphis, 14 Dassault Falcon 20s, loan denied → last $5,000 → $27,000 at blackjack →
  $24,000 fuel bill → one more week. Dropped: the Yale "C" (Smith says he doesn't remember the grade), oil crisis, fleet size.

### 1c. Script and script referee
- `~/lechi_tts/venv/bin/python -I tools/referee/script_referee.py score out/hand-fedex-short/script.txt`
- v1 (long-form order, 134 words, opens "Today, FedEx employs more than 450,000 people…"): human 1.00 (bar 0.70),
  channel 0.82 (bar 0.50), score 0.71. Gaps reported: word length 4.26 vs 4.70, figures per word 0.03 vs 0.017, sentence
  length spread 6.57 vs 8.76. Kept as script-v1-longform.txt.
- v4 hook-first (121 words, opens "In 1973, FedEx was about to run out of money, so its founder took the company's last
  five thousand dollars to Las Vegas."): human 1.00, channel 0.91. Own words, same beats; never the channel's sentences.

### 1d. Narration (ElevenLabs, no Claude)
- Improvised scratchpad/narrate-fedex.mts (copied from the MoviePass session's narrate.mts): loadKeys(ROOT);
  `resolveChannelVoice("magnates-media", data)` → "Audition Christopher - optimistic storyteller", model `ttsModel()` =
  eleven_v4; `ttsWithTimestamps({text, voiceId, modelId, stability, similarityBoost, style, speed: voice.settings.speed,
  seed: 7})` — the voice's own stored settings, speed natural; one take of the whole script; word times from
  `tokensFromAlignment`/`alignWords` (character alignment); one segment per sentence → timed-script.json (aspect 9:16).
- v1 take: 45.6 s, 134 words, 176 wpm, 729 chars. v4 take: 41.6 s, 121 words, 175 wpm, 661 chars. Gate voice_pace:
  175–176 wpm vs this voice's natural 169 (±12 %) → pass.
- Listen-back: improvised scratchpad/asr.mts → `transcribe(narration.mp3, {dataDir})` + `diffSpeech(scriptWords, asr)`.
  WER 0.075 (v1), 0.066 (v4); every issue was number format ("five thousand" heard as "$5,000"), so takes were accepted.
  (First run failed: transcribe wants `{ dataDir }`, not `{ root }`.)
- Film audio: v1 inserted 6.0 s silence lead (teaser) + 1.5 s pause at 15.1 s via ffmpeg atrim/aevalsrc/concat →
  narration-film.wav; v4 only a 0.15 s lead (`aevalsrc=0:d=0.15[s];[s][0:a]concat`), word times shifted +0.15,
  timed-script.json voice.audioPath → narration-film.wav.

### 1e. Shot list and picture sourcing
- Shot list against word times, each shot mapped to a shot of the original's hook (0–33 s) or Vegas chapter (640–735 s):
  v1 ≈ 30 shots / 55 s; final 22 `<Shot>`s, median 1.78 s, mean 1.94 s (original first minute median 2.15 s).
- Workspace setup: `mkdir -p public/v public/img downloads .bin`; `.bin/film-tools` wrapper =
  `exec npx --prefix /Users/lechi/Opumia tsx /Users/lechi/Opumia/apps/cli/src/film-agent/tools.ts "$@"`; every call with
  `export OPUMIA_ROOT=/Users/lechi/Opumia FILM_JOB=$PWD`. src/index.ts + Root.tsx copied from film-agent/template/src.
- Stock: `film-tools stock "<query>" …` (contact sheets downloads/stock-look/sheet_<query>.jpg + .json; `--photos` /
  `--image` for stills), viewed sheets vstacked, then `film-tools stock-get pexels_… pixabay_…` → downloads/stock/.
  Queries used: fedex airplane, fedex delivery worker, man silhouette window despair, casino chips roulette, empty wallet
  hands, dealer blackjack cards, money bills falling, businessman window city silhouette, las vegas sign, atm cash
  machine, airport silhouette people walking, calculator, man holding fan of money, hand holding cash, man crying close
  up face, fist slam desk angry, woman receiving package door delivery, hundred dollar bill close up, cardboard box.
  Stock clips checked as 9:16 centre crops in a tiled sheet before use.
- Real press footage: `film-tools press "FedEx planes Memphis hub night" --world "FedEx" --n 6` → strips
  downloads/news/strip_<ytid>.jpg; cuts with `film-tools clip <ytid> <startS> <durS> <name>` (≤ 8.5 s, muted, logged in
  fair-use.json): from CBS xrLN7xcx67g and FedEx's own _fSnG6JLdHw: r_landing (155 s), r_ramp, r_falcon (97 s), r_youngfred
  (105 s), r_tails, r_tail, r_hangar (74 s, 1.5 s), r_staff (166 s, 2.4 s), r_fleet (CBS 72.6 s, 1.4 s), r_tailclose (160.8 s).
- Feature-film clips: `film-tools press "Rain Man blackjack casino scene" --film --n 4` (also tried Ocean's Eleven, Casino
  1995) → `film-tools clip wAadouGkwMQ 40.5 1.7 f_rainman_table --film` and `… 113.5 1.2 f_rainman_win --film` (first cut
  at 134 s hit the end card). Deliberately not Cast Away (the original's own film choice).
- Commons: `film-tools commons "Frederick W. Smith" …`, "FedEx Express logo svg", "Federal Express Falcon 20". The search
  returned many wrong files (other Fred Smiths, a Marine funeral, Federal Register scans, Cornell digitisations) that had
  to be `rm`ed from public/img and credits. Better route used later: Commons API by exact title with curl
  (`-A "OpumiaFilm/1.0 (documentary research)"`, `action=query&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=…`) and
  asking Wikipedia which images are on Smith's article.
  - Logo: "File:FedEx Corporation - 2016 Logo.svg" rendered by Commons at 3840 px PNG, cropped to the "FedEx" mark
    (`crop=iw:ih*0.62:0:0`) → public/img/fedex_logo.png.
  - Earth: "File:The_Earth_seen_from_Apollo_17.jpg" (NASA, PD) → earth_cut.png for the globe-of-boxes scene.
  - Fred Smith final portrait: a public-domain 2025 government photo (via Wikipedia article image list), cut out.
  - Thumbnail heroes: Falcon 20DC N8FE "Wendy" (Smithsonian, 3 Commons photos); FedEx N854FD 777-FS2 taxiing at Sydney
    (CC BY-SA 3.0 au); final: "Fedex 777-300F N884FD at NRT (16859730022).jpg", 4608×3456, CC BY-SA 2.0, front quarter.
- Library: objects/licenses.csv + index.csv (dollar_stack CC BY 2.0, letter PD; Library globe.png rejected — a desk globe
  on a stand); overlays/licenses.csv: light_leaks/leak_warm_burst_01.mp4 cut at 1.3, 12.5, 19.9, 22.1, 30.1, 30.9 s
  (0.8 s each) → leak_1..6.mp4; leak_red_orange_full_06 → wash_red; dust_particles_on_black_04 → dust; burn_burst_on_black_03
  → burn. Every overlay converted with `scale=-2:1920,crop=1080:1920,fps=24` (burst moments found by YAVG per frame).
- Cut-outs: `film-tools cutout in.jpg out.png` (BiRefNet on device) for man_cash, hand_cash, bill, box, fred, jet, chips,
  cards, dice. Prints the subject box.
- Credits: credits.json lists every picture (final 71) with source URL and licence; fair-use.json lists each real/film clip
  with source, inS and seconds actually shown.

### 1f. Scene building (Remotion, src/fx.tsx 251 lines + src/Film.tsx 119 lines, 1080×1920, 24 fps)
Components written by hand in fx.tsx:
- `Clip` (OffthreadVideo/Img, trim, playbackRate, scale ramp s=[a,b], pan x/y, CSS filter).
- `Whip` (zoom-whip in/out: scale 1+0.55a / +0.9b, rotate ±4°, blur ≤14 px, brightness +0.7, radial streak conic gradient
  in screen blend, RGB split ±14 px), default 6 frames in / out; the original's main transition.
- `Burn` (screen-blend warm light leak, opacity 0.95) placed with `<At a d>` at section joins.
- `Decode` (scramble-text capitals, Montserrat 800/900, random letters lock into place per character; size fitted:
  `Math.min(size, width*0.9/(maxLineLen*0.8))`; tilt, glow, colour; numbers huge, phrases medium).
- `FallingBills`, `Chip` (drawn SVG casino chip, spin, blur), `GreenMoney` worlds (bright lime for billions, dark olive for
  $5,000→$27,000), `Stacks`.
- `YearRoll` (per-digit staggered roll 1969→1973 on purple particle stage with ring).
- `GlitchLogo` (white flare from the whip, logo arrives white with wide red/cyan split, torn bands, one mirrored frame,
  settles to colour on warm dark ground; settleAt 0.45).
- `GlobeBoxes` (Apollo Earth tinted purple, box cut-outs orbiting in depth and flying out).
- `FilmLook` (SVG feComponentTransfer "fade": R slope 0.88/int 0.05, G 0.86/0.04, B 0.82/0.03, then saturate(1.08);
  vignette radial 48 %→0.6; dust overlay; grain).
- `Captions` (burned word by word, ≤ 3 words / ≤ 16 chars per group, break on punctuation or gap > 0.35 s, pop scale
  0.82→1, active word orange #ffb23e, black stroke, y 0.78, size 100; NUMS list merges spoken numbers into "$5,000",
  "27,000", "$24,000", "14").
- Film.tsx: `Shot a b i o` = `<Sequence from={round(a*F)} durationInFrames={round(b*F)-round(a*F)}><Whip …>`; `At a d`.
Final structure (42.6 s): hook 0–8.75 (YearRoll, r_hangar, wallet, despair silhouette, golden window + hand_cash +
"$5,000", Las Vegas sign + chips) · escalation 8.75–17.3 (young Fred + "FRED SMITH", r_falcon + "14 JETS", GlobeBoxes,
ATM, navy letter + "THE LOAN WAS TURNED DOWN" 125 px) · gamble 17.3–21.55 (Rain Man table, red smoke + "HIS ENTIRE
COMPANY ON THE LINE") · reveal 21.55–31.4 (Rain Man win, dark green $5,000/$27,000 stacks, calculator + "$24,000 FUEL
BILL", runway + "ONE MORE WEEK") · payoff 31.4–42.6 (real Fred Smith portrait, r_staff "450,000 PEOPLE", bright green
"$95 BILLION A YEAR", r_fleet slow-mo 0.75, flamingo neon + chips "ONE WEEKEND IN VEGAS", GlitchLogo 41.85–42.6 → loops).
Signature object (SCENES.md): the blackjack chip.
- Fred Smith portrait (final pass, built like the original's 619.7 s): cut-out resized to 1150 px, UnsharpMask r3/180 % +
  r14/70 % (the channel's "crunchy" texture), contrast 1.12, warm multiply (255,232,205), brightness 1.12 → fred_today.png;
  blue bokeh, drifting dust, portrait rising with a slow push; face about a third of the way down, filling the height.
- Checking builds: `npx --prefix /Users/lechi/Opumia tsx packages/motion-engine/src/hand/render-film.ts . --stills
  0.5,1.2,… --stills-dir stills/a` then `film-tools rank stills/a/*.jpg` (referee per still; v1 stills mean 3.44, all
  < 4.57 "below the channel's weakest moments").

### 1g. Render, mix, loudness
- Render: `npx --prefix /Users/lechi/Opumia tsx /Users/lechi/Opumia/packages/motion-engine/src/hand/render-film.ts .`
  → picture.mp4 (55 s took 2:40 wall, 243 % CPU).
- Beds: `film-tools beds --n 12` (licensed, off cooldown); loudness of candidates via ebur128/astats. Effects:
  `film-tools sfx whoosh|impact|thud|sub_boom|riser|texture|shimmer`; licence double-checked with improvised
  scratchpad/lic2.mts (`usableAudio()` from sound-draft.ts).
- mix.json written by hand (python): final beds free_buckley_titan 0–22 s (inS 120, +2 dB) and free_buckley_nightfall
  21.5–42.6 (inS 140); 33 cues — a whoosh_fast (−12) or bass_hit_short (−11) on every cut, drum_impact_deep at 0.05,
  glass_hit_suspense 0.4 / 14.9, coins_handling −15 at 5.9/27.0/36.0, whoosh_tunnel 7.0/41.3, impact_trailer_epic 23.26,
  electric_crackles 41.85 into the logo; drop-out 23.75–24.2 (the reveal). v1 had a music-only teaser bed +8 dB 0–6.4 s
  and 30 cues incl. 14 hits on the 14 teaser cuts.
- Mix: `OPUMIA_ROOT=/Users/lechi/Opumia npx tsx apps/cli/src/film-agent/mix.ts .` → "voice chain +0.8 dB → −16 LUFS,
  room tone 27 dB under, 2 beds, 33 cues, 1 drop-out; master −12.4 LUFS, peak −0.7 dB" → film_9x16.mp4 (+ cover as frame
  one after the platform change).
- Hand true-peak pass (mix.ts left −0.7 dB): `ffmpeg -i film_9x16.mp4 -c:v copy -af
  "alimiter=limit=0.708:level=false:attack=1:release=50" -c:a aac -b:a 256k film_tp.mp4 && mv film_tp.mp4 film_9x16.mp4`;
  verify `ffmpeg -i film_9x16.mp4 -af ebur128=peak=true -f null -` → I −12.6 LUFS, Peak −2.3 dBFS.
- Phone copy: `ffmpeg -i film_9x16.mp4 -c:v libx264 -crf 26 -preset slow -vf scale=720:1280 -c:a aac -b:a 160k
  film_9x16_phone.mp4` (the 35 MB master is over the 30 MB phone/web send limit).
- Black-frame scan: `ffmpeg -i film_9x16.mp4 -vf "signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=y.txt"`
  → darkest frame luma 40 after the fix.

### 1h. Measures and gate
- Picture referee: `OPUMIA_ROOT=$PWD npx tsx apps/cli/src/film-agent/tools.ts referee out/hand-fedex-short/film_9x16.mp4`
  (per 8 s stretch + total; bar 4.9, weak bar 4.57).
- Motion: `~/lechi_tts/venv/bin/python -I tools/referee/motion3.py score film_9x16.mp4` (bar 0.5).
- Type: `~/lechi_tts/venv/bin/python -I tools/world/type_check.py film_9x16.mp4 --json --channel magnates-media`.
- Sound: improvised snd.py (other session's scratchpad 3d6b2cdf…/scratchpad/clean/snd.py, wraps
  tools/referee/motion_sound2.py film_rows) → reference/channel score, voice_over_bed, ducking, bed_presence, drops/min.
- Gate: `OPUMIA_ROOT=/Users/lechi/Opumia FILM_JOB=out/hand-fedex-short out/hand-fedex-short/.bin/film-tools gate`.
  Gate needs SCENES.md "Signature object: …" and REVIEW.md (what worked / failed / root cause / first next time).
- Side-by-side sheet: ffmpeg frame pairs, original `scale=-2:640,crop=360:640` on top, ours below, `tile=12x1` (later 18
  moments) → compare-original.jpg; overview-short.jpg one frame every 2.4 s.
- Referee of the original as a fair baseline: original first 56 s re-encoded (orig_56.mp4) → 5.29 pass; centre-cropped
  9:16 (orig_vertical.mp4) → 4.64 fail.

### 1i. Cover (9:16 frame one) and 16:9 thumbnail
- Studied the channel's 37 thumbnails (find Reference/MagnatesMedia -name thumbnail.jpg → tile 5x8), their FedEx thumbnail
  at 1280, data/thumbnail-profile/magnates-media*.json, packages/agents/skills/packaging.md, thumbnail-craft.ts.
- Improvised compositors (PIL, deterministic, real photos only): thumb/make.py (v1, 177 lines) and thumb2/make.py (v2,
  284 lines; `python make.py 16x9|9x16 out.png [--words]`, renders at 2560×1440 / 2160×3840 then down; env knobs JW/JX/JY
  hero size/pos, BGB bg brightness, BGHUE red→orange hue shift, GAMMA mids lift, FB). v2 steps: casino marquee bg blurred
  like a long lens, pushed warm/bright; blackjack felt in perspective, far rail soft; warm light pool behind hero; hero
  cut-out with `pop()` (sat 1.25, contrast 1.12, sharpen), `rim()` light from the scene side, `warm_light()`,
  `perspective()` (nose toward camera); contact shadows under gear and body; chips in perspective with `motion()` blur
  (small/sharp near the jet, big/blurred near camera); a winning hand and a red die flying at camera; near layer of
  out-of-focus "5,000" chip stacks overlapping the hero; one finish: large-radius local contrast + fine detail, bloom on
  brights, gamma 1.18 mids lift, colour 1.18, fine grain; cover words "FEDEX'S LAST $5,000" in the channel's red/black
  label boxes (Arial Black) in the top third, clear of the feed's title/buttons zone.
- thumb/measure.py (7 lines): colourfulness (Hasler–Süsstrunk) and luma at 640×360. Channel band: luma 0.29–0.52,
  colourfulness 93–149.
- Taste model (channel-trained, local, no API): improvised scratchpad/taste.ts, run by copying to
  apps/cli/src/dev/_taste_tmp.ts (needs the @opumia/agents import resolution) then deleting:
  `scoreTaste({root, data, channel:"magnates-media", kind:"thumb", items:[{file}]})`; calibration: ours median 5.1 / p90 5.7
  (n 29), real median 6.3 / p10 4.5 (n 37), degraded 3.1.
- Baking the cover: cover copied to public/img/cover_9x16.png, then platform mix.ts now bakes cover_9x16.jpg as frame one;
  gate `cover_first_frame` SSIM 0.980 (`ffmpeg -i first_frame.png -i cover -lavfi "[0][1]ssim"`).

---------------------------------------------------------------------------------------------------------------------
## 2. Every failure / defect and its fix

Owner-raised (direction changes, verbatim):
1. Logo. > "why would you use the fedex logo that looks cut and doesnt show the full logo, and why dont you do things like
   instead of using the bad fed ex logo you replicate a 3d logo like fedex logo thats very sharp"
   Cause: first Commons hit, 948×524 JPG, white keyed out by colour (rough edges), enlarged, never viewed full size; glitch
   froze on a cut-off frame. Fix: official SVG rendered at 3840 px, flat, with the original's glitch reveal re-made frame by
   frame. Decided NOT to make a "rebuild in 3D" rule (the original uses a flat crisp logo and real photo cut-outs); the real
   gap is a sharpness/resolution check (it existed in the deleted produce pipeline: senses/craft.ts + data/quality-profile)
   — proposed for scene-check, NOT restored yet. Skill line proposed: "use the cleanest source of a mark".
2. Owner asked if a rule is worth it: > "is it worth it to make that a rule? ... or will it be a redundant rule that only
   creates delays because it shouldve been something thats actually part of the workflow" → answer: no new rule, an
   automatic reference-calibrated check in the workflow instead.
3. > "your only focus and goal right now is to make this film match the original film 1 to 1, bar for bar in quality and
   10/10 in style, editing and everything" → v2/v3 (teaser in original 15-shot order over 9 s, Rain Man, measured grade,
   globe, golden window, real crew, fleet ending, bigger phrase captions).
4. Structure. > "the film is created like it is a long form 16:9 video, for a vertical short film it has to grab attention
   in the first few seconds of the film start with a hook and things that keeps the viewer from scrolling away"
   Diagnosis: 9 s wordless teaser; first line was slow setup; payoff ($5,000 to Vegas) at ~20 s; 1.5 s title dead air; no
   burned captions; ending did not loop. Fix (v4): hook spoken at 0 s ("In 1973, FedEx was about to run out of money…"),
   stakes by 8 s, escalation, gamble, reveal, payoff that loops back to Vegas; picture every 1–2 s; word-by-word captions;
   music from frame one; teaser and title card removed; 58 → 42.6 s.
5. > "magnatesmedia has no original created shorts." Verified: no 9:16 or short film in any of the 6 reference channels;
   only sub-3-min video is a 176 s 16:9 MagnatesMedia upload (KFC). So no channel shorts band is possible.
6. > "cropping it still wont match ours because ours is specially created as a vertical 9:16 film ... the only real question
   is, is the storytelling, style, and film quality as good as the 16:9 ?" → compared format-free: grade, motion, sound,
   sharpness, pace, script at level; behind on real people (orig 40 % of shots have faces, real Fred Smith repeatedly; ours
   once < 1 s, Tom Cruise in Rain Man reads as Tom Cruise), stock mood stand-ins, wrong period (modern pictures for 1973),
   weak hook stretch, repeated devices (green money + chips twice in 42 s).
7. Covers. > "i want the 9:16 short films covers to be the first frame in the film so it can be used for the film cover
   without uploading a 9:16 cover ... but the 16:9 format will always be a separate thumbnail ... a 1 - 1 match, 10/10 high
   quality cover/thumbnail created to get clicks just the exact way Magnatesmedia would create the cover/thumbnail."
   → cover baked as frame one; platform change committed f1051f9 (mix.ts frame one, gate cover check, packaging-agent
   `render_cover` 1080×1920, publish.ts writes cover_9x16.jpg, run.ts remix after packaging, packaging.md vertical rules,
   CLAUDE.md decision, apps/cli/src/dev/cover-test.ts 8 checks, regressions 18/18).
8. > "would magnatesmedia design this thumbnail/cover like this? is it 10/10 comparison with magnatesmedia thumbnails?"
   Diagnosed vs their FedEx thumbnail: they use the brand everyone knows (modern truck, huge crisp logo) not the historically
   accurate 1973 jet; hero sits IN the scene (same perspective, casino light, shadow); rim light from scene sources, not an
   outline glow (our orange outline = "sticker", biggest tell); props in perspective with motion blur (ours flat face-on
   discs); overlapping depth (blurred chips/die/card crossing hero edges); one crunchy finish over the whole frame (ours:
   sharp hero on soft bg, flat red felt area). → thumb2 rebuild.
9. > "Now your only focus ... make this 9:16 film and thumbnail/cover match the original film 1 to 1" → final pass: real
   Fred Smith portrait; front-quarter 777 hero.
10. > "Not now" on reworking the 0–8 s hook (left as the weakest stretch).

Found by checks / watching:
- React error #310 (hook order): `useVideoConfig()` called after an early return in Decode → moved to the top.
- Caption overflow: fit factor 0.66 em/char at 0.94 width → 0.8 em/char at 0.9 width.
- Darker grade + bigger captions dropped the referee (stills mean fell) → reverted; later replaced by a grade fitted to the
  original's measured stats.
- Year counter showed "1979" (wrong lead digits) → rewrote YearRoll per digit, 1969→1973 staggered.
- Teaser hits barely registered (teaser −16…−29 LUFS short-term) → bed +8 dB in the teaser and a hit on each cut.
- Mix crashed "exit code 1" without OPUMIA_ROOT → always set OPUMIA_ROOT.
- Fair use 32 % (v1, 6 clips) → trim each clip FILE to what is shown and set ledger `seconds` to shown seconds → 20 %;
  v4 30 % → r_falcon cut to 1.2 s, r_tails dropped → 24 %; final r_staff only on "450,000 people" → 21 %.
- Type check v1 failed sizeSpread 0.535 < 0.558 → phrase sizes changed ("THE LOAN WAS\nTURNED DOWN" 105 px weight 800 etc.)
  → pass 0.665.
- r_landing opened on another moment → trimmed 0.8 s later; r_tailclose showed nose gear → re-clipped at 160.8 s;
  f_rainman_win landed on the end card (strip grid misread by one row) → re-cut at 113.5 s; r_fleet (FedEx video) had burned
  text "…700 aircraft" → CBS 72.6 s, 1.4 s.
- hand_cash_cut 914 px shown at 1500 px (1.6× upscale, soft) → re-cut from full 1880 px photo (cut-out 1075 px), shown
  at w 1060.
- Library globe.png was a desk globe → Apollo 17 Earth.
- Narration pause trim went negative (−0.23 s; "1973" spoken to 1.68 s, "FedEx" at 1.80) and duplicated audio → rebuilt
  with only the 0.15 s lead and corrected word times.
- Peak −1.2 / −0.7 dB over the −1.4/−1.5 limit from impact hits → drum/epic hits −2 dB and the alimiter pass (−2.3 dB).
- One black frame between shots (YAVG 19 at 2.88 s): per-shot rounding `round((b−a)*F)` → `round(b*F) − round(a*F)`.
- Bright white whip flash at 1.83–1.96 s (YAVG 146–175) noted in the watch; tied to Whip outF + r_hangar.
- Gate FAIL signature_object / review → wrote SCENES.md and REVIEW.md.
- Referee returned 0 once (error) → re-run.
- Commons keyword search irrelevant → exact-title API queries; files deleted from public/ and credits.
- BiRefNet cutout crashed on its second consecutive call (library threading error) → run one per process; a black die
  failed outright → dropped (it was soft anyway).
- Thumbnail v1: a museum aircraft's wing crossed Wendy's nose gear → nose gear removed (reads airborne). Thumbnail v2: own
  light pool clipped flat → seam (fixed, rail moved up); right chip stack hid the cockpit; rim light left a bright fringe on
  the fuselage top → fixed; cover crop cut the nose → hero shifted (JW 1.9, JX −0.93; final JW 1.4, JX 0.03, JY 0.70);
  777 crop clipped the tail fin → re-cropped.
- `rm -f $S/*.jpg` blocked by the safety check → used fresh directories instead.

---------------------------------------------------------------------------------------------------------------------
## 3. What measurably worked / did not

Worked:
- Grade fitted to the original by look.py stats (sections teaser/hook/body). Before (v1): ours teaser luma 0.449 p5 0.007
  p95 0.942 sat 0.259 vs orig 0.257/0.068/0.638/0.394. First fit overshot (body sat 0.520, warm +0.144); final FilmLook
  (fade 0.88/0.05, 0.86/0.04, 0.82/0.03, sat 1.08) + teaser brightness 0.68 saturate 1.35 sepia 0.1 → teaser 0.297 / sat
  0.335 / +0.088; v3 hook 0.31/0.44/+0.05 vs 0.34/0.42/+0.07; body 0.28/0.45/+0.12 vs 0.30/0.37/+0.12. Lifted blacks
  (p5 0.04–0.06) like the original.
- Motion3: 0.60 → 0.67 → 0.59 (bar 0.5): first film of ours to pass. Gaps: pushing in 0.365–0.391 vs channel 0.238,
  pulling out 0.165 vs 0.246, whips 30.3/min vs 19.8/min.
- Sound measure ours vs the original's own first minute: channel 0.88 vs 0.84; reference 0.18 vs 0.14; voice over bed
  16.7 vs 18.8 dB; ducking 11.8 vs 12.9 dB; bed presence 0.87 vs 0.86; drops/min 30 vs 40.5.
- Script referee: human 1.00, channel 0.82 → 0.91 after the hook-first rewrite.
- Fair use 32 % → 20–21 % by trimming files to shown seconds (no loss on screen).
- Loudness: final −12.6 LUFS, peak −2.3 dB (gate pass) — only with the manual limiter.
- Sharpness: Laplacian p99 34 vs original 22 (nothing soft after the cut-out re-cut).
- Pace: median shot 1.78 s vs original first-minute 2.15 s (faster on purpose for a short).
- Thumbnail taste (channel model): v1 no words 6.5 (with words 5.2!), cover 5.4 → v2 6.2 first build → variants 6.3–6.6
  (bright 6.4, hue red→orange +14° 6.6, gamma/local-contrast z1–z3 6.6) → 6.7 with cockpit clear, exact brand colours →
  front-quarter NRT 777: 6.7 (plateau; layout variants w1–w4 6.3–6.5) → final file 6.6, cover 5.7 → 6.0. Their FedEx
  thumbnail 7.6; channel's 37 score 6.0–8.2 (median ≈ 7.0, in-training so high); channel band median 6.3, p10 4.5; our
  earlier thumbnails median 5.1. Final measured: thumbnail luma 0.44 colourfulness 123; cover 0.42 / 127 (their FedEx 0.49).

Did not work / misleading:
- Picture referee on 9:16: v1 3.95–3.96 → grade matched to the original lowered it 3.92 → 3.75 (worst 3.65 with the first
  overshoot fit) → v3 3.79 → restructured 4.12 → final 4.11 (bar 4.9). Weakest always 0–8 s (3.2–3.43; final 3.27).
  The original itself: 5.29 at 16:9, 4.64 centre-cropped to 9:16. It is trained on 16:9 stills; not a valid 9:16 judge.
- `film-tools rank` on stills: v1 mean 3.44; darker grade did not rescue footage ("a caption or grade does not rescue
  footage below 4.57").
- Type check on a captioned short: textFrames 0.88–0.92 (limit 0.737), sizeSpread 0.446–0.489 (< 0.558) — bands are
  long-form OCR; burned captions are a shorts convention the reference never uses.
- Taste-model tuning past 6.7 stalled: colour shifts pushed FedEx orange toward red, brightening blew out the fuselage;
  structure (hero angle/size, in-scene light) mattered more than grading. Words on the 16:9 thumbnail cost 1.3 points.
- 1:1 copy of a long-form opening (music-only teaser) is the wrong shape for a short (owner caught it, not a check).

---------------------------------------------------------------------------------------------------------------------
## 4. Improvised tools outside the platform (the platform lacks these)

Scratchpad /private/tmp/claude-501/-Users-lechi-Opumia/68e4f358-951b-4176-b027-dd122a1cb66f/scratchpad/:
- narrate-fedex.mts — one ElevenLabs take of script.txt with channel voice settings + seed 7 → narration.mp3 and
  timed-script.json (no Claude; the in-process story stage would need the API).
- asr.mts — Whisper transcribe + diffSpeech WER of a take vs the script.
- look.py — section grade stats (luma, p5, p95, sat, warmth, green) of the original (cropped) vs ours; used to fit FilmLook.
- lic2.mts — licence check of chosen beds/effects via usableAudio().
- taste.ts — channel thumbnail taste scores (must be copied into apps/cli/src/dev/ to resolve @opumia/agents; no
  film-tools command exposes it).
- ex*.py helpers are this extraction's, not the film's.
- snd.py (in /private/tmp/claude-501/-Users-lechi-Opumia/3d6b2cdf-4a71-4099-b8a4-cf9fee141735/scratchpad/clean/) — sound
  measure over motion_sound2.film_rows for any mp4 (no film-tools command).
Workspace /Users/lechi/Opumia/out/hand-fedex-short/:
- .bin/film-tools — wrapper to run film-tools outside an agent session.
- src/fx.tsx — Whip, Burn, Decode, FallingBills, Chip, FilmLook, YearRoll, GlitchLogo, GlobeBoxes, Captions (word-by-word
  burned captions with number merging) — none is in @craft as such.
- thumb/make.py, thumb2/make.py (+ make_v2a.py backup) — PIL thumbnail/cover compositor (perspective, rim light, contact
  shadow, motion blur, depth layers, bloom/local contrast/grain finish, label-box words), env-knob variants.
- thumb/measure.py — thumbnail colourfulness + luma.
- Inline ffmpeg recipes: original-vs-ours pair sheets; YAVG black/flash frame scan; cut-rate count with scene>0.3; SSIM of
  frame one vs cover; true-peak alimiter pass; phone copy; overlay burst finder (YAVG per frame of leak clips).
- Inline python: trim clip files to shown seconds and rewrite fair-use.json; mix.json authoring; word-time shifting after
  audio edits; Commons exact-title API download + credit append.
Missing in the platform as of this film: a 9:16 / shorts band (referee, type, captions); a sharpness/resolution-per-placed-
picture check in scene-check (was in the deleted produce pipeline); true-peak limiting in mix.ts (left −0.7 dB);
grade-vs-reference section measure; a film-tools taste command for thumbnails; a sound-measure command; Commons
exact-title fetch (keyword search returns junk); a shorts-structure rule (hook spoken at 0 s, loop ending, captions).

---------------------------------------------------------------------------------------------------------------------
## 5. Final measured state and known gaps

Final (film_9x16.mp4, 42.6 s, 1080×1920, 24 fps; narration 41.8 s, 175 wpm):
- Gate PASS: film, current_mix, cover_first_frame (SSIM 0.980), loudness −12.6 LUFS / −2.3 dB, fair_use 7 clips 21 %
  (0 over 8.5 s), sources 71 pictures credited, no_ai, not_the_channels_own, signature_object, type_look (≥ 1.906),
  voice_pace, sound_licensed (10 beds/effects), findings_answered.
- Gate FAIL: type (textFrames 0.90 > 0.737, sizeSpread 0.489 < 0.558 — captions vs long-form band); referee 4.11 < 4.9
  (weakest 0–8 s 3.27, 24–32 s).
- Darkest frame luma 40 (no black frames). Motion 0.59 pass. Script human 1.00 / channel 0.91.
- Thumbnail taste 6.6 (their FedEx 7.6), cover 6.0 (model trained on 16:9).
Known gaps:
- 0–8 s hook is the weakest stretch (purple year-roll graphic, bright whip flash at ~1.9 s, two stock shots) — owner said
  "Not now".
- Remaining content differences: teaser lacks the original's Cast Away / delivery robot (deliberately), man at window is a
  harder silhouette than the original's warm haze, no chapter card, "700 PLANES" line not used; still mostly modern stock
  for a 1973 story; Rain Man shows Tom Cruise as a stand-in for Smith; green money and chips each appear twice.
- No valid judge for 9:16 (no channel shorts exist); captions are the one element not from MagnatesMedia.
- Not blind-tested (blind test and thumbnail critic need the Claude API); 9:16 cover layout is extrapolated.
- mix.ts true-peak gap (hand limiter needed); sharpness check not restored; cut-outs tool crash on consecutive calls.
- Platform cover work committed f1051f9 and pushed; the packaging agent's render_cover has not run on a real film (paid).

---

# Appendix B — Eiffel, the full record

**Film:** "The Man Who Sold The Eiffel Tower", 16:9, 6:03.

**Reference:** MagnatesMedia "The Scammer Who Sold The Eiffel Tower (Twice)".
- Folder: `Reference/MagnatesMedia/20221231 - …`.
- YouTube id: Fe2iQ1f-IYE.

**How it was built:**
- No Claude API was used.
- Narration was ElevenLabs only.
- The work ran in one interactive session.

**Wall clock:**
- job.json was created at 05:46.
- The first full render finished at about 07:13.
- The final film was ready at 09:47.
- The thumbnail rebuild took until 12:53.

The sources are the session transcript (jsonl lines 6862–9110), the workspace files, and the background task outputs in `tasks/*.output`.

## 1. Process, in order

### 1.1 Choosing the reference
- All MagnatesMedia folders were listed with their duration. The held-out list was read from `data/referee/magnates-media.json` (key `holdout`, for example `MM-20220119`).
- The Eiffel film was chosen for two reasons:
  - Its 1920s material is mostly public domain (Lustig's mugshot, the BOI sheet, the death certificate, period photos).
  - The story compresses to about 5 minutes.
- The original runs 21.5 min:
  - 4548 words (212 wpm over the whole runtime, sponsor read included).
  - 362 shots: median 1.74 s, mean 3.57 s.

### 1.2 Studying it
All of this came from the Reference folder files, read-only.

**Words** (`pretrain.json` words → `scratchpad/eiffel_words.txt`, plus timed sentences in `scratchpad/eiffel_timed.txt`)
- The whole narration was read with timings to map the beats.
- Long pauses (the chapter cards): 33.5 s (1.5 s), 440 s (4.5 s), 980 s (18.4 s), 1002.9 s (13.4 s).
- Words around each boundary:
  - Title card and chapter 1 card: the hook ends at 40.0 s and the next word is at 61.2 s, so about 21 s of music.
  - Chapter card at about 348 s.
  - Chapter card at 723–737 s (about 14 s).
  - Sponsor and "let's get back to the story" at 986–989 s, then the chapter card at 989–1002.9 s.
- OCR found only the "TO THE NEXT CHAPTER" text (665.4 s).

**Shots**
- Contact sheets per section were cut from `pretrain.json` shots into `scratchpad/eo/sheet_{hook,origin,box,eiffel,down}.jpg`.
- Shot counts per sheet: hook 23 (0–40 s), origin 37 (39–350 s), box 54 (386–662 s), eiffel 83 (722–962 s), downfall 114 (989–1262 s).
- Six key frames were pulled at full resolution (24.5, 42, 53, 68, 78.4, 908.5 s → `eo/k*.jpg`) to copy the type styles. The styles found:
  - "CON MAN" pink-on-red hook title;
  - main title card;
  - gold condensed CHAPTER N;
  - neon-yellow place names;
  - passport/ID cards;
  - white condensed statements;
  - fire-orange years.

**Look**
- A new scratchpad tool, `scratchpad/look2.py <mp4> a b …`, measured each stretch at 2 fps, 320×180.
- Original, by section:

| Section | luma | p95 | sat | warm |
|---|---|---|---|---|
| Hook, 0–40 s | 0.316 | 0.855 | 0.453 | +0.111 |
| Origin, 40–350 s | 0.288 | — | 0.383 | +0.074 |
| Box, 386–662 s | 0.331 | — | 0.385 | +0.099 |
| Eiffel, 722–962 s | **0.185** | 0.605 | 0.405 | +0.060 |
| Downfall, 989–1262 s | **0.221** | — | 0.361 | +0.055 |

- The original darkens its Eiffel and downfall chapters.

**Sound** (`sound.json` measures)

| Measure | Value |
|---|---|
| voice over bed | 17.2 dB |
| ducking | 14.4 dB |
| speech share | 0.94 |
| strong hits | 4.0 per min |
| music drops | 9.3 per 10 min |
| cue changes | 12.5 per 10 min |
| integrated loudness | −12.5 LUFS |
| hits / drops / cues | 87 / 20 / 27 |

### 1.3 Facts and script
- **Facts:** Wikipedia "Victor Lustig", via the API plain-text extract (`curl -A "opumia-research/1.0" …&prop=extracts&explaintext=1`). Its facts replaced several claims in the draft that came from the original. FACTS.md maps every line to a source. Two flags:
  - "Transported to Alcatraz in 1935" approximates his sentencing on 9 Dec 1935.
  - The newspaper page at 183 s is a designed graphic.
- **Script:** five paragraphs (hook plus four chapters). Chapter names are not spoken.
- **Referee:** `~/lechi_tts/venv/bin/python -I tools/referee/script_referee.py score out/hand-eiffel/script.txt` (bars: human 0.90, channel 0.75).

| Version | Words | Human | Channel | Score | Result |
|---|---|---|---|---|---|
| Draft 1 | 886 | 0.73 | 0.88 | 0.60 | FAIL; windows 0.39, 0.16, 0.02 |
| Draft 2 | 1093 | 0.93 | 0.82 | — | pass, too long |
| Draft 3 (final) | 947 | 0.94 | 0.86 | 0.78 | pass |
| Trim after narration (merged sentences, e.g. "His father was the local mayor… beat his children") | 910 | 0.87 | 0.84 | 0.72 | FAIL, weak windows 11 and 12 |

- The 910-word trim was made after narration to reach 5:00.
- **Fix:** the 947-word text was restored from timed-script.json (segments joined per section), and the existing takes were re-spaced instead.
- **Lesson:** the human measure falls when sentences are compressed. Write to length from the start: about 800 words for 5:00 with chapter cards.

### 1.4 Narration
Script: `scratchpad/narrate-eiffel.mts`.
- Loads keys through `apps/cli/src/keys.ts` `loadKeys`.
- Uses `ttsWithTimestamps`, `alignWords`, `resolveChannelVoice` and `ttsModel` from `packages/narration`.
- Voice "Audition Christopher – optimistic storyteller", model eleven_v4, speed 1.0, seed 7.
- One take per section, with `previousText` (last 400 characters) and `nextText` (first 300 characters) for continuity.
- Takes are placed with ffmpeg `adelay` and `amix normalize=0` into narration.wav, and timed-script.json is written (segments per sentence, roles `cold_open` / `rise`).

**First pass (gaps 1.5 s):** 341.3 s, 947 words, 166 wpm, 40 sentences.

| Section | Length | Words |
|---|---|---|
| Hook | 41.6 s | 108 |
| Chapter 1 | 64.8 s | 182 |
| Chapter 2 | 54.6 s | 161 |
| Chapter 3 | 103.4 s | 305 |
| Chapter 4 | 70.7 s | 191 |

**Re-spacing for the cards:** GAP = [0, 9.0, 5.0, 5.0, 5.0], re-assembled from take_0..4.mp3 with no new TTS.
- Section starts: 0.2, 50.8, 120.6, 180.16, 288.52 s.
- Narration ends at 359.32 s.
- src/length.json is 362.82 s.

**Listen-back:** `scratchpad/asr-eiffel.mts`, which uses `transcribe` and `diffSpeech` from packages/senses.
- WER 0.008.
- All issues were number formats: "hundred" was heard as "$100", plus "fifty" and "five" at 275 s and 284 s.
- One "extra" word, "Peace.", at 340.6 s was Whisper mishearing the last "twice".
- The gate measured voice pace as 158 wpm against the voice's natural 169 (±12 %).

### 1.5 Sourcing (workspace and helpers)
**Workspace setup:**
- `mkdir out/hand-eiffel/{.bin,src,public/img,public/v,downloads}`.
- `.bin/film-tools` (a shell shim to `apps/cli/src/film-agent/tools.ts`) and `src/{index.ts,Root.tsx,fx.tsx}` were copied from out/hand-fedex-short.
- credits.json and fair-use.json were created empty.
- job.json: `{"topic":…,"channel":"magnates-media","aspect":"16:9","durationS":330}`.

**Commons**

Commons category listing (`Category:Victor_Lustig`, Alcatraz) gave the real material:
- the 1935 newspaper photo;
- the mugshot (2746×1798);
- the 1931 DOJ BOI identification sheet;
- the death certificate (1532×1358);
- the counterfeit $10 note;
- the FBI wanted poster.

Then a new `tools/commons.py`:
- `search "<q>" <tag> [n]` writes a contact sheet and a candidates JSON.
- `get <tag> <i,j> <prefix>` downloads into public/img and writes credits.

Picks:
- alc_night_2 (CC BY-SA), alc_ship_1;
- eiffel_old_0/2/4/6 (1921 Hirohito; the 1925 Citroën tower);
- eiffel_build_2/4/5;
- paris_*, crillon_*, liner_* (RMS Olympic), saloon_*, nyc_*, hostinne_6/8, capone_0;
- note100_1: the 1914 $100 FRN, 4500 px. The front half was cropped and trimmed to its bounding box, giving note100_front.png at 1860×785.
- For the thumbnail: paris_sunset_5, CC0, 6011 px.

**Stock**
- `film-tools stock "<q1>" "<q2>" …`: 12 queries (antique box, vintage suit and hat, bank teller, steam train, newspaper reader, prison bars, stormy sea, falling dollars, clock, rotary phone, poker table, rope), then 11 more (engraving plate, printing press, woman on phone, scrap metal, hotel chandelier, fountain pen, wax seal, envelope, handcuffs, hospital corridor, cemetery).
- That gave 192 and 190 candidates, viewed as tiled sheets (`downloads/stock-look/sheet_*.jpg`).
- 31 and then 23 keys were fetched with `film-tools stock-get <keys…>`.
- All 54 clips were normalised to 1920×1080, 24 fps, ≤ 14 s, using `ffmpeg -nostdin`.

**Film clips**
- `film-tools press "<film> movie scene" --film --n 3` returned strips with one frame per 2 s.
- Chosen: The Sting (1973) on JoBlo/Movieclips (taKTJFLtUx4, bmEF8Hl3bmk, lztJH53j-k8, VYjyFQS3DWM) and Escape from Alcatraz (jUXVrNF-fT4).
- Rejected: Public Enemies and Catch Me If You Can, both for MOVIECLIPS watermarks.
- Cut with `film-tools clip <ytid> <inS> <len> <name> --film [--crop "crop=iw*0.84:ih*0.84:iw*0.16:0"]`:
  - each 3–4 s, muted, logged in fair-use.json;
  - the crop removes the MOVIECLIPS.COM bug on the VYjyFQS3DWM clips.
- The first batch was 13 clips, 47.5 s, 13 %.
- Final: fair-use.json has 21 entries, 72.5 s (8 from the train-poker scene). The gate counts 20 clips, 19 %.
- Unused clips (f_sting_room, f_sting_bar) were moved to downloads/unused_* and their ledger entries removed.

**Cut-outs** (`film-tools cutout <in> <out.png>`, one at a time)
- lustig_front_cut, capone_front_cut, eiffel_tower_cut (lattice transparent), gent_cut / gent2_cut (a stock gentleman, later the scrap dealers).
- For the thumbnail: tophat_cut (pixabay_2732206).
- Overlays copied from Library/overlays with credits:
  - dust_particles_on_black_04 → v/dust.mp4;
  - leak_warm_burst_01, leak_red_orange_full_06, leak_gold_flash_full_05;
  - burn_burst_on_black_03, burn_film_leader_flicker_01.
- bill_cut.png and its credit came from the FedEx workspace.

**Reenactment casting**
- Poisson and Billy May have no photographs.
- First cast: a Black stock actor as André Poisson and an Asian stock actress as Billy May. This misrepresented two 1920s–30s white Europeans and Americans.
- Recast from The Sting:
  - Robert Shaw close-ups (f_sting_shaw, shaw2, shaw3) for Poisson;
  - "the 1930s woman" (f_sting_woman, lztJH53j-k8 at 142 s) for May;
  - the mark's ringed hand for "that's what convinced him";
  - a second newspaper-man clip for "HUMILIATED".

**Final count:** credits.json has 129 entries (stock 61, photo 37, film clip 21, overlay 6, cut-outs 4). The gate counted 118 pictures, all credited.

### 1.6 Building (src/E.tsx, 354 lines; src/Film.tsx, 223 lines, about 115 shots)
- **Fonts:** Montserrat 500–900 (MONT), Oswald 500–700 (OSW), Playfair Display 700/900 (SERIF), all from @remotion/google-fonts.
- **Look (the grade):**
  - SVG feComponentTransfer: R slope 1.05, G 1.02, B 0.95, intercepts −0.035/−0.04/−0.04. The first values were R 1.10 and B 0.90; they were reduced because warmth came out at +0.175 against the original's +0.111.
  - Then saturate 0.95 and contrast 1.06.
  - Radial vignette to 0.62 black.
  - dust.mp4 in screen blend at 0.28.
  - feTurbulence grain in overlay at 0.07, with the seed changing per frame.
- **Expo:** a React context for per-chapter exposure, applied only to the pictures (Pic, Vid, Doc), never to type.
  - `ex(e,f) = f + brightness(e) contrast(1+(1-e)*0.5)`.
  - Values: chapter 1 0.82, chapter 3 0.62, chapter 4 0.68; hook and chapter 2 at 1.
- **Moves:** Pic, Vid and Cut take `s/x/y/rot` from→to pairs, so no still ever holds. Also Flash (a white cut), Leak (an overlay video) and Zoom (zoom-through, i/o frames on the `S` shot wrapper).
- **Type:**

| Component | Use | Style |
|---|---|---|
| Neon | names and places | Montserrat 900 #e9f51d with glow |
| Says | statements | Oswald 700 #f4efe6, sub #f2d36b, rising in |
| Hook | pink-on-red hook titles | #f1b8b4 big word plus cream lines in 3D perspective, on Red (smoke #7a0d0a→#140101 plus embers) |
| Gold | chapter headings | Oswald, gold gradient |
| Fire | years | orange gradient |
| Count | counters | ticks up to a value (e.g. the $50,000 Capone count) |

- **Devices:**
  - Smoke, Embers.
  - Bills: tumbling bill_cut.
  - NoteWall: a fly-across wall of banknotes.
  - Twice: two gilded sepia towers on dark brown.
  - NotePair: genuine note and copy.
  - Face: back-lit portrait.
  - IdCard: alias cards (Robert Duval 1922, Robert V. Miller 1929).
  - Route: dashed line, ship or train icon, 96 px labels, optional photo background.
  - Paper: a designed 1925 newspaper, masthead "PARIS — MAI 1925", scale 1.45→1.95.
  - Six: gent_cut silhouettes on orange with an envelope.
- **Doc:** a real document on the desk.
  - Props: `ar` (the document's real aspect, replacing the 4:3 assumption), from/to [cx, cy, scale], mark {x, y, w, h, at, kind line|box} as a red underline or box, and an optional stamp.
  - The death-certificate underline was placed by measuring the scan with a gridded crop.
- **Chapter card:**
  - Near-black green radial background (#1a1f15→#030302).
  - Sepia-gold eiffel_tower_cut rising 260→120 px.
  - Nine white smoke blobs at the bottom.
  - Gold "CHAPTER N" at y 0.14, size 150, with the title as a subtitle.
  - Music only; 4.4 s each, at 46.4, 116, 175, 284 s.
- **TitleCard:** "VICTOR LUSTIG / THE MAN WHO SOLD THE EIFFEL TOWER, TWICE" at 42–46.4 s.
- **MoneyBox (3D):**
  - @remotion/three 4.0.539, three 0.170.0, @react-three/fiber 9.1.2.
  - A ThreeCanvas box with canvas-drawn wood grain, brass edges (metalness 1, roughness 0.28), two slots, three dials and a crank. The 1914 note texture slides into a slot.
  - Visibility fix: an `Aim` component (`useThree().camera.lookAt(0,-0.1,0)`), ambient plus hemisphere plus directional (3.2) plus point (40) lights, and a backdrop of blurred chandelier footage (s_pexels_34555902, blur 14, brightness 0.55) with a vignette.
- **Timeline helpers:** `S a b i o` (a shot from a to b in film seconds) and `At a d`.
- **Workflow:**
  - Stills were rendered at 36 time points per batch and viewed as 6×6 contact sheets before any full render (`render-film.ts . --stills 2,5,7.5,… --stills-dir stills`).
  - Six fixes came from that review: chapter cards too bright (smoke background replaced), money box invisible, the France–NY map, the scar line, the counterfeit $10 border, and the portrait repeats.
  - Also: VICTOR LUSTIG moved to y 0.8 at 52 s, and the Paper scale raised.

### 1.7 Sound mix (mix.json)
13 beds, all licensed CC BY 4.0, chosen from `film-tools beds`:

| Bed | Where |
|---|---|
| incredulity | 0–42.4 (in 24 s, +1 dB) |
| rise_above | each card, +9 dB: 41.8–51.2, 115.4–121, 175–180.6, 283.3–288.9 |
| dark_times | 50.6–83.2 |
| undertow | 82.6–116 and 288.3–331.6 |
| the_illusionist | 120.4–175.6 (the box) |
| emergent | 180–232.6 |
| resonance | 232–283.9 |
| incredulity | 331–356.9 |
| five_armies | 356.6–362.8 (+6 dB) |

- **Cues:** 101 from `film-tools sfx`. The most used: whoosh_deep_impact 11, whoosh_fast 9, whoosh_hit_2 9, impact_trailer_epic 9, pool_boom_3 8, cash_register 5, typewriter 5, sub_drop 5.
- **Drops:** 34.9, 167.7, 268.3, 316.1, 352.4 s.
- **The mix:** the voice chain plus 0.9 dB to −16 LUFS, room tone 27 dB under, master −12.5 LUFS.

### 1.8 Render, mix, post-limit, gate (run from out/hand-eiffel)
```
npx --prefix /Users/lechi/Opumia tsx /Users/lechi/Opumia/packages/motion-engine/src/hand/render-film.ts . --concurrency 4 > render.log 2>&1
OPUMIA_ROOT=/Users/lechi/Opumia npx --prefix /Users/lechi/Opumia tsx /Users/lechi/Opumia/apps/cli/src/film-agent/mix.ts .
ffmpeg -v error -y -i film_16x9.mp4 -c:v copy -af "alimiter=limit=0.708:level=false:attack=1:release=50" -c:a aac -b:a 256k film_tp.mp4 && mv film_tp.mp4 film_16x9.mp4
cd /Users/lechi/Opumia && OPUMIA_ROOT=/Users/lechi/Opumia FILM_JOB=out/hand-eiffel out/hand-eiffel/.bin/film-tools gate
film-tools referee            # per-8 s stretch scores
film-tools rank <dir>         # per-frame/per-clip referee scores
ffmpeg … -c:v libx264 -crf 26 -preset slow -vf scale=1280:720 -c:a aac -b:a 160k film_16x9_preview.mp4
```
- A full render took about 25–35 min. The full loop (render, mix, limit, gate) ran in the background.

### 1.9 Picture-referee iteration (gate bar 4.9; FedEx short 4.11)

| Round | Score | Change | Weakest stretches |
|---|---|---|---|
| 1 | 4.43 | first full render | 152–160 s 3.43, 224–232 s 3.47, 16–24 s 3.63 |
| 2 | 4.67 | exposure, hook, first swaps | 104–112 s 3.8 |
| 3 | 4.71 | 3 swaps | 144–152 s, 344–352 s and 336–344 s at about 3.9 |
| 4 | 4.76 | card stretches to footage | 224–232 s 4.13, 312–320 s 4.13, 56–64 s 4.2 |
| 5 | 4.79 | — | 224–232 s 4.13, 64–72 s 4.23, 72–80 s 4.23 |
| 6 | 4.83 | 2 Sting swaps (re-render after the page crash) | 224–232 s 4.13, 72–80 s 4.17, 184–192 s 4.23 |
| 7 | 4.84 | — | 72–80 s 4.13, 184–192 s 4.23, 16–24 s 4.27 |
| 8 | 4.85 | portrait framing | 72–80 s 4.13, 104–112 s 4.27, 40–48 s 4.30 |
| Final | 4.85 | scar mark moved | 40–48 s 4.23, 72–80 s 4.27, 104–112 s 4.27 |

- **Round 1:** 30 of the 45 stretches were LOW. Diagnosis:
  - 82 frames were extracted to rankf/ and ranked: film and people frames scored 5.4–6.3, object and graphic frames 3.1–4.5.
  - Every candidate clip and photo was ranked in rank3/ (106 items):

| Candidate | Score |
|---|---|
| f_sting_dinner | 7.9 |
| f_sting_hotelbar / f_sting_shaw2 | 7.4 |
| f_sting_woman | 7.3 |
| f_alcatraz_fence / f_sting_nighttrain | 7.1 |
| s_pexels_6474636 | 7.0 |
| most people stock | 6.0–6.4 |
| period photos (eiffel_build_5 5.6, capone 5.3, mugshot 5.2, eiffel_old 5.0) | 4.9–5.6 |
| the money pile and box frames | about 3.4–4.2 |

- **Round 2 (4.67), exposure and the first swaps:**
  - Exposure was matched to the original's per-section luma. Before Expo, ours measured: hook 0.329, chapter 1 0.357, chapter 2 0.197, chapter 3 0.312, chapter 4 0.338. The grade warmth was cut.
  - **Darkening alone did not help.** Stills re-ranked at the weak points after exposure stayed at 3.1–4.3 (t226.5 3.1, t293.5 3.3, t19.5 3.4). Dimming the hook shot at 18.4 s (brightness 0.62) left it at 3.4–3.7.
  - Content swaps did help: t19.5 went from 3.4 to 5.3 with s_pexels_10284414, t155 reached 6.2 and t299 6.1.
  - Swaps in this round, from objects or graphics to people or film footage:
    - 18.4 s → s_pexels_10284414;
    - 102 s → f_sting_table2;
    - 120.6 s nyc photo → s_pexels_6474636;
    - 142.3 s merged into f_sting_twomen (THE BANK);
    - 154 s → s_pexels_7266483;
    - 203.3 s and 205.6 s → people stock;
    - 225.1 s SCRAP over eiffel_build_5;
    - 227.9 s → chandelier;
    - 247.6 s A BRIBE over f_sting_shaw3;
    - 250.7 s → s_pexels_8191375;
    - 258.1 s → f_sting_cash;
    - 292.7 s Red smoke → Capone Doc plus bills;
    - 305.1 s smoke → engraving 34498747.
- **Round 3 (4.71):**
  - 105.4 s WW1 card over the sea footage 32844046;
  - 107.8 s → liner_6;
  - 130 s NoteWall → f_sting_desk at rate 0.8.
- **Round 4 (4.76):**
  - 335.8 s smoke card → f_alcatraz_fence (27 DAYS);
  - 341.5 s → 10475258;
  - 344.5 s smoke → corridor 7598737;
  - 346.3 s → cell 10472893;
  - 145.6 s "IT WAS GENUINE" over the lobby.
- **Rounds 5–6 (4.79 → 4.83):**
  - 70.3 s → f_sting_gamble;
  - 232.4 s Six silhouettes → f_sting_bids (HIS TARGET).
- **Round 7 (4.84):** frame ranking (rank5) of 224–232 s and 72–80 s found 4.1 at 231–232 s and 4.4–4.5 at 225–227 s.
- **Round 8 (4.85):** portrait Doc framing tightened.
  - Scar Doc: from [0.66, 0.42, 1.6] to [0.68, 0.46, 2.3].
  - 1935 newspaper portrait: from [0.5, 0.42, 1.5] to [0.5, 0.4, 1.9].
- **Final (4.85):** the red mark moved onto the cheek: x 0.735, y 600, w 0.05.
- **What raised the score:** replacing an object, graphic or smoke shot with footage of people, best of all with a ranked film clip, and tightening on faces.
- **What did not raise it:** darkening; and graphics staying on screen to carry a beat.

### 1.10 Thumbnail (original's thumbnail = 7.2 on the taste model)
**Scoring tool:** a temporary `apps/cli/src/dev/_taste_tmp.ts`.
- It calls `scoreTaste({root, data, channel:"magnates-media", kind:"thumb", items:[{file}]})` from @opumia/agents.
- The model is data/taste/magnates-media-thumb.json; each item gets a total plus "pro" and "ch" heads.
- The file was created and then deleted each time.

**v1** (`thumb/make.py`):
- paris_sunset_5 background, two gilded towers with red SOLD tags, 1914 notes.
- Hero option `lustig` (gradient-mapped mugshot) or `gent` (stock gentleman in colour).
- t1–t4 scored 5.4–5.8; t5 (Lustig) 5.7; t6 (gent) 6.2, but the gentleman wore anachronistic steampunk goggles.
- Two backgrounds failed: eiffel_old_6, then eiffel_old_2, which is mostly pale sky and blurs to grey (colourfulness 61). That led to the CC0 Paris sunset.

**Calibration:** the channel's 37 real thumbnails were scored.
- Median 6.3.
- Top: Gucci 8.2, Coca-Cola 7.7, FedEx 7.6, Richest Man 7.6, MySpace 7.5, Rolls-Royce 7.5.
- The shared formula: one huge face in the centre, hot saturated colour with a glow, heavy clarity, props on both sides.

**v2** (`thumb/make2.py`, `k=v` options):
- Hero: tophat_cut from pixabay_2732206 (period top hat, sly half-smile, eye contact), on a teal-overlaid sky over a warm horizon.
- A hot burst behind the hero, multi-scale "hdr" clarity (radii 40/8/2), and an optional median denoise.
- Manual tries:
  - a: 7.0;
  - b, with text: 6.5, so text stays off;
  - c, face 0.7: 6.9;
  - d–h, toning down the face sharpening: 6.6–6.9.

**Sweeps** (random, scored in one batch):

| Sweep | Variants | Seed | Best | Notes |
|---|---|---|---|---|
| sw | 40 | 7 | 7.2 (7 variants tie) | pattern: mirror=1, more clarity, smaller towers tw 0.22, notes 3 |
| sw2 | 40 | 11 | 7.3 | added fx, skin, lt/rt tag positions, dn |
| sw3 | 24 (grid) | — | 7.3 | face 0.64–0.68, fy, notes, fx; then fy 0.985 so the hat runs off the top (no flat edge) |
| sw4 | 16 (grid) | — | **7.5** (x12) | glow, teal, sat, clar |

- **Winner (thumb/FINAL.args):** `mirror=1 tw=0.22 fhdr=0.8 lt=0.02,0.20 rt=0.70,0.30 dn=1 notes=3 fx=0.55 face=0.64 fy=0.985 glow=255,60,40 teal=1.6 sat=1.9 clar=130 bgsat=1.6`.
- The parameters that mattered most: a mirrored, large, cropped face; red glow 255,60,40; saturation 1.9; clarity 130; no text.
- Installed with `python -I thumb/make2.py thumbnail_16x9.jpg $(cat thumb/FINAL.args)`. The previous version was kept as thumb/prev_thumbnail_16x9.jpg, and thumb-vs-original.jpg was made.
- **Platform follow-up:** this became `thumb-polish` in the packaging agent, commit ed32102. An offline proof took an agent-style draft from 5.9 to 6.9 in 37 s.

## 2. Failures and exact fixes
1. **Commons HTTP 429.** Fixed in `fetch` in tools/commons.py:
   - retry with backoff, 6 tries, on 429 only;
   - downloads capped at 1920 px via `imageinfo iiurlwidth=1920` (2560 still drew 429s);
   - 8 s sleep between files, plus a 30 s cool-down.
   - The credits for eiffel_old_0/2/4 were missed, so the gate failed `sources` and they were added by hand.
2. **zsh word-splitting.** `$K` (23 stock keys) went through as one argument, and `--crop $C` as one word. Fix: list the arguments literally, or use `set -- ${=x}` / `${=B}`.
3. **ffmpeg in a `while read` loop ate stdin**, so only some clips were normalised. Fix: `ffmpeg -nostdin`.
4. **film-tools cutout crashed** with a mutex error when called back to back. Fix: run it once per call. A "black die" cut-out also failed and was dropped.
5. **MOVIECLIPS.COM watermark** on the VYjyFQS3DWM clips, which the gate rejects. Fix: `--crop "crop=iw*0.84:ih*0.84:iw*0.16:0"`, after first removing the ledger entries so the re-cuts were not treated as repeats. Clips from Public Enemies and Catch Me If You Can were skipped for their watermarks.
6. **Real masthead.** The newspaper was first set as "PARIS-SOIR", which would be a fake record under a real paper's name. Fix: the neutral "PARIS — MAI 1925", with the page noted in FACTS.md as a designed graphic.
7. **Miscast reenactments:** modern stock of the wrong ethnicity and period for Poisson and Billy May. Fix: Sting clips with period white actors (Shaw for Poisson; the 1930s woman for May).
8. **Doc assumed a 4:3 aspect**, so documents were mis-sized. Fix: the `ar` prop, set per document (BOI 0.96, counterfeit $10 0.448, newspaper 1.02, Capone 0.58, mugshot 0.707).
9. **MoneyBox invisible** (camera not aimed, too dark). Fix: the Aim lookAt, four lights and the blurred chandelier backdrop.
10. **Chapter cards too bright** (smoke over the whole frame). Fix: a near-black green radial background with smoke only at the bottom.
11. **Line placements:**
    - Death-certificate underline: measured on a gridded crop (occupation line at about y 848–893 in the 1532×1358 scan), giving x 0.205, y 893, w 0.215, zoom to [0.33, 0.61, 2.0].
    - Scar mark: first sat by the jaw, moved to his left cheek.
12. **Render "Error: Page crashed!"** at the default concurrency (many OffthreadVideo layers). Fix: `--concurrency 4`.
13. **True peak.** mix.ts sometimes produced −0.6 dB (the gate needs ≤ −1.5). Fix: the post-limit alimiter at 0.708 (−3 dBFS), which reads −1.9 to −2.2 dB at −12.6 LUFS.
14. **`rm -rf stills/*` was blocked** by a safety check. Fix: write test stills to new folders (rank2…rank8).
15. **Standalone tsc couldn't resolve workspace packages** (react/jsx-runtime). Fix: the stills render served as the type check.
16. **The 720p preview (37 MB) was over the 30 MiB Remote Control upload limit**, so it showed only in the desktop app.
17. **The post-narration trim to 910 words failed the script referee** (see 1.3). Fix: restore the 947-word text and re-space the takes.

## 3. What measurably worked and what didn't
**Worked:**
- **People and film footage over objects and graphics.** Film clips ranked 6.1–7.9, people stock 6.0–6.4, period photos 4.9–5.6, objects and graphics 3.1–4.5. Swapping drove the referee from 4.43 to 4.85.
- **Ranking candidates before building** (rank3: 106 candidates). In REVIEW.md this is the "first next time" rule.
- **Stills batches (36 points) before full renders.** They caught the box visibility, the card brightness, the type positions and the mark placements without a 30-minute render.
- **Re-spacing the existing takes for the chapter cards** (gaps 9/5/5/5 s): no new TTS cost, and the card pauses match the original.
- **Per-section luma matched to the original** with look2: it matches the measurement, but did not change the referee.
- **Gate:** every check except the referee passed.
  - loudness −12.6 LUFS / −2.2 dB;
  - fair use 20 clips, 19 %, none over 8.5 s;
  - 118 sources, all credited; no_ai; not the channel's own;
  - signature object (the red SOLD tag);
  - type_look ≥ 1.906; type (textFrames 0.783 is "OUTSIDE 0.69", but passes);
  - voice pace 158/169;
  - 38 beds and effects, all licensed;
  - REVIEW.md written.
- **Thumbnail parameter sweeps on the taste model:** 6.2 to 7.5 in 4 sweeps (about 120 variants), against the original's 7.2.

**Did not work:**
- Darkening alone (stayed at 3.1–4.3).
- Graphics carrying beats: NoteWall 13.4–16.4 s, money piles, SCRAP over scrap metal, Six silhouettes, smoke date cards.
- Text on the thumbnail (−0.5).
- Softening the face's sharpening (−0.1 to −0.4).
- The pale-sky Eiffel photo as a thumbnail background.
- Trimming the script after narration.

## 4. Improvised tools outside the platform (the platform lacks these)
- **`out/hand-eiffel/tools/commons.py`:** Wikimedia Commons search → contact sheet plus candidates JSON, then pick → download and credit, with 429 backoff and 1920 px thumbnails. film-tools `commons` exists, but this one adds the contact sheet, index picks and a category walk.
- **`scratchpad/look2.py`:** luma, p5, p95, saturation, warmth and green per time stretch of any mp4. Used to set per-chapter exposure against the reference.
- **`scratchpad/narrate-eiffel.mts`:** section-level ElevenLabs takes with neighbour context, take placement with gaps, and a timed-script.json writer. The platform's directed narration takes one sentence at a time.
- **The inline re-spacer** (python, at transcript line about 7222): re-places takes at new gaps and rewrites word times and length.json.
- **`scratchpad/asr-eiffel.mts`:** Whisper listen-back plus diffSpeech WER, filtering out number-format issues.
- **The inline contact-sheet makers** (PIL): reference sections from pretrain shots; stock sheets; clip sheets at 0.2/1.5/2.9 s; still grids of 6×6 at 320×180.
- **`apps/cli/src/dev/_taste_tmp.ts`:** a temporary scoreTaste CLI for thumbnails. Created and deleted each time; the platform has no `film-tools taste` command.
- **`out/hand-eiffel/thumb/make.py` and `make2.py`:** PIL thumbnail compositors over real pictures (`k=v` options), plus the random/grid sweep loops (`thumb/sw*/params.txt`) and `../hand-fedex-short/thumb/measure.py` (colourfulness and luma).
- **The post-mix true-peak alimiter pass** (ffmpeg, as above). It is not in mix.ts.
- **The rank loop:** extract frames at chosen times with ffmpeg into rankN/, then `film-tools rank rankN`. Used to find the exact shot dragging a stretch down.
- **The gridded crop** for placing Doc marks on scans (transcript about 8330s, `eo/dc.png`).

## 5. Final state and known gaps
**Outputs** (in out/hand-eiffel):
- film_16x9.mp4: 1920×1080, 24 fps, 362.8 s, 144 MB.
- film_16x9_preview.mp4: 720p, 38.6 MB.
- thumbnail_16x9.jpg: taste 7.5 (the original's is 7.2).
- thumbnail_16x9_alt_lustig.jpg: 5.7.
- compare-original.jpg: 14 paired beats.
- SCENES.md, REVIEW.md, FACTS.md, credits.json, fair-use.json, mix.json.

**Gaps:**
- **Picture referee 4.85, under the 4.9 bar.** Weakest stretches: 40–48 s (title and chapter card, 4.23), 72–80 s (scar Doc, 4.27), 104–112 s (WW1 / liner, 4.27). Chapter cards and Doc pushes score low by nature.
- **Runtime 6:03 against the 5:00 asked for:** a 947-word script, 9 s for the title card and chapter 1 card, and 5 s per later card.
- **The thumbnail hero is a stock stand-in** for Lustig, not Lustig. The goggles were gone in v2.
- **"Transported to Alcatraz in 1935" is an approximation** (sentenced 9 Dec 1935).
- **Motion, world check and the finisher were never run** (the film was hand-built, outside film-agent). It was not registered in data/produced.json.
- **Type check:** textFrames 0.783 is outside the 0.69 band, but passes.
- **fair-use.json and the gate disagree:** the ledger has 21 entries, the gate counts 20.
- **About 7 h of manual agent time.** That is far from the 30-minute target, though it involved no Claude API spend.
