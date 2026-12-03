"""The channel's thumbnail recipes: how each of its thumbnails was conceived and built (idea type, what everyone
recognises, the twist symbol, hero, logo, lettering, world, props, devices, palette, how it was made, how the parts
fuse), each with how its film performed. Owner, 2026-12-02: "do you know exactly how to create a click-worthy thumbnail
the way the reference would?" — the measures said how theirs look, not how they are conceived; this is the second half.

  python -I tools/thumb/recipes.py build <part.json> …      descriptions → data/referee/magnates-media-thumb-recipes.json
  python -I tools/thumb/recipes.py summary                  what the channel does, recipe by recipe, with performance
  python -I tools/thumb/recipes.py nearest "<story, angle>" [--n 5]   the channel's recipes nearest a story (the twin)
  python -I tools/thumb/recipes.py prior <concepts.json>   each concept's recipe choices scored by how the channel's own
                                                           films with the same choices performed (judges cannot rank by
                                                           click: tools/thumb/click_validate.py) — a prior, not a gate

Descriptions are made by vision describers from the pictures (scratchpad brief; a sample is checked by eye before use).
Only today's look (refs.py). Performance = views over the uploads around it; it guides choices, 50 films are too few to gate on.
"""
import glob, json, os, re, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import refs

ROOT = os.getcwd()
OUT = os.path.join(ROOT, "data", "referee", "magnates-media-thumb-recipes.json")


def films():
    """the channel's current thumbnails (refs.py), each with how it did against the uploads around it (log views minus the
    median of the 10 nearest in upload order: views keep growing with age)"""
    ix = refs.index(); v = np.log([max(1, x["views"]) for x in ix]); rows = {}
    for i, x in enumerate(ix):
        if x["order"] >= refs.OLD_LOOK: continue
        near = [j for j in range(max(0, i - 5), min(len(ix), i + 6)) if j != i]
        rows[x["id"]] = {"file": x["file"], "title": x["title"], "views": x["views"], "performance": round(float(v[i] - np.median(v[near])), 3)}
    return rows


def build(parts):
    F = films(); key = lambda t: re.sub(r"[^a-z0-9]", "", t.lower())[:22]; by = {key(f["title"]): i for i, f in F.items()}; R = {}
    for p in parts:
        j = json.load(open(p))
        for r in (j["recipes"] if isinstance(j, dict) else j):
            i = r["id"] if r["id"] in F else by.get(key(r.get("title") or ""))
            if i: R[i] = {**r, **F[i], "id": i, "seconds": 1500}
    missing = sorted(F[i]["title"] for i in set(F) - set(R))
    rep = {"channel": "MagnatesMedia", "recipes": [R[i] for i in F if i in R], "missing": missing}
    tmp = OUT + ".tmp"; json.dump(rep, open(tmp, "w"), indent=1); os.replace(tmp, OUT)
    print(f"{len(R)} recipes ({len(missing)} thumbnails not described: {missing}) → {os.path.relpath(OUT, ROOT)}")


def summary():
    R = json.load(open(OUT))["recipes"]
    def tab(name, key):
        groups = {}
        for r in R: groups.setdefault(key(r), []).append(r)
        print(f"\n{name}")
        for k, v in sorted(groups.items(), key=lambda kv: -len(kv[1])):
            perf = [r["performance"] for r in v if r["performance"] is not None]
            print(f"  {len(v):2d}  {str(k)[:60]:60s}  performance median {np.median(perf):+.2f}" if perf else f"  {len(v):2d}  {str(k)[:60]}")
    tab("idea type", lambda r: r["idea_type"])
    tab("hero", lambda r: r["hero"]["kind"])
    tab("hero size", lambda r: r["hero"]["share_of_frame"])
    tab("logo", lambda r: r["logo"]["treatment"] if r["logo"]["present"] else "no logo")
    tab("lettering", lambda r: r["lettering"]["treatment"])
    tab("how made", lambda r: re.split(r"[ —,(]", r["how_made"])[0])
    tab("elements", lambda r: "1–3" if r["count_of_elements"] <= 3 else "4–5" if r["count_of_elements"] <= 5 else "6+")
    print("\ntop performers:")
    for r in sorted([r for r in R if r["performance"] is not None], key=lambda r: -r["performance"])[:8]:
        print(f"  {r['performance']:+.2f}  {r['title'][:50]:50s}  {r['idea_in_one_line'][:110]}")


FACETS = {"idea type": lambda r: r["idea_type"], "hero": lambda r: r["hero"]["kind"], "hero size": lambda r: r["hero"]["share_of_frame"],
          "logo": lambda r: r["logo"]["treatment"] if r["logo"]["present"] else "no logo"}


def prior(cf):
    """mean over facets of the channel's median performance for the concept's choice (shrunk toward 0 by n/(n+3))"""
    R = [r for r in json.load(open(OUT))["recipes"] if r["performance"] is not None]
    groups = {f: {} for f in FACETS}
    for r in R:
        for f, k in FACETS.items(): groups[f].setdefault(k(r), []).append(r["performance"])
    rows = []
    for c in json.load(open(cf)):
        parts = []
        for f, k in FACETS.items():
            v = groups[f].get(k(c), []); m = float(np.median(v)) * len(v) / (len(v) + 3) if v else 0.0
            parts.append((f, k(c), len(v), m))
        rows.append((float(np.mean([p[3] for p in parts])), c["name"], parts))
    for s_, n, parts in sorted(rows, key=lambda x: -x[0]):
        print(f"{s_:+.2f}  {n:24s}  " + "; ".join(f"{f}={k} ({m:+.2f}, n={c})" for f, k, c, m in parts))
    return rows


def nearest(q, n):
    from sklearn.feature_extraction.text import TfidfVectorizer
    R = json.load(open(OUT))["recipes"]
    docs = [" ".join([r["title"], r["idea_type"].replace("_", " "), r["recognisable"], r["twist_symbol"], r["idea_in_one_line"], r["title_vs_picture"]]) for r in R]
    v = TfidfVectorizer(stop_words="english").fit(docs + [q]); D = v.transform(docs); Q = v.transform([q])
    s = (D @ Q.T).toarray().ravel()
    for i in np.argsort(-s)[:n]:
        r = R[i]
        print(f"{s[i]:.2f}  {r['title']}  (performance {r['performance'] if r['performance'] is not None else 'n/a'})")
        print(f"      idea: {r['idea_in_one_line']}\n      recognisable: {r['recognisable']} | twist: {r['twist_symbol']} | says beyond the title: {r['title_vs_picture']}")
        print(f"      hero: {r['hero']['who_or_what']} ({r['hero']['expression']}, {r['hero']['share_of_frame']}) | logo: {r['logo']['treatment'] if r['logo']['present'] else 'none'} | words: {r['lettering']['words']} ({r['lettering']['treatment']}) | made: {r['how_made'][:60]}")


if __name__ == "__main__":
    a = sys.argv
    if a[1] == "build": build(a[2:])
    elif a[1] == "summary": summary()
    elif a[1] == "prior": prior(a[2])
    else: nearest(a[2], int(a[a.index("--n") + 1]) if "--n" in a else 5)
