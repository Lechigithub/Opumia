"""Is the music too loud under the narrator, on the FINISHED film, however its sound was made (owner, 2026-12-03)? The voice
is separated from everything else (Demucs, the same stems compare.py uses) and the film must hold two limits:
  median   the music and effects this far under the voice while it speaks, over the whole film
  section  no 30 s of the film closer than this
Ours, and tighter than the channel's own range on purpose: the channel's films run from 14.8 to 24.7 dB, and hand Uber passed
at 15.3 while the owner heard it as too loud. The mix aims at 19.9; a film off these limits was not mixed by it.

  python -I tools/referee/music_level.py <film.mp4> [--json]
"""
import json, os, sys
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
MEDIAN, SECTION = 17.5, 12.0


def verdict(voice, rest):
    v, b = np.array(voice, float), np.array(rest, float); n = min(len(v), len(b)); v, b = v[:n], b[:n]
    on = v > np.percentile(v, 95) - 20; d = v - b
    if on.sum() < 50: return {"pass": False, "median": None, "error": "no speech found"}
    med = float(np.median(d[on])); secs = [(k / 10, float(np.median(d[k:k + 300][on[k:k + 300]]))) for k in range(0, max(1, n - 150), 150) if on[k:k + 300].sum() >= 100]
    low = [(t, round(x, 1)) for t, x in secs if x < SECTION]
    return {"pass": med >= MEDIAN and not low, "median": round(med, 1), "loudest": round(min([x for _, x in secs], default=med), 1), "at": low, "bar": [MEDIAN, SECTION]}


def main():
    import motion_sound2 as M
    s = M.our_stems(os.path.abspath(sys.argv[1])); r = verdict(s["voice_db_100ms"], s["bed_db_100ms"])
    print(json.dumps(r) if "--json" in sys.argv else f"{'PASS' if r['pass'] else 'FAIL'}  music and effects {r['median']} dB under the voice (≥ {MEDIAN}), loudest 30 s {r.get('loudest')} (≥ {SECTION}); too loud at {r.get('at')}")


if __name__ == "__main__": main()
