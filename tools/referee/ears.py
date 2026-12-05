"""Ears: what a film SOUNDS like, second by second, in words a judge can read (owner, 2026-12-04: "the platform should have
advanced eyes and ears to watch and listen to what it's creating"). No language model here can hear, and the sound checks only
found faults (mutes, clicks, levels): nothing said "cheerful music under a killing" or "the voice went flat here".

The film is separated into voice and everything else (Demucs, crafts.py:stems), then every 10 s window says:
  voice  — words a minute, how far the pitch travels (flat / natural / lively against this narrator's own film)
  music  — dark or hopeful, calm or driving (a probe on the Audio Spectrogram Transformer, fitted on the Library's own beds and
           the moods their prompts name; proven on beds it never heard), how far under the voice, rising or falling
  sounds — effects heard, by name and time
  python -I tools/referee/ears.py build                    → data/referee/ears.json (held-out AUC per axis)
  python -I tools/referee/ears.py listen <film> <from> <to> [--words words.json]
Run from the repository root. Local, no API.
"""
import glob, json, os, re, sys
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sound_referee as SR_  # its AST loader and audio reader

ROOT = os.getcwd()
OUT = os.path.join(ROOT, "data", "referee", "ears.json")
SR, WIN = 16000, 10.0
AXES = {
    "mood": (r"\b(dark|tense|tension|urgent|troubled|eerie|somber|sombre|sinister|mysterious|ominous|menac\w*|reckoning|unsettling|suspense\w*|grim|creepy|danger\w*)\b",
             r"\b(hopeful|warm|uplifting|triumph\w*|playful|tender|homecoming|joy\w*|success|happy|bright|optimis\w*|cheer\w*|light-?hearted)\b"),
    "energy": (r"\b(calm\w*|relax\w*|reflective|tender|nocturne|soft|slow|gentle|quiet|ambient|lullaby|felt piano|bittersweet|nostalgic)\b",
               r"\b(driving|urgent|epic|intense|pulsing|action|aggressive|fierce|powerful|percussion|momentum|busy|fast|energetic|race|march)\b"),
}
WORDS = {"mood": ("dark", "hopeful"), "energy": ("calm", "driving")}


def label(prompt, axis):
    """−: the first pole, +: the second; None when the prompt names neither clearly (or both)"""
    t = re.sub(r"\b(no|never|without)\b[^,.;]*", "", prompt.lower())
    a, b = (len(re.findall(p, t)) for p in AXES[axis])
    return None if a == b else (0 if a > b else 1)


def fit(X, y):
    from sklearn.linear_model import LogisticRegression
    from sklearn.preprocessing import StandardScaler
    from sklearn.pipeline import make_pipeline
    return make_pipeline(StandardScaler(), LogisticRegression(C=0.01, max_iter=2000, class_weight="balanced")).fit(X, y)


def build():
    from sklearn.metrics import roc_auc_score
    tracks = []
    for j in sorted(glob.glob(os.path.join(ROOT, "Library/music/*.json"))):
        m = j[:-5] + ".mp3"
        try: p = json.load(open(j)).get("prompt", "")
        except Exception: continue
        if p and os.path.exists(m): tracks.append((m, p))
    E = []
    for m, _ in tracks:
        x = SR_.audio(m, 20, 80); k = max(1, len(x) // int(WIN * SR))
        E.append(SR_.embed([x[i * int(WIN * SR):(i + 1) * int(WIN * SR)] for i in range(min(k, 5))]))
    out = {"tracks": len(tracks), "axes": {}}
    for ax in AXES:
        use = [(i, label(p, ax)) for i, (_, p) in enumerate(tracks)]; use = [(i, l) for i, l in use if l is not None]
        # one whole track (and any other cut of the same piece) is held out at a time
        name = lambda i: re.sub(r"(_v?\d+|_\w{1,2})$", "", os.path.basename(tracks[i][0])[:-4])
        truth, got = [], []
        for i, l in use:
            tr = [(k, m) for k, m in use if name(k) != name(i)]
            c = fit(np.concatenate([E[k] for k, _ in tr]), np.concatenate([[m] * len(E[k]) for k, m in tr]))
            truth.append(l); got.append(float(c.decision_function(E[i]).mean()))
        auc = roc_auc_score(truth, got); right = float(np.mean([(g > 0) == bool(t) for g, t in zip(got, truth)]))
        c = fit(np.concatenate([E[k] for k, _ in use]), np.concatenate([[m] * len(E[k]) for k, m in use]))
        s, lr = c.steps[0][1], c.steps[1][1]
        out["axes"][ax] = {"n": len(use), "second": int(sum(truth)), "auc": round(float(auc), 3), "right": round(right, 3), "sure": round(float(np.percentile(np.abs(got), 40)), 3),
                           "w": (lr.coef_[0] / s.scale_).tolist(), "b": float(lr.intercept_[0] - (lr.coef_[0] * s.mean_ / s.scale_).sum())}
        print(f"{ax}: {len(use)} beds ({sum(truth)} {WORDS[ax][1]}), held-out AUC {auc:.3f}, right {right:.0%}")
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    json.dump(out, open(OUT + ".tmp", "w")); os.replace(OUT + ".tmp", OUT)


# ---- listening to a stretch of a film
_net = {}
# only sounds it names reliably, as an editor would (free labels heard a "fart" in a low hit, and three judges believed it)
SOUNDS = {"whoosh": ["Whoosh, swoosh, swish", "Swoosh"], "hit": ["Thump, thud", "Bang", "Slam", "Smash, crash", "Clang"], "boom": ["Boom", "Explosion", "Thunder"],
          "siren": ["Siren", "Police car (siren)"], "gunshot": ["Gunshot, gunfire"], "applause": ["Applause", "Clapping"], "phone": ["Telephone bell ringing", "Ringtone"], "camera": ["Camera", "Single-lens reflex camera"], "typing": ["Typing", "Computer keyboard"]}


def effects(bed):
    """effects heard in the music-and-effects track: (time, name), at its strong hits only"""
    import librosa, torch
    from transformers import ASTFeatureExtractor, ASTForAudioClassification
    if not _net: _net["fe"] = ASTFeatureExtractor.from_pretrained(SR_.MODEL); _net["net"] = ASTForAudioClassification.from_pretrained(SR_.MODEL).eval()
    if not len(bed) or np.abs(bed).max() < 1e-4: return []
    rms = librosa.feature.rms(y=bed, hop_length=512)[0]; thr = np.percentile(rms, 80)
    out, last = [], -9
    for t in librosa.onset.onset_detect(y=bed, sr=SR, units="time", backtrack=False, delta=0.3):
        if t - last < 1 or rms[min(len(rms) - 1, int(t * SR / 512))] < thr: continue
        seg = bed[int(max(0, t - 0.1) * SR): int((t + 0.9) * SR)]
        if len(seg) < SR * 0.5: continue
        with torch.no_grad(): p = torch.sigmoid(_net["net"](**_net["fe"]([seg], sampling_rate=SR, return_tensors="pt")).logits)[0].numpy()
        ix = {n: [int(i) for i, l in _net["net"].config.id2label.items() if l in ls] for n, ls in SOUNDS.items()}
        n = max((k for k in ix if ix[k]), key=lambda k: p[ix[k]].max())
        if p[ix[n]].max() > 0.2: out.append((float(t), n)); last = t
    return out


def pitch(v):
    """how the voice moves: semitones against this stretch's own middle, per 10 ms (NaN where nobody speaks)"""
    import librosa
    f = librosa.yin(v, fmin=65, fmax=350, sr=SR, frame_length=1024, hop_length=160)
    r = librosa.feature.rms(y=v, frame_length=1024, hop_length=160)[0][: len(f)]
    f = np.where(r > np.percentile(r, 95) * 0.12, f[: len(r)], np.nan)
    st = 12 * np.log2(f / np.nanmedian(f)); st[np.abs(st) > 11] = np.nan
    return st


def db(x): return 20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-6) if len(x) else -120.0


def listen(film, t0, t1, words):
    import crafts
    v, b = crafts.stems(film, t0, t1); P = json.load(open(OUT))["axes"]; st = pitch(v)
    spread = lambda a: float(np.nanpercentile(a, 90) - np.nanpercentile(a, 10)) if np.isfinite(a).sum() > 80 else None
    whole = spread(st) or 1.0; fx = effects(b); rows = []
    for k in range(int(round((t1 - t0) / WIN))):
        i, j = int(k * WIN * SR), int((k + 1) * WIN * SR); bv, vv = b[i:j], v[i:j]
        if len(bv) < SR * 3: break
        ws = [w for w in words if t0 + k * WIN <= w["start"] < t0 + (k + 1) * WIN]
        heard = db(bv) > -50; m = {}
        if heard:
            e = SR_.embed([np.pad(bv, (0, max(0, int(WIN * SR) - len(bv))))])[0]
            for ax in AXES:
                z = float(np.dot(P[ax]["w"], e) + P[ax]["b"]); m[ax] = WORDS[ax][int(z > 0)] if abs(z) > P[ax]["sure"] else "mixed"
        talk = vv[np.abs(vv) > np.abs(vv).max() * 0.08]; sp = spread(st[int(k * WIN * 100): int((k + 1) * WIN * 100)]); rise = db(bv[len(bv) // 2:]) - db(bv[: len(bv) // 2])
        rows.append({"t": round(t0 + k * WIN, 1), "words": " ".join(w["word"].strip() for w in ws), "wpm": round(len(ws) * 60 / WIN),
                     "voice": None if sp is None else "flat" if sp < whole * 0.7 else "lively" if sp > whole * 1.2 else "natural", "pitch_range": None if sp is None else round(sp, 1),
                     "music": m or None, "under": round(db(talk) - db(bv), 1) if heard and len(talk) > SR else None, "rise": "rising" if rise > 3 else "falling" if rise < -3 else "steady",
                     "effects": [{"t": round(t0 + t, 1), "name": n} for t, n in fx if k * WIN <= t < (k + 1) * WIN]})
    return rows, v, b


# what is usual for the channel (its own films, 10 s at a time): a judge given bare numbers called its normal pace "rushed"
PACE, UNDER = (126, 258), (12, 27)


def heard_line(r):
    m = "no music" if not r["music"] else f"music {' and '.join(dict.fromkeys(r['music'].values()))}" + ("" if r["rise"] == "steady" else f", {r['rise']}")
    if r["under"] is not None and not UNDER[0] <= r["under"] <= UNDER[1]: m += ", crowding the voice" if r["under"] < UNDER[0] else ", barely heard"
    v = "nobody speaks" if not r["wpm"] else f"voice {r['voice'] or 'natural'}" + (", fast" if r["wpm"] > PACE[1] else "")
    return f"{m}; {v}" + (f"; sounds: {', '.join(e['name'] for e in r['effects'])}" if r["effects"] else "")


def watch(film, t0, t1, out, words, off=0.0):
    """one picture of a stretch: a frame a second (ten a row), under each row the voice (white) and the music (orange) as they
    were heard, and what was said; beside it <out>.txt with the same in words"""
    import subprocess, tempfile
    from PIL import Image, ImageDraw, ImageFont
    rows, v, b = listen(film, t0, t1, words); W, H, BAR, TXT = 200, 112, 34, 34
    font = ImageFont.truetype("/System/Library/Fonts/Helvetica.ttc", 15) if os.path.exists("/System/Library/Fonts/Helvetica.ttc") else ImageFont.load_default()
    im = Image.new("RGB", (W * 10, (H + BAR + TXT) * len(rows)), (20, 20, 20)); d = ImageDraw.Draw(im)
    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{t0:.2f}", "-t", f"{t1 - t0:.2f}", "-i", film, "-an", "-vf", f"fps=1,crop=iw*0.84:ih*0.84,scale={W}:{H}", "-q:v", "3", f"{tmp}/%03d.jpg"], check=True)
        for n, f in enumerate(sorted(os.listdir(tmp))[: len(rows) * 10]): im.paste(Image.open(os.path.join(tmp, f)), (n % 10 * W, n // 10 * (H + BAR + TXT)))
    px = int(WIN * SR / (W * 10)); top = max(np.abs(v).max(), np.abs(b).max(), 1e-4)
    for k, r in enumerate(rows):
        y = k * (H + BAR + TXT) + H + BAR
        for x in range(W * 10):
            i = int(k * WIN * SR) + x * px
            for a, col in ((v, (235, 235, 235)), (b, (255, 140, 0))):
                h = np.abs(a[i:i + px]).max() if i < len(a) else 0
                d.line([(x, y - 1), (x, y - 1 - int((h / top) ** 0.5 * (BAR - 3)))], fill=col)
        said = r["words"]; cut = said[:118].rfind(" ") if len(said) > 118 else len(said)
        while d.textlength(said, font=font) > W * 10 - 60: said = said[:-8]
        d.text((4, y + 1), f"{int(r['t'] + off) // 60}:{int(r['t'] + off) % 60:02d}  {said}", fill=(255, 255, 160), font=font)
        d.text((4, y + 17), heard_line(r), fill=(150, 210, 255), font=font)
    im.save(out, quality=88)
    open(re.sub(r"\.jpg$", ".txt", out), "w").write("\n".join(f"{int(r['t'] + off) // 60}:{int(r['t'] + off) % 60:02d} said: \"{r['words']}\"\n     heard: {heard_line(r)}" for r in rows) + "\n")
    return rows


if __name__ == "__main__":
    a = sys.argv
    W_ = json.load(open(a[a.index("--words") + 1])) if "--words" in a else []
    if a[1] == "build": build()
    elif a[1] == "listen": print(json.dumps(listen(a[2], float(a[3]), float(a[4]), W_)[0]))
    elif a[1] == "watch": watch(a[2], float(a[3]), float(a[4]), a[5], W_, float(a[a.index("--offset") + 1]) if "--offset" in a else 0.0); print(a[5])
