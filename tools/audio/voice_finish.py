"""The narrator's finish, the same standard for every film (owner, 2026-12-03). Three things, in order:
  tone    matched to the channel's speech (tools/referee/audio_quality.py): every raw voice of ours was 6–7 dB harsher in
          2–9 kHz and boomier than the channel's, and the old fixed chain (three compressors, a presence boost) added to it
  words   evened against their own sentence only: a word that sticks out comes down, a swallowed one comes up, while the slow
          rise and fall of the telling stays (compressors flattened both: 2.7 LU of movement became 1.8, the channel's is 2.7)
  peaks   a light touch on the sharpest syllables, a little room, then the tone checked once more (a drier voice fell silent so fast that the mix
          had 35 hard gaps a minute against the channel's 16, bar 29; Chinese cars film, 2026-12-04)
Lossless in and out.   python -I tools/audio/voice_finish.py <voice> <out.wav> [--even 0.6]"""
import json, os, subprocess, sys, tempfile
import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "referee"))
import audio_quality as A

SR = 48000


def ff(i, af, o): subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", i, "-af", af, "-ar", str(SR), "-ac", "2", "-c:a", "pcm_f32le", o], check=True)
def eq(g): return "firequalizer=gain_entry='" + ";".join(f"entry({c},{x})" for c, x in g.items()) + "'"


def even(x, amount):
    """each 10 ms of speech moved part of the way to its own sentence's level (± 7 dB), eased over 40 ms"""
    h = SR // 100; m = x.mean(1); n = len(m) // h; p = (m[: n * h].reshape(n, h) ** 2).mean(1)
    box = lambda a, w: np.convolve(a, np.ones(w) / w, "same")
    fast = box(p, 18); on = 10 * np.log10(p + 1e-12) > np.percentile(10 * np.log10(p + 1e-12), 95) - 30
    slow = box(np.where(on, p, 0), 300) / np.maximum(box(on.astype(float), 300), 1e-3)          # 3 s, speech only
    d = 10 * np.log10(slow + 1e-12) - 10 * np.log10(fast + 1e-12)
    g = np.where((d < 16) & on, np.clip(d * amount, -7, 7), 0.0); g = box(g, 8)
    return x[: n * h] * (10 ** (np.interp(np.arange(n * h), np.arange(n) * h + h / 2, g) / 20))[:, None].astype(np.float32)


def finish(src, out, amount=0.6):
    with tempfile.TemporaryDirectory() as d:
        a, b, c = (os.path.join(d, f"{k}.wav") for k in "abc")
        first = A.match(src)
        ff(src, f"highpass=f=70,{eq(first)}", a)
        x = np.frombuffer(subprocess.run(["ffmpeg", "-v", "error", "-i", a, "-f", "f32le", "-ac", "2", "-ar", str(SR), "-"], capture_output=True).stdout, np.float32).reshape(-1, 2)
        y = even(x, amount); y = np.concatenate([y, x[len(y):]])
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", "-af",
                        "acompressor=threshold=-12dB:ratio=3:attack=3:release=80:makeup=1,aecho=1:1:13|23|37|53|71:0.2|0.16|0.12|0.08|0.05", "-c:a", "pcm_f32le", b], input=y.astype(np.float32).tobytes(), check=True)
        last = A.match(b); cur = b
        for _ in range(2):      # broad strokes land short the first time: once more, then once more on what is left
            ff(cur, eq(last), c); os.replace(c, b); last = A.match(b)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", b, "-c:a", "pcm_s24le", out], check=True)
    return first


if __name__ == "__main__":
    print(json.dumps(finish(sys.argv[1], sys.argv[2], float(sys.argv[sys.argv.index("--even") + 1]) if "--even" in sys.argv else 0.6)))
