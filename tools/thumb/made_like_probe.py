"""What does "made like the channel" (made_like.py) respond to? One change at a time is applied to every one of the
channel's thumbnails (each scored by a model that never saw it) and to our thumbnails it failed; the table says how much
each change moves the score — the gate becomes instructions (owner, 2026-12-02: "diagnose it" — every route scored
0.38–0.58 and changes were being made blind).

  python -I tools/thumb/made_like_probe.py [ours.jpg …]   → data/referee/magnates-media-made-like-probe.json + a table
"""
import glob, io, json, os, sys
import numpy as np
from PIL import Image, ImageEnhance, ImageFilter, ImageOps

ROOT = os.getcwd()
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import made_like as ML
sys.path.insert(0, os.path.join(ROOT, "tools", "referee")); import thumb_crafts as T
OUT = os.path.join(ROOT, "data", "referee", "magnates-media-made-like-probe.json")


def jpeg(im, q):
    b = io.BytesIO(); im.save(b, "JPEG", quality=q); return Image.open(b).convert("RGB")


def smooth(im, r=4):
    """an airbrushed, AI-smooth surface: an edge-preserving blur (median then a soft blur on flat areas)"""
    return Image.blend(im, im.filter(ImageFilter.MedianFilter(5)).filter(ImageFilter.GaussianBlur(r / 2)), 0.7)


def grain(im, s=0.035):
    a = np.asarray(im).astype(np.float32) / 255
    a = np.clip(a + np.random.default_rng(1).normal(0, s, a.shape[:2] + (1,)), 0, 1)
    return Image.fromarray((a * 255).astype(np.uint8))


def red_grade(im):
    a = np.asarray(im).astype(np.float32) / 255; L = a.mean(-1, keepdims=True)
    return Image.fromarray((np.clip(L * np.array([1.4, 0.35, 0.25]) + 0.04, 0, 1) * 255).astype(np.uint8))


def zoom(im, f=1.3):
    w, h = im.size; cw, ch = int(w / f), int(h / f)
    return im.crop(((w - cw) // 2, (h - ch) // 2, (w - cw) // 2 + cw, (h - ch) // 2 + ch)).resize((w, h), Image.LANCZOS)


CHANGES = {
    "darker": lambda im: ImageEnhance.Brightness(im).enhance(0.65),
    "brighter": lambda im: ImageEnhance.Brightness(im).enhance(1.35),
    "flatter (contrast down)": lambda im: ImageEnhance.Contrast(im).enhance(0.7),
    "punchier (contrast up)": lambda im: ImageEnhance.Contrast(im).enhance(1.35),
    "desaturated": lambda im: ImageEnhance.Color(im).enhance(0.5),
    "oversaturated": lambda im: ImageEnhance.Color(im).enhance(1.6),
    "blurred": lambda im: im.filter(ImageFilter.GaussianBlur(2)),
    "sharpened": lambda im: im.filter(ImageFilter.UnsharpMask(3, 160, 2)),
    "airbrushed (AI-smooth)": smooth,
    "grain added": grain,
    "jpeg q30": lambda im: jpeg(im, 30),
    "soft (half size up)": lambda im: im.resize((im.width // 2, im.height // 2), Image.BILINEAR).resize(im.size, Image.BILINEAR),
    "one red grade": red_grade,
    "zoomed 1.3x": zoom,
    "mirrored": ImageOps.mirror,
}


def main():
    rep = json.load(open(ML.OUT))
    ch = T.films(T.CHANNEL)
    gen = [(b, p) for b, gl in ML.GENERATED.items() for g in gl for p in sorted(glob.glob(os.path.join(ROOT, g)))]
    Xc = ML.embed(ch); Xg = ML.embed([p for _, p in gen])
    # one model per held-out channel thumbnail (it never saw the picture it scores)
    from sklearn.linear_model import LogisticRegression
    X = np.vstack([Xc, Xg]); y = np.r_[np.ones(len(ch)), np.zeros(len(gen))]
    loo = []
    for i in range(len(ch)):
        keep = [j for j in range(len(X)) if j != i]
        loo.append(LogisticRegression(C=1.0, max_iter=5000, class_weight="balanced").fit(X[keep], y[keep]))
    sc = lambda m, e: float(m.predict_proba(e[None])[0, 1])
    base = np.array([sc(loo[i], Xc[i]) for i in range(len(ch))])
    ims = [Image.open(p).convert("RGB").resize((1280, 720), Image.LANCZOS) for p in ch]
    ours = [p for p in sys.argv[1:] if os.path.exists(p)]
    oims = [Image.open(p).convert("RGB").resize((1280, 720), Image.LANCZOS) for p in ours]
    obase = [ML.score(e, rep)[0] for e in ML.embed(ours)] if ours else []
    rows = {}
    for name, f in CHANGES.items():
        E = ML.embed_images([f(im) for im in ims])
        after = np.array([sc(loo[i], E[i]) for i in range(len(ch))])
        oa = [ML.score(e, rep)[0] for e in ML.embed_images([f(im) for im in oims])] if ours else []
        rows[name] = {"channelDelta": round(float(np.mean(after - base)), 3), "channelDeltaP10": round(float(np.percentile(after - base, 10)), 3),
                      "channelBelowBar": round(float(np.mean(after < rep["bar"])), 3), "oursAfter": [round(v, 3) for v in oa]}
    res = {"bar": rep["bar"], "channelBase": {"median": round(float(np.median(base)), 3), "belowBar": round(float(np.mean(base < rep["bar"])), 3)},
           "ours": {os.path.relpath(p, ROOT): round(v, 3) for p, v in zip(ours, obase)}, "changes": rows}
    tmp = OUT + ".tmp"; json.dump(res, open(tmp, "w"), indent=1); os.replace(tmp, OUT)
    print(f"channel (held out): median {np.median(base):.2f}, {np.mean(base < rep['bar']):.0%} under the bar {rep['bar']}")
    print(f"ours: {', '.join(f'{os.path.basename(p)} {v:.2f}' for p, v in zip(ours, obase))}")
    print(f"  {'change':26s} {'channel Δ':>9s} {'channel under bar':>18s}   ours after")
    for name, r in sorted(rows.items(), key=lambda kv: kv[1]["channelDelta"]):
        print(f"  {name:26s} {r['channelDelta']:+9.3f} {r['channelBelowBar']:17.0%}    {' '.join(f'{v:.2f}' for v in r['oursAfter'])}")


if __name__ == "__main__":
    main()
