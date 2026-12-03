"""Offline tests of the thumbnail gates built 2026-12-02 (no model, no judges). Prints {"failures": [...]}.
  python -I tools/thumb/gates_test.py
"""
import contextlib, io, json, os, sys, tempfile
import numpy as np
from PIL import Image
ROOT = os.getcwd()
tmp = tempfile.mkdtemp(); os.environ["OPUMIA_THUMBS_DIR"] = os.path.join(tmp, "thumbs")
sys.path.insert(0, os.path.join(ROOT, "tools", "thumb")); sys.path.insert(0, os.path.join(ROOT, "tools", "referee"))
import thumb_blind as B, idea_blind as I, verdicts as V, thumb_more as Mo
fail = []
quiet = lambda f, *a: (contextlib.redirect_stdout(io.StringIO()).__enter__(), f(*a))

# 1. a blind packet never holds the channel's thumbnail of the same subject
ours = os.path.join(tmp, "ours.jpg"); Image.new("RGB", (1280, 720), (90, 40, 20)).save(ours)
import refs
for seed in range(3):
    with contextlib.redirect_stdout(io.StringIO()): B.build(ours, os.path.join(tmp, f"b{seed}"), seed, ["openai"])
    key = json.load(open(os.path.join(tmp, f"b{seed}.key.json")))["packets"]; real = [v for k in key.values() for L, v in k["set"].items() if L != k["ours"]]
    if any("openai" in v.lower() for v in real): fail.append(f"blind packet {seed} holds the channel's thumbnail of the same subject")
    if any(not v.startswith("data/reference-thumbs/") for v in real): fail.append("a blind packet holds the channel's outdated thumbnails")
    if len(set(real)) < 25: fail.append("two judges are shown the same channel thumbnails")
    # every picture goes through one pipe, with its letter drawn on it: size cannot give ours away
    if len({Image.open(os.path.join(tmp, f"b{seed}", "feed1", f"{L}.jpg")).size for L in "ABCDEF"}) != 1: fail.append("ours differs in size")
# a judge who was given project notes, or did not say, is refused; ours picked by most judges at one size fails
key = json.load(open(os.path.join(tmp, "b0.key.json")))["packets"]
def judged(pick_full, context="none"):
    fs = []
    for n, k in key.items():
        L = k["ours"] if n.startswith("full") and pick_full else next(x for x in "ABCDEF" if x != k["ours"]); f = os.path.join(tmp, f"{n}.md"); fs.append(f)
        open(f, "w").write("I think " + json.dumps({**({"context": context} if context else {}), "pick": L, "p": {x: 70 if x == L else 6 for x in "ABCDEF"}, "tells": {}}))
    with contextlib.redirect_stdout(io.StringIO()):
        try: B.score(os.path.join(tmp, "b0.key.json"), fs)
        except SystemExit as e: return e.code
for want, got, why in ((0, judged(False), "an unpicked thumbnail failed"), (2, judged(True), "a thumbnail picked out at full size passed")):
    if got != want: fail.append(f"{why} ({got})")
if not isinstance(judged(False, None), str) or not isinstance(judged(False, "CLAUDE.md of this project"), str): fail.append("a judge who knew the project was counted")

# 2. the idea check takes one judge per packet: answers are keyed by their file's packet name; a combined file is refused
kf = os.path.join(tmp, "ideas.key.json")
json.dump({"concept1": {"name": "x", "film": "f", "ours": "B", "set": {L: {"kind": "ours" if L == "B" else "real", "title": "t"} for L in "ABCDEF"}}}, open(kf, "w"))
ans = []
for j in range(3):
    a = os.path.join(tmp, f"concept1_judge{j}.md"); ans.append(a)
    json.dump({"context": "none", "pick": "A", "p": {L: 100 / 6 for L in "ABCDEF"}, "click": {L: 6 for L in "ABCDEF"}, "why": {}}, open(a, "w"))
with contextlib.redirect_stdout(io.StringIO()):
    try: I.score(kf, ans); code = 0
    except SystemExit as e: code = e.code
if code != 0: fail.append(f"idea check: an unpicked concept did not pass ({code})")
combined = os.path.join(tmp, "judge_all.md"); open(combined, "w").write(json.dumps({"concept1": {}}))
with contextlib.redirect_stdout(io.StringIO()):
    try: I.score(kf, [combined]); fail.append("idea check: a combined answer file (one judge, several packets) was accepted")
    except (AttributeError, SystemExit, KeyError): pass

# 3. the verdict store: a picture that passed every automated check and failed blind is a miss until explained
pic = os.path.join(tmp, "v.jpg"); Image.new("RGB", (64, 36), (1, 2, 3)).save(pic)
V.record("crafts", True, {}, file=pic); V.record("likeness", True, {}, file=pic); V.record("blind", False, {"median": 60, "clean": True}, file=pic, tells=["photoreal AI-smooth face"])
m, _ = V.misses()
if len(m) != 1 or m[0][2]: fail.append(f"misses: {m}")
with contextlib.redirect_stdout(io.StringIO()):
    sys.argv = ["v", "explain", V.sha(pic), "--check", "face_grain", "--why", "test"]; V.main()
m, _ = V.misses()
if not (len(m) == 1 and m[0][2]): fail.append(f"misses after explain: {m}")
if V.kind_of("photoreal AI-smooth face") != "photoreal_ai_smooth" or V.kind_of("fire texture differs") == "lettering": fail.append("tell kinds")

# 4. face grain: a grainy face reads higher than an airbrushed one
rng = np.random.default_rng(1)
def face(sigma):
    a = np.full((720, 1280, 3), 0.6, np.float32); a[150:500, 500:800] = 0.7 + rng.normal(0, sigma, (350, 300, 1))
    return np.clip(a, 0, 1)
fb = {"box": [500 / 1280, 150 / 720, 800 / 1280, 500 / 720]}
g1, g0 = Mo.face_grain(face(0.04), fb), Mo.face_grain(face(0.002), fb)
if not g1 > 4 * g0: fail.append(f"face_grain: grainy {g1} vs smooth {g0}")
# 5. the made-like measure carries its proof: separates batches it never saw, every held-out batch under the bar
ml = os.path.join(ROOT, "data", "referee", "magnates-media-made-like.json")
if os.path.exists(ml):
    j = json.load(open(ml))
    # a learned gate must not be a topic detector: it may gate only once it was checked against other channels
    if j.get("gate") and not j.get("otherChannelsPass", 1.0) < 0.5:
        fail.append("made_like is a gate without proof that it fails most other channels' thumbnails (it learned the Uber topic, 2026-12-02)")
# 6. layers: the hero's magenta face becomes the real picture, in place, and nothing magenta is left; a hero without one is refused
import layers as Ly
from PIL import ImageDraw
hero = Image.new("RGBA", (800, 450)); d = ImageDraw.Draw(hero); d.rectangle((300, 60, 500, 450), fill=(210, 150, 120, 255)); d.polygon([(560, 120), (660, 105), (680, 300), (580, 312)], fill=(255, 0, 255, 255))
got = np.asarray(Ly.screen(hero, Image.new("RGB", (100, 200), (10, 200, 30)))).astype(int)
if abs(got[200, 620, 1] - 200) > 12 or ((got[..., 0] > 200) & (got[..., 2] > 200) & (got[..., 1] < 90) & (got[..., 3] > 200)).sum() > 30: fail.append("layers: the object's face was not replaced by the real picture")
try: Ly.screen(Image.new("RGBA", (800, 450), (9, 9, 9, 255)), Image.new("RGB", (9, 9))); fail.append("layers: a hero with no face to fill was accepted")
except SystemExit: pass
# 7. a template of an earlier thumbnail is seen: the same layout in other colours is alike, another layout is not
import same_layout as Sl
def scene(x, w, dark, light):
    im = Image.new("RGB", (640, 360), dark); ms = Image.new("L", (640, 360)); ImageDraw.Draw(im).rectangle((x, 40, x + w, 360), fill=light); ImageDraw.Draw(ms).rectangle((x, 40, x + w, 360), fill=255)
    a, b = os.path.join(tmp, f"s{x}{w}{dark[0]}.png"), os.path.join(tmp, f"m{x}{w}{dark[0]}.png"); im.save(a); ms.save(b); return Sl.look(a, b)
one, recolour, other = scene(200, 240, (10, 20, 90), (230, 180, 150)), scene(205, 240, (60, 10, 90), (220, 170, 150)), scene(20, 120, (200, 190, 60), (30, 30, 30))
if not Sl.alike(one, recolour) > 0.6 > 0.35 > Sl.alike(one, other): fail.append(f"same_layout: {Sl.alike(one, recolour):.2f} for a recoloured copy, {Sl.alike(one, other):.2f} for another layout")
print(json.dumps({"failures": fail}))
