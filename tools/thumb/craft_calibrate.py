"""Which thumbnail measures mean something? A measure is kept in the pass/fail bands only when it separates the
channel's real thumbnails from ours (every thumbnail we have made, all below the channel by the owner's verdict and the
blind tests) — never on its name (the first expression measure read a shouting face calmest, 2026-12-02).

  python -I tools/thumb/craft_calibrate.py            (after thumb_crafts.py build)  → data/referee/magnates-media-thumb-crafts-proof.json

Proven, for a measure added 2026-12-02 (thumb_crafts.NEW): AUC channel-vs-ours ≥ 0.70 or ≤ 0.30, and the channel's
band flags (on the side ours falls) at least twice the share of ours that it flags of the channel's own (leave one
out). Measures of a thing (text, face, subject) compare only pictures that have it.
"""
import glob, json, os, sys
import numpy as np

ROOT = os.getcwd()
sys.path.insert(0, os.path.join(ROOT, "tools", "referee"))
import thumb_crafts as T

OURS = sorted(set(p for p in glob.glob(os.path.join(ROOT, "out", "*", "thumbnail*.jpg")) + glob.glob(os.path.join(ROOT, "out", "hand-uber-2", "thumb", "v[4-7]*.jpg"))
                  + glob.glob(os.path.join(ROOT, "out", "hand-uber-2", "thumb", "comp_v*.jpg"))
                  + glob.glob(os.path.join(ROOT, "out", "hand-uber-2", "thumb", "thumbnail_16x9.generated*.jpg"))
                  + glob.glob(os.path.join(ROOT, "out", "hand-uber-2", "thumb", "v8_*.jpg"))))


HAS = {**{k: (lambda m: m["words"] > 0 and m["text_h"] > 0) for k in ("text_grad", "text_stroke", "text_glow", "text_flat")},
       **{k: (lambda m: m["faces"] > 0) for k in ("mouth_open", "face_detail", "face_sharp", "depth", "rim", "face_grain")},
       **{k: (lambda m: m["edge_jump"] != 1.0) for k in ("edge_halo", "edge_fringe", "edge_jump", "light_match", "crop_side", "overlay_fire")}}


def auc(pos, neg):
    """P(a channel value > one of ours), ties half"""
    pos, neg = np.asarray(pos, float), np.asarray(neg, float)
    gt = (pos[:, None] > neg[None, :]).mean(); eq = (pos[:, None] == neg[None, :]).mean()
    return float(gt + 0.5 * eq)


def X_of(ms, feats, med):
    return np.array([[m[k] if m.get(k) is not None and np.isfinite(m[k]) else med[k] for k in feats] for m in ms], float)


def fit(chm, ourm, feats):
    from sklearn.linear_model import LogisticRegression
    med = {k: float(np.nanmedian([m[k] for m in chm])) for k in feats}
    X = np.vstack([X_of(chm, feats, med), X_of(ourm, feats, med)]); y = np.r_[np.ones(len(chm)), np.zeros(len(ourm))]
    mu, sd = X.mean(0), X.std(0) + 1e-9
    clf = LogisticRegression(C=0.3, max_iter=2000).fit((X - mu) / sd, y)
    return {"features": feats, "median": med, "mean": mu.tolist(), "std": sd.tolist(), "coef": clf.coef_[0].tolist(), "bias": float(clf.intercept_[0])}


def prob(model, m):
    x = (X_of([m], model["features"], model["median"])[0] - np.array(model["mean"])) / np.array(model["std"])
    return float(1 / (1 + np.exp(-(x @ np.array(model["coef"]) + model["bias"]))))


def select(chm, ourm):
    keys = [k for k in T.ALL if k != "expression" and k not in T.LAYOUT]
    out = []
    for k in keys:
        c, o = [m[k] for m in chm if np.isfinite(m[k])], [m[k] for m in ourm if np.isfinite(m[k])]
        if len(c) > 8 and len(o) > 8 and abs(auc(c, o) - 0.5) >= 0.15: out.append(k)
    return out


def composite(ch, our, groups):
    """one channel-likeness score over the measures, validated leaving one FILM out at a time (our ~30 near-identical
    variants of one thumbnail would otherwise train on each other's twins), selection redone inside every fold"""
    items = [(m, 1, f"ch{i}") for i, m in enumerate(ch)] + [(m, 0, g) for m, g in zip(our, groups)]
    loo = [None] * len(items)
    for g in dict.fromkeys(t[2] for t in items):
        chm = [x for x, t, gg in items if gg != g and t == 1]; ourm = [x for x, t, gg in items if gg != g and t == 0]
        mdl = fit(chm, ourm, select(chm, ourm))
        for i, (x, t, gg) in enumerate(items):
            if gg == g: loo[i] = (prob(mdl, x), t)
    pc, po = [p for p, y in loo if y], [p for p, y in loo if not y]
    a = auc(pc, po)
    model = fit(ch, our, select(ch, our))
    # 0.60 (the channel's own: 79 % reach it): the score must agree with every verdict the owner gave (2026-12-03): hand Uber's accepted thumbnails 0.62 and
    # 0.74, Emma's refused as off style 0.04, 0.12, 0.14 — which six clean judges had passed 0 of 6
    bar = min(float(np.percentile(pc, 25)), 0.60)
    print(f"composite channel-likeness: leave-one-film-out AUC {a:.2f}; channel p25 {bar:.2f}, median {np.median(pc):.2f}; ours median {np.median(po):.2f}, "
          f"{np.mean([p >= bar for p in po]):.0%} of ours reach it; {len(model['features'])} measures")
    return {**model, "looAuc": round(a, 3), "bar": round(bar, 3), "channelLoo": [round(p, 3) for p in pc], "oursLoo": [round(p, 3) for p in po]}


def main():
    from PIL import Image
    ours = [p for p in OURS if abs(Image.open(p).size[0] / Image.open(p).size[1] - 16 / 9) < 0.05]
    cache = json.load(open(os.path.join(ROOT, "data", ".cache", "thumb-crafts", "measures.json")))
    ch = [cache[f] for f in T.films(T.CHANNEL) if f in cache]
    oc = os.path.join(ROOT, "data", ".cache", "thumb-crafts", "measures-ours.json")
    old = json.load(open(oc)) if os.path.exists(oc) else {}
    sig = {p: f"{int(os.path.getmtime(p))}|{T.VERSION}" for p in ours}
    todo = [p for p in ours if old.get(p, {}).get("sig") != sig[p] or set(T.ALL) - set(old[p]["m"])]
    if todo:
        M = T.measure(todo)
        for p in todo: old[p] = {"sig": sig[p], "m": M[p]["m"]}
        json.dump(old, open(oc, "w"), default=float)
    our = [old[p]["m"] for p in ours if p in old]
    rows, proven = [], []
    for k in T.ALL:
        if k == "expression": continue
        # a measure of a thing compares only pictures that have the thing (text measures: pictures with text; …)
        has = HAS.get(k, lambda m: True)
        c_, o_ = [m for m in ch if has(m)], [m for m in our if has(m)]
        if len(c_) < 8 or len(o_) < 8: continue
        cv, ov = [m[k] for m in c_], [m[k] for m in o_]
        a = auc(cv, ov)
        # one-sided flags on the side ours falls: ours beyond the channel's p10 (or p90); the channel's own, leave one out
        lo = a >= 0.5
        def flag(v, ref): return v < np.percentile(ref, 10) if lo else v > np.percentile(ref, 90)
        fl_ours = np.mean([flag(v, cv) for v in ov])
        fl_ch = np.mean([flag(cv[i], cv[:i] + cv[i + 1:]) for i in range(len(cv))])
        ch, our_all = ch, our
        ok = bool(abs(a - 0.5) >= 0.2 and fl_ours >= 2 * max(fl_ch, 0.05))
        rows.append((k, a, fl_ours, fl_ch, ok, float(np.median(cv)), float(np.median(ov))))
        if ok and k in T.NEW: proven.append(k)
    print(f"{len(ch)} channel thumbnails vs {len(our)} of ours")
    print(f"  {'measure':14s} {'AUC':>5s}  ours flagged  channel flagged  channel median  our median")
    for k, a, fo, fc, ok, mc, mo in sorted(rows, key=lambda r: -abs(r[1] - 0.5)):
        print(f"  {k:14s} {a:5.2f}  {fo:12.0%}  {fc:15.0%}  {mc:14.3f}  {mo:10.3f}  {'PROVEN' if ok else ''}{' (new)' if k in T.NEW else ''}")
    groups = [os.path.relpath(p, ROOT).split(os.sep)[1] for p in ours if p in old]
    comp = composite(ch, our, groups)
    rep = {"proven": proven, "composite": comp, "rows": [{"measure": k, "auc": round(a, 3), "oursFlagged": round(fo, 3), "channelFlagged": round(fc, 3), "separates": bool(ok)} for k, a, fo, fc, ok, _, _ in rows],
           "ours": [os.path.relpath(p, ROOT) for p in ours]}
    tmp = T.PROOF + ".tmp"; json.dump(rep, open(tmp, "w"), indent=1); os.replace(tmp, T.PROOF)
    print(f"proven new measures: {', '.join(proven) or 'none'} → {os.path.relpath(T.PROOF, ROOT)}")


if __name__ == "__main__":
    main()
