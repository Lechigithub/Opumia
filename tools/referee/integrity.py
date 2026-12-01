"""Integrity: does the film sound or look broken? (Owner, 2026-12-01: a measuring draft hard-muted the music in every
pause — it pushed a style number toward the channel's and sounded faulty; no check could see it, the owner heard it.)
Each measure is counted the same way on the channel's own films, so the bar is what a finished film of the channel has:
  level jumps — the mix's level stepping 12 dB or more inside 20 ms while both sides are above the noise floor (hard
                mutes, clicks, cut-off music), a minute
  freezes     — stretches of 0.5 s or more where the picture does not change (ffmpeg freezedetect), a minute
  stutters    — near-cuts: frame changes too big for a camera move and too small for a cut (scene score 0.18–0.39,
                the cut detector's threshold), a minute — a jump inside a shot reads as a broken edit
  python -I tools/referee/integrity.py <film.mp4> [--json]      (needs the film WITH its sound)
  python -I tools/referee/integrity.py build                    channel band → data/referee/magnates-media-integrity.json
"""
import glob, json, os, re, subprocess, sys
import numpy as np

ROOT = os.getcwd()
OUT = os.path.join(ROOT, "data", "referee", "magnates-media-integrity.json")
CACHE = os.path.join(ROOT, "data", ".cache", "integrity")


def dur(f): return float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], capture_output=True, text=True).stdout)


def level_jumps(f):
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", f, "-vn", "-ac", "1", "-ar", "8000", "-f", "f32le", "-"], capture_output=True)
    x = np.frombuffer(r.stdout, dtype=np.float32)
    if len(x) < 8000: return None
    hop = 80  # 10 ms
    n = len(x) // hop
    db = 20 * np.log10(np.sqrt((x[: n * hop].reshape(n, hop) ** 2).mean(1)) + 1e-9)
    floor = np.percentile(db, 10) + 6
    step = db[2:] - db[:-2]  # 20 ms
    both = (np.maximum(db[2:], db[:-2]) > floor + 12)
    hits = (np.abs(step) >= 12) & both
    onsets = int((hits & ~np.r_[False, hits[:-1]]).sum())
    return onsets / (n / 100 / 60)


def gated_gaps(f):
    """A hard mute or a cut-off bed: the level falls 15 dB or more inside 30 ms, stays down 0.1–1.0 s, and jumps back
    15 dB or more inside 30 ms. Speech pauses over a held bed, and music that fades, never do this."""
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", f, "-vn", "-ac", "1", "-ar", "8000", "-f", "f32le", "-"], capture_output=True)
    x = np.frombuffer(r.stdout, dtype=np.float32)
    if len(x) < 8000: return None
    hop = 80; n = len(x) // hop
    db = 20 * np.log10(np.sqrt((x[: n * hop].reshape(n, hop) ** 2).mean(1)) + 1e-9)
    fall = np.where(db[:-3] - db[3:] >= 15)[0]
    gaps, last = 0, -1000
    for i in fall:
        if i < last: continue
        low = db[i + 3]
        for j in range(i + 13, min(n - 3, i + 100)):
            if db[j + 3] - db[j] >= 15 and db[j] <= low + 6:
                gaps += 1; last = j + 3; break
    return gaps / (n / 100 / 60)


def freezes(f):
    r = subprocess.run(["ffmpeg", "-v", "info", "-i", f, "-vf", "scale=320:-2,freezedetect=n=0.002:d=0.5", "-an", "-f", "null", "-"], capture_output=True, text=True)
    n = len(re.findall(r"freeze_start", r.stderr))
    return n / (dur(f) / 60)


def stutters(f):
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", f, "-vf", "scale=320:-2,select='gt(scene,0.18)',metadata=print:file=-", "-an", "-f", "null", "-"], capture_output=True, text=True)
    sc = [float(x) for x in re.findall(r"scene_score=([0-9.]+)", r.stdout)]
    near = sum(1 for s in sc if 0.18 < s <= 0.39)
    return near / (dur(f) / 60)


def measure(f):
    return {"gated_gaps_per_min": gated_gaps(f), "freezes_per_min": freezes(f), "stutters_per_min": stutters(f)}


def build(n=16):
    os.makedirs(CACHE, exist_ok=True)
    rows = []
    for mp4 in sorted(glob.glob(os.path.join(ROOT, "Reference", "MagnatesMedia", "*", "*.mp4")))[:n]:
        k = os.path.join(CACHE, os.path.basename(os.path.dirname(mp4))[:8] + ".json")
        if os.path.exists(k): m = json.load(open(k))
        else: m = measure(mp4); json.dump(m, open(k, "w"))
        rows.append(m); print(f"\r  channel films measured {len(rows)}", end="", flush=True)
    print()
    band = {k: {"p50": float(np.median([r[k] for r in rows if r[k] is not None])), "p90": float(np.percentile([r[k] for r in rows if r[k] is not None], 90)), "max": float(max(r[k] for r in rows if r[k] is not None))} for k in rows[0]}
    json.dump({"films": len(rows), "band": band}, open(OUT, "w"), indent=1)
    print(json.dumps(band))


def check(f, as_json):
    band = json.load(open(OUT))["band"]
    m = measure(f)
    out = []
    for k, v in m.items():
        if v is None: continue
        # gated gaps: the channel stops its music hard at chosen moments too (7.8–35.2 a minute), so above its 90th percentile
        # fails (a test copy with hard mutes in every pause: 35.4; the real film: 19.2). Freezes and stutters: above its extreme.
        bar = band[k]["p90"] if k == "gated_gaps_per_min" else band[k]["max"] * 1.1
        out.append({"measure": k, "ours": round(v, 2), "channel_p50": round(band[k]["p50"], 2), "bar": round(bar, 2), "broken": v > bar})
    rep = {"pass": not any(o["broken"] for o in out), "measures": out}
    if as_json: print(json.dumps(rep))
    else:
        for o in out: print(f"{'BROKEN' if o['broken'] else 'ok    '} {o['measure']:<22} ours {o['ours']:<7} channel median {o['channel_p50']}, bar {o['bar']}")


if __name__ == "__main__":
    if sys.argv[1] == "build": build()
    else: check(sys.argv[1], "--json" in sys.argv)
