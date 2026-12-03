"""How a film's sound is made, not how loud its parts are (owner, 2026-12-03): the tone of the speech (boomy, muddy, harsh,
sharp on the s, dull), how much it breathes, how wide it is, distortion. Measured while the narrator speaks, on the finished
sound, the same way on the channel's films and ours. Every film of ours was 7 dB harsher in 2–9 kHz than the channel's and 5 dB
boomier: the raw voice is, our voice chain added to it, and no check measured it.

  python -I tools/referee/audio_quality.py build                 the channel's films → data/referee/magnates-media-audio-quality.json
  python -I tools/referee/audio_quality.py match <voice.wav>     the equaliser (ffmpeg firequalizer entries) that gives a voice the channel's speech tone
  python -I tools/referee/audio_quality.py check <film> [--json] inside the channel's own range on every measure?
"""
import glob, json, os, re, subprocess, sys
import numpy as np

ROOT = os.getcwd(); OUT = os.path.join(ROOT, "data", "referee", "magnates-media-audio-quality.json")
SR, N, HOP = 48000, 4096, 4800
CENTRES = [63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000, 10000, 12500]
TONE = {"boom (80–250 Hz)": (80, 250), "mud (250–500 Hz)": (250, 500), "harshness (2–5 kHz)": (2000, 5000), "sharp s (5–9 kHz)": (5000, 9000), "air (9–15 kHz)": (9000, 15000)}
SLACK = {**{k: 1.5 for k in TONE}, "loudness range (LU)": 0.3, "peaks over average (dB)": 1.0, "stereo width (dB)": 4.0}
ONE_SIDED = {"clipped samples a minute"}


def stretches(f, seconds):
    """up to 10 minutes of the film after its first minute (a short film whole), 60 s at a time: never a film in memory"""
    a, b = (60, min(seconds, 660)) if seconds > 240 else (0, seconds)
    for t in np.arange(a, b - 1, 60):
        r = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{t:.2f}", "-t", f"{min(60, b - t):.2f}", "-i", f, "-vn", "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True).stdout
        x = np.frombuffer(r, np.float32).reshape(-1, 2)
        if len(x) > SR: yield x


def spectrum(f):
    """the average power spectrum while someone speaks, and what the sound itself tells"""
    d = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], capture_output=True, text=True).stdout)
    P, k, W, clip, side, mid, top, e, secs = np.zeros(N // 2 + 1), 0, np.hanning(N), 0, 0.0, 0.0, [], 0.0, 0.0
    for x in stretches(f, d):
        m = x.mean(1); n = len(m) // HOP; r = 10 * np.log10((m[: n * HOP].reshape(n, HOP) ** 2).mean(1) + 1e-12)
        for i in np.where(r > np.percentile(r, 95) - 12)[0][::2]:
            s = m[i * HOP : i * HOP + N]
            if len(s) == N: P += np.abs(np.fft.rfft(s * W)) ** 2; k += 1
        c = np.abs(x).max(1); clip += int(((c[1:] > 0.97) & (np.abs(np.diff(c)) < 1e-5)).sum())
        side += float((((x[:, 0] - x[:, 1]) / 2) ** 2).sum()); mid += float((m ** 2).sum()); top.append(np.percentile(np.abs(m), 99.99)); e += float((m ** 2).sum()); secs += len(m) / SR
    return P / max(k, 1), {"clipped samples a minute": clip / max(secs, 1) * 60, "stereo width (dB)": 10 * np.log10(side + 1e-9) - 10 * np.log10(mid + 1e-9), "peaks over average (dB)": float(20 * np.log10(np.median(top) + 1e-9) - 10 * np.log10(e / max(secs * SR, 1) + 1e-12))}, d


F = np.fft.rfftfreq(N, 1 / SR)
def band(P, a, b): return 10 * np.log10(P[(F >= a) & (F < b)].sum() + 1e-12)
def curve(P): return [band(P, c / 2 ** (1 / 6), c * 2 ** (1 / 6)) - 10 * np.log10(sum(10 ** (band(P, x / 2 ** (1 / 6), x * 2 ** (1 / 6)) / 10) for x in CENTRES if 500 <= x <= 2000)) for c in CENTRES]


def measure(f):
    P, m, d = spectrum(f); mid = band(P, 500, 2000)
    for k, (a, b) in TONE.items(): m[k] = band(P, a, b) - mid
    a, b = (60, min(d, 660)) if d > 240 else (0, d)
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-ss", str(a), "-t", str(b - a), "-i", f, "-vn", "-af", "ebur128=framelog=quiet", "-f", "null", "-"], capture_output=True, text=True).stderr
    m["loudness range (LU)"] = float(re.findall(r"LRA:\s+([\d.]+) LU", r)[-1])
    return m, curve(P)


def build():
    R, C = [], []
    for f in sorted(glob.glob(os.path.join(ROOT, "Reference", "MagnatesMedia", "*", "*.mp4"))):
        m, c = measure(f); R.append(m); C.append(c); print(f"{os.path.basename(os.path.dirname(f))[:40]:42s} harsh {m['harshness (2–5 kHz)']:.1f} boom {m['boom (80–250 Hz)']:.1f} range {m['loudness range (LU)']}", flush=True)
    lim = {}
    for k in R[0]:
        v = np.array([r[k] for r in R]); s = SLACK.get(k, 0)
        lo, hi = np.percentile(v, [5, 95]); lim[k] = {"lo": round(float(lo - s), 2), "p50": round(float(np.median(v)), 2), "hi": round(float(hi + s), 2)}
        if k in ONE_SIDED: lim[k]["lo"] = None; lim[k]["hi"] = round(float(max(hi, 30)), 1)
    rep = {"films": len(R), "centres": CENTRES, "curve": [round(float(x), 2) for x in np.median(C, axis=0)], "limits": lim}
    rep["filmsInside"] = sum(not outside(r, lim) for r in R)
    json.dump(rep, open(OUT + ".tmp", "w"), indent=1); os.replace(OUT + ".tmp", OUT); print(json.dumps(lim, ensure_ascii=False, indent=0)); print(rep["filmsInside"], "of", len(R), "inside every limit")


def outside(m, lim):
    return [k for k, x in lim.items() if (x["lo"] is not None and m[k] < x["lo"]) or m[k] > x["hi"]]


def match(f):
    """broad strokes only (an octave wide, ≤ 10 dB): the channel's tone, never its narrator's own voice"""
    P, _, _ = spectrum(f); want, have = np.array(json.load(open(OUT))["curve"]), np.array(curve(P)); g = want - have
    g = np.array([np.average(g, weights=np.exp(-0.5 * ((np.arange(len(g)) - i) / 1.5) ** 2)) for i in range(len(g))])
    g = np.clip(g, -10, 10); g[np.array(CENTRES) < 80] = np.minimum(g[np.array(CENTRES) < 80], 0)
    return {c: round(float(x), 2) for c, x in zip(CENTRES, g)}


def main():
    if sys.argv[1] == "build": return build()
    if sys.argv[1] == "match": return print(json.dumps(match(sys.argv[2])))
    lim = json.load(open(OUT))["limits"]; m, _ = measure(sys.argv[2]); bad = outside(m, lim)
    rep = {"pass": not bad, "outside": bad, "measures": {k: round(float(v), 2) for k, v in m.items()}, "limits": lim}
    if "--json" in sys.argv: return print(json.dumps(rep, ensure_ascii=False))
    for k, v in m.items(): print(f"{'OUT' if k in bad else 'ok ':3s} {k:28s} {v:8.1f}   channel {lim[k]['lo']} … {lim[k]['hi']} (median {lim[k]['p50']})")


if __name__ == "__main__": main()
