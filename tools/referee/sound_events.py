"""Single sound defects, each named by its moment: a rate a minute cannot see one of them in a whole film.
  hard mute — the whole mix falls from sound (≥ −45 dBFS) to digital silence (≤ −75 dBFS) within 20 ms and stays there
              ≥ 0.1 s, away from the film's first second and last 3 s (a dropped or zeroed stretch; fault injection
              2026-12-02: a 0.5 s mute mid-film passed every rate check)
  click     — one sample-to-sample step far above its surroundings (≥ 0.25 of full scale, ≥ 12× the step's RMS over the
              20 ms around it, and ≥ 3.5× the third-largest step in those 20 ms: alone, not a sibilant, cymbal or drum): a splice or an overflow, not a sound the channel puts in a film
The channel's own films set the bar (build): at most as many as its worst film, per film.

  python -I tools/referee/sound_events.py <film or audio> [--json]
  python -I tools/referee/sound_events.py build       (16 channel films → data/referee/magnates-media-sound-events.json)
"""
import glob, json, os, subprocess, sys
import numpy as np

SR = 48000; ROOT = os.getcwd(); OUT = os.path.join(ROOT, "data", "referee", "magnates-media-sound-events.json")
HOP = SR // 100        # 10 ms


def stream(f, chunk_s=30):
    """mono float32 chunks from ffmpeg's pipe: memory stays at a few MB whatever the film's length (2026-12-01: a measure
    that read whole films into memory caused a kernel panic)"""
    p = subprocess.Popen(["ffmpeg", "-v", "error", "-i", f, "-vn", "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], stdout=subprocess.PIPE)
    size = chunk_s * SR * 4
    while True:
        b = p.stdout.read(size)
        if not b: break
        yield np.frombuffer(b[: len(b) // 4 * 4], dtype=np.float32)
    p.wait()


def events(f):
    db, clicks, tail, pos = [], [], np.zeros(0, np.float32), 0
    for x in stream(f):
        y = np.concatenate([tail, x]); base = pos - len(tail)
        # clicks: steps far above their 20 ms neighbourhood
        d = np.diff(y); a = np.abs(d)
        if len(a) > 2 * 960:
            k = np.ones(960) / 960; rms = np.sqrt(np.convolve(a * a, k, "same")) + 1e-6
            hit = np.where((a >= 0.25) & (a >= 12 * rms))[0]
            hit = hit[(hit > 480) & (hit < len(a) - 480)]
            # alone in its 20 ms: ≥ 3.5× the third-largest step around it (a click's rise and fall are the two largest).
            # The channel's sharp sounds — sibilants, cymbals, drum attacks — sit at 1.3–2.3; an injected click at 19.9 on quiet sound, 4.36 clipped on loud music
            # (2026-12-02: a "3× the steps beside it" test counted 13–256 of the channel's sounds a film as clicks)
            hit = np.array([h for h in hit if a[h] >= 3.5 * np.sort(a[h - 480:h + 480])[-3]], dtype=int)
            clicks += [round((base + h) / SR, 3) for h in hit if base + h >= pos - 480]
        # 10 ms levels of the new samples only
        n = len(x) // HOP
        fr = x[: n * HOP].reshape(n, HOP)
        db += list(20 * np.log10(np.sqrt((fr * fr).mean(1)) + 1e-9))
        pos += len(x); tail = x[-960:]
    db = np.array(db); T = len(db) / 100
    mutes = []
    for i in range(3, len(db) - 10):
        if db[i - 3:i].max() >= -45 and db[i - 1] >= -45 and (db[i:i + 10] <= -75).all() and db[i - 2] - db[i + 1] >= 30:
            t = i / 100
            if 1.0 <= t <= T - 3.0 and (not mutes or t - mutes[-1] > 0.5): mutes.append(round(t, 2))
    cs = sorted(c for c in set(clicks) if 1.0 <= c <= T - 1.0)       # a file's first and last second: cut edges, not clicks
    clicks = [c for j, c in enumerate(cs) if j == 0 or c - cs[j - 1] > 0.05]
    return {"mutes": mutes, "clicks": clicks, "minutes": round(T / 60, 2)}


def clicks_ok(e, band):
    """a film: no more clicks a minute than the channel's worst film (its films run 15–66 min, so a count per film is not
    comparable); a piece under 2 minutes: none (the channel's worst is 3 in 66 minutes)"""
    if e["minutes"] < 2: return len(e["clicks"]) == 0
    return len(e["clicks"]) / e["minutes"] <= band.get("clicks_per_min_max", 0.0)


if __name__ == "__main__":
    if sys.argv[1] == "build":
        rows = []
        for mp4 in sorted(glob.glob(os.path.join(ROOT, "Reference", "MagnatesMedia", "*", "*.mp4")))[:16]:
            e = events(mp4); rows.append(e)
            print(f"  {os.path.basename(os.path.dirname(mp4))[:30]}: {len(e['mutes'])} mutes {e['mutes'][:4]}, {len(e['clicks'])} clicks {e['clicks'][:4]}", flush=True)
        pm = lambda r, k: len(r[k]) / max(r["minutes"], 1e-6)
        band = {"mutes_max": max(len(r["mutes"]) for r in rows), "clicks_max": max(len(r["clicks"]) for r in rows),
                "mutes_p50": float(np.median([len(r["mutes"]) for r in rows])), "clicks_p50": float(np.median([len(r["clicks"]) for r in rows])),
                "clicks_per_min_max": float(max(pm(r, "clicks") for r in rows))}
        tmp = OUT + ".tmp"; json.dump({"films": len(rows), "band": band}, open(tmp, "w"), indent=1); os.replace(tmp, OUT); print(json.dumps(band))
    else:
        e = events(sys.argv[1])
        band = json.load(open(OUT))["band"] if os.path.exists(OUT) else {"mutes_max": 0, "clicks_max": 0}
        ok = len(e["mutes"]) <= band["mutes_max"] and clicks_ok(e, band)
        rep = {"pass": ok, **e, "band": band}
        if "--json" in sys.argv: print(json.dumps(rep, default=lambda o: o.item() if hasattr(o, "item") else str(o)))
        else: print(f"{'PASS' if ok else 'FAIL'} sound events: {len(e['mutes'])} hard mute(s){' at ' + ', '.join(map(str, e['mutes'][:10])) + ' s' if e['mutes'] else ''} (channel at most {band['mutes_max']} a film), {len(e['clicks'])} click(s){' at ' + ', '.join(map(str, e['clicks'][:10])) + ' s' if e['clicks'] else ''} (channel at most {band.get('clicks_per_min_max', 0):.3f} a minute)")
        sys.exit(0 if ok else 2)
