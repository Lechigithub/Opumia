"""A transition that is not blended: a wash of light over the incoming shot that snaps off in one frame (owner, 2026-12-03:
hand Uber's tears laid a cream glow over the whole new shot and dropped it in one frame, 37 times — "it felt like a defect").
Found on the real defect's frames: from one frame to the next the picture's structure stays (its edges correlate) while its
brightness drops everywhere at once — not a cut (the structure changes) and not a fade (that takes frames).
The channel's own films set the bar (build), a minute.

  python -I tools/referee/wash_pop.py <film.mp4> [--json]
  python -I tools/referee/wash_pop.py build        (16 channel films → data/referee/magnates-media-wash-pop.json)
"""
import glob, json, os, subprocess, sys
import numpy as np

ROOT = os.getcwd(); OUT = os.path.join(ROOT, "data", "referee", "magnates-media-wash-pop.json")
W, H, FPS = 128, 72, 24
SAME = float(os.environ.get("POP_SAME", 0.6))     # the edges of the two frames correlate at least this much: the same picture
HOLD = int(os.environ.get("POP_HOLD", 4))
DROP = float(os.environ.get("POP_DROP", 50))       # the frame's average brightness falls by this many of 255 in one frame


def frames(f, t0=0, t1=None):
    a = (["-ss", str(t0)] if t0 else []) + ["-i", f] + (["-t", str(t1 - t0)] if t1 else [])
    p = subprocess.Popen(["ffmpeg", "-v", "error", *a, "-an", "-vf", f"fps={FPS},scale={W}:{H},format=gray", "-f", "rawvideo", "-"], stdout=subprocess.PIPE)
    while True:
        b = p.stdout.read(W * H)
        if len(b) < W * H: break
        yield np.frombuffer(b, np.uint8).reshape(H, W).astype(np.float32)
    p.wait()


def edges(g):
    return np.concatenate([np.diff(g, axis=0).ravel(), np.diff(g, axis=1).ravel()])


def events(f, t0=0, t1=None):
    pops, prev, n, means = [], None, 0, []
    for g in frames(f, t0, t1):
        if prev is not None and prev[0].mean() - g.mean() >= DROP:
            a, b = prev[1], edges(g); a0, b0 = a - a.mean(), b - b.mean()
            r = float((a0 @ b0) / (np.linalg.norm(a0) * np.linalg.norm(b0) + 1e-6))
            # the wash was there for HOLD frames before it went: the channel's one-frame flashes and flickers are not this
            if r >= SAME and len(means) >= HOLD and min(means[-HOLD:]) - g.mean() >= DROP * 0.5: pops.append([round(t0 + n / FPS, 2), round(float(prev[0].mean() - g.mean()), 1), round(r, 2)])
        means.append(float(g.mean())); prev = (g, edges(g)); n += 1
    return {"minutes": n / FPS / 60, "pops": pops}


def main():
    if sys.argv[1] == "build":
        fs = sorted(glob.glob(os.path.join(ROOT, "Reference", "MagnatesMedia", "*", "*.mp4")))[::2][:16]; v = []
        for f in fs:
            e = events(f, 60, 660); v.append(len(e["pops"]) / max(e["minutes"], 1e-6)); print(f"{v[-1]:5.2f} a minute  {os.path.basename(os.path.dirname(f))[:60]}", flush=True)
        rep = {"perMin": sorted(round(x, 3) for x in v), "bar": round(max(sorted(v)[-2] * 2, 0.5), 2), "films": len(v)}  # twice its second-worst film: one 2022 film (Coca-Cola, 1.6) flickers on purpose
        tmp = OUT + ".tmp"; json.dump(rep, open(tmp, "w"), indent=1); os.replace(tmp, OUT); print(rep); return
    e = events(sys.argv[1]); rate = len(e["pops"]) / max(e["minutes"], 1e-6)
    bar = json.load(open(OUT))["bar"] if os.path.exists(OUT) else None
    # a short film may hold one by chance; the bar is the channel's own worst film
    ok = bar is None or len(e["pops"]) <= max(1, bar * e["minutes"])
    if "--json" in sys.argv: print(json.dumps({"pass": ok, "per_min": round(rate, 2), "bar": bar, "at": [p[0] for p in e["pops"]]}))
    else: print(f"{'PASS' if ok else 'FAIL'}  {len(e['pops'])} washes of light snap off in one frame, {rate:.2f} a minute (channel ≤ {bar}): {[p for p in e['pops']][:50]}")


if __name__ == "__main__": main()
