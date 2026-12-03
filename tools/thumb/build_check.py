"""How a thumbnail is lit and laid out, against the channel's newest 24 (its present way of building them). Light and skin apply to any thumbnail; face size and
place only when the film's own idea is one centred face (never a reason to make it one):
  python -I tools/thumb/build_check.py <thumb.jpg> …
2026-12-03: hand Uber's versions were judged on finish while the build itself was wrong — a face a fifth too small and off centre, and skin
textured evenly where the channel's burns to white and falls to black over smooth skin."""
import os, sys
import numpy as np
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [HERE, os.path.join(HERE, "..", "referee")]
WHAT = {"face height": "the face's height, share of the frame", "face x": "its centre, 0.5 = the middle", "face white": "burnt-out highlights on the face (depends on skin tone: never a reason to lighten anyone)", "face black": "deep shadow on the face",
        "flat skin": "share of the face with no texture at all", "corners": "corner brightness against the centre (a vignette is under 1)", "white": "pure white in the picture"}


def measure(p, faces):
    L = np.asarray(Image.open(p).convert("RGB").resize((1280, 720), Image.LANCZOS)).astype(float) @ [0.299, 0.587, 0.114]; s = L[::4, ::4]; h, w = s.shape
    Y, X = np.mgrid[0:h, 0:w]; r = np.hypot((X - w / 2) / (w / 2), (Y - h / 2) / (h / 2)); m = {"white": (L > 245).mean(), "corners": s[r > 1.15].mean() / max(1, s[r < 0.5].mean())}
    if faces:
        b = np.clip(max(faces, key=lambda x: x["box"][3] - x["box"][1])["box"], 0, 1); c = L[int(b[1] * 720):int(b[3] * 720), int(b[0] * 1280):int(b[2] * 1280)]
        m.update({"face white": (c > 235).mean(), "face black": (c < 25).mean(), "face height": b[3] - b[1], "face x": (b[0] + b[2]) / 2, "flat skin": (np.abs(np.diff(c, axis=1)) < 3).mean()})
    return m


if __name__ == "__main__":
    import refs, thumb_crafts as T
    ch, ours = refs.current(24), [os.path.abspath(p) for p in sys.argv[1:]]; F = T.faces(ch + ours); R = [measure(p, F.get(p)) for p in ch]; O = [measure(p, F.get(p)) for p in ours]
    for k, why in WHAT.items():
        v = [x[k] for x in R if k in x]; lo, mid, hi = np.percentile(v, 10), np.median(v), np.percentile(v, 90)
        print(f"{k:12s} channel {lo:.2f}–{hi:.2f} (middle {mid:.2f})  ours " + "  ".join("  –  " if k not in x else f"{x[k]:.2f}{'' if lo <= x[k] <= hi else '*'}" for x in O) + f"   {why}")
