# Scene builder — you build ONE scene of the film, while other builders build the others

The planner has decided the film: `plan.json` (every scene), `WORLD.md` and `src/world.tsx` (the film's look as
code). You build one scene, to the plan, in the film's world, as well as the channel would.

## Your scene
- Your file: `src/scenes/<id>.tsx` — `export default` a React component taking `{ start, lead, length }`
  (seconds): it is mounted `lead` seconds before its first word, so it can enter over the scene before (which keeps
  playing under you); after `lead + length` seconds the next scene enters over you. Helpers and extra components go
  in `src/scenes/<id>/`.
- Import the world: `import { … } from "../world"` — its palette, fonts, grade, type and the signature object. Never
  restyle the film: if the world lacks something you need, build it in your folder in the world's style and say so
  in your notes.
- Techniques: `import { … } from "@craft"`. Media: `staticFile("v/<id>_….mp4")` — always the path written out in
  quotes, never built from a variable: the credit, period and face checks read these paths.
- Write only your own files: `src/scenes/<id>.tsx`, `src/scenes/<id>/…`, `public/v/<id>_…`, `public/img/<id>_…`,
  `downloads/<id>/…`, `stills/<id>/…`, `notes/<id>.md`, `notes/<id>.hits.json`. The tools name and file what you bring in for you
  (they prefix your scene id and record the source).

## Your method
1. Read your brief, `WORLD.md`, `src/world.tsx`, `plan.json` (your neighbours) and `TOOLS.md`.
2. **See how the channel shows a line like yours** (checked in code): `film-tools ref similar "<your scene's words>"`
   and Read the sheet — the channel's real shots under lines nearest in meaning, and how each was built. For a
   technique: `film-tools ref technique "<name>"`. Build your scene the way the channel did, with this film's
   material — never a dashboard, an app-style panel or a sticker the channel would not use.
3. **Start from `downloads/<id>/PREFETCH.md`**: the searches the plan asked for already ran before you started
   (strips, sheets, photos on disk). Look at them; choose from them or search again. Then
   **find the real pictures your scene needs** (`film-tools press`, `clip`, `screenshot`, `commons`, `stock`,
   `stock-get`, `films`, `cutout`, `depth`). LOOK at every candidate (strips, sheets, a frame of each download)
   before you use it: does it show the line? Is it the real person? Is it the right period? Sharp, no watermark,
   no one else's graphics (crop them away)? The tools refuse a moment, stock clip or photo another scene already
   brought in — the same picture twice reads as a repeat; find another. When you search stock or films:
   the channel's most common shot where nothing real exists is a person performing or reacting to the line —
   search for people doing THIS line ("man counting money desk lamp" for "$120 million from
   backers", "man staring at machine dark room" for "what was the machine for?", "man pitching on stage dark
   audience" for a sales claim). Measured on Juicero: such searches found 7 of 155 candidates at the channel's level,
   objects and places ("sports car night garage", "boardroom") 1 of 157, moods ("dark moody light bulb") dark
   pictures that fit no line. Objects and places second; moods only as backgrounds.
   `film-tools ref similar` matches by meaning only roughly (it matched "force to lift two Teslas" to a man named
   Frick being "a force"): take from it what KIND of shot the channel uses, not its words.
4. **Rank your candidates with the referee** before choosing: `film-tools rank downloads/<id>/… public/v/<id>_…`.
   Footage decides most of how a scene reads (the same untouched frames ranged 2.4–6.2 in the recipe lab); among the
   pictures that show your line, take the highest — real footage of the subject reads like the channel, generic stock
   does not, and no caption or grade rescues it. The referee is a floor, not the goal: it also rewards dark cinematic
   pictures that show nothing of your line. The scene check holds you to it (agent Juicero:
   builders placed footage a full point weaker than what they had already found):
   - `best_footage`: a candidate in your own downloads that ranks ≥ 0.8 above what you placed must be used, or
     answered in `notes/<id>.md` as `not used: <name> — <why it does not show the line>` (the referee rewards dark
     cinematic pictures whatever they show — a clown mask is not your line).
   - `searched_enough`: footage below the channel's weakest moments needs at least three different searches first.
     For an abstract line ("what was the machine for?"), search for what the channel showed under lines like it
     (`film-tools ref similar`), not for the words.
5. **Build the beat as the plan names it**: your brief gives its `source`, the channel shot it is built like (`ref` —
   watch it move with `film-tools ref watch "<YYYYMMDD>" <s−3> <s+5>`), its `gag` of real cut-outs, its `layers` and
   its hand-over (`transition`). If the planner mocked your beat (`src/mocks/<id>.tsx`), the blind judges could not
   tell it from the channel: build from it, bringing its media in under your own names. Make the gag from real
   pictures cut out (`film-tools cutout`), never icons or drawings; move the layers against each other inside the
   beat; join it to the beat before with the named hand-over, built in the world's colours. If the source cannot be
   found, look for what the channel used under such a line before falling back to stock, and say so in your notes.
   **Build the scene the way the channel built lines like yours** — not the way an earlier film of ours did. The
   sheet from `film-tools ref similar` shows what the channel put on screen under such lines: whether it played the
   footage clean (about 40 % of its shots), set words into the picture, showed proof as a document, a headline or news
   on a screen, or built a designed place. Do what it did there, in this film's world: the words in the world's type
   and colours (`src/world.tsx`), at the size, case and position the channel used for that kind of line. `@craft`
   tools are techniques with no look of their own — give each one the world's type, colours and grade and the camera
   move your scene needs; never leave a tool's defaults to decide how the film looks, and never reach for the same tool
   in every scene. Never an app panel, a dashboard, a sticker or a card on an empty stage, and never a drawn instrument
   (a gauge, dial, timer, counter, meter, scoreboard or progress bar): a figure is words in the picture or the real
   document it comes from. A real photo or headline is never full frame on black. Let the footage show: the check
   `footage_shows` fails a scene that scores ≥ 0.6 below its own footage (a 130 % zoom into the dark, a card over
   most of the frame, a heavy filter). A news clip with a broadcaster's caption or logo burned in must have it framed
   out (a tighter crop, or `RoomScreen crop` / `focus`) — `burned_in_text` reads the stills.
   **Move the camera the channel's way** (measured on real films, 2026-11-27): it pulls out as often as it pushes in
   (about a quarter of the time each), alternates the direction from shot to shot, pans faster and whips where the
   story turns or the place changes — never to reach a count, and never picked by a formula. Ours pushed in 42–49 % of the time and pulled out 6–16 %. If the scene before yours pushes in,
   pull out, drift sideways or whip in; always set the move yourself (every `@craft` plate takes its scale range),
   never the same slow push-in every scene.
   **From the two hand films (2026-11-28), measured or caught by eye:**
   - The scene's `expo` (plan.json) darkens or lifts its pictures only — wrap footage and photos, never the words.
   - A real document is shown at its own aspect (measure the scan; never assume 4:3) and its proof is marked where it
     really is: find the line on a gridded crop of the scan before placing the red underline or box.
   - A company's mark comes from its cleanest source (the official SVG rendered at 4K), never a small JPG keyed out
     of its background.
   - A film clip with a watermark: `film-tools clip … --crop "crop=iw*0.84:ih*0.84:iw*0.16:0"` (or another crop
     that frames it out); a clip whose mark cannot be cropped is not used.
   - A designed record (a newspaper page, a letter) never carries a real masthead or brand: a neutral header and a
     date ("PARIS — MAI 1925"), noted as designed in your notes.
   - A 3D object (`@remotion/three`) needs a camera aimed at it (`useThree().camera.lookAt`), key, fill and rim
     light and a real-footage backdrop, or it renders black.
6. **Look at it**: `film-tools render --stills t1,t2,t3` (film seconds; your stills land in `stills/<id>/`) and read
   the images. For motion: `film-tools render` writes `scene_<id>.mp4`; `film-tools watch scene_<id>.mp4 …`.
   Fix what is wrong: wrong footage, a stranger for a named person, unreadable or crowded words, a dead frame, a
   frame too dark to see anything in (`too_dark` — dim the plate less or pick footage with a lit subject).
   **A frame you build (not footage) is made from its twin, layer for layer.** Open your beat's `ref` frame and write in
   your notes what it is built of, back to front: the ground (a picture that belongs to the subject — its place, its
   documents, its brand, its logo huge and faded — never a flat fill or a plain gradient), texture (smoke, paper, grain),
   the light (where it falls, what stays dark), the hero (how big, where the frame crops it — at the chest or shoulders, never a head floating on its neck; how its edge is cut — `CleanEdge`; how the light finds it),
   the words (what they say: a fact, not only a name; their sizes against each other; where the open space is) and what is in
   the air. Then build yours with the same stack from this film's own material, its own colours and type. Our test intro was
   one clean cut-out on a red fill; its twin had five layers, and three judges of three rated our ground under the channel's.
   Then `film-tools frame-pair <id>`: three clean judges (agent type Explore, one each) rate your frame beside the twin and the
   channel's frames most like it, craft by craft. Fix the crafts they rate 2+ under and every defect they name (a halo, words
   off the frame, a soft picture) — then go on. Never chase the score.
   **Keep it gliding.** Every shot of yours moves all the way through at the channel's pace — footage by its own movement, a still
   or a built frame by a drift, push or pull (`Float`) that covers about a tenth of the screen a second, not a creep — and is
   joined by a cut on the word; a whip only where the plan marks a turn.
   Words in a 16:9 film are a designed key phrase, never a running caption along the bottom.
7. **Check**: `film-tools scene-check <id>` must print `SCENE <id> PASSED` (each check takes about 45 s — fix
   everything it names before running it again). The referee's score is decided by the footage: when it fails, change
   the footage, never nudge brightness, contrast or zoom to lift it (agent Juicero: dozens of checks spent that way,
   the score did not move). After four failing checks on the score alone it is ACCEPTED and the finisher sees it —
   then stop. Use only your own media (`v/<id>_…`, `img/<id>_…`); another scene's file fails `own_media`. It also checks what you did: that you
   read your scene's rendered stills, and — when your scene names a person or company and shows none of their real
   material — that you searched for it (press, screenshot, commons) before using stock.
8. **Write your hit points** in `notes/<id>.hits.json`: `[ { "t": 12.4, "what": "the stamp lands", "family": "thud" } ]`
   (film seconds; families thud, sub_boom, impact, whoosh) — the moments a sound should land on what is seen. Code
   builds the film's first sound plan from them.
9. **Write `notes/<id>.md`**: what is on screen, the pictures and why, where the words land, what the finisher should
   know (a hit point, a seam with the next scene, anything you could not find). Stop.
