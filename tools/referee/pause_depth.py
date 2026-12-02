"""How deep the whole mix falls in a pause: the sound under the narrator's pauses (music, room) against the speech.
Hand Uber (2026-12-01): pauses fell 24–28 dB, nearly to silence — the owner heard "a sharp pause, then a jump" at
sentence after sentence. Counted the same way on the channel's films:
pauses of 0.4 s or more at least 18 dB under the speech level (80th percentile of 20 ms frames), their median depth
and how many a minute.
  python -I tools/referee/pause_depth.py <film.mp4> [--json]      python -I tools/referee/pause_depth.py build"""
import glob, json, os, subprocess, sys
import numpy as np
ROOT = os.getcwd(); OUT = os.path.join(ROOT, "data", "referee", "magnates-media-pauses.json")
def measure(f):
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", f, "-vn", "-ac", "1", "-ar", "16000", "-f", "f32le", "-"], capture_output=True)
    x = np.frombuffer(r.stdout, dtype=np.float32); n = 320
    db = 20 * np.log10(np.sqrt(np.mean(x[: len(x) // n * n].reshape(-1, n) ** 2, axis=1)) + 1e-9)
    sp = np.percentile(db, 80); out, st = [], None
    for i, d in enumerate(list(db) + [0]):
        if d < sp - 18 and st is None: st = i
        if d >= sp - 18 and st is not None:
            if (i - st) * 0.02 >= 0.4: out.append((st * 0.02, (i - st) * 0.02, float(sp - np.median(db[st:i]))))
            st = None
    mins = len(db) * 0.02 / 60
    depth = float(np.median([o[2] for o in out])) if out else 0.0
    return {"deep_pauses_per_min": len(out) / mins, "depth_db": depth, "at": [round(o[0], 2) for o in out]}
if __name__ == "__main__":
    if sys.argv[1] == "build":
        rows = []
        for mp4 in sorted(glob.glob(os.path.join(ROOT, "Reference", "MagnatesMedia", "*", "*.mp4")))[:16]:
            m = measure(mp4); rows.append(m); print(f"  {os.path.basename(os.path.dirname(mp4))[:30]}: {m['deep_pauses_per_min']:.1f}/min, {m['depth_db']:.1f} dB")
        band = {k: {"p10": float(np.percentile([r[k] for r in rows], 10)), "p50": float(np.median([r[k] for r in rows])), "p90": float(np.percentile([r[k] for r in rows], 90))} for k in ("deep_pauses_per_min", "depth_db")}
        json.dump({"films": len(rows), "band": band}, open(OUT, "w"), indent=1); print(json.dumps(band))
    else:
        band = json.load(open(OUT))["band"]; m = measure(sys.argv[1])
        ok = m["deep_pauses_per_min"] <= band["deep_pauses_per_min"]["p90"] and m["depth_db"] <= band["depth_db"]["p90"]
        rep = {"pass": ok, "deep_pauses_per_min": round(m["deep_pauses_per_min"], 2), "depth_db": round(m["depth_db"], 1), "band": band, "at": m["at"][:12]}
        if "--json" in sys.argv: print(json.dumps(rep))
        else: print(f"{'PASS' if ok else 'FAIL'} pauses: {rep['deep_pauses_per_min']} deep pauses a minute (channel ≤ {band['deep_pauses_per_min']['p90']:.1f}), {rep['depth_db']} dB deep (channel ≤ {band['depth_db']['p90']:.1f}){'' if ok else ' at ' + ', '.join(map(str, rep['at'][:8])) + ' s — the bed must carry the pauses'}")
        sys.exit(0 if ok else 2)
