"""Fault injection: how much of what can go wrong does the platform catch? (owner, 2026-12-01: "the platform should be
completely trusted to fully catch every single error"). A clean minute of a film — its narration, its mix, its picture —
is copied and broken in every known way, one fault per copy, and the platform's own checks run on each copy and on the
clean original. The report is the catch rate: a fault no check catches is the next check to build; a clean minute a
check fails is a false alarm to fix.

  python -I tools/referee/fault_injection.py out/<job> [--at 60] [--len 60] [--json]
"""
import json, os, re, shutil, subprocess, sys, tempfile
import numpy as np

ROOT = os.getcwd()
PY = sys.executable
SR = 48000


def sh(*a):
    return subprocess.run(list(a), capture_output=True, text=True)


def run_json(*a):
    r = sh(PY, "-I", *a)
    try: return json.loads(r.stdout.strip().splitlines()[-1])
    except Exception: return {"pass": None, "error": (r.stderr or r.stdout)[-200:]}


def load(f, sr=SR, ch=1):
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", f, "-ac", str(ch), "-ar", str(sr), "-f", "f32le", "-"], capture_output=True)
    return np.frombuffer(r.stdout, dtype=np.float32).copy()


def save_wav(x, f, sr=SR):
    import wave
    w = wave.open(f, "wb"); w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
    w.writeframes((np.clip(x, -1, 1) * 32767).astype(np.int16).tobytes()); w.close()


def levels(x, n=240):
    m = len(x) // n
    return 20 * np.log10(np.sqrt(np.mean(x[: m * n].reshape(m, n) ** 2, axis=1)) + 1e-9)


def speech_and_pauses(x):
    """(word-ish speech runs, pauses ≥ 0.25 s) in samples, from the narration's own levels."""
    db = levels(x); n = 240; floor, sp = np.percentile(db, 5), np.percentile(db, 70); q = min(floor + 12, sp - 20)
    quiet = db < q; pauses, st = [], None
    for i, v in enumerate(list(quiet) + [False]):
        if v and st is None: st = i
        if not v and st is not None:
            if (i - st) * n / SR >= 0.25: pauses.append((st * n, i * n))
            st = None
    loud = np.where(db > sp - 3)[0] * n
    return loud, pauses


# ---------------------------------------------------------------- the checks the platform runs, on a copy
def voice_check(wav):
    return run_json(os.path.join(ROOT, "tools/referee/voice_seams.py"), wav, "--json")


def timing_check(ts, wav):
    return run_json(os.path.join(ROOT, "tools/referee/voice_timing.py"), ts, wav, "--json")


def pauses_check(audio):
    return run_json(os.path.join(ROOT, "tools/referee/pause_depth.py"), audio, "--json")


def integrity_check(mp4):
    r = sh(PY, "-I", os.path.join(ROOT, "tools/referee/integrity.py"), mp4, "--json")
    try: return json.loads(r.stdout.strip().splitlines()[-1])
    except Exception: return {"pass": None, "error": r.stderr[-200:]}


def scene_check(mp4):
    return run_json(os.path.join(ROOT, "tools/referee/integrity.py"), "scene", mp4, "--json")


def burnt_check(mp4):
    """the preflight's burnt-frames rule on one frame a second: ≤ 5 % of frames over 5 % pure white"""
    d = float(sh("ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", mp4).stdout)
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", mp4, "-vf", "fps=1,scale=480:-2,format=gray", "-f", "rawvideo", "-"], capture_output=True)
    g = np.frombuffer(r.stdout, dtype=np.uint8); w = 480; h = int(round(w * 9 / 16 / 2) * 2); k = len(g) // (w * h)
    sh_ = [(g[i * w * h:(i + 1) * w * h] >= 250).mean() for i in range(k)]
    bad = [i for i, x in enumerate(sh_) if x > 0.05]
    return {"pass": len(bad) / max(1, k) <= 0.05, "frames": bad}


# ---------------------------------------------------------------- the faults
def voice_faults(x):
    loud, pauses = speech_and_pauses(x)
    mid = int(len(x) * 0.45); w = int(loud[np.argmin(np.abs(loud - mid))])  # a point inside a word, mid-minute
    out = {}
    y = x.copy(); y = np.concatenate([y[:w], np.zeros(int(0.3 * SR), np.float32), y[w:]]); out["voice: digital silence inside speech (0.3 s)"] = y
    y = x.copy(); y = np.concatenate([y[:w], y[w + int(0.15 * SR):]]); out["voice: a word cut off (150 ms spliced out mid-word)"] = y
    p = pauses[len(pauses) // 2]
    y = x.copy(); frag = x[w:w + int(0.06 * SR)].copy(); c = (p[0] + p[1]) // 2
    y[c:c + len(frag)] = frag; out["voice: stray fragment in a pause (60 ms of a word)"] = y
    y = x.copy(); gap = np.zeros(int(0.8 * SR), np.float32) + (np.random.default_rng(1).standard_normal(int(0.8 * SR)) * 3e-5).astype(np.float32)
    c = pauses[len(pauses) // 3]; y = np.concatenate([y[:(c[0] + c[1]) // 2], gap, y[(c[0] + c[1]) // 2:]]); out["voice: dead air (a pause lengthened by 0.8 s)"] = y
    return out


def mix_faults(mix, voice):
    _, pauses = speech_and_pauses(voice)
    out = {}
    y = mix.copy()
    for a, b in pauses:
        if b - a > int(0.35 * SR): y[a + 2400:b - 2400] *= 10 ** (-30 / 20)   # the music drops out in every pause
    out["sound: music drops out in every pause"] = y
    y = mix.copy(); c = len(y) // 2; y[c:c + int(0.5 * SR)] = 0; out["sound: one hard mute (0.5 s) mid-film"] = y
    y = mix.copy(); c = int(len(y) * 0.6); y[c:c + 48] += 0.9; out["sound: a click"] = y
    return out


def picture_faults(src, t, tmp):
    """ffmpeg-made copies of the picture minute (sound kept), one fault each, at 40 % of the minute"""
    f = {}
    def mk(name, vf, extra=None):
        o = os.path.join(tmp, re.sub(r"[^a-z]+", "_", name.lower())[:40] + ".mp4")
        a = ["ffmpeg", "-v", "error", "-y", "-i", src, *(extra or []), "-vf", vf, "-c:v", "libx264", "-crf", "20", "-c:a", "copy", o]
        if subprocess.run(a, capture_output=True).returncode == 0: f[name] = o
    T = round(t, 2)
    mk("picture: a freeze (1 s)", f"select='not(between(t,{T},{T + 1}))+eq(n,{int(T * 24)})',setpts=N/24/TB,tpad=stop_mode=clone:stop_duration=1")
    mk("picture: half-speed judder (2 s)", f"setpts='if(between(T,{T},{T + 2}),PTS+(T-{T})/TB,if(gt(T,{T + 2}),PTS+2/TB,PTS))',fps=24")
    o = os.path.join(tmp, "replay.mp4")   # T..T+1.5 s plays twice: the picture runs to T+1.5, then T to the end again
    if subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", src, "-filter_complex", f"[0:v]trim=0:{T + 1.5},setpts=PTS-STARTPTS[a];[0:v]trim={T},setpts=PTS-STARTPTS[b];[a][b]concat=n=2:v=1[v]", "-map", "[v]", "-map", "0:a", "-c:v", "libx264", "-crf", "20", "-c:a", "copy", "-shortest", o], capture_output=True).returncode == 0: f["picture: a replayed moment (1.5 s shown again)"] = o
    mk("picture: burnt highlights (3 s)", f"eq=brightness='if(between(t,{T},{T + 3}),0.45,0)':eval=frame")
    mk("picture: a black stretch (1.5 s)", f"drawbox=enable='between(t,{T},{T + 1.5})':color=black:t=fill")
    E = f"between(t,{T},{T + 0.17})+between(t,{T + 6},{T + 6.17})"   # two 4-frame glitch transitions (hand Uber's 22)
    mk("picture: glitch transitions (red split from green+blue, 2× 4 frames)", f"rgbashift=rh=20:enable='{E}'")
    return f


# ---------------------------------------------------------------- run
def main():
    job = os.path.abspath(sys.argv[1]); at = float(sys.argv[sys.argv.index("--at") + 1]) if "--at" in sys.argv else 60.0
    L = float(sys.argv[sys.argv.index("--len") + 1]) if "--len" in sys.argv else 60.0
    tmp = tempfile.mkdtemp(prefix="faults-", dir=os.environ.get("TMPDIR"))
    ts = json.load(open(os.path.join(job, "timed-script.json")))
    narr = ts["voice"]["audioPath"]
    mixf = os.path.join(job, "draft_mix.mp4")
    # the clean minute
    voice = load(narr)[int(at * SR): int((at + L) * SR)]
    vclean = os.path.join(tmp, "voice_clean.wav"); save_wav(voice, vclean)
    seg = {"voice": {"audioPath": vclean}, "segments": [{**s, "startS": s["startS"] - at, "endS": s["endS"] - at, "words": [{**w, "startS": w["startS"] - at, "endS": w["endS"] - at} for w in s["words"]]} for s in ts["segments"] if at <= s["startS"] and s["endS"] <= at + L]}
    tclean = os.path.join(tmp, "ts_clean.json"); json.dump(seg, open(tclean, "w"))
    pclean = os.path.join(tmp, "picture_clean.mp4")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(at), "-t", str(L), "-i", mixf, "-c:v", "libx264", "-crf", "18", "-c:a", "aac", "-b:a", "192k", pclean], check=True)
    mix = load(pclean)  # mono 48 kHz of the minute's mix
    rows = []

    def row(kind, name, results, clean_flag=False):
        caught = [k for k, v in results.items() if v.get("pass") is False]
        rows.append({"kind": kind, "fault": name, "caught_by": caught, "caught": bool(caught), "clean": clean_flag})

    # clean first: every check must pass it (else it is a false alarm)
    cl = {"voice seams": voice_check(vclean), "word timing": timing_check(tclean, vclean), "scene motion": scene_check(pclean), "burnt frames": burnt_check(pclean), "integrity (film)": integrity_check(pclean)}
    row("clean", "the clean minute (must pass every check)", cl, True)
    for name, y in voice_faults(voice).items():
        f = os.path.join(tmp, re.sub(r"[^a-z]+", "_", name.lower())[:40] + ".wav"); save_wav(y, f)
        row("voice", name, {"voice seams": voice_check(f)})
    shifted = json.loads(json.dumps(seg)); [w.update(startS=w["startS"] + 0.5, endS=w["endS"] + 0.5) for s in shifted["segments"] for w in s["words"]]
    [s.update(startS=s["startS"] + 0.5, endS=s["endS"] + 0.5) for s in shifted["segments"]]
    tsh = os.path.join(tmp, "ts_shift.json"); json.dump(shifted, open(tsh, "w"))
    row("voice", "voice: word times 0.5 s off the audio", {"word timing": timing_check(tsh, vclean)})
    # sound: on the whole film's mix (its pause rate is a rate a minute of the whole film; a minute alone is too noisy)
    fullmix, fullvoice = load(mixf), load(narr)
    n_ = min(len(fullmix), len(fullvoice)); fullmix, fullvoice = fullmix[:n_], fullvoice[:n_]
    fm = os.path.join(tmp, "mix_clean.wav"); save_wav(fullmix, fm)
    row("clean", "the clean film's mix (must pass every sound check)", {"pauses": pauses_check(fm), "integrity (mix)": integrity_check(fm)}, True)
    for name, y in mix_faults(fullmix, fullvoice).items():
        f = os.path.join(tmp, re.sub(r"[^a-z]+", "_", name.lower())[:40] + ".wav"); save_wav(y, f)
        row("sound", name, {"pauses": pauses_check(f), "integrity (mix)": integrity_check(f)})
    # picture faults go where the footage moves: slowing, skipping or replaying a still card changes nothing on screen
    # (2026-12-02: faults at 40 % of the minute landed on a held logo, and three "misses" were faults no one could see)
    r_ = subprocess.run(["ffmpeg", "-v", "error", "-i", pclean, "-vf", "fps=8,scale=64:36,format=gray", "-an", "-f", "rawvideo", "-"], capture_output=True)
    g_ = np.frombuffer(r_.stdout, np.uint8); k_ = len(g_) // 2304; g_ = g_[: k_ * 2304].reshape(k_, 2304).astype(np.float32)
    mo = np.abs(np.diff(g_, axis=0)).mean(1); win = np.convolve(mo, np.ones(24), "valid")   # motion over 3 s
    lo_, hi_ = 16, max(17, len(win) - 8 * 9)                                              # 2 s in, room for T+6 s and T+3 s
    T_at = (lo_ + int(np.argmax(win[lo_:hi_]))) / 8
    print(f"  picture faults at {T_at:.2f} s into the minute (the most-moving 3 s)", file=sys.stderr)
    for name, f in picture_faults(pclean, T_at, tmp).items():
        row("picture", name, {"scene motion": scene_check(f), "burnt frames": burnt_check(f), "integrity (film)": integrity_check(f)})

    # frames skipped mid-shot: by pixels a skip reads like the channel's own fast edits, so it is refused in the plan, where
    # it is made — split one of the film's own shots into two back-to-back shots, the second skipping 0.25 s of the clip
    fp = os.path.join(ROOT, "tools/referee/footage_plan.py")
    src = open(os.path.join(job, "src", "Film.tsx")).read()
    m_ = re.search(r'<S a=\{([\d.]+)\} b=\{([\d.]+)\}>\{V\("([^"]+)", \{ trim: ([\d.]+)([^}]*)\}\)\}</S>', src)
    if m_:
        a_, b_, clip, tr_, rest = float(m_.group(1)), float(m_.group(2)), m_.group(3), float(m_.group(4)), m_.group(5)
        mid = round((a_ + b_) / 2, 2)
        split = f'<S a={{{a_}}} b={{{mid}}}>{{V("{clip}", {{ trim: {tr_}{rest}}})}}</S>\n    <S a={{{mid}}} b={{{b_}}}>{{V("{clip}", {{ trim: {round(tr_ + (mid - a_) + 0.25, 2)}{rest}}})}}</S>'
        pj = os.path.join(tmp, "planjob"); os.makedirs(os.path.join(pj, "src"), exist_ok=True)
        shutil.copy(os.path.join(job, "src", "durs.json"), os.path.join(pj, "src", "durs.json"))
        open(os.path.join(pj, "src", "Film.tsx"), "w").write(src)
        row("clean", "the film's own footage plan (must pass)", {"footage plan": run_json(fp, pj, "--json")}, True)
        open(os.path.join(pj, "src", "Film.tsx"), "w").write(src.replace(m_.group(0), split, 1))
        row("picture", f"picture: frames skipped mid-shot (0.25 s, in the plan at {a_} s)", {"footage plan": run_json(fp, pj, "--json")})
    faults = [r for r in rows if not r["clean"]]
    caught = sum(r["caught"] for r in faults)
    clean_ok = all(not r["caught"] for r in rows if r["clean"])
    rep = {"caught": caught, "faults": len(faults), "catch_rate": round(caught / max(1, len(faults)), 3), "clean_passes": clean_ok, "rows": rows,
           "clean_false_alarms": [k for r in rows if r["clean"] for k in r["caught_by"]]}
    if "--json" in sys.argv: print(json.dumps(rep))
    else:
        for r in rows: print(f"{'CAUGHT' if r['caught'] and not r['clean'] else ('MISSED' if not r['clean'] else ('CLEAN ' if not r['caught'] else 'FALSE!'))}  {r['fault']:<55} {', '.join(r['caught_by']) or '—'}")
        print(f"\ncatch rate {caught}/{len(faults)} ({rep['catch_rate']:.0%}); clean minute passes every check: {clean_ok}{'' if clean_ok else ' — false alarms: ' + ', '.join(rep['clean_false_alarms'])}")
    shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    main()
