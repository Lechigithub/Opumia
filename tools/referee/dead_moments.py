"""Dead moments: the picture nearly still AND the sound near-silent at once, for 1 s or more — the film stops.
Hand Uber (2026-12-01): at every chapter break the music had ended and the title card sat still, 1.8–3.8 s; the owner
saw "everything freezes, then jumps". Silence alone is the channel's own device (8–29 near-silent stretches a film), a
held picture alone is too; both at once is what this counts, against the channel's own films.
  python -I tools/referee/dead_moments.py <film.mp4> [--from S] [--to S] [--allow from-to,…] [--json]
  python -I tools/referee/dead_moments.py build"""
import glob, json, os, subprocess, sys
import numpy as np
ROOT = os.getcwd(); OUT = os.path.join(ROOT, "data", "referee", "magnates-media-dead.json")


def measure(f, t0=0.0, t1=None):
    span = ["-ss", str(t0)] + (["-t", str(t1 - t0)] if t1 else [])
    r = subprocess.run(["ffmpeg", "-v", "error", *span, "-i", f, "-vn", "-ac", "1", "-ar", "16000", "-f", "f32le", "-"], capture_output=True)
    x = np.frombuffer(r.stdout, dtype=np.float32); n = 1600                       # 0.1 s
    db = 20 * np.log10(np.sqrt(np.mean(x[: len(x) // n * n].reshape(-1, n) ** 2, axis=1)) + 1e-9)
    r = subprocess.run(["ffmpeg", "-v", "error", *span, "-i", f, "-an", "-vf", "fps=10,scale=64:36,format=gray", "-f", "rawvideo", "-"], capture_output=True)
    v = np.frombuffer(r.stdout, dtype=np.uint8); m = len(v) // (64 * 36); v = v[: m * 64 * 36].reshape(m, -1).astype(np.float32)
    mot = np.r_[0, np.abs(np.diff(v, axis=0)).mean(1)]                               # picture change per 0.1 s
    k = min(len(db), len(mot)); db, mot = db[:k], mot[:k]
    sp = np.percentile(db, 80)
    dead = (db < sp - 20) & (mot < 0.8)
    out, st = [], None
    for i, d in enumerate(list(dead) + [False]):
        if d and st is None: st = i
        if not d and st is not None:
            if i - st >= 10: out.append([round(t0 + st / 10, 1), round(t0 + i / 10, 1)])
            st = None
    return {"dead_per_min": len(out) / max(1e-6, k / 10 / 60), "at": out}


if __name__ == "__main__":
    if sys.argv[1] == "build":
        rows = []
        for mp4 in sorted(glob.glob(os.path.join(ROOT, "Reference", "MagnatesMedia", "*", "*.mp4")))[:16]:
            m = measure(mp4); rows.append(m["dead_per_min"]); print(f"  {os.path.basename(os.path.dirname(mp4))[:30]}: {m['dead_per_min']:.2f}/min {m['at'][:4]}")
        band = {"p50": float(np.median(rows)), "p90": float(np.percentile(rows, 90)), "max": float(max(rows))}
        json.dump({"films": len(rows), "band": band}, open(OUT, "w"), indent=1); print(json.dumps(band))
    else:
        f = sys.argv[1]; arg = lambda k, d=None: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d
        m = measure(f, float(arg("--from", 0)), float(arg("--to")) if arg("--to") else None)
        allow = [tuple(map(float, x.split("-"))) for x in (arg("--allow", "") or "").split(",") if x]
        at = [h for h in m["at"] if not any(a - 0.5 <= h[0] and h[1] <= b + 0.5 for a, b in allow)]
        band = json.load(open(OUT))["band"] if os.path.exists(OUT) else None
        ok = not at if band is None else (len(at) == 0 or m["dead_per_min"] <= band["p50"])
        rep = {"pass": ok, "dead_per_min": round(m["dead_per_min"], 2), "at": at, "band": band}
        if "--json" in sys.argv: print(json.dumps(rep))
        else: print(f"{'PASS' if ok else 'FAIL'} dead moments: {len(at)} (picture still and sound near-silent for 1 s+){' at ' + ', '.join(str(a) + '-' + str(b) for a, b in at[:8]) + ' s' if at else ''}{'' if band is None else f' — the channel: median {band[chr(112)+chr(53)+chr(48)]:.2f} a minute'}")
        sys.exit(0 if ok else 2)
