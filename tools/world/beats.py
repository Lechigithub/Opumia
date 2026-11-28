"""The twin film's beat map: a channel film window by window, and ours beside it.

    beats.py <reference film dir> [--win 20] [--ours film.mp4] [--words 14]

For each window of the reference: cuts, mean shot length, brightness (luma, p5), saturation, warmth (ours only),
share of shots with a face and with words on screen, silences ≥ 1.4 s (a chapter card or title breath), and the
first words spoken. With --ours, our film is cut into the same number of windows over its own length (the twin's
structure scaled to ours) and measured the same way, so each beat can be matched: how dark, how fast, how many faces.

Measured use (hand Eiffel, 2026-11-28): the section brightness of the twin set each chapter's exposure; its silences
placed the chapter cards. Read-only on Reference/.
"""
import json
import os
import subprocess
import sys

import numpy as np


def arg(name, d=None):
    return sys.argv[sys.argv.index(name) + 1] if name in sys.argv else d


def measure_ours(f, n, length):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", f, "-vf", "fps=2,scale=160:90", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True).stdout
    x = np.frombuffer(raw, np.uint8).reshape(-1, 90, 160, 3).astype(np.float32) / 255
    sc = subprocess.run(["ffmpeg", "-hide_banner", "-nostdin", "-v", "info", "-i", f, "-an", "-vf", "select='gt(scene,0.3)',showinfo", "-f", "null", "-"], capture_output=True, text=True).stderr
    cuts = [float(l.split("pts_time:")[1].split()[0]) for l in sc.splitlines() if "pts_time:" in l]
    out = []
    for i in range(n):
        a, b = length * i / n, length * (i + 1) / n
        fr = x[int(a * 2):max(int(a * 2) + 1, int(b * 2))]
        l = fr.mean(-1); mx = fr.max(-1); mn = fr.min(-1)
        k = sum(1 for c in cuts if a <= c < b)
        out.append({"a": a, "b": b, "cuts": k, "shot": (b - a) / max(1, k), "luma": float(l.mean()), "p5": float(np.percentile(l, 5)),
                    "sat": float(((mx - mn) / (mx + 1e-6)).mean()), "warm": float((fr[..., 0] - fr[..., 2]).mean())})
    return out


def main():
    ref = sys.argv[1]
    win = float(arg("--win", 20))
    nw = int(arg("--words", 14))
    d = json.load(open(os.path.join(ref, "pretrain.json")))
    shots, words = d["shots"], d["words"]
    length = max(s["t1"] for s in shots)
    n = max(1, int(round(length / win)))
    ours = measure_ours(arg("--ours"), n, float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", arg("--ours")], capture_output=True, text=True).stdout)) if arg("--ours") else None
    gaps = [(words[i]["end"], words[i + 1]["start"]) for i in range(len(words) - 1) if words[i + 1]["start"] - words[i]["end"] >= 1.4]
    print(f"{os.path.basename(ref)} — {length:.0f} s, {len(shots)} shots ({length / len(shots):.2f} s mean), {n} windows of {length / n:.1f} s")
    print("  window      cuts shot  luma  p5    sat   face  words | silences ; first words" + ("\n  " + " " * 10 + "ours→ cuts shot  luma  p5    sat   warm" if ours else ""))
    for i in range(n):
        a, b = length * i / n, length * (i + 1) / n
        ss = [s for s in shots if a <= s["t0"] < b]
        if not ss:
            continue
        f = lambda k: float(np.mean([s["f"].get(k, 0) for s in ss]))
        face = np.mean([1 if s["f"].get("faces", 0) else 0 for s in ss])
        text = np.mean([1 if s.get("text") else 0 for s in ss])
        sil = [f"{g0:.0f}–{g1:.0f}" for g0, g1 in gaps if a <= g0 < b]
        said = " ".join(w["word"] for w in words if a <= w["start"] < b)[:nw * 7]
        said = " ".join(said.split()[:nw])
        print(f"  {a:5.0f}-{b:<5.0f} {len(ss):4d} {(b - a) / len(ss):4.1f}  {f('luma'):.2f}  {min(s['f'].get('luma', 0) for s in ss):.2f}  {f('sat'):.2f}  {face:.0%}  {text:4.0%} | {', '.join(sil) or '—'} ; {said}")
        if ours:
            o = ours[i]
            print(f"  {'':10}ours→ {o['cuts']:4d} {o['shot']:4.1f}  {o['luma']:.2f}  {o['p5']:.2f}  {o['sat']:.2f}  {o['warm']:+.2f}   ({o['a']:.0f}-{o['b']:.0f} s of ours)")


if __name__ == "__main__":
    main()
