"""Single picture defects by their moment (a share over a film cannot see one of them):
  burnt — a stretch of 2 s or more in which every frame is blown out: over 5 % of the picture pure white (≥ 250), or washed
          out, its darkest 2 % no darker than WASH (a brightness lift over the whole frame: fault injection 2026-12-02,
          +0.45 lifted a dark shot's average from 40 to 168 with 1.2 % pure white, and passed the preflight's share rule)
Frames skipped mid-shot are refused in the plan instead (footage_plan.py): by pixels a skip reads like the channel's own
fast edits (×4.7 the motion around it, correlation 0.91 — the clean minute's real cuts ×4.1–15.6, 0.81–0.95).
The channel's own films set the bar (build), a minute.

  python -I tools/referee/picture_events.py <film.mp4> [--json]
  python -I tools/referee/picture_events.py build        (16 channel films → data/referee/magnates-media-picture-events.json)
"""
import glob, json, os, subprocess, sys
import numpy as np

ROOT = os.getcwd(); OUT = os.path.join(ROOT, "data", "referee", "magnates-media-picture-events.json")
W, H, FPS = 96, 54, 24
WASH = 70          # the darkest 2 % of the frame at 70 of 255 or brighter: no black left in the picture


def frames(f):
    """grey 96×54 frames and each frame's pure-white share, one at a time from ffmpeg's pipe (never a whole film in memory)"""
    p = subprocess.Popen(["ffmpeg", "-v", "error", "-i", f, "-an", "-vf", f"fps={FPS},scale={W}:{H},format=gray", "-f", "rawvideo", "-"], stdout=subprocess.PIPE)
    while True:
        b = p.stdout.read(W * H)
        if len(b) < W * H: break
        yield np.frombuffer(b, np.uint8)
    p.wait()


def events(f):
    white, low = [], []
    for g in frames(f):
        white.append(float((g >= 250).mean())); low.append(float(np.percentile(g, 2)))
    n = len(white); T = n / FPS
    burnt, run, lift = [], 0, []
    for i, (w, l) in enumerate(zip(white + [0.0], low + [0.0])):
        if w > 0.05 or l >= WASH: run += 1; lift.append(l)
        else:
            if run >= 2 * FPS: burnt.append([round((i - run) / FPS, 2), round(i / FPS, 2)])
            run = 0
    return {"burnt": burnt, "minutes": round(T / 60, 3), "darkest_p99": float(np.percentile(low, 99)) if low else 0.0}


def per_min(e, k): return len(e[k]) / max(e["minutes"], 1e-6)


if __name__ == "__main__":
    if sys.argv[1] == "build":
        rows = []
        for mp4 in sorted(glob.glob(os.path.join(ROOT, "Reference", "MagnatesMedia", "*", "*.mp4")))[:16]:
            e = events(mp4); rows.append(e)
            print(f"  {os.path.basename(os.path.dirname(mp4))[:30]}: {len(e['burnt'])} burnt {e['burnt'][:3]} ({e['minutes']} min; darkest-2 % p99 {e['darkest_p99']:.0f})", flush=True)
        band = {k: {"p50": float(np.median([per_min(r, k) for r in rows])), "p90": float(np.percentile([per_min(r, k) for r in rows], 90)), "max": float(max(per_min(r, k) for r in rows))} for k in ("burnt",)}
        band["darkest_p99_max"] = float(max(r["darkest_p99"] for r in rows))
        tmp = OUT + ".tmp"; json.dump({"films": len(rows), "band": band}, open(tmp, "w"), indent=1); os.replace(tmp, OUT); print(json.dumps(band))
    else:
        e = events(sys.argv[1])
        band = json.load(open(OUT))["band"] if os.path.exists(OUT) else {"burnt": {"max": 0.0}}
        # a short piece (a scene, a minute) may hold none beyond what the channel's worst film shows in a minute, rounded down
        bad = {k: (len(e[k]) > int(band[k]["max"]) if e["minutes"] < 2 else per_min(e, k) > band[k]["max"]) for k in ("burnt",)}
        rep = {"pass": not any(bad.values()), **e, "broken": bad, "band": band}
        if "--json" in sys.argv: print(json.dumps(rep, default=lambda o: o.item() if hasattr(o, "item") else str(o)))
        else: print(f"{'PASS' if rep['pass'] else 'FAIL'} picture events: {len(e['burnt'])} burnt stretch(es){' at ' + str(e['burnt'][:5]) if e['burnt'] else ''} (channel at most {band['burnt']['max']:.2f} a minute)")
        sys.exit(0 if rep["pass"] else 2)
