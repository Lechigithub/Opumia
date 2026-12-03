"""Does a story hold people? (owner, 2026-12-03: story, hook, curiosity, escalation — "high quality video cannot save a weak
story"). Learned from what viewers did, not from what we or an AI judge think good writing is: YouTube's "most replayed" graph of
120 films of five channels (10,239 moments), position in the film, sponsor reads and chapter starts taken out.
What it found, on films it never saw (rank correlation 0.16, right direction in 88 % of films — real, and modest): viewers go
back to people, to lines they could not see coming, to figures; they skip "so / because" explaining and "we" talk. Turning words
(but, until) make no difference. Three AI judges rated our openings first of 49 and their ratings did not track views or
replays of the real films (−0.35, 0.11): they never judge a story here.

The check holds a script to the channel's own films over the same length (5th percentile), and names its flattest stretch:
  python tools/referee/story_grip.py build                 (needs Reference/; ~25 min → data/referee/story-grip.json, data/story-profile/replayed-moments.json)
  python tools/referee/story_grip.py check <job dir | text file> [--json]"""
import glob, json, os, re, sys
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import story_features as F

ROOT = os.getcwd(); OUT = os.path.join(ROOT, "data", "referee", "story-grip.json"); CH = os.path.join(ROOT, "data", "referee", "story-grip-channel.npy")
MOM = os.path.join(ROOT, "data", "story-profile", "replayed-moments.json")
PX = {"MagnatesMedia": "MM", "Logically Answered": "LA", "Modern MBA": "MBA", "How Money Works": "HMW", "Moon": "MOON"}
STEP, OPEN, FLAT = 40, 4, 7           # a reading every 40 words; the opening = the first 4 (a minute); a flat stretch = 7 in a row (about 90 s)
KEY = ["people", "surprise"]
FLOOR = 25     # under the channel's weakest tenth
MUST = {"every part belongs to the story"}
ORDER = 0.27   # real stories (14, 60 s to 10 min): 0.34–0.79; the same with sentences or paragraphs shuffled (9): −0.07–0.21


def centres(n): return [min(n - 1, STEP // 2 + i * STEP) for i in range(max(1, n // STEP))]


def transcript(p):
    ws, ts = [], []
    for x in json.load(open(p))["words"]:
        for w in F.norm(x["word"]): ws.append(w); ts.append(x["start"])
    return ws, np.array(ts)


def build(cached=None):
    from sklearn.linear_model import RidgeCV
    H = json.load(open(os.path.join(ROOT, "Reference", ".analysis", "heatmap.json")))["films"]; D, P = {}, {}
    if cached: D = np.load(cached, allow_pickle=True).item()
    for p in sorted(glob.glob(os.path.join(ROOT, "Reference", "*", "*", "pretrain.json"))):
        c, d = p.split(os.sep)[-3:-1]; k = f"{PX.get(c)}-{d[:8]}"
        if k not in H: continue
        P[k] = p
        if k in D: continue
        ws, ts = transcript(p); R = H[k]["rows"]; X, _ = F.features(ws, np.searchsorted(ts, [(r["t0"] + r["t1"]) / 2 for r in R]))
        D[k] = {"X": X, "v": np.array([r["value"] for r in R]), "sp": np.array([bool(r["sponsor"]) for r in R])}; print(k, flush=True)
    V = np.full((len(D), 100), np.nan)
    for i, d in enumerate(D.values()): V[i, : min(100, len(d["v"]))] = d["v"][:100]
    md = np.nanmedian(V, 0); X, Y, M = [], [], []
    for k, d in D.items():
        n = min(100, len(d["v"])); sp = d["sp"][:n]; bad = sp | np.r_[sp[1:], False] | np.r_[False, sp[:-1]] | np.r_[False, False, sp[:-2]]
        ok = np.array([4 <= j <= 94 and not bad[j] for j in range(n)])
        if ok.sum() < 30: continue
        r = d["v"][:n] - md[:n]; r = (r - r[ok].mean()) / (r[ok].std() + 1e-6); X += [*d["X"][:n][ok]]; Y += [*np.clip(r[ok], -3, 3)]
        # the film's own most-replayed moments, as told: what the writer studies (never a chapter card, which people jump to)
        rows = H[k]["rows"]; ws, ts = transcript(P[k]); got = []
        for j in np.argsort(-np.where(ok, r, -9)):
            if len(got) == 3 or r[j] < 1.2: break
            if rows[j]["chapter_start"] or (j and rows[j - 1]["chapter_start"]) or any(abs(j - g) < 6 for g in got): continue
            got.append(j); a, b = np.searchsorted(ts, [rows[j]["t0"] - 22, rows[j]["t1"] + 10])
            M.append({"film": os.path.basename(os.path.dirname(P[k]))[11:], "channel": P[k].split(os.sep)[-3], "atS": round(rows[j]["t0"]), "position": round(j / 100, 2), "strength": round(float(r[j]), 1), "told": " ".join(ws[a:b])})
    X, Y = np.array(X), np.array(Y); mu, sd = X.mean(0), X.std(0) + 1e-6; m = RidgeCV(np.logspace(1, 5, 9)).fit((X - mu) / sd, Y)
    json.dump({"names": F.NAMES, "mu": mu.tolist(), "sd": sd.tolist(), "coef": m.coef_.tolist(), "bias": float(m.intercept_), "films": len(D), "moments": len(Y)}, open(OUT, "w"), indent=1)
    M.sort(key=lambda x: -x["strength"]); json.dump(M, open(MOM, "w"), indent=1, ensure_ascii=False); print(len(M), "most-replayed moments")
    C = []
    for p in sorted(glob.glob(os.path.join(ROOT, "Reference", "MagnatesMedia", "*", "pretrain.json"))):
        ws, _ = transcript(p); C.append(read(ws)); print(len(C), end=" ", flush=True)
    np.save(CH, np.array(C, dtype=object), allow_pickle=True)


def read(ws):
    """one story, read every 40 words: what it is made of, how it hangs together, what it is about"""
    s = F.surprise(ws); X, E = F.features(ws, centres(len(ws)), s); k = F.connected(ws, s); n = min(len(X), len(k))
    return {"X": X[:n].astype(np.float32), "E": E[:n].astype(np.float16), "k": k[:n]}


def belongs(E):
    """how near each 90 s is to the rest of the story in meaning: a lecture dropped into it stands apart"""
    E = E.astype(np.float32)
    if len(E) < FLAT * 3: return 1.0
    S = E @ E.T; out = []
    for a in range(0, len(E) - FLAT + 1):
        o = np.r_[0 : max(0, a - 2), min(len(E), a + FLAT + 2) : len(E)]
        if len(o) >= FLAT: out.append(float(S[a : a + FLAT][:, o].mean()))
    base = float(np.median(out)); return min(out) / max(base, 1e-6)


def measures(d, g):
    X = d["X"]
    k = [F.NAMES.index(x) for x in KEY]
    flat = [float(np.mean(g[i : i + FLAT])) for i in range(max(1, len(g) - FLAT + 1))]
    return {"people in the story": float(X[:, k[0]].mean()), "surprise": float(X[:, k[1]].mean()), "grip of the opening": float(g[:OPEN].mean()), "people in the opening": float(X[:OPEN, k[0]].mean()), "grip of the flattest 90 s": min(flat), "every part belongs to the story": belongs(d["E"])}, int(np.argmin(flat))


def order(words):
    """what the story's order is worth: how much its lines owe to what came before, less the same in its own words shuffled
    (a bar taken from other films let a scrambled Nike story pass: its lines were linked more than another film's in order)"""
    import random
    own = lambda w: (lambda k: float(k[3:].mean() if len(k) > 4 else k.mean()))(F.connected(w, F.surprise(w)))
    s = [words[i : i + 12] for i in range(0, len(words), 12)]; random.Random(7).shuffle(s)
    return own(words) - own([x for a in s for x in a])


def check(words):
    J = json.load(open(OUT)); z = lambda X: (X - np.array(J["mu"])) / np.array(J["sd"]) @ np.array(J["coef"]) + J["bias"]
    d = read(words); X = d["X"].astype(float); g = z(X); m, at = measures(d, g); n = len(X)
    # the channel over stretches as long as this script (its opening always from a real opening)
    B = {k: [] for k in m}
    for C in np.load(CH, allow_pickle=True):
        G = z(C["X"].astype(float)); w = min(n, len(G))
        for a in range(0, len(G) - w + 1, max(1, w // 2)):
            q, _ = measures({k: v[a : a + w] for k, v in C.items()}, G[a : a + w])
            for k, v in q.items():
                if "opening" not in k or a == 0: B[k].append(v)   # a first line has no story behind it yet: openings against openings
    # where it stands among the channel's own stretches of this length (0–100), and the mean of it: the channel's films range
    rank = {k: round(100 * float(np.mean(np.array(v) < m[k]))) for k, v in B.items()}; overall = round(float(np.mean(list(rank.values()))))
    bar = {k: float(np.percentile(v, 5 if k not in MUST else 3)) for k, v in B.items()}; med = {k: float(np.median(v)) for k, v in B.items()}
    od = order(words[:1600]); weak = [k for k in m if m[k] < bar[k]] + (["its order does not matter: it does not read as one story"] if od < ORDER else [])
    c = np.array(J["coef"]) * ((X - np.array(J["mu"])) / np.array(J["sd"])); f = c[at : at + FLAT].mean(0); why = [F.NAMES[i] for i in np.argsort(f)[:3] if f[i] < 0]
    a, b = at * STEP, min(len(words), (at + FLAT) * STEP)
    # one weak measure is within the channel's own spread (a fifth of its films have one); a story that does not hang together never is
    ok = len(weak) <= 1 and od >= ORDER and not any(k in weak for k in MUST) and overall >= FLOOR
    return {"pass": ok, "rank": rank, "overall": overall, "weak": weak, "order": round(od, 2), "measures": {k: [round(m[k], 2), round(bar[k], 2), round(med[k], 2)] for k in m}, "flattest": {"fromWord": a, "toWord": b, "starts": " ".join(words[a : a + 14]), "missing": why}}


def words_of(p):
    f = os.path.join(p, "timed-script.json")
    if os.path.isdir(p) and os.path.exists(f): return F.norm(" ".join(w["word"] for s in json.load(open(f))["segments"] for w in s["words"]))
    if os.path.isdir(p): return F.norm(" ".join(s["text"] for s in json.load(open(os.path.join(p, "script.draft.json")))["segments"]))
    return F.norm(open(p).read())


def main():
    if sys.argv[1] == "build": return build(sys.argv[2] if len(sys.argv) > 2 else None)
    w = words_of(sys.argv[2])
    if len(w) < 120: r = {"pass": False, "weak": ["too short to judge"], "measures": {}, "flattest": None}
    else: r = check(w)
    if "--json" in sys.argv: return print(json.dumps(r, ensure_ascii=False))
    for k, (v, b, md) in r["measures"].items(): print(f"{'WEAK' if k in r['weak'] else 'ok  '} {k:28s} {v:6.2f}   channel at least {b:.2f}, typically {md:.2f}")
    print(f"stands above {r.get('overall')} % of the channel's own stretches (each: {r.get('rank')})")
    print("flattest stretch:", r["flattest"])


if __name__ == "__main__": main()
