"""Made like the channel? A small learned measure on SigLIP 2 picture embeddings: the channel's real thumbnails against
ours that the blind judges picked out as generated (hand Uber, 2026-12-02: five hand-designed measures — noise spread,
hue spread, flat areas, hard edges, a SigLIP "collage" prompt — could not separate them; the judges said "fully
generated, no real-picture cut-outs", "AI-smooth photoreal"). Validated by leaving out a whole GENERATION BATCH at a
time, so it must recognise a batch it never saw; the bar is the channel's own lowest tenth of its held-out scores.

  python -I tools/thumb/made_like.py build     → data/referee/magnates-media-made-like.json (weights, bar, validation)
The score is computed by tools/thumb/style_probe.py (same model, same embedding) and gated in thumb_crafts.py; a
thumbnail of the same content as a training batch (cosine > SAME) is scored by the model trained without that batch.
DIAGNOSIS (2026-12-02, made_like_probe.py): INVALID AS A GATE. Fifteen finish/craft changes moved the channel's scores by
≤ 0.02 — it reads content, not making; it passed 94 % of the OTHER channels' thumbnails and 90 % of our non-Uber ones and
failed only Uber pictures (the channel's own Uber thumbnail scored 0.50). Its negatives were all Uber thumbnails, so it
learned the topic. It is advisory ("gate": false) until it is retrained on blind-picked thumbnails across many topics,
validated leaving one FILM out, and fails most of the other channels' thumbnails.
"""
import glob, json, os, sys
import numpy as np

ROOT = os.getcwd()
OUT = os.path.join(ROOT, "data", "referee", "magnates-media-made-like.json")
SAME = 0.88   # above the channel's own nearest-neighbour p90 (0.85): the same content, not just the same style
MODEL = "google/siglip2-so400m-patch14-384"
# our pictures the blind judges picked out as generated, by generation batch (a batch is held out whole)
GENERATED = {
    "uber-2026-11-29": ["out/hand-uber-2/thumb/thumbnail_16x9.generated-2026-11-29.jpg"],
    "uber-gen6": ["out/hand-uber-2/thumb/v8_raw_g*.jpg", "out/hand-uber-2/thumb/v8_g*.jpg", "out/hand-uber-2/thumb/v8_k5.jpg"],
    "uber-gen7": ["out/hand-uber-2/thumb/v9_raw_d*.jpg"],
}


_M = {}


def _model():
    if not _M:
        from transformers import AutoImageProcessor, AutoModel
        _M["m"] = AutoModel.from_pretrained(MODEL, local_files_only=True).eval(); _M["p"] = AutoImageProcessor.from_pretrained(MODEL, local_files_only=True)
    return _M["m"], _M["p"]


def embed_images(ims):
    """PIL images → L2-normalised SigLIP 2 embeddings (one loaded model, reused)"""
    import torch
    model, proc = _model(); out = []
    with torch.no_grad():
        for im in ims:
            x = model.get_image_features(**proc(images=im.convert("RGB"), return_tensors="pt"))
            x = x if torch.is_tensor(x) else x.pooler_output
            out.append((x / x.norm(dim=-1, keepdim=True))[0].numpy())
    return np.array(out)


def embed(paths):
    from PIL import Image
    return embed_images([Image.open(p) for p in paths])


def fit(X, y, C=1.0):
    from sklearn.linear_model import LogisticRegression
    return LogisticRegression(C=C, max_iter=5000, class_weight="balanced").fit(X, y)


def build():
    """v2 (2026-12-02): positives = the channel's thumbnails; negatives = the other four channels' (same topics, other
    making) and ALL of ours across every film (v1's negatives were all Uber, so it learned the topic). Validated with a
    whole group held out: each channel thumbnail, each other channel, each of our films. It gates only if it earns it:
    AUC ≥ 0.85 against ours, and at its bar (the channel's held-out p10) under 30 % of ours and of other channels pass."""
    import re
    sys.path.insert(0, os.path.join(ROOT, "tools", "referee")); import thumb_crafts as T
    ch = T.films(T.CHANNEL); oc = [p for c in T.OTHERS for p in T.films(c)]
    ours = sorted(set(glob.glob(os.path.join(ROOT, "out", "*", "thumbnail*.jpg")) + glob.glob(os.path.join(ROOT, "out", "hand-uber-2", "thumb", "v[4-9]*.jpg"))
                      + glob.glob(os.path.join(ROOT, "out", "hand-uber-2", "thumb", "v1[0-2]*.jpg")) + glob.glob(os.path.join(ROOT, "out", "hand-uber-2", "thumb", "comp_v*.jpg"))
                      + [p for gl in GENERATED.values() for g in gl for p in glob.glob(os.path.join(ROOT, g))]))
    def grp(p):
        if p in ch: return "ch:" + p
        if p in oc: return "oc:" + p.split("Reference" + os.sep)[1].split(os.sep)[0]
        f = re.search(r"out/([^/]+)/", p).group(1); return "film:" + ("hand-uber" if "uber" in f else f)
    files = ch + oc + ours; groups = [grp(p) for p in files]
    y = np.r_[np.ones(len(ch)), np.zeros(len(oc) + len(ours))]
    X = embed(files)
    pred = np.zeros(len(files))
    for g in dict.fromkeys(groups):
        te = [i for i, x in enumerate(groups) if x == g]; tr = [i for i, x in enumerate(groups) if x != g]
        pred[te] = fit(X[tr], y[tr]).predict_proba(X[te])[:, 1]
    pc, po, pg = pred[: len(ch)], pred[len(ch): len(ch) + len(oc)], pred[len(ch) + len(oc):]
    auc = lambda a, b: float(np.mean(a[:, None] > b[None, :]) + 0.5 * np.mean(a[:, None] == b[None, :]))
    bar = float(np.percentile(pc, 10))
    v = {"aucOurs": round(auc(pc, pg), 3), "aucOtherChannels": round(auc(pc, po), 3), "oursPass": round(float(np.mean(pg >= bar)), 3),
         "otherChannelsPass": round(float(np.mean(po >= bar)), 3), "channelMedian": round(float(np.median(pc)), 3)}
    gate = v["aucOurs"] >= 0.85 and v["oursPass"] < 0.3 and v["otherChannelsPass"] < 0.3
    m = fit(X, y)
    rep = {"version": 2, "gate": gate, "model": MODEL, "coef": m.coef_[0].tolist(), "bias": float(m.intercept_[0]), "bar": round(bar, 3), "validation": v,
           "otherChannelsPass": v["otherChannelsPass"], "trainedOn": {"channel": len(ch), "otherChannels": len(oc), "ours": len(ours)},
           "rule": "gates only if AUC vs ours >= 0.85 and under 30 % of ours and of other channels pass at the bar"}
    os.makedirs(os.path.dirname(OUT), exist_ok=True); tmp = OUT + ".tmp"; json.dump(rep, open(tmp, "w")); os.replace(tmp, OUT)
    print(f"made-like v2: AUC vs ours {v['aucOurs']}, vs other channels {v['aucOtherChannels']}; at the bar {bar:.2f} ours pass {v['oursPass']:.0%}, "
          f"other channels pass {v['otherChannelsPass']:.0%} → {'GATE' if gate else 'advisory (does not meet the rule)'}")


def score(e, rep):
    """e: one L2-normalised embedding → (probability, the batch left out or None)"""
    if not rep.get("negatives"):
        z = float(np.dot(e, np.asarray(rep["coef"])) + rep["bias"]); return 1 / (1 + float(np.exp(-z))), None
    sims = {b: max(float(np.dot(e, np.asarray(v))) for v in vs) for b, vs in rep.get("negatives", {}).items() if vs}
    near = max(sims, key=sims.get) if sims else None
    m = rep["without"][near] if near and sims[near] > rep.get("same", 1.0) else rep
    z = float(np.dot(e, np.asarray(m["coef"])) + m["bias"])
    return 1 / (1 + float(np.exp(-z))), (near if m is not rep else None)


if __name__ == "__main__":
    build()
