"""Thumbnail crafts: every measurable craft of a thumbnail, the same function on the channel's thumbnails and on ours,
against the channel's own range (owner, 2026-12-02: "do we have all the thumbnail craft of the style reference and how to
match it?" — the platform had one overall taste score and a few facts in prose; nothing checked a thumbnail craft by craft).

  python -I tools/referee/thumb_crafts.py build                 channel bands → data/referee/magnates-media-thumb-crafts.json
  python -I tools/referee/thumb_crafts.py check <thumb.jpg> [--json]

Measures (each with its definition in WHY; where = the boxes or faces behind the number):
  words, text_h, text_area, text_x, text_top, legible_feed, boxed_text      (on-device OCR: the gate's text reader)
  faces, face_h, face_x, face_top                                           (MTCNN, the likeness detector; p ≥ 0.95, ≥ 6 % tall)
  sat, luma, contrast, colourfulness, top_hue_share, hues, warm_share      (pixels, 320×180)
The bar: a measure is outside when ours leaves the channel's 10–90 % band; a thumbnail passes when it has no more measures
outside than the channel's own thumbnails have (leave one out: allowedOutside) and nothing beyond the channel's whole range.
"""
import glob, json, os, re, subprocess, sys
import numpy as np
from PIL import Image

ROOT = os.getcwd()
VERSION = 6   # bump when a measure changes, so cached measurements are retaken
OUT = os.path.join(ROOT, "data", "referee", "magnates-media-thumb-crafts.json")
OCR = os.path.join(ROOT, "data", ".cache", "ocr", "ocr")
CROPS = os.path.join(ROOT, "data", ".cache", "thumb-crafts", "faces")
FACE_PY = os.environ.get("OPUMIA_FACE_PY", os.path.expanduser("~/.opumia/face-venv/bin/python"))
CHANNEL = "MagnatesMedia"; OTHERS = ["Logically Answered", "Modern MBA", "How Money Works", "Moon"]

WHY = {
    "words": "words on the thumbnail (OCR, words of 2+ letters)",
    "text_h": "height of the biggest line of text, share of the frame height",
    "text_area": "share of the frame covered by text boxes",
    "text_x": "horizontal centre of the biggest text (0 left, 1 right)",
    "text_top": "top edge of the biggest text (0 top, 1 bottom)",
    "legible_feed": "1 when the biggest text is ≥ 7 px tall at feed size (180 px wide)",
    "boxed_text": "1 when any line of text sits on a solid block of colour (a box): the ring just outside its letters is one flat colour",
    "faces": "faces of 6 %+ of the frame height (MTCNN, p ≥ 0.95)",
    "face_h": "height of the biggest face, share of the frame height (0 = none)",
    "face_x": "horizontal centre of the biggest face (0.5 when none)",
    "face_top": "top edge of the biggest face (0 top; 0.5 when none)",
    "sat": "mean saturation (HSV)",
    "luma": "mean brightness",
    "contrast": "standard deviation of brightness",
    "colourfulness": "Hasler–Süsstrunk colourfulness (rg/yb opponent spread)",
    "top_hue_share": "share of saturated pixels in the single most common 30° hue",
    "hues": "30° hues holding ≥ 10 % of the saturated pixels",
    "warm_share": "share of saturated pixels that are red, orange or yellow",
    "detail": "mean absolute Laplacian of brightness at 640×360 — the painted, retouched 'crunch' over the whole picture",
    "face_detail": "mean absolute Laplacian inside the biggest face, scaled to 256 px tall — retouch on the hero (0 = no face)",
    "face_sharp": "Laplacian variance of the biggest face at its own pixel size, per pixel of face height — a soft, low-resolution source reads low",
    "depth": "face detail over the detail of the ring around it (2–3× the face box): a sharp hero over a softer world (1 = no face)",
    "rim": "brightness + saturation of a thin band just outside the face box minus the band beyond it — a glow or rim light around the hero",
    "clash": "share of the second of two dominant hues at least 120° apart (complementary colours fighting), 0 when there is no such pair",
    "text_flat": "share of the biggest text's box held by its two most common brightness levels — flat graphic lettering high, chrome, gold or 3D low",
    "edge_halo": "brightness of a ring 2–8 px outside the subject's outline minus a ring 14–30 px out — an outer glow hugging a cut-out",
    "edge_fringe": "share of the outline whose colour belongs to neither the subject nor the world beside it (a purple or green fringe)",
    "edge_jump": "the outline's gradient over the picture's own strong edges — a cut-out pasted on rather than lit into its world",
    "light_match": "difference in warm-minus-cool between the subject's outer pixels and the world just outside (lit by its world when low)",
    "crop_side": "share of the left, right and top frame edges the subject is cut by",
    "overlay_fire": "share of the subject's body (face excluded) under fire-coloured texture",
    "mouth_open": "dark share inside the mouth between its corners (shouting, screaming)",
    "text_grad": "brightness spread inside the biggest text's letters (chrome, 3D or gradient vs a flat fill)",
    "text_stroke": "contrast between the biggest text's letters and a 3 px ring round them (an outline or shadow)",
    "text_glow": "brightness of a 4–12 px ring round the letters over the text's surround (a glow)",
    "segments": "distinct colour regions of 0.5 %+ of the frame",
    "painted": "SigLIP 2: painted / retouched artwork minus photograph (cosine difference)",
    "seamless": "SigLIP 2: one unified, polished scene minus a collage of pasted cut-outs (cosine difference)",
    "device": "SigLIP 2: red arrows or circles minus none (cosine difference)",
    "busy": "SigLIP 2: busy collage minus a simple composition (cosine difference)",
    "face_grain": "fine texture in the flat skin of the face at 256 px face height (an AI-smooth face has almost none)",
    "ai_smooth": "SigLIP 2: smooth AI render minus hand-retouched painting (cosine difference)",
    "noise_spread": "interquartile range of log fine-noise over 32-px tiles: a collage mixes sources, one generated picture has one texture",
    "hue_spread": "share of 32-px tiles whose main colour differs from the frame's (one grade over everything reads low)",
    "collage": "SigLIP 2: collage of photo cut-outs minus one generated painting (cosine difference)",
    "expression": "SigLIP 2 probability that the biggest face is intense (screaming, furious, shocked, sneering) rather than calm (0.5 = no face)",
}
# measured and reported, never a pass/fail band: expression is unproven (2026-12-02, seven known faces: the shouting LeWeb
# photo of Kalanick read calmest, 0.17, a calm painted Nestlé face 0.74 — SigLIP 2's prompts read painted vs photographic,
# not the emotion). A measure joins the bands only once it separates known cases.
# the measures added 2026-12-02 count only once craft_calibrate.py proves they separate the channel from ours
NEW = ["edge_halo", "edge_fringe", "edge_jump", "light_match", "crop_side", "overlay_fire", "mouth_open", "text_grad",
       "text_stroke", "text_glow", "segments", "painted", "seamless", "device", "busy", "face_grain", "ai_smooth", "noise_spread", "hue_spread", "collage"]
PROOF = os.path.join(ROOT, "data", "referee", "magnates-media-thumb-crafts-proof.json")
_proven = set(json.load(open(PROOF)).get("proven", [])) if os.path.exists(PROOF) else set()
# where the face sits and whether words have a box is layout: every film has its own (owner, 2026-12-03). Counted, they pushed each thumbnail to the same centred face
LAYOUT = {"face_x", "face_h", "face_top", "boxed_text"}
ADVISORY = {"expression"} | LAYOUT | {k for k in NEW if k not in _proven}
KEYS = [k for k in WHY if k not in ADVISORY]
ALL = list(WHY)


def ocr(paths):
    rows = {}
    for i in range(0, len(paths), 40):
        r = subprocess.run([OCR, *paths[i:i + 40]], capture_output=True, text=True).stdout
        for l in r.splitlines():
            try: j = json.loads(l); rows[j["file"]] = j["boxes"]
            except Exception: pass
    return rows


def faces(paths):
    rows = {}
    for i in range(0, len(paths), 40):
        r = subprocess.run([FACE_PY, "-I", os.path.join(ROOT, "tools", "thumb", "faces.py"), *paths[i:i + 40]], capture_output=True, text=True).stdout
        for l in r.splitlines():
            try: j = json.loads(l); rows[j["file"]] = [x for x in j["faces"] if x["p"] >= 0.95 and x["box"][3] - x["box"][1] >= 0.06]
            except Exception: pass
    return rows


MASKS = os.path.join(ROOT, "data", ".cache", "thumb-crafts", "masks")


def name_of(p): return re.sub(r"[^A-Za-z0-9]+", "_", os.path.abspath(p))[-120:]


def masks(paths):
    """subject masks (BiRefNet, tools/thumb/masks.ts), cached by path; a changed file gets a new mask (mtime in the name)"""
    os.makedirs(MASKS, exist_ok=True)
    key = {p: f"{name_of(p)}_{int(os.path.getmtime(p))}" for p in paths}
    todo = [p for p in paths if not os.path.exists(os.path.join(MASKS, key[p] + ".png"))]
    for i in range(0, len(todo), 30):
        subprocess.run(["npx", "tsx", os.path.join(ROOT, "tools", "thumb", "masks.ts"), MASKS, *[f"{p}::{key[p]}" for p in todo[i:i + 30]]], capture_output=True, text=True, cwd=ROOT)
    return {p: os.path.join(MASKS, key[p] + ".png") for p in paths if os.path.exists(os.path.join(MASKS, key[p] + ".png"))}


def probes(paths):
    py = os.environ.get("OPUMIA_PY", os.path.expanduser("~/lechi_tts/venv/bin/python"))
    out = {}
    for i in range(0, len(paths), 60):
        r = subprocess.run([py, "-I", os.path.join(ROOT, "tools", "thumb", "style_probe.py"), *paths[i:i + 60]], capture_output=True, text=True)
        for l in r.stdout.splitlines():
            try: j = json.loads(l); out[j.pop("file")] = j
            except Exception: pass
        if len(out) < min(len(paths), i + 60): raise SystemExit(f"style probe failed: {r.stderr[-300:]}")
    return out


def boxed(im, b):
    """a solid block behind the text: the thin ring just outside the letters' box is one flat colour (over a photo it
    varies). A tight text box is half glyphs, so the inside cannot tell (2026-12-02: a white caption box read 0.39)"""
    W, H = im.size
    x0, y0, x1, y1 = b["x0"] * W, b["y0"] * H, b["x1"] * W, b["y1"] * H
    h = y1 - y0
    if x1 - x0 < 8 or h < 4: return 0
    px, py = 0.03 * W, 0.22 * h
    X0, Y0, X1, Y1 = int(max(0, x0 - px)), int(max(0, y0 - py)), int(min(W, x1 + px)), int(min(H, y1 + py))
    a = np.asarray(im.crop((X0, Y0, X1, Y1)).convert("L")).astype(np.float32) / 255
    m = np.ones_like(a, bool); m[int(y0 - Y0) + 1:int(y1 - Y0) - 1, int(x0 - X0) + 1:int(x1 - X0) - 1] = False
    ring = a[m]
    if ring.size < 50: return 0
    med = np.median(ring)
    return int((np.abs(ring - med) < 0.08).mean() > 0.85)


def lap(a):
    a = a.astype(np.float32)
    return np.abs(4 * a[1:-1, 1:-1] - a[:-2, 1:-1] - a[2:, 1:-1] - a[1:-1, :-2] - a[1:-1, 2:])


def expressions(crops):
    py = os.environ.get("OPUMIA_PY", os.path.expanduser("~/lechi_tts/venv/bin/python"))
    p = subprocess.run([py, "-I", os.path.join(ROOT, "tools", "thumb", "expression.py"), *crops], capture_output=True, text=True)
    out = {}
    for l in p.stdout.splitlines():
        try: j = json.loads(l); out[j["file"]] = j["intense"]
        except Exception: pass
    # never a silent 0.5 for every face (2026-12-02: the model failed to load and the whole band read 0.500)
    if crops and len(out) < len(crops): raise SystemExit(f"expression measure failed on {len(crops) - len(out)} of {len(crops)} faces: {p.stderr[-300:]}")
    return out


def plus(im, f0, boxes, big, hist, satm_any):
    """the crafts the blind judges named that the statistics above cannot see"""
    W, H = im.size
    g = np.asarray(im.convert("L")).astype(np.float32) / 255
    g640 = np.asarray(im.resize((640, 360)).convert("L")).astype(np.float32) / 255
    m = {"detail": round(float(lap(g640).mean()), 4)}
    if f0:
        x0, y0, x1, y1 = int(f0[0] * W), int(f0[1] * H), int(f0[2] * W), int(f0[3] * H)
        face = g[max(0, y0):y1, max(0, x0):x1]
        fh = max(1, y1 - y0)
        f256 = np.asarray(Image.fromarray((face * 255).astype(np.uint8)).resize((max(8, int(face.shape[1] * 256 / fh)), 256))).astype(np.float32) / 255
        m["face_detail"] = round(float(lap(f256).mean()), 4)
        m["face_sharp"] = round(float(lap(face).var() * 1000 / fh), 4)
        cx, cy, w, h = (x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0
        def ring(a, b):
            Y, X = np.mgrid[0:H, 0:W]; dx, dy = np.abs(X - cx) / (w / 2), np.abs(Y - cy) / (h / 2); d = np.maximum(dx, dy)
            return (d >= a) & (d < b)
        L = lap(g); Lp = np.pad(L, 1)
        r2 = ring(2.0, 3.0)
        m["depth"] = round(float(lap(face).mean() / max(1e-4, Lp[r2].mean())), 3) if r2.any() else 1.0
        hsv = np.asarray(im.convert("HSV")).astype(np.float32) / 255
        v = g + hsv[..., 1]
        near, far = ring(1.05, 1.35), ring(1.6, 2.2)
        m["rim"] = round(float(v[near].mean() - v[far].mean()), 4) if near.any() and far.any() else 0.0
    else:
        m.update({"face_detail": 0.0, "face_sharp": 0.0, "depth": 1.0, "rim": 0.0})
    order = np.argsort(hist)[::-1]
    a, b = int(order[0]), int(order[1])
    dist = min(abs(a - b), 12 - abs(a - b)) * 30
    m["clash"] = round(float(hist[b]) if satm_any and dist >= 120 and hist[b] >= 0.08 else 0.0, 4)
    if big:
        bx = g[int(big["y0"] * H):int(big["y1"] * H), int(big["x0"] * W):int(big["x1"] * W)]
        if bx.size > 50:
            q = np.bincount(np.clip((bx * 15).astype(int), 0, 15).ravel(), minlength=16)
            m["text_flat"] = round(float(np.sort(q)[-2:].sum() / q.sum()), 4)
        else: m["text_flat"] = 0.0
    else: m["text_flat"] = 0.0
    return m


def measure(paths):
    T, Fc, Mk, Pr = ocr(paths), faces(paths), masks(paths), probes(paths)
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import thumb_more
    out, crops = {}, {}
    for p in paths:
        im = Image.open(p).convert("RGB")
        small = np.asarray(im.resize((320, 180))).astype(np.float32) / 255
        hsv = np.asarray(im.resize((320, 180)).convert("HSV")).astype(np.float32) / 255
        r, g, b_ = small[..., 0], small[..., 1], small[..., 2]
        lum = 0.299 * r + 0.587 * g + 0.114 * b_
        rg, yb = r - g, 0.5 * (r + g) - b_
        colourful = float(np.sqrt(rg.std() ** 2 + yb.std() ** 2) + 0.3 * np.sqrt(rg.mean() ** 2 + yb.mean() ** 2))
        satm = hsv[..., 1] > 0.35
        hue = (hsv[..., 0][satm] * 360) % 360
        hist = np.bincount((hue // 30).astype(int), minlength=12)[:12] / max(1, satm.sum())
        boxes = [x for x in T.get(p, []) if len(re.sub(r"[^A-Za-z]", "", x.get("text", ""))) >= 2]
        words = sum(len([w for w in x["text"].split() if len(re.sub(r"[^A-Za-z0-9]", "", w)) >= 2]) for x in boxes)
        big = max(boxes, key=lambda x: x["y1"] - x["y0"]) if boxes else None
        def warm(f):
            """an engraved banknote portrait (greenish grey, no colour) is not a hero face (hand Uber d2: Franklin on a
            flying bill was read as the hero and failed face_x, face_top and face_sharp)"""
            W_, H_ = im.size; b = f["box"]
            c = np.asarray(im.crop((int(b[0] * W_), int(b[1] * H_), int(b[2] * W_), int(b[3] * H_))).convert("RGB")).reshape(-1, 3).astype(np.float32)
            if not c.size: return True
            r, g, b_ = c.mean(0); sat = (c.max(1) - c.min(1)).mean() / 255
            return not ((sat < 0.18 and g >= r) or g > r * 1.05)   # grey engraving, or green ink: never skin
        fs = sorted([f for f in Fc.get(p, []) if warm(f)], key=lambda x: x["box"][3] - x["box"][1], reverse=True)
        f0 = fs[0]["box"] if fs else None
        m = {
            "words": words,
            "text_h": round(big["y1"] - big["y0"], 4) if big else 0.0,
            "text_area": round(sum((x["x1"] - x["x0"]) * (x["y1"] - x["y0"]) for x in boxes), 4),
            "text_x": round((big["x0"] + big["x1"]) / 2, 3) if big else 0.5,
            "text_top": round(big["y0"], 3) if big else 0.5,
            "legible_feed": int(bool(big) and (big["y1"] - big["y0"]) * 101 >= 7),
            "boxed_text": int(any(boxed(im, x) for x in boxes)),
            "faces": len(fs),
            "face_h": round(f0[3] - f0[1], 4) if f0 else 0.0,
            "face_x": round((f0[0] + f0[2]) / 2, 3) if f0 else 0.5,
            "face_top": round(f0[1], 3) if f0 else 0.5,
            "sat": round(float(hsv[..., 1].mean()), 4), "luma": round(float(lum.mean()), 4), "contrast": round(float(lum.std()), 4),
            "colourfulness": round(colourful, 4), "top_hue_share": round(float(hist.max()) if satm.any() else 0.0, 4),
            "hues": int((hist >= 0.10).sum()), "warm_share": round(float(hist[[0, 1, 11]].sum() + hist[2] * 0.5), 4),
        }
        m.update(plus(im, f0, boxes, big, hist, bool(satm.any())))
        m.update(thumb_more.more(im, Image.open(Mk[p]) if p in Mk else None, fs[0] if fs else None, big))
        m.update({k: Pr[p][k] for k in ("painted", "seamless", "device", "busy", "ai_smooth", "collage")})
        m["made_like"] = Pr[p].get("made_like")
        if f0:
            W_, H_ = im.size; pad = 0.25
            crop = im.crop((int(max(0, f0[0] - pad * (f0[2] - f0[0])) * W_), int(max(0, f0[1] - pad * (f0[3] - f0[1])) * H_), int(min(1, f0[2] + pad * (f0[2] - f0[0])) * W_), int(min(1, f0[3] + pad * (f0[3] - f0[1])) * H_)))
            cf = os.path.join(CROPS, re.sub(r"[^A-Za-z0-9]+", "_", p)[-90:] + ".jpg"); os.makedirs(CROPS, exist_ok=True); crop.save(cf, quality=92); crops[p] = cf
        where = {"words": [x["text"] for x in boxes][:8], "text_h": [big["text"]] if big else [], "boxed_text": [x["text"] for x in boxes if boxed(im, x)],
                 "faces": [x["box"] for x in fs][:4], "face_h": [f0] if f0 else [], "top_hue_share": [f"{int(np.argmax(hist)) * 30}°"]}
        out[p] = {"m": m, "where": where}
    E = expressions(list(crops.values())) if crops else {}
    for p in out: out[p]["m"]["expression"] = round(float(E.get(crops.get(p), 0.5) if crops.get(p) else 0.5), 4)
    return out


def films(channel):
    if channel == CHANNEL:   # how it makes them now (2026-12-03): its reference films stop in mid-2023 and the look has moved on
        sys.path.insert(0, os.path.join(ROOT, "tools", "thumb")); import refs
        return refs.current()
    return sorted(glob.glob(os.path.join(ROOT, "Reference", channel, "*", "thumbnail.jpg")))


def band(vals):
    v = np.array(vals, dtype=float); return {"p10": float(np.percentile(v, 10)), "p50": float(np.median(v)), "p90": float(np.percentile(v, 90)), "min": float(v.min()), "max": float(v.max())}


def outside(m, B): return [k for k in KEYS if not (B[k]["p10"] - 1e-9 <= m[k] <= B[k]["p90"] + 1e-9)]


def build():
    ch = films(CHANNEL); oth = [f for c in OTHERS for f in films(c)]
    M = measure(ch + oth)
    chm = [M[f]["m"] for f in ch if f in M]
    B = {k: band([m[k] for m in chm]) for k in ALL}
    other = {k: float(np.median([M[f]["m"][k] for f in oth if f in M])) for k in ALL}
    cache = os.path.join(ROOT, "data", ".cache", "thumb-crafts", "measures.json")
    json.dump({f: M[f]["m"] for f in M}, open(cache, "w"), default=float)   # for craft_calibrate.py
    # leave one out: how many measures does each channel thumbnail have outside the band of the others?
    counts = []
    for i in range(len(chm)):
        rest = chm[:i] + chm[i + 1:]
        Bi = {k: band([m[k] for m in rest]) for k in KEYS}
        counts.append(len(outside(chm[i], Bi)))
    allowed = int(np.percentile(counts, 90))
    rep = {"channel": CHANNEL, "thumbnails": len(chm), "others": len(oth), "band": B, "otherMedian": other, "outsideCounts": counts, "allowedOutside": allowed, "why": WHY}
    tmp = OUT + ".tmp"; json.dump(rep, open(tmp, "w"), indent=1); os.replace(tmp, OUT)
    print(f"{len(chm)} channel thumbnails, {len(oth)} others; allowed outside {allowed} (leave-one-out counts p50 {np.median(counts):.0f}, max {max(counts)})")
    for k in ALL: print(f"  {k:14s}{' (advisory)' if k in ADVISORY else ''} channel {B[k]['p10']:.3f}–{B[k]['p90']:.3f} (median {B[k]['p50']:.3f})   other channels' median {other[k]:.3f}")


def check(p, as_json):
    rep = json.load(open(OUT)); B = rep["band"]
    r = measure([p])[p]; m = r["m"]
    out = outside(m, B); extreme = [k for k in KEYS if m[k] < B[k]["min"] - 1e-9 or m[k] > B[k]["max"] + 1e-9]
    # an unpainted photo pasted into a scene: both under the channel's lowest tenth (6 % of its own, leave one out; 2026-12-03: a real-photo
    # composite passed every band and was picked out at full size as "a flat cut-out")
    pasted = all(m[k] < B[k]["p10"] for k in ("painted", "seamless"))
    ok = len(out) <= rep["allowedOutside"] and not extreme and not pasted
    # made like the channel (tools/thumb/made_like.py): a learned measure validated on generation batches it never saw
    ML = os.path.join(ROOT, "data", "referee", "magnates-media-made-like.json")
    made = json.load(open(ML)) if os.path.exists(ML) else None
    made_ok = not made or m.get("made_like") is None or m["made_like"] >= made["bar"]
    # advisory, NOT a gate (2026-12-02 diagnosis, tools/thumb/made_like_probe.py): it passed 94 % of the other four
    # channels' thumbnails and failed only Uber pictures — trained against Uber-only negatives it learned the topic
    if made and made.get("gate"): ok = ok and made_ok
    comp = json.load(open(PROOF)).get("composite") if os.path.exists(PROOF) else None
    like, pulls = None, []
    if comp:
        x = (np.array([m[k] if np.isfinite(m.get(k, np.nan)) else comp["median"][k] for k in comp["features"]]) - np.array(comp["mean"])) / np.array(comp["std"])
        z = x * np.array(comp["coef"]); like = float(1 / (1 + np.exp(-(z.sum() + comp["bias"]))))
        pulls = [comp["features"][i] for i in np.argsort(z)[:4] if z[i] < -0.15]
        ok = ok and like >= comp["bar"]
    sys.path.insert(0, os.path.join(ROOT, "tools", "thumb")); import verdicts, same_layout, same_elements
    copies, _ = same_layout.template_of(p); reps, _, _ = same_elements.repeated(p); reps_ = [', '.join(k) + ' (already in ' + q + ')' for q, k in reps]; ok = ok and not copies and not reps_   # every film its own idea and layout, as much as the channel varies its own
    verdicts.record("crafts", ok, {"outside": out, "extreme": extreme, "pasted": pasted, "channelLikeness": like, "bar": comp["bar"] if comp else None, "madeLike": m.get("made_like"), "repeats": [*[x[1] for x in copies], *reps_]}, file=p, tells=[f"{k} outside the channel's band" for k in out])
    res = {"pass": ok, "pasted": pasted, "templateOf": [x[1] for x in copies], "repeats": reps_, "madeLike": m.get("made_like"), "madeLikeBar": made["bar"] if made else None, "channelLikeness": like, "likenessBar": comp["bar"] if comp else None, "pulledDownBy": pulls, "outside": out, "extreme": extreme, "allowed": rep["allowedOutside"], "measures": m, "where": r["where"],
           "gaps": [{"measure": k, "why": WHY[k], "ours": m[k], "channel": B[k], "otherMedian": rep["otherMedian"][k], "where": r["where"].get(k, [])} for k in out]}
    if as_json: print(json.dumps(res, default=lambda o: o.item() if hasattr(o, "item") else str(o)))
    else:
        for k in ALL:
            if k not in B: continue
            flag = "OUT " if k in out else ("adv " if k in ADVISORY else "    ")
            print(f"{flag}{k:14s} ours {m[k]:<8} channel {B[k]['p10']:.3f}–{B[k]['p90']:.3f} (median {B[k]['p50']:.3f}){'  ← ' + WHY[k] if k in out else ''}{'  at ' + str(r['where'].get(k)) if k in out and r['where'].get(k) else ''}")
        if comp: print(f"channel-likeness {like:.2f} (bar {comp['bar']:.2f}, the channel's lower quarter; its median {np.median(comp['channelLoo']):.2f}; leave-one-film-out AUC {comp['looAuc']:.2f}){'  — pulled down by ' + ', '.join(pulls) if pulls else ''}")
        print(f"{'PASS' if ok else 'FAIL'} thumbnail crafts: {len(out)} outside the channel's 10–90 % band (its own thumbnails: at most {rep['allowedOutside']}){'; beyond its whole range: ' + ', '.join(extreme) if extreme else ''}{'; an unpainted photo pasted into the scene' if pasted else ''}{'; A TEMPLATE of ' + ', '.join(x[1] for x in copies) if copies else ''}{'; REPEATS ' + '; '.join(reps_) if reps_ else ''}")
    sys.exit(0 if ok else 2)


if __name__ == "__main__":
    if sys.argv[1] == "build": build()
    else: check(sys.argv[2], "--json" in sys.argv)
