"""Offline test of the thumbnail crafts the blind judges named (thumb_crafts.plus) and of the quality judge's verdict
(thumb_pair.score), on synthetic pictures and answers — no model, no OCR. Prints one JSON line {"failures": [...]}.

  python -I tools/thumb/crafts_plus_test.py
"""
import json, os, sys, tempfile
import numpy as np
from PIL import Image, ImageFilter

ROOT = os.getcwd()
os.environ["OPUMIA_THUMBS_DIR"] = tempfile.mkdtemp()   # a test never writes the real verdict store
sys.path.insert(0, os.path.join(ROOT, "tools", "referee")); sys.path.insert(0, os.path.join(ROOT, "tools", "thumb"))
import thumb_crafts as T
import thumb_pair as P

fail = []
rng = np.random.default_rng(3)
W, H = 1280, 720
F0 = (0.55, 0.15, 0.80, 0.60)   # the face box, normalised


def picture(face_sharp=True, world_sharp=False, rim=False):
    """a textured 'world' with a textured 'face' patch: sharp or soft, with or without a bright band around it"""
    world = (rng.random((H, W)) * 255).astype(np.uint8)
    im = Image.fromarray(world).convert("RGB")
    if not world_sharp: im = im.filter(ImageFilter.GaussianBlur(6))
    x0, y0, x1, y1 = int(F0[0] * W), int(F0[1] * H), int(F0[2] * W), int(F0[3] * H)
    face = Image.fromarray((rng.random((y1 - y0, x1 - x0)) * 255).astype(np.uint8)).convert("RGB")
    if not face_sharp: face = face.filter(ImageFilter.GaussianBlur(6))
    if rim:
        a = np.asarray(im).copy(); w, h = x1 - x0, y1 - y0
        a[max(0, y0 - h // 8):min(H, y1 + h // 8), max(0, x0 - w // 8):min(W, x1 + w // 8)] = (255, 160, 40)
        im = Image.fromarray(a)
    im.paste(face, (x0, y0))
    return im


def hist_of(im):
    hsv = np.asarray(im.resize((320, 180)).convert("HSV")).astype(np.float32) / 255
    sat = hsv[..., 1] > 0.35
    h = np.bincount((hsv[..., 0][sat] * 12).astype(int) % 12, minlength=12).astype(np.float32)
    return h / max(1, h.sum()), bool(sat.any())


def m(im, f0=F0, big=None):
    h, s = hist_of(im)
    return T.plus(im, f0, [], big, h, s)


sharp, soft = m(picture(True)), m(picture(False))
if not sharp["face_detail"] > 2 * soft["face_detail"]: fail.append(f"face_detail: a sharp face {sharp['face_detail']} not well over a soft one {soft['face_detail']}")
if not sharp["face_sharp"] > 2 * soft["face_sharp"]: fail.append(f"face_sharp: {sharp['face_sharp']} vs {soft['face_sharp']}")
if not sharp["depth"] > 1.5: fail.append(f"depth: a sharp hero over a soft world reads {sharp['depth']} (want > 1.5)")
flat = m(picture(False, world_sharp=True))
if not flat["depth"] < 1: fail.append(f"depth: a soft hero over a sharp world reads {flat['depth']} (want < 1, the composite's inversion)")
lit, unlit = m(picture(True, rim=True)), m(picture(True))
if not lit["rim"] > unlit["rim"] + 0.2: fail.append(f"rim: a bright band round the face {lit['rim']} vs none {unlit['rim']}")
noface = m(picture(True), f0=None)
if (noface["face_detail"], noface["depth"]) != (0.0, 1.0): fail.append(f"no face: {noface}")

# clash: orange against teal (180° apart) is a clash; two oranges are not
half = np.zeros((H, W, 3), np.uint8); half[:, :W // 2] = (240, 120, 20); half[:, W // 2:] = (20, 180, 200)
one = np.zeros((H, W, 3), np.uint8); one[:, :W // 2] = (240, 120, 20); one[:, W // 2:] = (230, 90, 10)
if not m(Image.fromarray(half), None)["clash"] > 0.3: fail.append("clash: orange against teal not read as a clash")
if m(Image.fromarray(one), None)["clash"] != 0.0: fail.append("clash: two oranges read as a clash")

# text_flat: flat white letters on black high, a chrome gradient low
big = {"x0": 0.1, "y0": 0.1, "x1": 0.5, "y1": 0.3}
fl = np.zeros((H, W, 3), np.uint8); fl[int(0.15 * H):int(0.25 * H), int(0.15 * W):int(0.45 * W)] = 255
ch = np.zeros((H, W, 3), np.uint8); ramp = np.linspace(30, 250, int(0.2 * H)).astype(np.uint8)
ch[int(0.1 * H):int(0.3 * H), int(0.1 * W):int(0.5 * W)] = ramp[:, None, None]
a, b = m(Image.fromarray(fl), None, big)["text_flat"], m(Image.fromarray(ch), None, big)["text_flat"]
if not (a > 0.9 and b < 0.4): fail.append(f"text_flat: flat {a} chrome {b}")

# the quality judge: ours rated level with the channel passes; 2+ under on a craft by a majority fails
d = tempfile.mkdtemp(); kf = os.path.join(d, "k.json")
json.dump({"ours": "B", "set": {"A": {"kind": "real"}, "B": {"kind": "ours"}, "C": {"kind": "real"}}}, open(kf, "w"))
def answers(ours_retouch, ours_overall, defects=()):
    fs = []
    for i in range(3):
        s = {L: {c: 7 for c in P.CRAFTS} for L in "ABC"}; s["B"].update(retouch=ours_retouch, overall=ours_overall)
        f = os.path.join(d, f"a{i}{ours_retouch}{ours_overall}{len(defects)}.md"); open(f, "w").write("notes\n" + json.dumps({"context": "none", "defects": {"B": list(defects)}, "scores": s, "notes": {"B": ["x"]}})); fs.append(f)
    return fs
import contextlib, io
def verdict(fs):
    with contextlib.redirect_stdout(io.StringIO()):
        try: P.score(kf, fs)
        except SystemExit as e: return e.code
if verdict(answers(7, 7)) != 0: fail.append("pair: ours level with the channel did not pass")
if verdict(answers(4, 7)) != 2: fail.append("pair: retouch 3 under by every judge passed")
if verdict(answers(7, 6)) != 2: fail.append("pair: overall 1 under passed")
if verdict(answers(7, 7, ["six fingers on the left hand"])) != 2: fail.append("pair: a defect every judge found passed")

# ---- the subject-mask, mouth, text and segment measures (tools/referee/thumb_more.py)
import thumb_more as Mo
from PIL import ImageDraw
def scene(halo=False, fringe=False, crop=False):
    bg = Image.new("RGB", (W, H), (40, 50, 70)); d = ImageDraw.Draw(bg)
    box = (-60 if crop else 300, 120, 700, 720)
    mask = Image.new("L", (W, H), 0); ImageDraw.Draw(mask).rectangle(box, fill=255)
    if halo:
        g = Image.new("RGB", (W, H), (255, 200, 120)); gm = mask.filter(ImageFilter.MaxFilter(13)).filter(ImageFilter.GaussianBlur(6))
        bg = Image.composite(g, bg, gm)
    d = ImageDraw.Draw(bg); d.rectangle(box, fill=(150, 110, 90))
    if fringe: d.rectangle(box, outline=(170, 40, 255), width=3)
    return bg, mask
plain, mk = scene(); a0 = Mo.more(plain, mk, None, None)
h_, mk = scene(halo=True); a1 = Mo.more(h_, mk, None, None)
if not a1["edge_halo"] > a0["edge_halo"] + 0.15: fail.append(f"edge_halo: a glow round the cut-out {a1['edge_halo']} vs none {a0['edge_halo']}")
f_, mk = scene(fringe=True); a2 = Mo.more(f_, mk, None, None)
if not a2["edge_fringe"] > a0["edge_fringe"] + 0.1: fail.append(f"edge_fringe: a purple outline {a2['edge_fringe']} vs none {a0['edge_fringe']}")
c_, mk = scene(crop=True); a3 = Mo.more(c_, mk, None, None)
if not a3["crop_side"] > a0["crop_side"] + 0.1: fail.append(f"crop_side: cut by the left edge {a3['crop_side']} vs inside {a0['crop_side']}")
# mouth: a dark open mouth between the corners vs a closed one
def face_im(open_):
    im = Image.new("RGB", (W, H), (30, 30, 30)); d = ImageDraw.Draw(im); d.ellipse((500, 150, 780, 520), fill=(200, 160, 130))
    if open_: d.ellipse((585, 395, 695, 470), fill=(40, 10, 10))
    else: d.line((585, 420, 695, 420), fill=(150, 80, 80), width=4)
    return im
fc = {"box": [500 / W, 150 / H, 780 / W, 520 / H], "lm": [[580 / W, 270 / H], [700 / W, 270 / H], [640 / W, 340 / H], [585 / W, 420 / H], [695 / W, 420 / H]]}
mo, mc = Mo.mouth_open(np.asarray(face_im(True)).astype(np.float32) / 255, fc), Mo.mouth_open(np.asarray(face_im(False)).astype(np.float32) / 255, fc)
if not (mo > 0.3 and mc < 0.1): fail.append(f"mouth_open: open {mo} closed {mc}")
# text: a gradient-filled outlined word vs a flat one
def word(grad):
    im = Image.new("RGB", (W, H), (20, 40, 90)); arr_ = np.asarray(im).copy()
    y0, y1, x0, x1 = 200, 320, 200, 900
    letters = np.zeros((H, W), bool)
    for i in range(6): letters[y0:y1, x0 + i * 120:x0 + i * 120 + 70] = True
    fill = np.linspace(255, 120, y1 - y0)[:, None] if grad else np.full((y1 - y0, 1), 240.0)
    rows = np.zeros((H, 1)); rows[y0:y1] = fill
    arr_[letters] = np.repeat(rows, W, 1)[letters][:, None].astype(np.uint8)
    return Image.fromarray(arr_)
bigb = {"x0": 200 / W, "y0": 200 / H, "x1": 900 / W, "y1": 320 / H}
tg, tf = Mo.text_measures(np.asarray(word(True)).astype(np.float32) / 255, bigb), Mo.text_measures(np.asarray(word(False)).astype(np.float32) / 255, bigb)
if not tg["text_grad"] > tf["text_grad"] + 0.08: fail.append(f"text_grad: gradient {tg['text_grad']} flat {tf['text_grad']}")
# segments: four colour blocks vs one
four = np.zeros((H, W, 3), np.float32); four[:H // 2, :W // 2] = (1, 0, 0); four[:H // 2, W // 2:] = (0, 1, 0); four[H // 2:, :W // 2] = (0, 0, 1); four[H // 2:, W // 2:] = (1, 1, 0)
if not (Mo.segments(four) >= 4 and Mo.segments(np.full((H, W, 3), 0.5, np.float32)) == 1): fail.append(f"segments: four blocks {Mo.segments(four)}")

print(json.dumps({"failures": fail}))
