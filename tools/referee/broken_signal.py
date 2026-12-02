"""Broken-signal frames: the picture looking like a corrupted file — one colour channel pulled sideways against the others.
Hand Uber (2026-12-01): 22 "glitch" transitions (red shifted against green and blue for 3–5 frames, U.tsx Cut g=…) read
to the owner as "the film freezes and then jumps"; no check could see them. A first version, built to a guess of the
glitch (bright bars + red and blue split around green), passed the real draft with 0 events; this one, built from the
draft's own glitch frames, finds 20 there (all at glitch cuts) and 0 in clean stock. The channel splits colours too, so
the bar is its own films' rate (build).

  python -I tools/referee/broken_signal.py <film.mp4> [--from S] [--to S] [--json]
  python -I tools/referee/broken_signal.py build          (the channel's own rate → data/referee/magnates-media-broken.json)
"""
import glob, json, os, subprocess, sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np

# a real split duplicates the whole picture: once shifted, two channels' edges match almost exactly (hand Uber's glitches
# 0.50–0.75 against ~0 in place); red lettering over grey — what a plain correlation margin took for a split on the
# channel's films — matches 0.07–0.44 at best (8 events of ours, 23 of 7 channel films, 2026-12-01)
FPS, NCC, GAIN = 24, 0.47, 0.25
ROOT = os.getcwd(); OUT = os.path.join(ROOT, "data", "referee", "magnates-media-broken.json")


def events(f, t0=0.0, t1=None):
    """frames where one colour channel sits shifted sideways against another: the edges of two channels line up at a shift
    of 2 px or more at 192 px wide (10+ px on the film's frame), almost exactly (normalised ≥ NCC) and far better than in
    place (+GAIN), every
    frame at 24 fps; events closer than 0.3 s are one"""
    span = ["-ss", str(t0)] + (["-t", str(t1 - t0)] if t1 else [])
    # one frame at a time from ffmpeg's pipe: memory stays at a few MB whatever the film's length. (2026-12-01: reading
    # whole films into memory took four workers to 65 GB on the 16 GB Mac and the kernel panicked — see MEM below.)
    p = subprocess.Popen(["ffmpeg", "-v", "error", *span, "-i", f, "-an", "-vf", f"fps={FPS},scale=192:108", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
    def ncc(a, b, s):
        x = a[:, 8:-8].ravel(); y = np.roll(b, s, axis=1)[:, 8:-8].ravel(); return float(x @ y / np.sqrt((x @ x) * (y @ y) + 1e-9))
    ev, i, size = [], -1, 192 * 108 * 3
    while True:
        buf = p.stdout.read(size)
        if len(buf) < size: break
        i += 1
        dx = np.diff(np.frombuffer(buf, dtype=np.uint8).reshape(108, 192, 3).astype(np.float32), axis=1); R, G, B = dx[..., 0], dx[..., 1], dx[..., 2]
        if min(R.std(), G.std(), B.std()) < 2: continue
        for a, b in ((G, R), (G, B), (B, R)):
            sc = [ncc(a, b, s) for s in range(-8, 9)]; k = int(np.argmax(sc))
            if abs(k - 8) >= 2 and sc[k] >= NCC and sc[k] - sc[8] >= GAIN: ev.append(round(t0 + i / FPS, 2)); break
    p.wait(); n = i + 1
    if n < 2: return f, 0.0, []
    evs = [t for j, t in enumerate(ev) if j == 0 or t - ev[j - 1] > 0.3]
    return f, len(evs) / max(1e-6, n / FPS / 60), evs


def verdict(f, t0=0.0, t1=None):
    """a film passes at or under the channel's 90th percentile a minute (0.40 over 16 films; median 0.14, worst 1.01 —
    hand Uber's draft 2.06); a scene or any stretch under 2 minutes may hold one. The channel splits colours inside a
    fast move (a zoom blur, a push); hand Uber held a still doubled picture for 3 frames, then snapped back."""
    _, rate, evs = events(f, t0, t1)
    band = json.load(open(OUT))["band"] if os.path.exists(OUT) else {"p90": 0.0, "max": 0.0}
    minutes = len(evs) / rate if rate > 0 else 0.0      # the measured length (no events: passes either way)
    short = minutes < 2
    ok = len(evs) <= 1 if short else rate <= band["p90"]
    return {"pass": ok, "per_min": round(rate, 2), "at": evs[:20], "band": band, "bar": "≤ 1 event" if short else f"≤ {band['p90']:.2f} a minute"}


if __name__ == "__main__":
    if sys.argv[1] == "build":
        films = sorted(glob.glob(os.path.join(ROOT, "Reference", "MagnatesMedia", "*", "*.mp4")))[:16]
        with ProcessPoolExecutor(2) as ex:
            rows = []
            for f, rate, evs in ex.map(events, films):
                rows.append(rate); print(f"  {os.path.basename(os.path.dirname(f))[:30]}: {rate:.2f}/min {evs[:5]}", flush=True)
        band = {"p50": float(np.median(rows)), "p90": float(np.percentile(rows, 90)), "max": float(max(rows))}
        json.dump({"films": len(rows), "band": band}, open(OUT, "w"), indent=1); print(json.dumps(band))
    else:
        a = lambda k: float(sys.argv[sys.argv.index(k) + 1]) if k in sys.argv else None
        rep = verdict(sys.argv[1], a("--from") or 0.0, a("--to")); ok, evs, band = rep["pass"], rep["at"], rep["band"]
        if "--json" in sys.argv: print(json.dumps(rep, default=lambda o: o.item() if hasattr(o, "item") else str(o)))
        else: print(f"{'PASS' if ok else 'FAIL'} broken-signal frames: {len(evs)} ({rep['per_min']:.2f} a minute; the channel's 90th percentile {band['p90']:.2f}; bar {rep['bar']}){' at ' + ', '.join(map(str, evs[:10])) + ' s' if evs else ''}")
        sys.exit(0 if ok else 2)
