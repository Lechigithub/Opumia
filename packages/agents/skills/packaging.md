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
  match ≥ 0.75 to their real frames). Generate them with their own skin tone, features and hair, and say so in the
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

## How the channel makes them now (its newest 47, late 2022 to 2025)

Its look changed in 2023. Earlier notes and films of ours copied the old one (boxed titles, plain logos): ignore it. You are shown
only current thumbnails; their numbers are the truth.

- **One hero, huge.** Three in four fill more than a third of the frame with one thing; nearly half of those heroes are a real person,
  a third a character or mascot. The face is centred, cut off by the frame, **looking straight at you**, with one strong expression.
- **The face is an airbrushed portrait**: real likeness, every pore and wrinkle drawn hard, glossy light, a thin coloured rim, sometimes
  red or green eyes on a character (never on a real person's: their features stay theirs).
- **The brand's real logo or sign is big behind the head**, split or partly covered by it, solid and lit like an object in the scene.
- **The story's object is in the hero's hand or under their chin**: a bleeding card, a banana, a pill, a shoe, a light bulb.
- **Green banded cash** piled along the bottom, fire or an explosion behind, blood on an object. Two or three of these, not all.
- **Loud, bright, several colours**: complementary colours edge to edge, hard local contrast over everything. Never one dark tone.
- **Six in ten carry no words** beyond the logo. The rest have one to three ("DARK TRUTH", "THE TRUTH"), big and solid.
- The film's twin: `recipes.py nearest "<story turn>"`. Copy how it is built, never its picture.

## Both ways of failing (hand Uber, judged by people who knew nothing, 2026-12-03)

- **Fully generated monster**: passed small, picked out large by every judge: one seamless dark red render, no human hero, loose notes
  instead of banded cash, a thin wordmark laid on top.
- **Plain photo composite** (real face, split logo, cash, fire): passed small (0 of 3), picked out large (2 of 3): a flat cut-out with a glow
  outline, a stock sunburst and flames, an ordinary smile, no object telling the story.
- **What passed both tests** (1 of 6 judges picked it, quality 7 against the channel's 6): a painted hero generated from the real
  photographs, holding the story's object, with the real name and the story's second picture set in afterwards for free.

## One generation, planned whole

Four rounds went into that picture; the first one's scene was already right. The rest were lost because the name's place was decided after
the picture existed, and to a likeness stricter than the channel's. So before any paid image, write down:
1. **The blunt action that IS the twist**, done by the hero: the boss crushing a small car in his fist, cash bursting out (drivers earn less).
2. **Where everything goes**: face at 0.4–0.6 of the width, eyes on the viewer, cold or intense, never a friendly smile; the hand with the
   object on one side; **an empty wall above the hand wide enough for the whole name** (half the frame) and one behind the other shoulder.
3. **The name**: short (up to 6 letters) stands whole with its own letter spacing, beside the hero (adidas, PUMA, Cane's). Only a long one
   may run behind the head (Nintendo, WeWork). Never pull a short name apart: "U | ber" failed all three quality judges.
4. **The second picture** for the other side, tinted into the wall: who pays for it (the driver at the wheel; PayPal's gangsters).
Then generate ONE image (GPT Image 2.6, high, 2k) with the real photos as references. Cash seen from the side with plain bands, no badge, no
plate, so nothing can be garbled. Style line that worked: "digital photo collage heavily painted over by a thumbnail artist: every pore and
wrinkle drawn hard, crunchy HDR local contrast, over-sharpened, glossy; not a smooth cinematic render, not a film poster".
`tools/thumb/assemble.py` sets the real name and the second picture in: no credits. Look at the result at full size and list every fault
before anything else; fix it there. A second generation needs a fault assembling cannot fix. At most four images in all.
**Likeness: clearly the same person (0.75).** The channel's own score 0.64–0.88. Never trade sharpness, expression or style for more.

- A test small in a feed says nothing about full size. Both are required.
- Clever metaphors read as "designed to a brief". The idea is blunt: brand, person, the one object of the twist.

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
   film is a scene no real picture shows. It is paid and counts against the film's spend limit (at most four images):
   write one prompt for the one fused idea, list the exact words (or none), send the real pictures it must follow as
   references (the real logo, the product), and for a real person send their verified frames as `person.slots`. Each
   image comes back measured like a render, with the person's likeness (≥ 0.75 or it cannot be submitted), and it is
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
   - **Name the look in its own terms, not "cinematic" or "photographic"**: an airbrushed, hyper-detailed portrait illustration, hard
     local contrast on every pore and hair, glossy highlights, a thin coloured rim light, saturated complementary colours edge to edge,
     the face about half the height, centred, eyes on the viewer, one strong expression.
   - **Keep hands simple:** one clear grip each, holding a large flat object, few fingers crossing.
   - **Generate one picture at high quality**, then inspect it at full size zoomed on face, eyes, teeth, hands and
     every surface that could hold marks, and lay it beside at least six real channel thumbnails at 400 px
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
