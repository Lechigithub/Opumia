"""The sound referee: does a film's sound read like the channel's finished films, or like a broken file?

Owner, 2026-12-01: "I don't want my ears in the loop — this is what the platform is built for." A measuring mix that
hard-muted the music in every pause passed every number and sounded broken. Built the way the picture referee is: the
channel's own films are the positives (10 s windows, 30–330 s, held-back films left out); the negatives are THE SAME
windows broken in the ways a mix breaks (hard mutes in pauses, clicks, the bed chopped off and on, level jumps,
pumping), so the model learns the damage, not the topic. Windows are embedded by the Audio Spectrogram Transformer
(MIT/ast-finetuned-audioset, local) and a logistic head is fitted. The bar is the held-back channel films' own scores.
  python -I tools/referee/sound_referee.py build
  python -I tools/referee/sound_referee.py score <film.mp4> [--json]
Run from the repository root.
"""
import glob, hashlib, json, os, subprocess, sys
import numpy as np

ROOT = os.getcwd()
REF = os.path.join(ROOT, "Reference", "MagnatesMedia")
OUT = os.path.join(ROOT, "data", "referee", "magnates-media-sound-referee.json")
CACHE = os.path.join(ROOT, "data", ".cache", "sound-referee")
SR, WIN = 16000, 10.0
MODEL = "MIT/ast-finetuned-audioset-10-10-0.4593"
_m = {}


def audio(f, t0, t1):
    r = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{t0:.2f}", "-t", f"{t1 - t0:.2f}", "-i", f, "-vn", "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True)
    return np.frombuffer(r.stdout, dtype=np.float32).copy()


def embed(batch):
    import torch
    from transformers import ASTFeatureExtractor, ASTModel
    if not _m:
        _m["fe"] = ASTFeatureExtractor.from_pretrained(MODEL); _m["net"] = ASTModel.from_pretrained(MODEL).eval()
    with torch.no_grad():
        x = _m["fe"](list(batch), sampling_rate=SR, return_tensors="pt")
        return _m["net"](**x).pooler_output.numpy()


# ---- the ways a mix breaks, applied to the channel's own sound
def env_gate(x, spans, floor=0.06, ramp=0.0):
    g = np.ones_like(x)
    for a, b in spans:
        i, j = int(a * SR), int(b * SR)
        g[i:j] = floor
    return x * g


def pauses(x, n, rng):
    """quiet moments in this window (where a mix would cut the bed), or random spans when there are none"""
    hop = SR // 50; e = np.sqrt(np.convolve(x ** 2, np.ones(hop) / hop, "same"))
    q = np.where(e < np.percentile(e, 30))[0]
    starts = rng.choice(q, size=min(n, len(q)), replace=False) / SR if len(q) else rng.uniform(0.5, WIN - 1, n)
    return [(s, s + rng.uniform(0.2, 0.6)) for s in np.sort(starts)]


def broken(x, kind, rng):
    if kind == "hard_mutes": return env_gate(x, pauses(x, int(rng.integers(5, 12)), rng))
    if kind == "chopped": return env_gate(x, [(s, s + rng.uniform(0.15, 0.35)) for s in np.arange(rng.uniform(0.3, 0.8), WIN - 0.4, rng.uniform(0.6, 1.2))], floor=0.1)
    if kind == "clicks":
        y = x.copy()
        for s in rng.uniform(0, WIN - 0.01, int(rng.integers(6, 16))): i = int(s * SR); y[i:i + 40] += rng.choice([-1, 1]) * 0.6
        return np.clip(y, -1, 1)
    if kind == "level_jumps":
        y = x.copy(); cuts = np.sort(rng.uniform(0, WIN, int(rng.integers(3, 7))))
        for a, b in zip(np.r_[0, cuts], np.r_[cuts, WIN]): y[int(a * SR):int(b * SR)] *= 10 ** (rng.uniform(-12, 6) / 20)
        return np.clip(y, -1, 1)
    if kind == "pumping":
        t = np.arange(len(x)) / SR; return x * (0.35 + 0.65 * (0.5 + 0.5 * np.sign(np.sin(2 * np.pi * rng.uniform(1.5, 3.5) * t))))
    raise ValueError(kind)


KINDS = ["hard_mutes", "chopped", "clicks", "level_jumps", "pumping"]


def windows(f, t0=30.0, t1=330.0, n=12):
    d = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], capture_output=True, text=True).stdout)
    t1 = min(t1, d - WIN - 1); t0 = min(t0, max(0.0, t1 - WIN))
    return [t0 + (t1 - t0) * i / max(1, n - 1) for i in range(n)] if t1 > t0 else [0.0]


def cached(key, fn):
    os.makedirs(CACHE, exist_ok=True)
    p = os.path.join(CACHE, hashlib.sha1(key.encode()).hexdigest()[:16] + ".npy")
    if os.path.exists(p): return np.load(p)
    v = fn(); np.save(p, v); return v


def film_id(mp4): return os.path.basename(os.path.dirname(mp4))[:8]


def build():
    held = {h.split("-")[-1] for h in json.load(open(os.path.join(ROOT, "data", "referee", "magnates-media.json")))["holdout"]}
    films = sorted(glob.glob(os.path.join(REF, "*", "*.mp4")))
    rng = np.random.default_rng(7)
    X, y, grp, held_rows = [], [], [], []
    for i, f in enumerate(films):
        fid = film_id(f); is_held = fid in held
        for t in windows(f):
            x = audio(f, t, t + WIN)
            if len(x) < SR * WIN * 0.9: continue
            e = cached(f"{fid}:{t:.2f}:clean", lambda: embed([x])[0])
            if is_held: held_rows.append((fid, "clean", e));
            else: X.append(e); y.append(1); grp.append(fid)
            kind = KINDS[int(rng.integers(len(KINDS)))]
            eb = cached(f"{fid}:{t:.2f}:{kind}", lambda: embed([broken(x, kind, np.random.default_rng(int(t * 100)))])[0])
            if is_held: held_rows.append((fid, kind, eb))
            else: X.append(eb); y.append(0); grp.append(fid)
        print(f"\r  films {i + 1}/{len(films)}", end="", flush=True)
    print()
    X, y = np.array(X), np.array(y)
    mu, sd = X.mean(0), X.std(0) + 1e-6
    w, b = fit((X - mu) / sd, y)
    sc = lambda e: float(1 / (1 + np.exp(-(((e - mu) / sd) @ w + b))))
    hc = [sc(e) for _, k, e in held_rows if k == "clean"]; hb = {k: [sc(e) for _, kk, e in held_rows if kk == k] for k in KINDS}
    per_film = {}
    for fid, k, e in held_rows:
        if k == "clean": per_film.setdefault(fid, []).append(sc(e))
    film_means = {k: float(np.mean(v)) for k, v in per_film.items()}
    bar = float(np.floor(min(film_means.values()) * 20) / 20)
    rep = {"model": MODEL, "window_s": WIN, "mu": mu.tolist(), "sd": sd.tolist(), "w": w.tolist(), "b": float(b), "bar": bar,
           "held": {"films": film_means, "windowsFlagged": float(np.mean(np.array(hc) < 0.5)), "brokenCaught": {k: float(np.mean(np.array(v) < 0.5)) for k, v in hb.items() if v}}}
    tmp = OUT + ".tmp"; json.dump(rep, open(tmp, "w")); os.replace(tmp, OUT)
    print(json.dumps({"bar": bar, "held": rep["held"]}, indent=1))


def fit(X, y, lam=1e-2, iters=400, lr=0.2):
    w = np.zeros(X.shape[1]); b = 0.0
    for _ in range(iters):
        p = 1 / (1 + np.exp(-(X @ w + b)))
        g = p - y; w -= lr * (X.T @ g / len(y) + lam * w); b -= lr * g.mean()
    return w, b


MINUTE = 0.40


def score(f, as_json):
    M = json.load(open(OUT)); mu, sd, w, b = (np.array(M[k]) for k in ("mu", "sd", "w")) + (M["b"],) if False else (np.array(M["mu"]), np.array(M["sd"]), np.array(M["w"]), M["b"])
    d = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], capture_output=True, text=True).stdout)
    ts = [t for t in np.arange(0, d - WIN, WIN)]
    rows = []
    for t in ts:
        x = audio(f, t, t + WIN)
        if len(x) < SR * WIN * 0.9: continue
        e = embed([x])[0]; rows.append((float(t), float(1 / (1 + np.exp(-(((e - mu) / sd) @ w + b))))))
    mean = float(np.mean([s for _, s in rows])) if rows else 0.0
    weak = sorted(rows, key=lambda r: r[1])[:6]
    # the worst minute on its own: an average over the film hid one broken minute (12 channel films: 0.45–0.87)
    k = max(1, int(round(60 / WIN))); s = [x for _, x in rows]; worst = min([float(np.mean(s[i:i + k])) for i in range(len(s) - k + 1)], default=mean)
    rep = {"score": round(mean, 3), "bar": M["bar"], "worstMinute": round(worst, 3), "minuteBar": MINUTE, "pass": mean >= M["bar"] and worst >= MINUTE, "weakest": [{"t": round(t, 1), "score": round(s, 2)} for t, s in weak]}
    print(json.dumps(rep) if as_json else f"sound referee {rep['score']} (bar {rep['bar']}) {'PASS' if rep['pass'] else 'FAIL'}; weakest windows: " + ", ".join(f"{w_['t']} s ({w_['score']})" for w_ in rep["weakest"]))


if __name__ == "__main__":
    if sys.argv[1] == "build": build()
    else: score(sys.argv[2], "--json" in sys.argv)
