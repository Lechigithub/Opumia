"""The same picture coming back: the share of a film's frames (one every 4 s) that look like a frame shown 20 s or more
earlier (SigLIP, cosine > 0.88). Hand Uber returned to the same few stock drivers and one dashcam clip: 20 % of its frames,
the channel's films 0–10 % (owner, 2026-12-03). Every file was credited and every moment was new, so no file check saw it.
The bar is the channel's own films over the same length (95th percentile of their stretches).

  python -I tools/referee/repeats.py <film.mp4> [--json]
  python -I tools/referee/repeats.py build      (37 channel films → data/referee/magnates-media-repeats.f16 + .json; ~20 min)
"""
import glob, json, os, subprocess, sys, tempfile
import numpy as np

ROOT = os.getcwd(); OUT = os.path.join(ROOT, "data", "referee", "magnates-media-repeats")
STEP, APART, SAME = 4.0, 5, 0.88      # a frame every 4 s; 5 frames = 20 s apart; alike above this
N, D = 160, 1152                      # the first 10:40 of each channel film after its opening minute


def seconds(f):
    return float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], capture_output=True, text=True).stdout or 0)


def embed(items):
    with tempfile.TemporaryDirectory() as d:
        r = subprocess.run([sys.executable, "-I", os.path.join(ROOT, "tools", "siglip", "embed.py"), "--out", d + "/e"], input="\n".join(json.dumps(x) for x in items), text=True, capture_output=True)
        if r.returncode: raise RuntimeError(r.stderr[-300:])
        return np.fromfile(d + "/e.f16", np.float16).reshape(len(items), D).astype(np.float32)


def share(e):
    """which frames look like one shown ≥ 20 s earlier (a frame that could not be read is left out)"""
    ok = np.linalg.norm(e, axis=1) > 0.5; M = e @ e.T; out = []
    for i in range(APART + 1, len(e)):
        if not ok[i]: continue
        j = int(np.argmax(M[i, : i - APART])); out.append((i, j, float(M[i, j])))
    hit = [x for x in out if x[2] > SAME]
    return (len(hit) / len(out) if out else 0.0), hit


def bar(n):
    """the channel's 95th percentile over stretches of n frames"""
    E = np.fromfile(OUT + ".f16", np.float16).reshape(-1, N, D).astype(np.float32); v = []
    n = min(n, N)
    for f in E:
        for s in range(0, N - n + 1, max(1, n // 2)): v.append(share(f[s : s + n])[0])
    return float(np.percentile(v, 95)), len(v)


def main():
    if sys.argv[1] == "build":
        fs = sorted(glob.glob(os.path.join(ROOT, "Reference", "MagnatesMedia", "*", "*.mp4")))
        fs = [f for f in fs if seconds(f) > 60 + N * STEP]; rows = []
        for f in fs:
            e = embed([{"file": f, "t": 60 + STEP * i} for i in range(N)]); rows.append(e.astype(np.float16)); print(f"{share(e)[0]:.0%}  {os.path.basename(os.path.dirname(f))[:60]}", flush=True)
        np.stack(rows).tofile(OUT + ".f16.tmp"); os.replace(OUT + ".f16.tmp", OUT + ".f16")
        json.dump({"films": len(fs), "shares": sorted(round(share(e.astype(np.float32))[0], 3) for e in rows)}, open(OUT + ".json", "w"), indent=1); return
    f = sys.argv[1]; L = seconds(f); ts = [STEP * i + 2 for i in range(int((L - 2) / STEP))]
    e = embed([{"file": f, "t": t} for t in ts]); s, hit = share(e); b, _ = bar(len(ts))
    # a very short film has few frames: one repeat alone never fails it
    ok = s <= b or len(hit) <= 1
    at = [[round(ts[i]), round(ts[j])] for i, j, _ in hit]
    if "--json" in sys.argv: print(json.dumps({"pass": ok, "share": round(s, 3), "bar": round(b, 3), "at": at}))
    else: print(f"{'PASS' if ok else 'FAIL'}  {s:.0%} of frames repeat an earlier picture (channel films this long: ≤ {b:.0%}); [seconds, first seen]: {at[:30]}")


if __name__ == "__main__": main()
