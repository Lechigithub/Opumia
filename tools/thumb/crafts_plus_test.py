"""Offline test of the thumbnail crafts the blind judges named (thumb_crafts.plus) and of the quality judge's verdict
(thumb_pair.score), on synthetic pictures and answers — no model, no OCR. Prints one JSON line {"failures": [...]}.

  python -I tools/thumb/crafts_plus_test.py
"""
import json, os, sys, tempfile
import numpy as np
from PIL import Image, ImageFilter

ROOT = os.getcwd()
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
def answers(ours_retouch, ours_overall):
    fs = []
    for i in range(3):
        s = {L: {c: 7 for c in P.CRAFTS} for L in "ABC"}; s["B"].update(retouch=ours_retouch, overall=ours_overall)
        f = os.path.join(d, f"a{i}{ours_retouch}{ours_overall}.md"); open(f, "w").write("notes\n" + json.dumps({"scores": s, "notes": {"B": ["x"]}})); fs.append(f)
    return fs
import contextlib, io
def verdict(fs):
    with contextlib.redirect_stdout(io.StringIO()):
        try: P.score(kf, fs)
        except SystemExit as e: return e.code
if verdict(answers(7, 7)) != 0: fail.append("pair: ours level with the channel did not pass")
if verdict(answers(4, 7)) != 2: fail.append("pair: retouch 3 under by every judge passed")
if verdict(answers(7, 6)) != 2: fail.append("pair: overall 1 under passed")

print(json.dumps({"failures": fail}))
