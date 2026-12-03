"""Is this thumbnail a template of an earlier one of ours? (owner, 2026-12-03: "thumbnails concepts should always be unique and have zero
template look") How alike two pictures are laid out: where the subject is (its silhouette), where the light and dark masses are, and where
the colours sit. The bar is the channel's own: how alike its nearest pairs are among its newest 47.
  python -I tools/thumb/same_layout.py <new.jpg> [<earlier.jpg> …]     (default: every film's published thumbnail)"""
import glob, os, sys
import numpy as np
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [HERE, os.path.join(HERE, "..", "referee")]; ROOT = os.getcwd()


def look(p, mask):
    im = Image.open(p).convert("RGB").resize((48, 27), Image.BOX); a = np.asarray(im).astype(np.float32) / 255; L = a.mean(-1); z = lambda x: ((x - x.mean()) / (x.std() + 1e-6)).ravel()
    m = np.asarray(Image.open(mask).convert("L").resize((48, 27), Image.BOX)).astype(np.float32) / 255; return m.ravel(), z(L), z(a - a.mean(-1, keepdims=True))


def alike(x, y):
    """0–1: overlap of the two subjects' silhouettes, light and colour layouts together"""
    iou = np.minimum(x[0], y[0]).sum() / max(1e-6, np.maximum(x[0], y[0]).sum()); c = lambda u, v: max(0.0, float((u * v).mean())); return float((iou + c(x[1], y[1]) + c(x[2], y[2])) / 3)


def looks(paths):
    import thumb_crafts as T
    M = T.masks(paths); return {p: look(p, M[p]) for p in paths if p in M}


def bar(V, ch):
    C = [V[p] for p in ch if p in V]; return float(np.percentile([max(alike(a, b) for b in C if b is not a) for a in C], 90)), float(np.median([alike(C[i], C[j]) for i in range(len(C)) for j in range(i)]))


def ours_before(new):
    """our other films' thumbnails (a rebuild of the same film may look like it)"""
    import json
    job = new.split(os.sep + "out" + os.sep)[-1].split(os.sep)[0] if os.sep + "out" + os.sep in new else ""
    def version(j):
        try: return json.load(open(os.path.join(ROOT, "out", j, "job.json"))).get("versionOf")
        except (OSError, ValueError): return None
    out = []
    for p in sorted(glob.glob(os.path.join(ROOT, "out", "*", "thumbnail_16x9.jpg"))):
        j = os.path.basename(os.path.dirname(p))
        if j != job and version(job) != j and version(j) != job: out.append(p)
    return out


def template_of(new):
    """[(how alike, which)] for every earlier thumbnail of ours this one repeats, and the channel's own bar"""
    import refs
    new = os.path.abspath(new); old, ch = ours_before(new), refs.current(); V = looks(ch + [new] + old); b, _ = bar(V, ch)
    return [(round(alike(V[new], V[p]), 2), os.path.relpath(p, ROOT)) for p in old if p in V and alike(V[new], V[p]) > b], b


if __name__ == "__main__":
    import refs
    new = os.path.abspath(sys.argv[1]); old = [os.path.abspath(p) for p in sys.argv[2:]] or ours_before(new); ch = refs.current(); V = looks(ch + [new] + old); b, typical = bar(V, ch)
    print(f"the channel's own: typical pair {typical:.2f}, its most alike tenth {b:.2f} (the bar)"); bad = 0
    for p in old:
        if p in V: s = alike(V[new], V[p]); bad += s > b; print(f"  {s:.2f} {'TEMPLATE' if s > b else 'different'}  {os.path.relpath(p, ROOT)}")
    sys.exit(2 if bad else 0)
