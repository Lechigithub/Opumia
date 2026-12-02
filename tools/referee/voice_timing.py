"""Are the word times true? Each sentence in timed-script.json must start where its speech starts in the narration
(quiet just before, speech just after) — the film is cut and its words are set to these times.
Hand Uber (2026-12-01): ElevenLabs' character timing drifted ±0.5 s from its own audio; only 5 of 102 sentence starts
sat on a real onset, so every cut and word cue was off — and nothing measured it.
  python -I tools/referee/voice_timing.py <timed-script.json> [narration] [--json]
Counts sentence starts that follow a pause in the audio (near the narration's own floor) (a sentence that runs straight on has no onset to find);
passes when at least 90 % of those sit within 0.1 s of the onset."""
import json, sys
import numpy as np
sys.path.insert(0, __file__.rsplit("/", 1)[0])
import voice_seams as v
SR = 48000
ts = json.load(open(sys.argv[1]))
f = next((a for a in sys.argv[2:] if not a.startswith("--")), None) or ts["voice"]["audioPath"]
x = v.load(f); n = int(0.005 * SR); m = len(x) // n
db = 20 * np.log10(np.sqrt(np.mean(x[: m * n].reshape(m, n) ** 2, axis=1)) + 1e-9)
# onsets after real pauses (≥ 0.25 s near the narration's own floor: digital air or room tone alike)
floor, speech = np.percentile(db, 5), np.percentile(db, 70)
q = min(floor + 12, speech - 20)
ons, st = [], None
for i, d in enumerate(list(db) + [0]):
    if d < q and st is None: st = i
    if d >= q and st is not None:
        if (i - st) * 0.005 >= 0.25: ons.append(i * 0.005)
        st = None
ons = np.array(ons)
starts = [s["startS"] for s in ts["segments"][1:]]
near = [t for t in starts if len(ons) and np.min(np.abs(ons - t)) < 0.8]  # sentences that begin after a pause
good = [t for t in near if np.min(np.abs(ons - t)) <= 0.1]
share = len(good) / max(1, len(near))
bad = [round(t, 2) for t in near if np.min(np.abs(ons - t)) > 0.1]
rep = {"pass": share >= 0.9 or len(near) - len(good) <= 1, "share": round(share, 3), "checked": len(near), "off": bad[:12], "file": f.rsplit("/", 1)[-1]}
if "--json" in sys.argv: print(json.dumps(rep))
else: print(f"{'PASS' if rep['pass'] else 'FAIL'} word timing: {len(good)} of {len(near)} sentence starts on their real onset ({share:.0%}, bar 90 %){'' if rep['pass'] else ' — off at ' + ', '.join(map(str, bad[:8])) + ' s: take the times from the audio, not the TTS timing data'}")
sys.exit(0 if rep["pass"] else 2)
