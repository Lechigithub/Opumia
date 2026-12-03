"""All-crafts comparison: a film against MagnatesMedia's own films, on what the still-picture referee cannot see.

Owner, 2026-12-01: "are we missing the craft, treatment, style and editing?" — the referee scores stills and the blind
judges see stills and an 8 s strip, so the cut, the camera and the sound were never measured against the channel. This
puts each beside the channel's own spread, measured by the same function on both sides, and ranks the gaps:
  cutting — shot lengths (median, long-hold share, cuts a minute) from the channel's shot lists (pretrain.json) and our
            film's own shot boundaries (passed in, from its source) or detected cuts;
  motion  — the motion referee (tools/referee/motion3.py score): pushes vs pulls, holds, whips, one-way moves;
  sound   — voice and bed separated by Demucs with the reference's settings (motion_sound2.our_stems) and the same
            sound features the channel's sound.json gives (voice over bed, ducking, bed movement, drop-outs, rises).
  python -I tools/referee/compare.py <film.mp4> [--shots shots.json] [--audio film_with_sound.mp4] [--json]
Run from the repository root.
"""
import argparse, glob, json, os, subprocess, sys
import numpy as np
sys.path.insert(0, os.path.dirname(__file__))

ROOT = os.getcwd()
REF = os.path.join(ROOT, "Reference", "MagnatesMedia")
CACHE = os.path.join(ROOT, "data", ".cache", "compare")


def band(xs):
    a = np.array([x for x in xs if x is not None and np.isfinite(x)])
    return {"p10": float(np.percentile(a, 10)), "p50": float(np.median(a)), "p90": float(np.percentile(a, 90)), "n": int(len(a))}


def shot_stats(lengths, minutes):
    L = np.array(lengths)
    return {"median_shot_s": float(np.median(L)), "long_hold_share": float(L[L >= 8].sum() / L.sum()), "cuts_per_min": float(len(L) / minutes),
            "p90_shot_s": float(np.percentile(L, 90))}


SCENE = 0.39  # ffmpeg scene threshold that finds the twin's own shot list (Nestlé: 187 cuts against its 192 shots)


def detected_shots(f):
    """Cut times by ffmpeg's scene score, calibrated on the channel's shot lists — the same detector for any video."""
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", f, "-vf", f"scale=320:-2,select='gt(scene,{SCENE})',metadata=print:file=-", "-an", "-f", "null", "-"], capture_output=True, text=True)
    ts = [float(x) for x in __import__("re").findall(r"pts_time:([0-9.]+)", r.stdout)]
    d = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], capture_output=True, text=True).stdout)
    edges = [0.0] + ts + [d]
    return [b - a for a, b in zip(edges, edges[1:]) if b - a > 0.05]


def channel_cutting(n=24):
    """The channel's films cut by the same detector as ours (its own shot lists use a finer one: Silk Road 957 shots
    against 492 detected), cached per film."""
    os.makedirs(CACHE, exist_ok=True)
    out = []
    for mp4 in sorted(glob.glob(os.path.join(REF, "*", "*.mp4")))[:n]:
        k = os.path.join(CACHE, "cuts-" + os.path.basename(os.path.dirname(mp4))[:8] + ".json")
        if os.path.exists(k): L = json.load(open(k))
        else:
            L = detected_shots(mp4); json.dump(L, open(k, "w"))
        if len(L) > 40: out.append(shot_stats(L, sum(L) / 60))
    return out


def channel_sound():
    import motion_sound2 as M2
    out = []
    for p in sorted(glob.glob(os.path.join(REF, "*", "sound.json"))):
        try:
            s = json.load(open(p))
            f = M2.sound_features(s["voice_db_100ms"], s["bed_db_100ms"])
            if f: f["hits_per_min"] = len(s.get("hits", [])) / s["minutes"]; out.append(f)
        except Exception:
            pass
    return out


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("film"); ap.add_argument("--shots"); ap.add_argument("--audio"); ap.add_argument("--json", action="store_true"); ap.add_argument("--words")
    a = ap.parse_args()
    rows = []  # (craft, measure, ours, band, plain words)

    # cutting
    ch = channel_cutting()
    L = [b - a_ for a_, b in json.load(open(a.shots)) if b > a_] if a.shots else detected_shots(a.film)
    if L:
        ours = shot_stats(L, sum(L) / 60)
        for k, words in [("median_shot_s", "median shot length (s)"), ("long_hold_share", "share of the film in holds of 8 s or more"), ("cuts_per_min", "cuts a minute"), ("p90_shot_s", "longest tenth of shots (s)")]:
            rows.append(("cutting", words, ours[k], band([c[k] for c in ch])))

    # motion
    r = subprocess.run([sys.executable, "-I", os.path.join(ROOT, "tools/referee/motion3.py"), "score", a.film], capture_output=True, text=True)
    try:
        mo = json.loads(r.stdout.strip().splitlines()[-1])
        rows.append(("motion", "motion referee (real channels' camera)", mo["score"], {"p10": mo["bar"], "p50": None, "p90": None, "n": 0}))
        for g in mo.get("gaps", []): rows.append(("motion", g["what"], g["film"], {"p10": None, "p50": g["magnates"], "p90": None, "n": 0}))
    except Exception:
        rows.append(("motion", "motion referee", None, {"p10": None, "p50": None, "p90": None, "n": 0}))

    # sound
    import motion_sound2 as M2
    src = a.audio or a.film
    st = M2.our_stems(src)
    sf = M2.sound_features(st["voice_db_100ms"], st["bed_db_100ms"])
    cs = channel_sound()
    SW = {}
    if sf:
        # where and why for the sound measures, from the same 100 ms voice and bed levels (motion_sound2.sound_features)
        import numpy as _np
        v_, b_ = _np.array(st["voice_db_100ms"]), _np.array(st["bed_db_100ms"]); ref = _np.percentile(b_, 90)
        gone = b_ < ref - 15; starts = _np.where(gone & _np.r_[True, ~gone[:-1]])[0] / 10
        rises = _np.where((_np.r_[0, _np.diff(b_)] > 8) & (b_ > ref - 6))[0] / 10
        absent = b_ < ref - 20; runs = []; s0 = None
        for i, x in enumerate(list(absent) + [False]):
            if x and s0 is None: s0 = i
            if not x and s0 is not None:
                if i - s0 >= 10: runs.append([round(s0 / 10, 1), round(i / 10, 1)])
                s0 = None
        win = [(round(i / 10, 0), float(_np.median(b_[i:i + 100]))) for i in range(0, len(b_) - 100, 100)]
        spk = v_ > _np.percentile(v_, 95) - 20
        vw = [(round(i / 10, 0), float(_np.median((v_ - b_)[i:i + 100][spk[i:i + 100]])) if spk[i:i + 100].any() else None) for i in range(0, len(v_) - 100, 100)]
        SW = {"music drop-outs a minute": ("bed falls 15 dB under its own 90th-percentile level (a new drop each time it does)", [round(float(t), 1) for t in starts]),
              "bed rises and hits a minute": ("bed jumps 8 dB in 100 ms to within 6 dB of its 90th percentile", [round(float(t), 1) for t in rises]),
              "share of time with the bed present": ("share of 100 ms frames with the bed within 20 dB of its 90th percentile — where: stretches of 1 s+ without it", runs),
              "bed movement (dB spread)": ("standard deviation of the bed's level (frames within 25 dB of its 90th percentile) — where: 10 s windows, quietest and loudest", sorted(win, key=lambda x: x[1])[:5] + sorted(win, key=lambda x: -x[1])[:5]),
              "voice over music bed (dB)": ("median voice-minus-bed while speaking — where: 10 s windows, widest gaps", sorted([w for w in vw if w[1] is not None], key=lambda x: -x[1])[:8]),
              "bed ducking under the voice (dB)": ("bed level between lines minus under them", [])}
        for k, words in [("voice_over_bed", "voice over music bed (dB)"), ("ducking", "bed ducking under the voice (dB)"), ("bed_movement", "bed movement (dB spread)"), ("drops_per_min", "music drop-outs a minute"), ("bed_rises_per_min", "bed rises and hits a minute"), ("speech_share", "share of time speaking"), ("bed_presence", "share of time with the bed present")]:
            rows.append(("sound", words, sf[k], band([c[k] for c in cs])))

    # the sound referee: does it sound like a finished channel film or a broken file (owner 2026-12-01: no ears in the loop)
    r = subprocess.run([sys.executable, "-I", os.path.join(ROOT, "tools/referee/sound_referee.py"), "score", src, "--json"], capture_output=True, text=True)
    try:
        sr = json.loads(r.stdout.strip().splitlines()[-1])
        rows.append(("sound", "sound referee (sounds like the channel's finished films, not a broken file)", sr["score"], {"p10": sr["bar"], "p50": None, "p90": None, "n": 0}))
        rows.append(("sound", "sound referee, the film's worst minute", sr["worstMinute"], {"p10": sr["minuteBar"], "p50": None, "p90": None, "n": 0}))
    except Exception:
        rows.append(("sound", "sound referee", None, {"p10": None, "p50": None, "p90": None, "n": 0}))
    # every other craft (tools/referee/crafts.py): transitions, sound effects, music changes, light, faces, words on
    # screen and their timing, kinetic type, palette, the narrator — when the channel's bands are built
    extra = []
    if os.path.exists(os.path.join(ROOT, "data", "referee", "magnates-media-crafts.json")):
        r = subprocess.run([sys.executable, "-I", os.path.join(ROOT, "tools/referee/crafts.py"), "check", a.audio or a.film, *(["--words", a.words] if a.words else []), "--json"], capture_output=True, text=True)
        try: extra = json.loads(r.stdout.strip().splitlines()[-1])["gaps"]
        except Exception: extra = [{"craft": "crafts", "measure": "crafts.py: could not be measured", "ours": 0, "channel": {"p10": 1, "p50": None, "p90": None}, "z": -9, "outside": True, "extreme": True}]
    gaps = []
    for craft, words, ours, b in rows:
        if ours is None:   # its tool crashed: never left out of the verdict (audit 2026-12-03)
            gaps.append({"craft": craft, "measure": f"{words}: could not be measured", "ours": 0, "channel": {"p10": 1, "p50": None, "p90": None}, "z": -9, "outside": True, "extreme": True}); continue
        if b.get("p50") is not None and b.get("p10") is not None and b.get("p90") is not None:
            spread = max(1e-6, (b["p90"] - b["p10"]) / 2)
            z = (ours - b["p50"]) / spread
            out = ours < b["p10"] or ours > b["p90"]
        elif b.get("p10") is not None:  # a referee score against its bar
            z = (ours - b["p10"]); out = ours < b["p10"]
        else:  # motion gap vs the channel's mean
            z = (ours - b["p50"]) / max(1e-6, abs(b["p50"])); out = True
        ext = bool(b.get("p90") is not None and b.get("p10") is not None and (ours < b["p10"] - 0.5 * (b["p90"] - b["p10"]) or ours > b["p90"] + 0.5 * (b["p90"] - b["p10"])))
        gaps.append({"craft": craft, "measure": words, "ours": round(float(ours), 3), "channel": {k: (round(v, 3) if isinstance(v, float) else v) for k, v in b.items()}, "z": round(float(z), 2), "outside": bool(out), "extreme": ext})
    for g in gaps:
        if g["measure"] in SW: g["why"], g["where"] = SW[g["measure"]][0], SW[g["measure"]][1][:60]
    gaps += [{**g, "craft": g.get("craft", "crafts")} for g in extra]
    gaps.sort(key=lambda g: (not g["outside"], -abs(g["z"])))
    if a.json: print(json.dumps({"film": a.film, "gaps": gaps}))
    else:
        for g in gaps:
            c = g["channel"]; rng = f"{c['p10']}–{c['p90']} (median {c['p50']})" if c.get("p90") is not None else (f"bar {c['p10']}" if c.get("p10") is not None else f"channel {c['p50']}")
            print(f"{'OUT ' if g['outside'] else 'in  '} {g['craft']:8} {g['measure']:<52} ours {g['ours']:<8} channel {rng}")
            if g["outside"] and g.get("why"): print(f"       why:   {g['why']}")
            if g["outside"] and g.get("where"):
                w = g["where"]; show = ", ".join(str(x if not isinstance(x, dict) else {k: v for k, v in x.items()}) for x in w[:12])
                print(f"       where: {show}{' …' if len(w) > 12 else ''}")


if __name__ == "__main__":
    main()
