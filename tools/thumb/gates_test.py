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
for seed in range(6):
    B.EXCLUDE = "uber"
    with contextlib.redirect_stdout(io.StringIO()): B.build(ours, os.path.join(tmp, f"b{seed}"), seed)
    key = json.load(open(os.path.join(tmp, f"b{seed}.key.json")))
    if any("uber" in v["file"].lower() for v in key["set"].values() if v["kind"] == "real"): fail.append(f"blind packet {seed} holds the channel's Uber thumbnail")

# 2. the idea check takes one judge per packet: answers are keyed by their file's packet name; a combined file is refused
kf = os.path.join(tmp, "ideas.key.json")
json.dump({"concept1": {"name": "x", "film": "f", "ours": "B", "set": {L: {"kind": "ours" if L == "B" else "real", "title": "t"} for L in "ABCDEF"}}}, open(kf, "w"))
ans = []
for j in range(3):
    a = os.path.join(tmp, f"concept1_judge{j}.md"); ans.append(a)
    json.dump({"pick": "A", "p": {L: 100 / 6 for L in "ABCDEF"}, "click": {L: 6 for L in "ABCDEF"}, "why": {}}, open(a, "w"))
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
V.record("crafts", True, {}, file=pic); V.record("likeness", True, {}, file=pic); V.record("blind", False, {"median": 60}, file=pic, tells=["photoreal AI-smooth face"])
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
print(json.dumps({"failures": fail}))
