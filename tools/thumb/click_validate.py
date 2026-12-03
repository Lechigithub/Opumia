"""Does a judge's "how much would you want to click this?" mean anything? The channel's own films are the test: judges
rate each of its thumbnails (as the picture, or as the recipe card the idea check uses) without knowing how the film
did, and the ratings are compared with each film's age-adjusted views (tools/thumb/recipes.py). Only a judge whose
ratings track real performance may rank our concepts; otherwise ranking falls back to the channel's performance data.

  python -I tools/thumb/click_validate.py build <out_dir> [--seed N]     → cards/ (CARDS.md) and pictures/ (P01.jpg …)
  python -I tools/thumb/click_validate.py score <out_dir> <answer> …     (answers named cards_*.md or pictures_*.md)
  → data/referee/magnates-media-click-judge.json: Spearman per judge and of the median, with a permutation p-value

Judge with no API key (subagents). Their ratings are of 36 long films; a short's views are not comparable.
"""
import json, os, random, re, sys
import numpy as np
from PIL import Image

ROOT = os.getcwd()
RECIPES = os.path.join(ROOT, "data", "referee", "magnates-media-thumb-recipes.json")
OUT = os.path.join(ROOT, "data", "referee", "magnates-media-click-judge.json")
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from idea_blind import card

BRIEF_CARDS = """You are a YouTube packaging expert. CARDS.md in this folder describes {n} documentary thumbnails in words, each
with its video title (C01 … C{n:02d}). For each: how much would a typical viewer of business documentaries want to click
it in their feed, from 1 (scroll past) to 10 (must click)? Use the whole scale: spread your ratings, rank them
against each other. Judge the idea, the title and how they play together. Use nothing else — no other file, folder
or search. End with exactly one JSON object: {{"click": {{"C01": n, "C02": n, …}}}}
"""
BRIEF_PICTURES = """You are a YouTube packaging expert. This folder holds {n} documentary thumbnails, P01.jpg … P{n:02d}.jpg (no
titles). Look at each one with the Read tool and imagine it small in a feed. For each: how much would a typical viewer
of business documentaries want to click it, from 1 (scroll past) to 10 (must click)? Use the whole scale: spread your
ratings, rank them against each other. Use nothing else — no other file, folder or search.
End with exactly one JSON object: {{"click": {{"P01": n, "P02": n, …}}}}
"""


def films():
    return [r for r in json.load(open(RECIPES))["recipes"] if r.get("performance") is not None]


def build(out, seed):
    R = films(); rnd = random.Random(seed); order = list(range(len(R))); rnd.shuffle(order)
    cd, pd = os.path.join(out, "cards"), os.path.join(out, "pictures"); os.makedirs(cd, exist_ok=True); os.makedirs(pd, exist_ok=True)
    key = {"cards": {}, "pictures": {}}
    lines = []
    for k, i in enumerate(order):
        r = R[i]; c = f"C{k + 1:02d}"; key["cards"][c] = r["id"]
        lines.append(f"## {c}\n{card(r, r['title'])}")
    open(os.path.join(cd, "CARDS.md"), "w").write("\n\n".join(lines) + "\n")
    open(os.path.join(cd, "JUDGE.md"), "w").write(BRIEF_CARDS.format(n=len(R)))
    order2 = list(range(len(R))); rnd.shuffle(order2)
    for k, i in enumerate(order2):
        r = R[i]; p = f"P{k + 1:02d}"; key["pictures"][p] = r["id"]
        Image.open(os.path.join(ROOT, r["file"])).convert("RGB").resize((960, 540)).save(os.path.join(pd, f"{p}.jpg"), quality=88)
    open(os.path.join(pd, "JUDGE.md"), "w").write(BRIEF_PICTURES.format(n=len(R)))
    json.dump(key, open(os.path.join(out, "key.json"), "w"), indent=1)
    print(f"{len(R)} films: {cd} (cards) and {pd} (pictures); key {out}/key.json")


def spearman(a, b):
    ra, rb = np.argsort(np.argsort(a)), np.argsort(np.argsort(b))
    return float(np.corrcoef(ra, rb)[0, 1])


def score(out, answers):
    key = json.load(open(os.path.join(out, "key.json"))); perf = {r["id"]: r["performance"] for r in films()}
    rep = {}
    for kind in ("cards", "pictures"):
        A = [json.loads(re.findall(r"\{.*\}", open(a).read(), re.S)[-1])["click"] for a in answers if os.path.basename(a).startswith(kind)]
        if not A: continue
        ids = list(key[kind]); y = np.array([perf[key[kind][i]] for i in ids])
        per = [spearman(np.array([float(a.get(i, np.nan)) for i in ids]), y) for a in A]
        med = np.median(np.array([[float(a.get(i, np.nan)) for i in ids] for a in A]), axis=0)
        rho = spearman(med, y)
        rng = np.random.default_rng(0); null = [spearman(med, rng.permutation(y)) for _ in range(5000)]
        p = float(np.mean([n >= rho for n in null]))
        useful = rho >= 0.3 and p < 0.05
        rep[kind] = {"judges": len(A), "perJudge": [round(r, 3) for r in per], "median": round(rho, 3), "p": round(p, 4), "useful": useful}
        print(f"{kind:8s}: {len(A)} judges, Spearman with real performance per judge {', '.join(f'{r:+.2f}' for r in per)}; "
              f"their median {rho:+.2f} (p {p:.3f}) → {'USEFUL for ranking' if useful else 'NOT useful — rank by the channel data instead'}")
    tmp = OUT + ".tmp"; json.dump(rep, open(tmp, "w"), indent=1); os.replace(tmp, OUT)


if __name__ == "__main__":
    a = sys.argv
    if a[1] == "build": build(a[2], int(a[a.index("--seed") + 1]) if "--seed" in a else 3)
    else: score(a[2], a[3:])
