"""Seams in a narration: where the voice track was cut, not where the narrator paused.

A narrator's pause keeps the room: breath and air fade over tens of milliseconds and never reach digital zero. A cut
take does neither: the sound stops dead inside a frame, or the gap between lines is pure digital silence. Hand Uber
(2026-12-01): a hand assembler cut every sentence into digital zero — 104 seams, 92 hard — and the owner heard a jump
on almost every line; the listen-back (words), the sound referee (0.98 on the full mix: bed and room tone masked it)
and the integrity check (mutes in the mix) all passed it. This reads the narration itself.

  python -I tools/referee/voice_seams.py <narration.wav|mp3> [--json]
Counts, inside the speech span: digital-silence runs ≥ 30 ms, and hard edges — a 5 ms frame at speech level next to
the next one more than 45 dB quieter (a voice decays over several frames; a cut does it in one). A sudden rise is
not counted: a consonant after a pause starts that fast in clean speech. Passes with 0 of each.
"""
import json, subprocess, sys
import numpy as np

SR = 48000

def load(f):
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", f, "-ar", str(SR), "-ac", "1", "-f", "f32le", "-"], capture_output=True, check=True)
    return np.frombuffer(r.stdout, dtype=np.float32)

def fragments(x):
    """A stray fragment: a burst of speech under 120 ms with 150 ms of near-silence on both sides — the start of a word
    left behind when a pause was spliced inside the word (hand Uber v8, 42.0 s: "all. B— ...Because"). Clean takes and
    the platform's narration have none."""
    n = int(0.01 * SR); m = len(x) // n
    db = 20 * np.log10(np.sqrt(np.mean(x[: m * n].reshape(m, n) ** 2, axis=1)) + 1e-9)
    out, i = [], 0
    while i < m:
        if db[i] > -35:
            j = i
            while j < m and db[j] > -50: j += 1
            k = i
            while k > 0 and db[k - 1] > -50: k -= 1
            if j - k <= 12 and k >= 15 and j + 15 <= m and (db[k - 15:k] < -60).all() and (db[j:j + 15] < -60).all(): out.append(round(k * 0.01, 2))
            i = j + 1
        else: i += 1
    return out


def dead_air(x):
    """Pauses inside a chapter longer than the channel narrator's longest (0.33–0.62 s, crafts): 0.7–2.0 s of near-silence
    (chapter breaks of 2 s and more are the cards' own). Hand Uber v8 (2026-12-01): 100 sentence ends of ~0.9 s — picture
    and sound stopped together at every line and the owner saw the film "freeze and then jump" from start to end."""
    n = int(0.005 * SR); m = len(x) // n
    db = 20 * np.log10(np.sqrt(np.mean(x[: m * n].reshape(m, n) ** 2, axis=1)) + 1e-9)
    floor, speech = np.percentile(db, 5), np.percentile(db, 70)
    q = min(floor + 12, speech - 20)
    out, st = [], None
    for i, d in enumerate(list(db) + [0]):
        if d < q and st is None: st = i
        if d >= q and st is not None:
            L = (i - st) * 0.005
            if 0.7 <= L < 2.0 and st > 0: out.append((round(st * 0.005, 2), round(L, 2)))
            st = None
    return out


def seams(x):
    n = int(0.005 * SR); m = len(x) // n
    db = 20 * np.log10(np.sqrt(np.mean(x[: m * n].reshape(m, n) ** 2, axis=1)) + 1e-9)
    speech = np.where(db > -40)[0]
    if not len(speech): return {"silences": [], "hard": [], "fragments": [], "dead_air": []}
    lo, hi = speech[0], speech[-1]
    z = (np.abs(x) < 1e-6).astype(np.int8); d = np.diff(np.concatenate([[0], z, [0]]))
    st, en = np.where(d == 1)[0], np.where(d == -1)[0]
    sil = [round(a / SR, 2) for a, b in zip(st, en) if (b - a) >= 0.03 * SR and lo * n < a < hi * n]
    hard = [round(i * n / SR, 2) for i in range(lo, hi) if db[i] > -35 and db[i + 1] < db[i] - 45]
    return {"silences": sil, "hard": hard, "fragments": fragments(x), "dead_air": dead_air(x)}

if __name__ == "__main__":
    s = seams(load(sys.argv[1]))
    # dead air: one pause of 1.0–2.0 s inside a chapter fails (fault injection, 2026-12-01: a single 1.2 s pause passed the
    # old "≤ 2" rule); pauses of 0.7–1.0 s are allowed twice (the channel's longest pauses reach ~0.6 s)
    long_air = [d for d in s["dead_air"] if d[1] >= 1.0]
    ok = not s["silences"] and not s["hard"] and not s["fragments"] and not long_air and len(s["dead_air"]) <= 2
    s["dead_air"] = [d[0] for d in s["dead_air"]]
    if "--json" in sys.argv: print(json.dumps({"pass": ok, "silences": len(s["silences"]), "hard": len(s["hard"]), "fragments": len(s["fragments"]), "dead_air": len(s["dead_air"]), "at": sorted(s["silences"] + s["hard"] + s["fragments"] + s["dead_air"])[:12]}))
    else: print(f"{'PASS' if ok else 'FAIL'} voice seams: {len(s['silences'])} digital-silence gap(s), {len(s['hard'])} hard cut(s), {len(s['fragments'])} stray fragment(s), {len(s['dead_air'])} dead-air pause(s) of 0.7–2 s (≤ 2){'' if ok else ' at ' + ', '.join(str(t) for t in sorted(s['silences'] + s['hard'] + s['fragments'] + s['dead_air'])[:8]) + ' s'}")
    sys.exit(0 if ok else 2)
