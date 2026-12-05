"""The music stops and starts again for no reason: one short hole (0.2–0.9 s) in music that plays smoothly on both sides, with
nobody speaking over it. Hand Chinese cars was posted with one at 11:42 (owner, 2026-12-04: "a sound break or jump"): every check let it
pass because the pause checks count a rate, and a marked drop-out was excused from all of them. Depth alone is no fault (the channel's
films fall as deep about once a minute, where rhythmic music breathes): a break is ALONE, 15 s from any other, and EXPOSED.
26 minutes of 13 channel films hold one; that film's 12 minutes hold the one the owner heard
and one more (6:37, 0.2 s). The cause itself, a marked drop-out under 1 s, is refused at the source (scene-rules.ts: MIN_DROP).
  python -I tools/referee/sound_breaks.py <film> [--json]
Run from the repository root."""
import json, os, subprocess, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
SR, H = 16000, 800   # 50 ms


def lev(x):
    n = len(x) // H
    return 10 * np.log10((x[: n * H].reshape(n, H) ** 2).mean(1) + 1e-9)


def notches(V, B, d=12):
    """(time, length) of every short hole in the music: at least d dB down, the same music level on both sides"""
    sp = np.percentile(V, 80); o = []; i = 20
    while i < len(B) - 30:
        pre, best = np.median(B[i - 12:i]), None
        for w in range(4, 19):
            post, mid = np.median(B[i + w:i + w + 12]), np.percentile(B[i + 1:i + w - 1], 75)
            if pre - mid >= d and post - mid >= d and min(pre, post) > sp - 32 and abs(pre - post) < 8: best = w
        if best: o.append((i * 0.05, best * 0.05)); i += best + 10
        i += 1
    return o


def breaks(V, B):
    """what any of three depths finds alone and exposed (the same hole reads 1–3 dB shallower when the film is separated in other pieces)"""
    sp, out = np.percentile(V, 80), []
    for d in (8, 9, 10):
        n = notches(V, B, d)
        for t, w in n:
            if any(x != t and abs(x - t) < 15 for x, _ in n) or V[int(t / 0.05): int((t + w) / 0.05) + 1].max() >= sp - 18: continue
            if not any(abs(t - x) < 1 for x, _ in out): out.append((round(t, 2), round(w, 2)))
    return sorted(out)


def film(f):
    import crafts
    d = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], capture_output=True, text=True).stdout)
    V, B, t = [], [], 0.0
    while t < d - 5:   # a minute at a time: memory stays small whatever the length
        e = d if d - t < 75 else t + 60
        v, b = crafts.stems(f, t, e); V.append(lev(v)); B.append(lev(b)); t = e
    return breaks(np.concatenate(V), np.concatenate(B))


if __name__ == "__main__":
    b = film(sys.argv[1]); rep = {"pass": not b, "breaks": b}
    print(json.dumps(rep) if "--json" in sys.argv else f"{'FAIL' if b else 'PASS'} sound breaks: {', '.join(f'{int(t) // 60}:{t % 60:04.1f} ({w} s)' for t, w in b) or 'none'}")
    sys.exit(2 if b else 0)
