"""Integrity: does the film sound or look broken? (Owner, 2026-12-01: a measuring draft hard-muted the music in every
pause — it pushed a style number toward the channel's and sounded faulty; no check could see it, the owner heard it.)
Each measure is counted the same way on the channel's own films, so the bar is what a finished film of the channel has:
  level jumps — the mix's level stepping 12 dB or more inside 20 ms while both sides are above the noise floor (hard
                mutes, clicks, cut-off music), a minute
  freezes     — stretches of 0.5 s or more where the picture does not change (ffmpeg freezedetect), a minute
  stutters    — near-cuts: frame changes too big for a camera move and too small for a cut (scene score 0.18–0.39,
                the cut detector's threshold), a minute — a jump inside a shot reads as a broken edit
  dead air    — pauses a minute where the whole mix (voice, music, effects) stays 20 dB under its speech for 0.7–2 s:
                hand Uber v8 stopped dead at every sentence end, picture and sound together ("freezes, then jumps")
  replays     — seconds a minute of footage replayed within the minute it was first shown (the same moment of a clip
                in two nearby shots: hand Uber's dashcam jumped back 1.2 s at "it didn't end very well for him")
  judder      — seconds a minute where moving footage repeats its frames (a clip slowed to fill a long shot plays each
                frame twice or more: it stutters). Hand Uber, 2026-12-01: 25 shots slowed to 0.3–0.8× after the re-voice
                lengthened them; the owner saw the film "jump"; freezes and near-cuts could not see it.
  hard mutes, clicks — single sound defects by their moment (sound_events.py): one in a film moves no rate a minute
                (fault injection 2026-12-02: a 0.5 s mute and a click passed every rate check)
  broken signal — frames that look like a corrupted file: colour channels split apart AND thin bright bars, at once
                (broken_signal.py). Hand Uber's 22 "glitch" transitions read to the owner as freeze-then-jump; none of the
                measures above could see them.
  python -I tools/referee/integrity.py <film.mp4> [--json]      (needs the film WITH its sound)
  python -I tools/referee/integrity.py build                    channel band → data/referee/magnates-media-integrity.json
"""
import tempfile, glob, json, os, re, subprocess, sys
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


LONGEST = os.path.join(ROOT, "data", "referee", "magnates-media-longest.json")


def freezes(f):
    r = subprocess.run(["ffmpeg", "-v", "info", "-i", f, "-vf", "scale=320:-2,freezedetect=n=0.002:d=0.5", "-an", "-f", "null", "-"], capture_output=True, text=True)
    n = len(re.findall(r"freeze_start", r.stderr))
    return n / (dur(f) / 60)


def longest(f):
    """the longest single freeze and the longest single stretch of stuttering footage, in seconds (a rate a minute let one
    30 s stretch through a 10-minute film: audit 2026-12-03)"""
    r = subprocess.run(["ffmpeg", "-v", "info", "-i", f, "-vf", "scale=320:-2,freezedetect=n=0.002:d=0.5", "-an", "-f", "null", "-"], capture_output=True, text=True)
    fz = max([float(x) for x in re.findall(r"freeze_duration: ([0-9.]+)", r.stderr)], default=0.0)
    b = judder(f, runs=True); run = best = 0
    for x in (b[0] if b else []):
        run = run + 1 if x else 0; best = max(best, run)
    return {"longest_freeze_s": fz, "longest_judder_s": best / b[1] if b else 0.0}


def stutters(f):
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", f, "-vf", "scale=320:-2,select='gt(scene,0.18)',metadata=print:file=-", "-an", "-f", "null", "-"], capture_output=True, text=True)
    sc = [float(x) for x in re.findall(r"scene_score=([0-9.]+)", r.stdout)]
    near = sum(1 for s in sc if 0.18 < s <= 0.39)
    return near / (dur(f) / 60)


def judder(f, runs=False):
    """Seconds a minute in which moving footage repeats frames: in a 1 s window with motion (median change of its moving
    frames above 0.6 levels), a third or more of the frame pairs are repeats (change under 0.25, in runs of 1–3 frames with motion on both sides);
    windows slide by 0.5 s."""
    # frame by frame from ffmpeg's pipe (a whole hour-long film as int16 took this build to 4.2 GB, 2026-12-02)
    p = subprocess.Popen(["ffmpeg", "-v", "error", "-i", f, "-vf", "scale=96:54,format=gray", "-an", "-f", "rawvideo", "-"], stdout=subprocess.PIPE)
    dl, prev = [], None
    while True:
        b = p.stdout.read(96 * 54)
        if len(b) < 96 * 54: break
        x = np.frombuffer(b, np.uint8).astype(np.int16)
        if prev is not None: dl.append(float(np.abs(x - prev).mean()))
        prev = x
    p.wait(); n = len(dl) + 1
    if n < 50: return None
    d = np.array(dl)
    fps = n / dur(f); w = max(1, int(round(fps)))
    # 1 s windows sliding by half a second, so a 2 s judder measures 2 s wherever it starts; any visibly moving window
    # (median change of its moving frames > 0.6). Fault injection 2026-12-02: a slow push at half speed (1.2 levels a frame,
    # every other frame identical for 4 s) passed — the bar was 1.5, and fixed 1 s blocks measured a 2 s judder as 1 s
    # A repeat counts only inside a short run (1–3 frames) with motion on both sides: a slowed clip repeats in rhythm; a cut
    # to a still is one long run (a hold, not judder — 2026-12-02, a cut to a photo at 455.1 s read as 1 s of judder)
    rep = np.zeros(len(d), bool); same = d < 0.25; k = 0
    while k < len(d):
        if same[k]:
            e = k
            while e + 1 < len(d) and same[e + 1]: e += 1
            if e - k < 3 and k > 0 and e + 1 < len(d): rep[k:e + 1] = True
            k = e + 1
        else: k += 1
    h = max(1, w // 2); bad = np.zeros(len(d), bool)
    for i in range(0, len(d) - w, h):
        win = d[i:i + w]; moving = win[win > 0.25]
        if len(moving) >= w * 0.4 and np.median(moving) > 0.6 and rep[i:i + w].mean() >= 1 / 3: bad[i:i + w] = True
    if runs: return bad, fps
    return bad.sum() / fps / (dur(f) / 60)


def replays(f):
    """Seconds a minute of footage shown again within 60 s of its first showing (not a hold: the moment had moved on
    for at least 2 s in between). 4 frames a second at 64×36, a frame is a replay when it matches an earlier one at
    correlation ≥ 0.97 and is not flat; runs of 1 s or more count."""
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", f, "-vf", "fps=4,scale=64:36,format=gray", "-an", "-f", "rawvideo", "-"], capture_output=True)
    fr = np.frombuffer(r.stdout, dtype=np.uint8)
    n = len(fr) // (64 * 36)
    if n < 12: return None   # 3 s: the shortest a replay can be (2 s moved on + a 1 s run). It was 40 (10 s), which skipped nearly every scene (4–9 s) in the scene check
    v = fr[: n * 64 * 36].reshape(n, 64 * 36).astype(np.float32)
    sd = v.std(1); z = (v - v.mean(1, keepdims=True)) / (sd[:, None] + 1e-6)
    hit = np.zeros(n, bool)
    for i in range(n):
        if sd[i] < 8: continue
        lo, hi = max(0, i - 240), i - 2   # 0.5 s: hand Uber jumped back 1.2 s; 2 s (i - 8) hid it. Holds are excluded by "moved on" below
        if hi <= lo: continue
        c = (z[lo:i] @ z[i]) / (64 * 36)
        # a replay only when the picture had moved on in between (some frame after the match < 0.85 like this one): a still
        # photo held under a slow push matches itself 2 s later and is a hold, not a replay (hand Uber 2026-12-02: two
        # held stills at 406–415 and 455–459 s failed a clean minute — the docstring said "moved on", the code never looked)
        js = np.where(c[: hi - lo] >= 0.97)[0]
        hit[i] = any(c[j + 1:].min() < 0.85 for j in js)
    # runs of ≥ 1 s (4 frames)
    secs, run = 0.0, 0
    for h in list(hit) + [False]:
        if h: run += 1
        else:
            if run >= 4: secs += run / 4
            run = 0
    return secs / (dur(f) / 60)


def dead_air(f):
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", f, "-vn", "-ac", "1", "-ar", "16000", "-f", "f32le", "-"], capture_output=True)
    x = np.frombuffer(r.stdout, dtype=np.float32); n = 320
    if len(x) < 16000: return None
    db = 20 * np.log10(np.sqrt(np.mean(x[: len(x) // n * n].reshape(-1, n) ** 2, axis=1)) + 1e-9)
    q = np.percentile(db, 80) - 20
    k, st = 0, None
    for i, d in enumerate(list(db) + [0]):
        if d < q and st is None: st = i
        if d >= q and st is not None:
            if 0.7 <= (i - st) * 0.02 < 2.0: k += 1
            st = None
    return k / (dur(f) / 60)


def measure(f):
    return {"gated_gaps_per_min": gated_gaps(f), "freezes_per_min": freezes(f), "stutters_per_min": stutters(f), "judder_s_per_min": judder(f), "replay_s_per_min": replays(f), "dead_air_per_min": dead_air(f)}


def build(n=16):
    os.makedirs(CACHE, exist_ok=True)
    rows = []
    for mp4 in sorted(glob.glob(os.path.join(ROOT, "Reference", "MagnatesMedia", "*", "*.mp4")))[:n]:
        k = os.path.join(CACHE, os.path.basename(os.path.dirname(mp4))[:8] + ".json")
        m = json.load(open(k)) if os.path.exists(k) else {}
        if "judder_s_per_min" not in m: m["judder_s_per_min"] = judder(mp4)
        if "replay_s_per_min" not in m: m["replay_s_per_min"] = replays(mp4)
        if "dead_air_per_min" not in m: m["dead_air_per_min"] = dead_air(mp4)
        for key, fn in (("gated_gaps_per_min", gated_gaps), ("freezes_per_min", freezes), ("stutters_per_min", stutters)):
            if key not in m: m[key] = fn(mp4)
        json.dump(m, open(k, "w"))
        rows.append(m); print(f"\r  channel films measured {len(rows)}", end="", flush=True)
    print()
    band = {k: {"p50": float(np.median([r[k] for r in rows if r[k] is not None])), "p90": float(np.percentile([r[k] for r in rows if r[k] is not None], 90)), "max": float(max(r[k] for r in rows if r[k] is not None))} for k in rows[0]}
    json.dump({"films": len(rows), "band": band}, open(OUT, "w"), indent=1)
    print(json.dumps(band))


def has_video(f):
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v", "-show_entries", "stream=codec_type", "-of", "csv=p=0", f], capture_output=True, text=True)
    return "video" in r.stdout


def broken(f):
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import broken_signal
    return broken_signal.verdict(f)


def check(f, as_json):
    band = json.load(open(OUT))["band"]
    m = measure(f)
    out = []
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import sound_events
    se = sound_events.events(f); sb = json.load(open(sound_events.OUT))["band"] if os.path.exists(sound_events.OUT) else {"mutes_max": 0, "clicks_max": 0}
    out.append({"measure": "hard_mutes", "ours": len(se["mutes"]), "channel_p50": sb.get("mutes_p50", 0), "bar": sb["mutes_max"], "broken": len(se["mutes"]) > sb["mutes_max"], "at": se["mutes"]})
    out.append({"measure": "clicks", "ours": len(se["clicks"]), "channel_p50": sb.get("clicks_p50", 0), "bar": round(sb.get("clicks_per_min_max", 0), 3), "broken": not sound_events.clicks_ok(se, sb), "at": se["clicks"]})
    if has_video(f):
        import picture_events
        pe = picture_events.events(f); pb = json.load(open(picture_events.OUT))["band"] if os.path.exists(picture_events.OUT) else {"burnt": {"max": 0.0}}
        out.append({"measure": "burnt_stretches", "ours": len(pe["burnt"]), "channel_p50": round(pb["burnt"].get("p50", 0), 2), "bar": round(pb["burnt"]["max"], 2), "broken": (len(pe["burnt"]) > int(pb["burnt"]["max"])) if pe["minutes"] < 2 else picture_events.per_min(pe, "burnt") > pb["burnt"]["max"], "at": [x[0] for x in pe["burnt"]]})
        b = broken(f)
        out.append({"measure": "broken_signal_frames", "ours": len(b["at"]), "channel_p50": round(b["band"].get("p50", 0), 2), "bar": 1, "broken": not b["pass"], "at": b["at"]})
    for k, v in m.items():
        if v is None or k not in band: continue
        # gated gaps: the channel stops its music hard at chosen moments too (7.8–35.2 a minute), so above its 90th percentile
        # fails (a test copy with hard mutes in every pause: 35.4; the real film: 19.2). Freezes and stutters: above its extreme.
        bar = band[k]["p90"] if k in ("gated_gaps_per_min", "judder_s_per_min", "replay_s_per_min", "dead_air_per_min") else band[k]["max"] * 1.1  # judder: one channel film (2022-11-16) runs 11.3 s a minute, the rest 0.3–3.2
        out.append({"measure": k, "ours": round(v, 2), "channel_p50": round(band[k]["p50"], 2), "bar": round(bar, 2), "broken": v > bar})
    lb = json.load(open(LONGEST)) if os.path.exists(LONGEST) else None
    if has_video(f):
        lo = longest(f)
        for k, v in lo.items(): out.append({"measure": k, "ours": round(v, 1), "channel_p50": lb[k]["p50"] if lb else None, "bar": lb[k]["bar"] if lb else 0, "broken": (not lb) or v > lb[k]["bar"]})
    rep = {"pass": not any(o["broken"] for o in out), "measures": out}
    if as_json: print(json.dumps(rep, default=lambda o: o.item() if hasattr(o, "item") else str(o)))
    else:
        for o in out: print(f"{'BROKEN' if o['broken'] else 'ok    '} {o['measure']:<22} ours {o['ours']:<7} channel median {o['channel_p50']}, bar {o['bar']}{' at ' + ', '.join(map(str, o['at'][:10])) + ' s' if o.get('at') else ''}")


def scene(f, as_json):
    """One scene's motion, before the film is put together: no freeze, no footage replayed inside it, judder only in a
    passing frame (≤ 1 s) — the cheapest place to catch them (owner, 2026-12-01: errors caught very fast and at the
    cheaper stage)."""
    d = dur(f)
    r = subprocess.run(["ffmpeg", "-v", "info", "-i", f, "-vf", "scale=320:-2,freezedetect=n=0.002:d=0.5", "-an", "-f", "null", "-"], capture_output=True, text=True)
    fz = [float(x) for x in re.findall(r"freeze_start: ([0-9.]+)", r.stderr)]
    j = (judder(f) or 0) * d / 60; rp = (replays(f) or 0) * d / 60
    b = broken(f)
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import picture_events
    pe = picture_events.events(f)
    rep = {"pass": not fz and j <= 1.0 and rp == 0 and b["pass"] and not pe["burnt"], "burnt": pe["burnt"], "freezes": [round(x, 2) for x in fz], "judder_s": round(j, 2), "replay_s": round(rp, 2), "broken_signal": b["at"]}
    if as_json: print(json.dumps(rep, default=lambda o: o.item() if hasattr(o, "item") else str(o)))
    else: print(f"{'PASS' if rep['pass'] else 'FAIL'} scene motion: {len(fz)} freeze(s){' at ' + str(rep['freezes']) if fz else ''}, judder {rep['judder_s']} s (≤ 1), footage replayed {rep['replay_s']} s (0), broken-signal frames {len(b['at'])}{' at ' + str(b['at']) if b['at'] else ''} (≤ 1), burnt or washed-out stretches {len(pe['burnt'])}{' at ' + str(pe['burnt']) if pe['burnt'] else ''} (0)")


def build_longest():
    """the longest single freeze and stutter of 12 channel films (10 minutes each); the bar is their second-longest and a
    little more (one 2023 film holds a still for 15 s on purpose)"""
    v = []
    with tempfile.TemporaryDirectory() as d:
        for f in sorted(glob.glob(os.path.join(ROOT, "Reference", "MagnatesMedia", "*", "*.mp4")))[::3][:12]:
            t = os.path.join(d, "a.mp4")
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", "60", "-t", "600", "-i", f, "-an", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "18", "-vf", "scale=640:-2", t], check=True)
            v.append(longest(t)); print(v[-1], os.path.basename(os.path.dirname(f))[:50], flush=True)
    out = {k: {"p50": round(float(np.median([x[k] for x in v])), 1), "bar": round(sorted(x[k] for x in v)[-2] * 1.1 + 0.5, 1)} for k in v[0]}
    json.dump(out, open(LONGEST + ".tmp", "w"), indent=1); os.replace(LONGEST + ".tmp", LONGEST); print(out)


if __name__ == "__main__" and sys.argv[1:2] == ["build-longest"]: build_longest(); sys.exit()
if __name__ == "__main__":
    if sys.argv[1] == "build": build()
    elif sys.argv[1] == "scene": scene(sys.argv[2], "--json" in sys.argv)
    else: check(sys.argv[1], "--json" in sys.argv)
