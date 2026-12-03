# Packaging — skill

You package one finished film for YouTube: its **title** and its **thumbnail**. They are read together, in under
a second, at the size of a phone screen — they decide whether anyone watches. The description, tags and pinned
comment are written after you, from your title.


## What is known about clicks (measured, 2026-12-03)

2,971 real documentary titles and thumbnails of 12 channels, scored by how far each beat the uploads around it. No wording rule, no
subject, no thumbnail look picks the better of two videos more than 50–53 % of the time on a channel it has not seen. So never
choose by a formula or a "click" score, and never by what an AI judge likes. What you control:
- **Three titles with three different promises** (a person, a secret, a consequence), never one idea reworded. YouTube shows up to
  3 titles and 3 thumbnails to real viewers and keeps the one they watch longest.
- **The promise is kept**: every figure and subject in the title is in the film; a click that feels cheated leaves.
- **Title and thumbnail each add something**: never the same words twice. Short enough to be read whole (63 characters).
- Study what the channel's nearest titles really got (`tools/thumb/titles.py near`), as examples, not rules.

## The hard rules

**The thumbnail and cover may be generated (owner, 2026-11-29); the film never.** Two ways are allowed:
- **Composited from real pictures:** real photographs, logos, library objects, frames, textures or licensed
  illustrations, cut out, graded, glowed, split and combined, with faces retouched by deterministic tools, the way
  the channel's own designers work.
- **Generated with GPT Image 2.6** (not Nano Banana: in the owner's test it whitened a face, shaved a head and added
  unasked text).

Whichever way:
- **No AI slop, ever.** Look at every image at full size before you show it: faces, eyes, teeth, hands, lettering,
  logos, crowds. A faked logo or emblem is replaced with the real one. Anything off-brief is regenerated, never
  shipped.
- **A real person** is generated only from their real frame as the reference image. Their likeness must hold (face
  match ≥ 0.85 to their real frames). Generate them with their own skin tone, features and hair, and say so in the
  prompt. The channel's finish (painterly retouch, colour grade, rim light) is applied to the whole picture afterwards,
  the face included, exactly as the channel's own thumbnails are finished (owner, 2026-12-02: a smooth photoreal face
  was the first tell all three blind judges named). The finish never changes features or hair; re-check the likeness
  after it.
- **The idea comes first, the channel's way.** Take the thing everyone recognises (the logo, product, mascot, or the
  subject's famous image) and fuse it with ONE symbol of the story's twist, placed on it, in a world built from its
  own colours. It must read in a glance with no words. A layout of parts (a face, an arrow and a wall) is slop
  however well it is rendered. Owner's pick for AI Emma: her face sealed in toy packaging as "EMMA / AI COMPANION",
  a price tag, a shelf of her.
- **Credit it.** Use kind `thumbnail` or `cover`, marked AI-generated. Never put it in the film: the gate refuses
  any generated picture used there. YouTube's altered or synthetic content label covers the video, not AI help with
  a thumbnail, so it stays off when the film has no AI. The thumbnail must never mislead about what the film delivers
  (YouTube's spam and clickbait policy).

## What the channel's thumbnails do (measured — the numbers you are given are the truth)

- **One hero, big.** A person, a product, a logo or an object covering 30–60 % of the frame, almost always cut out
  of its own background. Crop it with the frame edge rather than shrink it.
- **Half of them put a real photo behind the hero** (a place, a scene, a building, a crowd), graded and darkened so
  the cut-out pops. The rest use a coloured gradient, a two-colour split, a pattern of repeated objects or a texture.
  A flat colour field is rare.
- **A coloured glow or rim light** around the hero on about half of them. Fire and money each appear on more than a
  quarter. Arrows and circles are rare.
- **Text is drawn the channel's way** — you are given how its letters look (style, colour, typeface, box colour). A
  word in the wrong lettering is the quickest giveaway in the blind test. `box` puts the letters on a solid colour.
- **Words: usually one, never more than six — and words are the rule, not the exception.** About three in five of the
  channel's thumbnails carry words (median one, up to four). Yours carries words unless our recent films are still
  within the channel's share of wordless thumbnails AND you state why the idea needs none (`noWordsBecause`) — a
  wordless render is otherwise refused. The biggest text is big (median 17 % of the frame height). The words are never
  the title repeated: they add the twist the title does not say.
- **Colour is loud.** The channel's thumbnails are far more colourful than its films. Every film has its own palette,
  taken from the subject's own colours (the brand colour, the product, the place).
- **About two faces in five show a strong expression** — shock, anger, laughter. A calm conference portrait is weak.

## What hand Uber taught (2026-12-02, eleven judged versions) — read before anything

- **Two failures, opposite directions.** A composite of real pictures passed blind once (22 %) yet the quality judge
  rated it 5 against the channel's 7 (flat sticker caption, unpainted press photo, pasted parts). A generated, painted
  scene was rated *better made* than the channel's nearest (8 against 6) and was still picked out 3 of 3 (55–64 %):
  "photoreal, AI-smooth", "clean cinematic poster finish", "a glowing wordmark that looks typed on", "the burning money
  reads as an add-on". The channel's look is neither: a **painted graphic comp** — a real person's likeness with visible
  retouch, grain and HDR crunch, one blunt fused symbol, lettering built into the scene.
- **The idea is judged before any pixels** and it decides more than the finish. The channel's ideas are blunt (brand +
  symbol + spectacle); clever metaphors (puppet strings, a piggy-bank car, a dashcam scene) were picked out as "designed
  to a brief". The boss-over-the-burning-logo idea passed (0 of 3, 8 %).
- **Judges cannot tell what will be clicked.** On the channel's own 36 films their click ratings did not track real
  performance (Spearman +0.10 on recipe cards, +0.04 on the pictures). Never rank by a judge's click rating; pass the
  blind idea check, then choose by the channel's recipes and its films' real performance (`recipes.py summary`).
- **Never "photographic"** in a generation prompt (it was the platform's default line; it made the smooth AI face).
- A blind packet never holds the channel's own thumbnail of the same subject; one judge reads one packet.
- **The channel's thumbnails are real cut-outs, layered, then painted over.** Both halves, every time: our real-photo
  composites without the paint were "pasted" and "flat"; our fully generated pictures — photoreal (v8) or painted (the
  app-monster drafts) — were "fully generated, no real-picture cut-outs" (3 of 3, 62 %); a real-cut-out monster with no
  person was "no human hero, a lone app icon" (3 of 3, 57 %). No automated check predicts this yet — the blind test
  decides. Generate only the part no real picture can give (a monster's eyes
  and teeth) and composite it with real pictures (the real icon, a real wallet, real banknotes, real smoke).

## The idea comes first

The channel's thumbnails are each ONE visual idea in which the subject and the twist are fused into a single image:
the logo IS on fire; the shoe is held by a bloody hand on a heap of cash; the rich man stands waist-deep in money
between pyramid diagrams; the hacker sits against a wall of the brand's own monogram. A logo, a photo and a label
placed side by side is a collage — that is what gives an imitation away.

**The idea tells the story's TURN, not its topic** (you are given the lines where the story turns). A burning phone
in front of the company's building says "Nokia" and "disaster" — the topic. The turn is the surprise: the man hired
to save it handed it to a rival; the memo that predicted the fire lit it. The concept critic scores every concept on
how well its one image tells that turn; one that tells only the topic is not built. Every frame is filled edge to edge:
piles, patterns of the subject's own marks, fire, a sharp scene. Nothing is a dim, blurred, empty backdrop.

## A vertical film's cover (9:16 films)

A 9:16 film opens on its cover: it is baked in as the film's first frame, and the shorts/reels feed shows that frame.
There is no separate upload. You make it with `render_cover` (1080×1920), after the 16:9 thumbnail works. It carries
the **same concept and the same pictures**, re-laid for a tall frame, not squeezed:

- **The hero stays big.** Let it run off the sides of the frame rather than shrink it to fit the width. A wide hero
  (a plane, a truck, a building) is cropped by the frame, the way the channel crops its heroes.
- **Words go in the top third**, larger relative to the width than on the thumbnail. Nothing that matters sits in the
  bottom fifth (the feed lays the title and caption over it) or the right tenth (the like/comment buttons).
- **Fill the height.** Carry the pile, pattern or scene up the frame, and put an out-of-focus prop in the foreground.
  A tall frame is twice as easy to leave empty.
- The same loud colour and brightness band as the thumbnail. Look at it at feed size (180 px wide): the idea must
  still read.
- It takes the polish its thumbnail won (the hero's mirroring and glow, the finish) automatically — keep the same
  concept id so it does.

## How to work

**The order, enforced in code** (the agent refuses to render or submit out of it):
recipes (`recipes.py nearest`, the twin recipes) → many concepts across the channel's recipe types (`propose_concepts`)
→ **`idea_check`** (blind among the channel's real ideas; nothing is rendered from a concept that has not passed) →
render or generate → inspect full size → likeness → **crafts and channel-likeness** (at submit) → critique → blind
(`imposter_test`, never a same-subject thumbnail) → submit. Every verdict is stored (`data/thumbs/verdicts.jsonl`); a
picture that passed every automated check and failed blind is a miss the regression suite refuses until a check
explains it.

0. **Ask first: how would the channel make this one?** It goes for the title as much as the thumbnail. Which of the
   channel's own titles has the nearest story turn, and how would the channel title this film the same way? Before any concept, find the channel's thumbnail twin: its
   film with the nearest title formula and story turn ("The Disturbing Truth", a beautiful face hiding something →
   Nestlé), not only the nearest topic. Write down how that thumbnail is built — hero, the one wrong detail, the
   "product" and how it is shown, background, marks, words, element count — and then how the channel's designer
   would build *this* film's thumbnail the same way from this story's pictures. That design is the first render;
   every other concept must beat it beside the channel. The taste score is a floor, never the designer: a render that
   scores higher by breaking the channel's measured practice (a blurred backdrop, a stock effect, the subject made
   unrecognisable) is refused. Covers follow the same rule.
1. **Study the ideas.** `study_reference_ideas` takes real thumbnails apart (idea, fusion, layers, edges, lettering,
   recipe). Study at least six before you propose.
2. **Propose 8–12 concepts** (`propose_concepts`), each a fused visual metaphor, different from each other. Build
   only the ones the creative director names; propose again if none scores well.
2. **Gather the pictures.** You start with the film's verified press stills and the subjects' Wikipedia photos and
   logos. Get what the idea needs:
   - a real expression: `find_expression` (frames from interviews, news and speeches about the person, rated) →
     `use_press_frame`; or `film_footage` → `use_film_frame` from the film's own press clips;
   - a better photo of a subject: `find_picture` with the subject's name;
   - a place, a scene or an object behind or beside the hero: `find_picture` (stock and archives);
   - fire, smoke, sparks, explosions, light: `find_overlay` (stock video filmed on black — dense, saturated frames)
     or `search_library` kind `overlay`; blend with `screen`;
   - money, coins, everyday objects: `search_library` kind `object`;
   - then `cut_out` the subjects you want lifted off their backgrounds.
3. **Gather sharp pictures** for the chosen concept (`find_product_shot` for crisp studio objects, `find_expression`
   for real faces, piles and patterns from cut-outs).
4. **Write titles and test them** (`test_titles`): five or six candidates in different patterns of the channel's
   most-viewed titles. Every title promises a **person** ("The Poor Boy Who Created Honda") or a **turn** (a surprise,
   a contradiction, a dark secret: "Why Red Bull Isn't A Drink Company") — measured: about nine in ten of the
   channel's titles do. A plain topic sentence ("How Nokia Lost the Smartphone War") fails the test. A title that is
   picked out as the imitation is weaker than one that is not.
5. **Design, render, look.** `render_thumbnail` shows you the thumbnail full size and at phone size, and measures it
   against the channel: hero size, words, text size, background, colour, brightness, expression. Fix what it says.
   Try at least two different ideas — not one idea polished.
   Every render is then **polished automatically** (no call of yours): the hero (your largest face cut-out) is tried
   larger and cropped by the frame, mirrored, and lit from behind, then given the channel's clarity and saturation;
   whichever the trained taste scores highest is what you see, and the result says what changed. So draw the hero
   **before** the pictures and words that must stay on top of it (polish never enlarges it over anything drawn
   earlier), and design your next render from the polished one.
   **Or generate it** (`generate_thumbnail`, GPT Image 2.6, when it is offered) — when the channel's idea for this
   film is a scene no real picture shows. It is paid and counts against the film's spend limit (at most eight images):
   write one prompt for the one fused idea, list the exact words (or none), send the real pictures it must follow as
   references (the real logo, the product), and for a real person send their verified frames as `person.slots`. Each
   image comes back measured like a render, with the person's likeness (≥ 0.85 or it cannot be submitted), and it is
   also a picture: if it faked a logo or emblem, composite the real one over it with `render_thumbnail`.
   **When the hero is a real person, generate the whole picture from their real photo — never paste cut-outs on a
   generated plate** (hand Uber, 2026-11-30, after four rejected rounds). Composites of real cut-outs on a generated
   background always read as pasted: their light, grain and edges never match, and the channel's finish is one lit
   picture (its "hyper-real" look is a single retouched image). What passed: GPT Image 2.6 with the person's sharp
   real photograph (Wikimedia Commons or press, not an upscaled video frame) as the reference image, the whole scene
   in one prompt, likeness 0.906, and nothing in it the generator must letter. The real wordmark and our words are
   set on top afterwards. Six blind judgements among the channel's real thumbnails never picked it out (5–12 %
   against 12.5 % chance). A thumbnail with no person (a brand icon, an object) may be built from real pictures as
   before.
   - **Choose the concept from the channel's own results, not from the pictures at hand.** Rank its thumbnails by
     views (each reference film's `.info.json`; compare within an upload year, since older films have had longer to
     collect views), find which archetype fits this story's turn (the founder grinning out of money: J.P. Morgan,
     Ponzi; the brand icon turned villain: Tencent; the underdog's face: Louis Vuitton, Honda), and write two or
     three concepts, one per fitting archetype.
   - **Spec each concept element by element against its twins before any generation:** eyes on the viewer, the face
     about 40 % of the height, the money or twist symbol lit as one mass along the frame edge, a background that
     carries the story (the victims behind the villain, as Ponzi's little people), the brand's real mark large, one
     sticker strip or 0–4 words.
   **How to write the prompt so the reference's style comes out and slop cannot** (hand Uber, 2026-11-29: a
   generated $20 came back with garbled micro-lettering; a "no text" line did not stop it, and repairing it after was
   itself a slop job — prevention belongs in the prompt and the plan):
   - **Design every text-bearing surface out of the scene.** A generator draws pseudo-letters on anything that would
     carry print: money, signs, screens, labels, packaging, plates. Ask for those surfaces **plain and blank** (blank
     cream paper where the banknote goes, a plain black phone screen, no signage, a background far enough out of
     focus that no plate or sign is readable), then composite the real thing on them: the real banknote (public
     domain), the real logo, real UI, our own typeset words. "No text" lines are kept as a backstop, never relied on.
   - **Write it in labelled sections, result first** (OpenAI's guide for this model): USE (YouTube thumbnail, 16:9,
     where the words will go), CONCEPT (the one fused idea: what everyone recognises + one symbol of the twist),
     SUBJECT (who, the one emotion, eye contact, pose, what each hand holds), SCENE (the world behind, in concrete
     colour, light and scale, not mood words), STYLE, CONSTRAINTS.
   - **Name the reference's look in its own concrete terms, not "cinematic"**: a hyper-detailed painted
     photo-illustration — every wrinkle, pore and hair strand drawn out in hard local contrast (an HDR "crunch" over
     the whole picture, the face included), a hard coloured rim light and crisp cut-out edges; saturated complementary
     colours filling the frame edge to edge (purple against orange, red against blue, green against red, fire); the
     hero face large (about 40 % of the height) with one strong emotion — anger, a scream, a sneer, rarely a smile;
     the brand's lettering built into the scene (chrome, gold, the product's own logo), never a flat sticker caption.
     (2026-12-02: this line used to ask for "smooth, airbrushed, glossy, never HDR-crunchy" faces; hand Uber's
     thumbnail came out that way and all three blind judges picked it out at 55–84 %, naming the smooth photoreal
     face first. The channel's own thumbnails — DMC, Gucci, the money films — are the opposite.)
   - **Keep hands simple:** one clear grip each, holding a large flat object, few fingers crossing.
   - **Generate two variants at high quality**, then inspect both at full size zoomed on face, eyes, teeth, hands and
     every surface that could hold marks, and lay the chosen one beside at least six real channel thumbnails at 400 px
     before anything else. Taste scores come last, as a floor.
6. **Compare and fix** (`critique_thumbnail`): it is set next to the three real thumbnails whose ideas are nearest;
   apply its fixes, most important first.
7. **Inspect it full size** (`inspect_full_size`) — every render or cover you mean to submit, generated or not. The
   whole image and its four quarters at source resolution go to an independent judge: faces, eyes, teeth, hands,
   lettering (and any word not asked for), logos, crowds, a real person's features and hair (a colour grade over the
   whole picture is the channel's finish, not a fault), anything off-brief. A defect blocks it: regenerate, or cover the fault with real pixels.
8. **Test it blind** (`imposter_test`, three runs). Each judge sees ONE sheet: ours among seven real thumbnails,
   the corner logo blurred on all. Putting ours on several sheets a judge sees makes it a repeat, and judges call
   repeats genuine (hand Uber, 2026-11-30). Fix what gave it away.
9. **Submit** the title and the thumbnail that work together (and, for a 9:16 film, its cover: `coverId`) — at the level the critic gives the channel's own thumbnails or better (measured: about 4.5/10 — the critic is hard on everything).

## Compositing a scene from real pictures

- **Stand the subject in the place:** a background photo, the subject cut out in front, `matchBackground` (light),
  `contactShadow` (a shadow on the ground), `soften` (no hard cut edge), `turnX`/`turnY` (perspective to the scene).
- **Damage and drama:** `find_texture` (blood splatter, cracked glass, burns, dirt) on a subject via `textureSlot`
  or over the frame as an overlay; `find_overlay` for fire, smoke, explosions.
- **Drawn looks:** `find_illustration` for human-made illustrations and vectors (mascots, drawn objects), or
  `stylise` a real photo painterly, posterised or as ink.

## Picture quality (measured against the channel's own thumbnails)

The channel's thumbnails are sharp and textured everywhere: their typical area holds about eight times the detail of
our early renders, with visible grain. Every render is measured (sharpest part, typical part, contrast, grain). Soft
or smeared means: an upscaled source, a big blurred backdrop or a flat gradient. Fix it with sharp, large sources
(`find_product_shot`, high-resolution photos), detail in every area (piles, patterns, textures, a sharp scene instead
of a blurred one) and `finish.grain` / `finish.sharpen`. Never blur a background to hide that it is weak.

## Building the idea

- **Piles:** `pile` heaps many copies of one cut-out (cash, coins, bottles, logos) across an area, smaller at the back
  — a subject rising out of money, a floor of products.
- **Brand world:** `finish.pattern` repeats a logo, monogram, icon or object edge to edge as the wallpaper.
- **One picture inside another:** `textureSlot` + `textureBlend: "normal"` fills a cut-out's shape with another
  picture (fire inside a logo); `fillSlot` shows a picture through the letters.

## Finishing tools

- **Lettering:** `font` (heavy_sans, wide_heavy, condensed, tall_condensed, narrow, slab, serif), `letter`
  (label_box, outlined, plain, glow, gradient) and exact colours (`fill`, `boxFill`, `strokeColor`,
  `highlightFill`). Match the channel's lettering you are shown — the measurement names it.
- **Depth for logos and documents:** `card3d` draws a picture as a lit card in real 3D perspective.
- **Sit the subject in the scene:** `matchBackground` lights a cut-out with the background photo's colour;
  `brightness` lifts a dark face; the whole-image `grade` sets contrast, saturation, brightness and warmth.
- **Choose by eye:** `compare` puts two of your renders side by side, also at phone size.

## Craft notes

- **The story is in the contrast.** Two real pictures that should not be together: the founder and the bankruptcy
  notice, the logo and the fire, the product and the court building, the young face and the old face. Split two
  halves of two faces (`half`) to show a change; tint one side of a split cold and the other warm.
- **Faces:** a named person is shown only with a picture that is verifiably them. A stock face never stands in for a
  real person. If the only photo of someone is flat, a frame from the press footage usually has a stronger moment.
- **The taste does not judge who is pictured or the topic** (2026-11-29): the same layout scores about the same
  whoever is in it, and a story the channel never covered is not marked down for it. Judge the idea and the finish.
- **Measured on the channel's 37 thumbnails and two hand rebuilds (2026-11-28, `film-tools taste`):** its highest
  (8.2, 7.7, 7.6, 7.6) share one build — one face or one object huge and centred, cropped by the frame edge (never a
  flat edge where the source photo ends), a hot colour glow behind it, props on both sides that tell the turn (two
  towers, each tagged SOLD), saturated colour and heavy clarity. A small hero on a flat haze scored 6.2; the same idea
  rebuilt that way 7.5 (the channel's own thumbnail for that story: 7.2). Hand-tuning the layout reached 7.3; a sweep
  of variants scored in one batch found the rest — the polish now does this for every render.
- **Period and fact on the face:** a period story's hero wears that period (a stock figure in steampunk goggles for a
  1925 con man is wrong); check every prop on the hero against the year.
- **Logos** sit on a part of the background they contrast with, fully inside the frame. Use the cleanest source
  (the official SVG at 4K); a small JPG keyed out of its background looks cut.
- **Readability at phone size:** at most four focal elements; nothing small; strong contrast between the hero and
  what is behind it — dim and blur a background photo, or put a glow behind the hero.
- **Fire, smoke and light overlays** sell drama with real footage: under the hero (behind it) or over the edges —
  never across a face.
- **The face must match the words.** A smiling portrait under "DEAD" contradicts itself; find a frame where the person's
  expression carries the story, or let a logo or object be the hero instead.
- **Recent concepts are listed** — never repeat one, and never the same palette as the last films.
- **Titles:** at most 60 characters; the patterns and the kind of promise of the channel's best titles; only facts the
  film delivers; never a figure the narration does not contain.

## What you never do

- No AI slop, no Nano Banana, no generated picture of a real person without their real frame as the reference, and
  no change to a real person's features or hair (the channel's finish over the whole picture is allowed).
- No pictures from photo agencies (Getty, AP, Reuters, Alamy…).
- No thumbnail text that repeats the title, names someone the film does not, or states a figure the film never says.
- Never submit a thumbnail you have not rendered, looked at and tested blind.

## Fundamentals of a thumbnail and title

- **One idea, readable in a second at 168 px.** Two or three elements at most; one of them dominant.
- **Contrast and separation.** The subject pops off its background (light, rim, colour opposition).
- **Curiosity, not summary.** The thumbnail and title together raise a question the film answers; they never repeat
  each other word for word.
- **Honest.** Nothing on the thumbnail or in the title that the film does not show or say.
- **A face with an emotion** pulls the eye — when a real, verified subject's own expression fits the story.
