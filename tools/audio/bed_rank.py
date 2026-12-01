"""Choose music beds the way the channel scores its films (owner, 2026-12-01: the re-score is chosen and checked by
measurement, no ears in the loop). Three things, each measured on the channel's own films:
  style  — the AST embedding of a bed against the channel's music-only moments (voice silent ≥ 3 s, bed present, from
           sound.json), held-back films left out: mean cosine to the nearest channel moments
  rhythm — the bed's own drop-outs a minute and movement (its 100 ms level) against the channel's music stems
  mood   — the AudioSet music moods the AST head reads (tender, sad, happy, exciting, angry, scary) against the twin's
           music at the same point of its story (position in the film)
  python -I tools/audio/bed_rank.py <twin YYYYMMDD> <beds.json: [{"from":s,"to":s}...]> <film length s> <bed files...>
prints, per section, the beds ranked (and a mix.json "beds" proposal).
"""
import glob, hashlib, json, os, subprocess, sys
import numpy as np

ROOT = os.getcwd()
REF = os.path.join(ROOT, "Reference", "MagnatesMedia")
CACHE = os.path.join(ROOT, "data", ".cache", "bed-rank")
SR = 16000
MODEL = "MIT/ast-finetuned-audioset-10-10-0.4593"
MOODS = ["Happy music", "Funny music", "Sad music", "Tender music", "Exciting music", "Angry music", "Scary music"]
_m = {}


def net():
    if not _m:
        from transformers import ASTFeatureExtractor, ASTForAudioClassification
        _m["fe"] = ASTFeatureExtractor.from_pretrained(MODEL); _m["net"] = ASTForAudioClassification.from_pretrained(MODEL).eval()
        lab = _m["net"].config.id2label; _m["mood_ix"] = [i for i in range(len(lab)) if lab[i] in MOODS]; _m["mood_names"] = [lab[i] for i in _m["mood_ix"]]
    return _m


def audio(f, t0, dur):
    r = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{t0:.2f}", "-t", f"{dur:.2f}", "-i", f, "-vn", "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True)
    return np.frombuffer(r.stdout, dtype=np.float32).copy()


def look(x):
    """(embedding, mood probabilities) of a clip"""
    import torch
    m = net()
    with torch.no_grad():
        inp = m["fe"]([x], sampling_rate=SR, return_tensors="pt")
        out = m["net"](**inp, output_hidden_states=True)
        emb = out.hidden_states[-1][:, :2].mean(1)[0].numpy()
        p = torch.sigmoid(out.logits)[0].numpy()[m["mood_ix"]]
    return emb, p


def cached(key, fn):
    os.makedirs(CACHE, exist_ok=True)
    k = os.path.join(CACHE, hashlib.sha1(key.encode()).hexdigest()[:16] + ".json")
    if os.path.exists(k): d = json.load(open(k)); return np.array(d["e"]), np.array(d["p"])
    e, p = fn(); json.dump({"e": e.tolist(), "p": p.tolist()}, open(k, "w")); return e, p


def channel_moments(per_film=6):
    held = {h.split("-")[-1] for h in json.load(open(os.path.join(ROOT, "data", "referee", "magnates-media.json")))["holdout"]}
    out = []
    for sj in sorted(glob.glob(os.path.join(REF, "*", "sound.json"))):
        d = os.path.dirname(sj); fid = os.path.basename(d)[:8]
        if fid in held: continue
        mp4 = glob.glob(os.path.join(d, "*.mp4"))
        if not mp4: continue
        s = json.load(open(sj)); v, b = np.array(s["voice_db_100ms"]), np.array(s["bed_db_100ms"])
        quiet = (v < np.percentile(v, 95) - 30) & (b > np.percentile(b, 90) - 12)
        runs, i = [], 0
        while i < len(quiet):
            if quiet[i]:
                j = i
                while j < len(quiet) and quiet[j]: j += 1
                if j - i >= 30: runs.append((i / 10, min(5.0, (j - i) / 10)))
                i = j
            else: i += 1
        for t, du in runs[:: max(1, len(runs) // per_film)][:per_film]:
            e, p = cached(f"ch:{fid}:{t}", lambda: look(audio(mp4[0], t, du)))
            out.append({"film": fid, "pos": t / (len(v) / 10), "e": e, "p": p})
    return out


def profile(f):
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", f, "-ac", "1", "-ar", "8000", "-f", "f32le", "-"], capture_output=True)
    x = np.frombuffer(r.stdout, dtype=np.float32); hop = 800; n = len(x) // hop
    db = 20 * np.log10(np.sqrt((x[: n * hop].reshape(n, hop) ** 2).mean(1)) + 1e-9)
    ref = np.percentile(db, 90); gone = db < ref - 15
    return {"drops_min": float((gone & np.r_[True, ~gone[:-1]]).sum() / (n / 600)), "move": float(np.std(db[db > ref - 25])), "len": n / 10}


def main():
    twin, secs, L, beds = sys.argv[1], json.load(open(sys.argv[2])), float(sys.argv[3]), sys.argv[4:]
    ch = channel_moments()
    CE = np.array([c["e"] for c in ch]); CE /= np.linalg.norm(CE, axis=1, keepdims=True)
    tw = [c for c in ch if c["film"] == twin] or ch
    # the channel's music stems' rhythm (sound.json, held-back films included: it is a level, not a judgement)
    rh = []
    for sj in glob.glob(os.path.join(REF, "*", "sound.json")):
        bb = np.array(json.load(open(sj))["bed_db_100ms"]); ref = np.percentile(bb, 90); gone = bb < ref - 15
        rh.append(((gone & np.r_[True, ~gone[:-1]]).sum() / (len(bb) / 600), float(np.std(bb[bb > ref - 25]))))
    rd, rm = float(np.median([a for a, _ in rh])), float(np.median([b for _, b in rh]))
    info = {}
    for f in beds:
        pr = profile(f); es, ps = [], []
        for k in range(6):
            t = pr["len"] * (0.1 + 0.8 * k / 5)
            e, p = cached(f"bed:{os.path.basename(f)}:{t:.1f}", lambda: look(audio(f, t, 5.0)))
            es.append(e / np.linalg.norm(e)); ps.append(p)
        sims = np.sort(np.array(es) @ CE.T, axis=1)[:, -15:].mean(1)
        info[f] = {"style": float(sims.mean()), "mood": np.mean(ps, 0), "rhythm": 1 - min(1, abs(pr["drops_min"] - rd) / rd * 0.5 + abs(pr["move"] - rm) / rm * 0.5), **pr}
    st = np.array([v["style"] for v in info.values()]); smin, smax = st.min(), st.max()
    plan, used = [], {}
    for sec in secs:
        mid = (sec["from"] + sec["to"]) / 2 / L
        near = sorted(tw, key=lambda c: abs(c["pos"] - mid))[:3]
        target = np.mean([c["p"] for c in near], 0)
        rows = []
        for f, v in info.items():
            mood = float(np.dot(v["mood"], target) / (np.linalg.norm(v["mood"]) * np.linalg.norm(target) + 1e-9))
            style = (v["style"] - smin) / max(1e-6, smax - smin)
            score = 0.45 * style + 0.3 * mood + 0.25 * v["rhythm"] - 0.15 * used.get(f, 0)
            rows.append((score, f, style, mood, v["rhythm"]))
        rows.sort(reverse=True)
        best = rows[0][1]; used[best] = used.get(best, 0) + 1
        plan.append({**sec, "file": best, "why": {"style": round(rows[0][2], 2), "mood": round(rows[0][3], 2), "rhythm": round(rows[0][4], 2)}, "alternatives": [os.path.basename(r[1]) for r in rows[1:4]]})
    print(json.dumps({"channel_rhythm": {"drops_min": rd, "move": rm}, "beds": {os.path.basename(f): {"style": round(v["style"], 3), "rhythm": round(v["rhythm"], 2), "drops_min": round(v["drops_min"], 1)} for f, v in info.items()}, "plan": plan}, indent=1))


if __name__ == "__main__":
    main()
