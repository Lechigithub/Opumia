"""Beat and bar grid of a music file (librosa), cached in data/.cache/beats/ — the mix cuts music on its own beat, as the
channel's editors do (a mix that cut the bed in the narration's pauses, off the beat, sounded broken: owner 2026-12-01).
  python -I tools/audio/beats.py <file.mp3> [...]      prints {file: {"tempo": bpm, "beats": [s...]}}
"""
import hashlib, json, os, sys
import numpy as np

CACHE = os.path.join(os.getcwd(), "data", ".cache", "beats")


def grid(f):
    os.makedirs(CACHE, exist_ok=True)
    st = os.stat(f); k = os.path.join(CACHE, hashlib.sha1(f"{os.path.abspath(f)}:{st.st_size}:{int(st.st_mtime)}".encode()).hexdigest()[:16] + ".json")
    if os.path.exists(k): return json.load(open(k))
    import librosa
    y, sr = librosa.load(f, sr=22050, mono=True)
    tempo, beats = librosa.beat.beat_track(y=y, sr=sr, units="time")
    out = {"tempo": float(np.atleast_1d(tempo)[0]), "beats": [round(float(b), 3) for b in beats]}
    json.dump(out, open(k, "w")); return out


if __name__ == "__main__":
    print(json.dumps({f: grid(f) for f in sys.argv[1:]}))
