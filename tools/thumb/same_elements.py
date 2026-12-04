"""Does this thumbnail reuse what is IN an earlier one of ours? (owner, 2026-12-03: "why do you always use money and fire … zero template, everything
planned and built from scratch and unique to the film"). same_layout.py compares positions only; this reads the things themselves: money, fire, blood, a
held-up object, a phone … An element is read by SigLIP on the whole picture and its quarters, against pictures without it; each reading's bar is fitted on the
channel's current thumbnails, whose contents are written down (recipes), and an element whose reading does not separate them is left out.
  python -I tools/thumb/same_elements.py build                       → data/referee/thumb-elements.json + how well each element is read
  python -I tools/thumb/same_elements.py <new.jpg> [<earlier.jpg> …] (default: our last 3 films' thumbnails)"""
import json, os, re, sys
import numpy as np
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [HERE]; ROOT = os.getcwd(); OUT = os.path.join(ROOT, "data", "referee", "thumb-elements.json"); LAST = 3
# element: what it looks like, and how the recipes' words name it
ELEMENTS = {
    "money": (["stacks of dollar bills", "a pile of cash", "banknotes flying through the air"], r"cash|money|dollar|bill"),
    "fire": (["flames and fire", "a burning fire", "an explosion with flames"], r"fire|flame|burning|explosion"),
    "blood": (["red blood dripping", "blood splatter", "blood stains"], r"blood"),
    "held object": (["a person holding up an object in their hand next to their face", "a hand holding an object towards the camera"], r"\b(hold|holds|holding|held|holding up)\b"),
    "phone": (["a hand holding a smartphone", "a smartphone screen"], r"phone"),
    "glowing eyes": (["a face with glowing red eyes", "glowing eyes"], r"(red|glowing|green)( glowing)? eyes"),
    "skulls": (["human skulls", "a skull"], r"skull"),
}
PLAIN = ["a picture", "a picture of a person", "a plain coloured background", "a company logo", "a portrait photo", "lettering on a background"]


def read(paths):
    """{path: {element: how strongly it shows}}"""
    import torch
    from transformers import AutoImageProcessor, AutoModel, GemmaTokenizerFast
    from transformers.utils import logging; logging.disable_progress_bar()
    N = "google/siglip2-so400m-patch14-384"; model = AutoModel.from_pretrained(N, local_files_only=True).eval(); proc = AutoImageProcessor.from_pretrained(N, local_files_only=True); tok = GemmaTokenizerFast.from_pretrained(N, local_files_only=True)
    v = lambda x: x if torch.is_tensor(x) else x.pooler_output; n = lambda x: x / x.norm(dim=-1, keepdim=True); out = {}
    with torch.no_grad():
        txt = lambda t: n(v(model.get_text_features(**tok([x.lower() for x in t], padding="max_length", max_length=64, return_tensors="pt")))); T = {k: txt(a) for k, (a, _) in ELEMENTS.items()}; P = txt(PLAIN)
        for p in paths:
            im = Image.open(p).convert("RGB").resize((1280, 720), Image.LANCZOS); crops = [im] + [im.crop((x, y, x + 640, y + 360)) for x in (0, 320, 640) for y in (0, 360)]
            e = n(v(model.get_image_features(**proc(images=crops, return_tensors="pt")))); base = (e @ P.T).mean(-1)
            out[p] = {k: float(((e @ t.T).max(-1).values - base).max()) for k, t in T.items()}
    return out


def build():
    R = [r for r in json.load(open(os.path.join(ROOT, "data", "referee", "magnates-media-thumb-recipes.json")))["recipes"] if os.path.exists(os.path.join(ROOT, r["file"]))]
    S = read([r["file"] for r in R]); rep = {}
    for k, (_, words) in ELEMENTS.items():
        y = np.array([bool(re.search(words, " ".join([r["twist_symbol"], r["idea_in_one_line"], r["how_made"], r["world"], *r["props"], *r["devices"]]).lower())) for r in R]); x = np.array([S[r["file"]][k] for r in R])
        if y.sum() < 3: print(f"{k:13s} only {y.sum()} examples: left out"); continue
        auc = float(np.mean([(a > b) + .5 * (a == b) for a in x[y] for b in x[~y]])); cuts = np.sort(x); bal = [((x[y] >= c).mean() + (x[~y] < c).mean()) / 2 for c in cuts]; c = float(cuts[int(np.argmax(bal))])
        ok = auc >= .85 and (x[~y] >= c).mean() <= .1; print(f"{k:13s} {y.sum():2d} of {len(y)}  AUC {auc:.2f}  bar {c:.3f}  finds {(x[y] >= c).mean():.0%}, false {(x[~y] >= c).mean():.0%}  {'kept' if ok else 'LEFT OUT'}")
        if ok: rep[k] = {"bar": c, "auc": round(auc, 3)}
    tmp = OUT + ".tmp"; json.dump(rep, open(tmp, "w"), indent=1); os.replace(tmp, OUT)


def before(new):
    import same_layout
    return sorted(same_layout.ours_before(os.path.abspath(new)), key=os.path.getmtime)[-LAST:]


def repeated(new, old=None):
    """[(which earlier thumbnail, [elements both show])], and what the new one shows"""
    B = json.load(open(OUT)); old = old or before(new); S = read([new, *old]); has = lambda p: {k for k, b in B.items() if S[p][k] >= b["bar"]}
    return [(os.path.relpath(p, ROOT), sorted(has(new) & has(p))) for p in old if has(new) & has(p)], sorted(has(new)), {os.path.relpath(p, ROOT): sorted(has(p)) for p in old}


if __name__ == "__main__":
    if sys.argv[1] == "build": build(); sys.exit(0)
    rep, has, olds = repeated(sys.argv[1], sys.argv[2:]); print(f"it shows: {', '.join(has) or 'none of the counted elements'}")
    for p, h in olds.items(): print(f"  {p}: {', '.join(h) or '–'}")
    for p, k in rep: print(f"REPEATS {p}: {', '.join(k)}")
    sys.exit(2 if rep else 0)
