"""Every craft the stills cannot show, measured by ONE function on the channel's films and on ours (owner, 2026-12-01:
"first lets cover all the craft, every single craft"). The cutting / camera / mix measures live in compare.py; these
are the rest:
  transitions  — each detected cut classified: hard, dissolve, whip, flash, dip to black (rate and shares)
  sfx          — hits in the non-voice stem (Demucs), each named by the AST AudioSet head: whoosh, impact, riser/boom,
                 other — a minute, by class
  music        — music changes a minute (novelty peaks in the non-voice stem's chroma), full silences a minute
  light        — brightness, saturation, contrast; the brightness trend through the film (the channel darkens late)
  faces        — share of frames with a face, the tallest face's size (MTCNN, its own venv)
  words        — share of frames with words, words a minute on screen, share of on-screen words also spoken within
                 ±4 s (words set to the narration), share of text that moves between two frames 0.25 s apart (kinetic)
  palette      — spread of hues and of saturation across the film
  narrator     — words a minute, pause lengths (median, p90), sentence length, pitch range (semitones, p10–p90)
Channel films are measured on 30–330 s (as every referee here); ours on the whole film.
  python -I tools/referee/crafts.py build [--films 16]       → data/referee/magnates-media-crafts.json
  python -I tools/referee/crafts.py check <film.mp4> --words timed-script.json [--json]
"""
import glob, hashlib, json, os, re, subprocess, sys, tempfile
import numpy as np
from PIL import Image

ROOT = os.getcwd()
REF = os.path.join(ROOT, "Reference", "MagnatesMedia")
OUT = os.path.join(ROOT, "data", "referee", "magnates-media-crafts.json")
CACHE = os.path.join(ROOT, "data", ".cache", "crafts")
OCR = os.path.join(ROOT, "data", ".cache", "ocr", "ocr")
FACE_PY = os.environ.get("OPUMIA_FACE_PY", os.path.expanduser("~/.opumia/face-venv/bin/python"))
SR = 16000
SCENE = 0.39


# WHERE: the events behind each measure (times in film seconds), so a measure outside the channel's range names the
# moments that make it so — fixes go to those moments, never guessed (owner, 2026-12-01: "find what's wrong, don't guess")
WHERE = {}; T0 = [0.0]
def note(key, item): WHERE.setdefault(key, []).append(item)
WHY = {
    "moving_share": "share of 12 fps steps inside shots where the whole picture shifts (phase correlation) faster than 0.02 screens a second — the channel's pictures keep gliding",
    "motion_speed": "median speed of that glide, screens a second",
    "lurches_per_min": "steps inside shots where the picture's motion changes by more than 1.5 screens/s², a minute",
    "jolts_per_min": "cuts plus bursts of fast change that are not cuts (whips, slams, flashes), a minute",
    "piled_share": "share of 4 s windows (1 s apart) with three or more jolts — where: their starts",
    "low_text_share": "share of 2 s samples showing a line of 3+ words entirely in the lowest 30 % of the frame (a running caption) — where: their times",
    "share_dip": "cuts whose 9-frame window falls below 4 % luma (a dip to black) while the cut frame is lit — of all cuts",
    "share_flash": "cuts whose window peaks 25 % brighter than 5 frames before — of all cuts",
    "share_whip": "cuts preceded by 3 frames of fast change (> 45 % of the cut's, peak > 0.05) — of all cuts",
    "share_dissolve": "cuts preceded by slow change (> 45 % of the cut's, peak ≤ 0.05) — of all cuts",
    "share_hard": "cuts with no lead-in change — of all cuts",
    "transitions_per_min": "frame-difference peaks above max(0.08, 60 % of the film's 99th percentile), a minute",
    "brightness": "mean luma of every frame (2 fps), 0–1",
    "late_darkening": "mean luma of the first quarter minus the last",
    "saturation_spread": "standard deviation of each frame's mean saturation (2 fps) — how much shots differ in colour strength",
    "hue_spread": "entropy of the hue histogram of saturated pixels — how many different colours the film uses",
    "moving_layers_share": "share of 6 fps steps where a block of the frame moves differently from the whole (a layer over the shot)",
    "text_scaling": "share of word samples (every 2 s) whose word height changes > 6 % in the next 0.25 s (animated in)",
    "text_entries_per_min": "samples 2 s apart where words appear after none, a minute",
    "sfx_total_per_min": "onsets in the non-voice stem louder than its own 75th percentile, a minute",
    "sfx_other_per_min": "those onsets the sound classifier names no effect class for, a minute",
    "music_changes_per_min": "peaks in the bed's chroma novelty (harmony changes), a minute",
}
def dur(f): return float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], capture_output=True, text=True).stdout)


def frames(f, t0, t1, fps, w=320):
    h = int(w * 9 / 16) // 2 * 2
    r = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{t0:.2f}", "-t", f"{t1 - t0:.2f}", "-i", f, "-vf", f"fps={fps},scale={w}:{h}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True)
    a = np.frombuffer(r.stdout, dtype=np.uint8)
    n = len(a) // (w * h * 3)
    return a[: n * w * h * 3].reshape(n, h, w, 3).astype(np.float32) / 255


def hsv(x):
    mx, mn = x.max(-1), x.min(-1); d = mx - mn + 1e-6
    s = np.where(mx > 0, (mx - mn) / (mx + 1e-6), 0)
    r, g, b = x[..., 0], x[..., 1], x[..., 2]
    h = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) / 6
    return h, s, mx


# ---- transitions
def transitions(F, fps):
    if len(F) < 10: return {}
    l = F.mean((1, 2, 3))
    diff = np.abs(np.diff(F, axis=0)).mean((1, 2, 3))
    thr = np.percentile(diff, 99) * 0.6
    cuts = [i for i in range(1, len(diff) - 1) if diff[i] > max(0.08, thr) and diff[i] >= diff[i - 1] and diff[i] >= diff[i + 1]]
    kinds = {"hard": 0, "dissolve": 0, "whip": 0, "flash": 0, "dip": 0}
    for c in cuts:
        win = slice(max(0, c - 4), min(len(l), c + 5))
        if l[win].min() < 0.04 and l[c] > 0.06: k = "dip"
        elif l[win].max() > l[max(0, c - 5)] + 0.25: k = "flash"
        elif diff[max(0, c - 3):c].mean() > diff[c] * 0.45: k = "whip" if diff[max(0, c - 3):c].max() > 0.05 else "dissolve"
        else: k = "hard"
        kinds[k] += 1; note(f"share_{k}", round(T0[0] + c / fps, 2))
    mins = len(F) / fps / 60; n = max(1, len(cuts))
    return {"transitions_per_min": len(cuts) / mins, **{f"share_{k}": v / n for k, v in kinds.items()}}


# ---- light and palette
def light(F):
    h, s, v = hsv(F)
    luma = F @ np.array([0.299, 0.587, 0.114])
    per = luma.mean((1, 2)); q = np.array_split(per, 4)
    sat_px = s > 0.25
    hues = h[sat_px & (v > 0.15)]
    hist = np.histogram(hues, bins=18, range=(0, 1))[0].astype(float) if len(hues) else np.zeros(18)
    hist /= max(1, hist.sum())
    ts = T0[0] + np.arange(len(per)) / 2.0
    for i in np.argsort(per)[:15]: note("brightness", {"t": round(float(ts[i]), 1), "luma": round(float(per[i]), 3), "dark": True})
    for i in np.argsort(per)[-5:]: note("brightness", {"t": round(float(ts[i]), 1), "luma": round(float(per[i]), 3), "dark": False})
    WHERE["late_darkening"] = [{"quarter": k + 1, "luma": round(float(x.mean()), 3)} for k, x in enumerate(q)]
    sm = s.mean((1, 2))
    for i in np.argsort(np.abs(sm - sm.mean()))[:10]: note("saturation_spread", {"t": round(float(ts[i]), 1), "saturation": round(float(sm[i]), 3), "near_mean": True})
    WHERE["hue_spread"] = [{"hue_deg": int(k * 20), "share": round(float(x), 3)} for k, x in sorted(enumerate(hist), key=lambda kv: -kv[1])[:8]]
    return {"brightness": float(per.mean()), "saturation": float(s.mean()), "contrast": float(luma.std((1, 2)).mean()),
            "late_darkening": float(q[0].mean() - q[3].mean()), "hue_spread": float(-(hist[hist > 0] * np.log(hist[hist > 0])).sum()),
            "saturation_spread": float(s.mean((1, 2)).std())}


# ---- faces
def faces(paths):
    if not os.path.exists(FACE_PY): return {}
    out = {}
    for i in range(0, len(paths), 60):
        r = subprocess.run([FACE_PY, os.path.join(ROOT, "tools/referee/faces.py"), *paths[i:i + 60]], capture_output=True, text=True)
        try: out.update(json.loads(r.stdout.strip().splitlines()[-1]))
        except Exception: pass
    v = list(out.values())
    if not v: return {}
    return {"face_share": float(np.mean([c > 0 for c, _ in v])), "face_size": float(np.median([h for c, h in v if c > 0])) if any(c > 0 for c, _ in v) else 0.0}


# ---- words on screen
def ocr(paths):
    rows = {}
    for i in range(0, len(paths), 40):
        r = subprocess.run([OCR, *paths[i:i + 40]], capture_output=True, text=True).stdout
        for l in r.splitlines():
            try: j = json.loads(l); rows[j["file"]] = j["boxes"]
            except Exception: pass
    return rows


def words_on_screen(pairs, times, spoken, minutes):
    """pairs: [(frame, frame+0.25 s)] paths; spoken: [(word, t)]"""
    rows = ocr([p for ab in pairs for p in ab])
    has, n_words, synced, total, moving, with_text = 0, 0, 0, 0, 0, 0
    spoken_l = [(re.sub(r"[^a-z]", "", w.lower()), t) for w, t in spoken]
    for (a, b), t in zip(pairs, times):
        ba = [x for x in rows.get(a, []) if len(re.sub(r"[^A-Za-z]", "", x.get("text", ""))) >= 3]
        if not ba: continue
        has += 1
        ws = {re.sub(r"[^a-z]", "", w.lower()) for x in ba for w in x["text"].split()} - {""}
        n_words += len(ws)
        for w in ws:
            if len(w) < 4: continue
            total += 1
            if any(sw == w and abs(st - t) <= 4 for sw, st in spoken_l): synced += 1
        bb = rows.get(b, [])
        if bb:
            with_text += 1
            ca = np.array([[(x["x0"] + x["x1"]) / 2, (x["y0"] + x["y1"]) / 2, x["y1"] - x["y0"]] for x in ba])
            cb = np.array([[(x["x0"] + x["x1"]) / 2, (x["y0"] + x["y1"]) / 2, x["y1"] - x["y0"]] for x in bb])
            d = np.abs(ca[:, None, :] - cb[None, :, :]).sum(-1).min(1)
            if (d > 0.02).mean() > 0.5: moving += 1
    out = {"text_share": has / max(1, len(pairs)), "screen_words_per_min": n_words / max(1e-6, minutes), "kinetic_text": moving / with_text if with_text else 0.0}
    if spoken: out["words_synced"] = synced / total if total else 0.0   # needs the transcript; without it, not measured
    return out


# ---- sound
def stems(f, t0, t1):
    os.makedirs(CACHE, exist_ok=True)
    st = os.stat(f); key = hashlib.sha1(f"{f}:{st.st_size}:{int(st.st_mtime)}:{t0}:{t1}".encode()).hexdigest()[:16]
    pv, pb = os.path.join(CACHE, f"v-{key}.npy"), os.path.join(CACHE, f"b-{key}.npy")
    if os.path.exists(pv): return np.load(pv), np.load(pb)
    with tempfile.TemporaryDirectory() as d:
        wav = os.path.join(d, "in.wav")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{t0:.2f}", "-t", f"{t1 - t0:.2f}", "-i", f, "-vn", "-ac", "2", "-ar", "44100", wav], check=True)
        subprocess.run([sys.executable, "-m", "demucs", "-n", "htdemucs", "--two-stems", "vocals", "--shifts", "0", "--overlap", "0.1", "-o", d, wav], check=True, capture_output=True)
        import soundfile as sf, librosa
        base = glob.glob(os.path.join(d, "htdemucs", "in"))[0]
        v, sr = sf.read(os.path.join(base, "vocals.wav")); b, _ = sf.read(os.path.join(base, "no_vocals.wav"))
        v = librosa.resample(v.mean(1), orig_sr=sr, target_sr=SR).astype(np.float32); b = librosa.resample(b.mean(1), orig_sr=sr, target_sr=SR).astype(np.float32)
    np.save(pv, v); np.save(pb, b); return v, b


_ast = {}
SFX = {"whoosh": ["Whoosh, swoosh, swish", "Swoosh"], "impact": ["Thump, thud", "Bang", "Slam", "Smash, crash", "Knock", "Clang"], "boom": ["Boom", "Explosion", "Rumble", "Thunder"], "riser": ["Synthesizer", "Sound effect", "Drone"]}


def sfx_and_music(v, b, minutes):
    import librosa, torch
    from transformers import ASTFeatureExtractor, ASTForAudioClassification
    if not _ast:
        M = "MIT/ast-finetuned-audioset-10-10-0.4593"
        _ast["fe"] = ASTFeatureExtractor.from_pretrained(M); _ast["net"] = ASTForAudioClassification.from_pretrained(M).eval()
        lab = _ast["net"].config.id2label; _ast["ix"] = {k: [i for i in lab if lab[i] in names] for k, names in SFX.items()}
    on = librosa.onset.onset_detect(y=b, sr=SR, units="time", backtrack=False, delta=0.25)
    rms = librosa.feature.rms(y=b, hop_length=512)[0]; thr = np.percentile(rms, 75)
    hits = {k: 0 for k in SFX}; hits["other"] = 0
    strong = [t for t in on if rms[min(len(rms) - 1, int(t * SR / 512))] > thr]
    for t in strong[:400]:
        seg = b[int(max(0, t - 0.1) * SR): int((t + 0.9) * SR)]
        if len(seg) < SR * 0.5: continue
        with torch.no_grad():
            p = torch.sigmoid(_ast["net"](**_ast["fe"]([seg], sampling_rate=SR, return_tensors="pt")).logits)[0].numpy()
        best = max(SFX, key=lambda k: p[_ast["ix"][k]].max() if _ast["ix"][k] else 0)
        kk = best if p[_ast["ix"][best]].max() > 0.15 else "other"; hits[kk] += 1
        note("sfx_total_per_min", {"t": round(T0[0] + float(t), 2), "class": kk}); note(f"sfx_{kk}_per_min", round(T0[0] + float(t), 2))
    chroma = librosa.feature.chroma_cqt(y=b, sr=SR, hop_length=2048)
    nov = np.r_[0, np.linalg.norm(np.diff(chroma, axis=1), axis=0)]
    peaks = librosa.util.peak_pick(nov, pre_max=8, post_max=8, pre_avg=16, post_avg=16, delta=np.percentile(nov, 90) * 0.5, wait=30)
    for pk in peaks: note("music_changes_per_min", round(T0[0] + float(pk) * 2048 / SR, 1))
    mix = v + b; frame = int(SR * 0.1); n = len(mix) // frame
    db = 20 * np.log10(np.sqrt((mix[: n * frame].reshape(n, frame) ** 2).mean(1)) + 1e-9)
    quiet = db < np.percentile(db, 98) - 45
    sil = int((quiet & np.r_[True, ~quiet[:-1]]).sum())
    out = {f"sfx_{k}_per_min": c / minutes for k, c in hits.items()}
    out.update({"sfx_total_per_min": sum(hits.values()) / minutes, "music_changes_per_min": len(peaks) / minutes, "silences_per_min": sil / minutes})
    return out


def narrator(v, words, minutes):
    import librosa
    out = {}
    if words:
        ts = np.array([t for _, t, _ in words]); te = np.array([e for _, _, e in words])
        gaps = ts[1:] - te[:-1]
        out.update({"wpm": len(words) / minutes, "pause_p50": float(np.median(gaps[gaps > 0.05])) if (gaps > 0.05).any() else 0.0,
                    "pause_p90": float(np.percentile(gaps[gaps > 0.05], 90)) if (gaps > 0.05).any() else 0.0,
                    "sentence_words": float(np.mean([len(s.split()) for s in re.split(r"[.!?]", " ".join(w for w, _, _ in words)) if s.strip()]))})
    seg = v[: SR * 120]
    f0, vf, _ = librosa.pyin(seg, fmin=60, fmax=300, sr=SR, frame_length=2048)
    f0 = f0[~np.isnan(f0)]
    if len(f0) > 50:
        st = 12 * np.log2(f0 / np.median(f0)); out["pitch_range_st"] = float(np.percentile(st, 90) - np.percentile(st, 10))
    return out


def transitions_full(F, fps):
    """Wipes (the change front sweeps across the frame), shaped wipes (tears, ink: a ragged changed region), burns and
    light leaks (a warm bloom) — the kinds the first pass folded into hard cuts, whips and dissolves."""
    if len(F) < 10: return {}
    diff = np.abs(np.diff(F, axis=0)).mean(-1)          # n-1 × h × w
    d = diff.mean((1, 2)); thr = max(0.05, np.percentile(d, 98) * 0.5)
    peaks = [i for i in range(2, len(d) - 2) if d[i] > thr and d[i] >= d[i - 1] and d[i] >= d[i + 1]]
    kinds = {"wipe": 0, "shaped": 0, "burn": 0}
    for c in peaks:
        win = diff[max(0, c - 3): c + 4]
        cols = win.mean(1); rows_ = win.mean(2)        # (k × w), (k × h)
        cx = [np.argmax(x) / len(x) for x in cols]; cy = [np.argmax(x) / len(x) for x in rows_]
        travel = max(abs(cx[-1] - cx[0]) if np.all(np.diff(cx) >= -0.02) or np.all(np.diff(cx) <= 0.02) else 0, abs(cy[-1] - cy[0]) if np.all(np.diff(cy) >= -0.02) or np.all(np.diff(cy) <= 0.02) else 0)
        m = diff[c] > 0.12; share = m.mean()
        edge = (np.abs(np.diff(m.astype(np.int8), axis=0)).sum() + np.abs(np.diff(m.astype(np.int8), axis=1)).sum()) / max(1, m.sum())
        warm = F[c + 1][..., 0].mean() - F[c + 1][..., 2].mean() - (F[max(0, c - 3)][..., 0].mean() - F[max(0, c - 3)][..., 2].mean())
        bright = F[c + 1].mean() - F[max(0, c - 3)].mean()
        if warm > 0.08 and bright > 0.06: kinds["burn"] += 1
        elif travel > 0.4: kinds["wipe"] += 1
        elif 0.15 < share < 0.85 and edge > 0.25: kinds["shaped"] += 1
    mins = len(F) / fps / 60
    return {f"{k}_per_min": v / mins for k, v in kinds.items()}


def layers(F, fps):
    """Moving layers — cut-outs, graphics and type moving over a shot, unlike the camera: blocks whose motion differs
    from the whole frame's. The channel's gags are real cut-outs flying over footage."""
    g = F[::2].mean(-1)                                 # 6 fps, grey
    if len(g) < 6: return {}
    def shift(a, b):
        A, B = np.fft.fft2(a - a.mean()), np.fft.fft2(b - b.mean())
        r = np.fft.ifft2(A * np.conj(B) / (np.abs(A * np.conj(B)) + 1e-6)).real
        y, x = np.unravel_index(np.argmax(r), r.shape)
        return np.array([y if y < r.shape[0] / 2 else y - r.shape[0], x if x < r.shape[1] / 2 else x - r.shape[1]])
    H, W = g.shape[1:]; bh, bw = H // 4, W // 6
    moving = []
    for k in range(len(g) - 1):
        if np.abs(g[k + 1] - g[k]).mean() > 0.12: moving.append(False); continue   # a cut, not a layer
        glob_ = shift(g[k], g[k + 1])
        res = [np.abs(shift(g[k][y:y + bh, x:x + bw], g[k + 1][y:y + bh, x:x + bw]) - glob_).max() for y in range(0, H - bh + 1, bh) for x in range(0, W - bw + 1, bw)]
        res = np.array(res); off = (res >= 2).mean()
        moving.append(0.04 <= off <= 0.6)
    mv = np.array(moving); mins = len(g) / (fps / 2) / 60
    st = None
    for k, m in enumerate(list(mv) + [False]):
        if m and st is None: st = k
        if not m and st is not None:
            if k - st >= 3: note("moving_layers_share", [round(T0[0] + st / (fps / 2), 1), round(T0[0] + k / (fps / 2), 1)])
            st = None
    return {"moving_layers_share": float(mv.mean()), "layer_moves_per_min": float((mv & ~np.r_[False, mv[:-1]]).sum() / mins)}


TP = []
def text_motion(paths, minutes):
    """Motion graphics on words: how often words enter (no words → words between two samples 2 s apart) and how big a
    share of them change size or place in the next 0.25 s (animated in)."""
    rows = ocr([a for a, _ in paths] + [b for _, b in paths])
    pres = [bool([x for x in rows.get(a, []) if len(re.sub(r"[^A-Za-z]", "", x.get("text", ""))) >= 3]) for a, _ in paths]
    entries = int(sum(1 for i in range(1, len(pres)) if pres[i] and not pres[i - 1]))
    grow, n = 0, 0
    for a, b in paths:
        ba, bb = rows.get(a, []), rows.get(b, [])
        if not ba or not bb: continue
        n += 1
        ha = np.median([x["y1"] - x["y0"] for x in ba]); hb = np.median([x["y1"] - x["y0"] for x in bb])
        anim = abs(hb - ha) / max(1e-6, ha) > 0.06
        if anim: grow += 1
        t = next((tt for aa, bb, tt in TP if aa == a), None)
        if t is not None: note("text_scaling", {"t": round(t, 1), "animated": bool(anim), "words": " ".join(x.get("text", "") for x in ba)[:40]})
    return {"text_entries_per_min": entries / max(1e-6, minutes), "text_scaling": grow / n if n else 0.0}


def emphasis(v, words, t0):
    """The narrator's emphasis: how much loudness and pitch move from word to word (the reference narrator leans on words)."""
    import librosa
    if not words: return {}
    lv, pv = [], []
    # every word runs to the next word's start, on both sides: the channel's Whisper words are mostly cut that way already,
    # ours (exact aligner times) left the pauses out — 5.5 dB of loudness spread on our narrator where contiguous windows
    # read 3.9 (hand Uber, 2026-12-01); one cut for both, so the measure compares delivery, not word boundaries
    words = [(w, s, max(e, words[i + 1][1]) if i + 1 < len(words) else e) for i, (w, s, e) in enumerate(words)]
    f0, _, _ = librosa.pyin(v[: SR * 150], fmin=60, fmax=300, sr=SR, frame_length=2048, hop_length=256)
    for w, s, e in words:
        a, b = int((s - t0) * SR), int((e - t0) * SR)
        if b - a < SR * 0.08 or b > len(v): continue
        lv.append(20 * np.log10(np.sqrt((v[a:b] ** 2).mean()) + 1e-9))
        fa, fb = a // 256, b // 256
        if fb < len(f0):
            seg = f0[fa:fb]; seg = seg[~np.isnan(seg)]
            if len(seg): pv.append(12 * np.log2(np.median(seg) / 100))
    rob = lambda x: float((np.percentile(x, 90) - np.percentile(x, 10)) / 2.56)   # robust spread (a near-silent word does not dominate)
    lv = [x for x in lv if x > np.percentile(lv, 5)] if lv else lv
    out = {"word_loudness_spread_db": rob(lv)} if len(lv) > 20 else {}
    if len(pv) > 20: out["word_pitch_spread_st"] = rob(pv)
    return out


def music_character(b):
    import librosa
    tempo, _ = librosa.beat.beat_track(y=b[: SR * 240], sr=SR)
    cent = librosa.feature.spectral_centroid(y=b[: SR * 240], sr=SR)[0]
    return {"music_tempo": float(np.atleast_1d(tempo)[0]), "music_brightness_hz": float(np.median(cent))}


# ---- smooth and steady (owner, 2026-12-05: "are our films smooth and steady instead of feeling rushed?" — hand Chinese cars cut
# at the channel's pace, but half its joins were whips (the channel's 8–22 %), its moves crept at 0.064 screens a second (the channel 0.10–0.12), and its
# caption phrases sat along the bottom 6 % of the time against the channel's 1 %)
SW_, SH_, SFPS = 192, 108, 12
_HANN = np.outer(np.hanning(SH_), np.hanning(SW_)).astype(np.float32)


def _grey_frames(f, t0, t1):
    """streamed, never the whole film in memory"""
    p = subprocess.Popen(["ffmpeg", "-v", "error", "-ss", f"{t0:.2f}", "-t", f"{t1 - t0:.2f}", "-i", f, "-vf", f"fps={SFPS},scale={SW_}:{SH_},format=gray", "-f", "rawvideo", "-"], stdout=subprocess.PIPE)
    n = SW_ * SH_
    while True:
        b = p.stdout.read(n)
        if len(b) < n: break
        yield np.frombuffer(b, np.uint8).astype(np.float32).reshape(SH_, SW_) / 255
    p.wait()


def _shift(a, b):
    A = np.fft.fft2((a - a.mean()) * _HANN); B = np.fft.fft2((b - b.mean()) * _HANN)
    R = A * np.conj(B); R /= np.abs(R) + 1e-6
    r = np.fft.ifft2(R).real; i = np.unravel_index(np.argmax(r), r.shape)
    # the peak to a fraction of a pixel (a parabola through it and its neighbours): whole pixels made speed come in steps of
    # 1/16 of a screen a second, so the channel's band was 0.125–0.127 and ours read as exactly half (2026-12-05)
    def sub(line, k):
        a, b, c = line[(k - 1) % len(line)], line[k], line[(k + 1) % len(line)]; d = a - 2 * b + c
        return k + (0.5 * (a - c) / d if abs(d) > 1e-9 else 0.0)
    py, px = sub(r[:, i[1]], i[0]), sub(r[i[0], :], i[1])
    dy, dx = [x if x <= s / 2 else x - s for x, s in zip((py, px), r.shape)]
    return dx / SW_, dy / SH_, float(r.max())


def steady(f, t0, t1):
    """how the picture moves: share of time it glides inside a shot, how fast, lurches (motion that changes by 1.5 screens/s² in
    a frame), jolts (cuts and bursts of fast change) a minute and how often three or more bunch into 4 s"""
    prev = None; D, V, C = [], [], []
    for g in _grey_frames(f, t0, t1):
        if prev is not None:
            D.append(float(np.abs(g - prev).mean())); dx, dy, c = _shift(g, prev); V.append((dx, dy)); C.append(c)
        prev = g
    if len(D) < 5 * SFPS: return {}
    D = np.array(D); V = np.array(V); C = np.array(C); n = len(D); mins = n / SFPS / 60; med = np.median(D) + 1e-6
    cut = (D > max(0.08, 6 * med)) & (D >= np.maximum(np.roll(D, 1), np.roll(D, -1)))
    near = np.convolve(cut.astype(float), np.ones(5), "same") > 0
    busy = (D > 3 * med) & ~near
    burst = np.diff(np.concatenate([[0], busy.astype(int)])) == 1
    ok = ~near & (C > 0.08)
    sp = np.hypot(V[:, 0], V[:, 1]) * SFPS
    acc = np.full(n, np.nan); acc[1:] = np.hypot(np.diff(V[:, 0]), np.diff(V[:, 1])) * SFPS * SFPS
    acc[~(ok & np.roll(ok, 1))] = np.nan
    moving = ok & (sp > 0.02)
    ev = cut.astype(int) + burst.astype(int); w = 4 * SFPS
    win = np.array([ev[i:i + w].sum() for i in range(0, n - w, SFPS)])
    for i in np.where(win >= 3)[0][::8]: note("piled_share", round(T0[0] + i, 1))
    return {"moving_share": float(moving.mean()), "motion_speed": float(np.median(sp[moving])) if moving.any() else 0.0,
            "lurches_per_min": float((np.nan_to_num(acc) > 1.5).sum() / mins), "jolts_per_min": float((cut.sum() + burst.sum()) / mins),
            "piled_share": float((win >= 3).mean())}


def running_captions(pairs, times):
    """share of samples with a subtitle-like line: three or more words, every box in the lowest 30 % of the frame"""
    rows = ocr([a for a, _ in pairs]); low = 0
    for (a, _), t in zip(pairs, times):
        bx = [x for x in rows.get(a, []) if len(re.sub(r"[^A-Za-z]", "", x.get("text", ""))) >= 2]
        if bx and all(x["y0"] > 0.7 for x in bx) and sum(len(x["text"].split()) for x in bx) >= 3:
            low += 1; note("low_text_share", round(t, 1))
    return {"low_text_share": low / max(1, len(pairs))}


def group(cache_key, name, fn):
    k = os.path.join(CACHE, f"{cache_key}-{name}.json")
    if cache_key and os.path.exists(k): return json.load(open(k))
    r = fn()
    if cache_key: json.dump(r, open(k, "w"))
    return r


def measure(f, t0, t1, words, cache_key=None):
    os.makedirs(CACHE, exist_ok=True)
    WHERE.clear(); T0[0] = t0
    tmp = tempfile.mkdtemp(dir=os.environ.get("TMPDIR"))
    minutes = (t1 - t0) / 60
    lazy = {}
    def F():
        if "F" not in lazy: lazy["F"] = frames(f, t0, t1, 12)
        return lazy["F"]
    def pairs():
        if "pairs" not in lazy:
            ts = np.arange(t0 + 1, t1 - 1, 2.0); ps = []
            for t in ts:
                a, b = os.path.join(tmp, f"a{t:.2f}.jpg"), os.path.join(tmp, f"b{t:.2f}.jpg")
                subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{t:.2f}", "-i", f, "-frames:v", "1", "-vf", "scale=960:-2", a])
                subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{t + 0.25:.2f}", "-i", f, "-frames:v", "1", "-vf", "scale=960:-2", b])
                if os.path.exists(a) and os.path.exists(b): ps.append((a, b, t))
            lazy["pairs"] = ps
        return lazy["pairs"]
    def st():
        if "st" not in lazy: lazy["st"] = stems(f, t0, t1)
        return lazy["st"]
    res = {}
    old = os.path.join(CACHE, f"{cache_key}.json") if cache_key else None   # the first pass, measured before the groups
    if old and os.path.exists(old): res.update(json.load(open(old)))
    else:
        res.update(group(cache_key, "base", lambda: {**transitions(F(), 12), **light(F()[::6]), **faces([a for a, _, _ in pairs()]),
                                                      **words_on_screen([(a, b) for a, b, _ in pairs()], [t for _, _, t in pairs()], [(w, s) for w, s, _ in words], minutes),
                                                      **sfx_and_music(*st(), minutes), **narrator(st()[0], words, minutes)}))
    res.update(group(cache_key, "transitions_full", lambda: transitions_full(F(), 12)))
    res.update(group(cache_key, "layers", lambda: layers(F(), 12)))
    TP[:] = pairs()
    res.update(group(cache_key, "text_motion", lambda: text_motion([(a, b) for a, b, _ in pairs()], minutes)))
    res.update(group(cache_key, "emphasis", lambda: emphasis(st()[0], words, t0)))
    res.update(group(cache_key, "music_character", lambda: music_character(st()[1])))
    # pace is read over the WHOLE film, ours and the channel's alike: a channel film's first five minutes (the window of the other
    # measures) jolt twice as often as its body (47 a minute against 23), so ours, read whole, looked calm beside them (2026-12-05)
    res.update(group(cache_key, "steady-whole-subpx", lambda: steady(f, 0.0, dur(f) - 1)))
    res.update(group(cache_key, "captions", lambda: running_captions([(a, b) for a, b, _ in pairs()], [t for _, _, t in pairs()])))
    return res


def channel_words(d, t0, t1):
    try:
        ws = json.load(open(os.path.join(d, "pretrain.json")))["words"]
        return [(w["word"], w["start"] - t0, w["end"] - t0) for w in ws if t0 <= w["start"] <= t1]
    except Exception: return []


def build(n=16):
    os.makedirs(CACHE, exist_ok=True)
    rows = []
    for mp4 in sorted(glob.glob(os.path.join(REF, "*", "*.mp4")))[:n]:
        d = os.path.dirname(mp4); t0, t1 = 30.0, min(330.0, dur(mp4) - 5)
        m = measure(mp4, t0, t1, [(w, s + t0, e + t0) for w, s, e in channel_words(d, t0, t1)], cache_key="film-" + os.path.basename(d)[:8])
        rows.append(m); print(f"\r  channel films measured {len(rows)}", end="", flush=True)
    print()
    keys = sorted({k for r in rows for k in r})
    band = {k: {"p10": float(np.percentile([r[k] for r in rows if k in r], 10)), "p50": float(np.median([r[k] for r in rows if k in r])), "p90": float(np.percentile([r[k] for r in rows if k in r], 90)), "n": sum(1 for r in rows if k in r)} for k in keys}
    # how many measures a genuine channel film has outside the band of the OTHER films (leave one out): a 10–90 % band
    # leaves a fifth of the channel outside on each measure, so a film is judged by its count against the channel's own
    def outside(r, others):
        n = 0
        for k in keys:
            xs = [o[k] for o in others if k in o]
            if k in r and len(xs) >= 5 and not (np.percentile(xs, 10) <= r[k] <= np.percentile(xs, 90)): n += 1
        return n
    counts = [outside(r, rows[:i] + rows[i + 1:]) for i, r in enumerate(rows)]
    allowed = int(np.percentile(counts, 90))
    json.dump({"films": len(rows), "band": band, "rows": rows, "outsideCounts": counts, "allowedOutside": allowed}, open(OUT + ".tmp", "w"), indent=1); os.replace(OUT + ".tmp", OUT)
    print(f"channel films outside their own band (leave one out): {counts} → allowed {allowed}")
    print(json.dumps({k: (round(v["p10"], 3), round(v["p50"], 3), round(v["p90"], 3)) for k, v in band.items()}))


WORDS = {"transitions_per_min": "transitions a minute", "share_hard": "share of hard cuts", "share_dissolve": "share of dissolves", "share_whip": "share of whip transitions", "share_flash": "share of flash transitions", "share_dip": "share of dips to black",
         "brightness": "brightness", "saturation": "saturation", "contrast": "contrast", "late_darkening": "darkening from first to last quarter", "hue_spread": "spread of hues", "saturation_spread": "spread of saturation between shots",
         "face_share": "share of frames with a face", "face_size": "size of the largest face", "text_share": "share of frames with words", "screen_words_per_min": "words on screen a minute", "words_synced": "on-screen words also spoken within 4 s", "kinetic_text": "share of words that move",
         "sfx_whoosh_per_min": "whooshes a minute", "sfx_impact_per_min": "impacts a minute", "sfx_boom_per_min": "booms and rumbles a minute", "sfx_riser_per_min": "risers and drones a minute", "sfx_other_per_min": "other hits a minute", "sfx_total_per_min": "sound hits a minute",
         "music_changes_per_min": "music changes a minute", "silences_per_min": "full silences a minute", "wpm": "narration words a minute", "wipe_per_min": "wipes a minute", "shaped_per_min": "shaped wipes (tears, ink) a minute", "burn_per_min": "burns and light leaks a minute", "moving_layers_share": "share of time with layers moving over the shot (cut-outs, graphics)", "layer_moves_per_min": "layer moves (gags) a minute", "text_entries_per_min": "words entering a minute", "text_scaling": "share of words animating in", "word_loudness_spread_db": "narrator emphasis: loudness spread across words (dB)", "word_pitch_spread_st": "narrator emphasis: pitch spread across words (semitones)", "music_tempo": "music tempo (bpm)", "music_brightness_hz": "music brightness (Hz)", "pause_p50": "typical pause (s)", "pause_p90": "long pause (s)", "sentence_words": "words a sentence", "pitch_range_st": "voice pitch range (semitones)", "moving_share": "share of time the picture glides inside a shot", "motion_speed": "how fast the picture glides (screens a second)", "lurches_per_min": "lurches a minute (motion that changes suddenly)", "jolts_per_min": "jolts a minute (cuts and bursts of fast change)", "piled_share": "share of 4 s stretches with 3+ jolts", "low_text_share": "share of time with a running caption at the bottom"}


def check(f, words_json, as_json):
    band = json.load(open(OUT))["band"]
    words = []
    if words_json and os.path.exists(words_json):
        ts = json.load(open(words_json))
        words = [(w["word"], w["startS"], w["endS"]) for s in ts.get("segments", []) for w in s.get("words", [])]
    m = measure(f, 0.0, dur(f), words)
    wh = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", f], capture_output=True, text=True).stdout.strip().split(",")
    if len(wh) == 2 and int(wh[1]) > int(wh[0]): m.pop("low_text_share", None)   # a vertical short carries its words as captions
    gaps = []
    for k, v in m.items():
        b = band.get(k)
        if not b or b["p90"] - b["p10"] < 1e-6: continue   # no spread across the channel (the sound-effect classes): it cannot judge
        out = v < b["p10"] or v > b["p90"]
        z = (v - b["p50"]) / max(1e-6, (b["p90"] - b["p10"]) / 2)
        gaps.append({"craft": "crafts", "key": k, "measure": WORDS.get(k, k), "ours": round(float(v), 3), "channel": {"p10": round(b["p10"], 3), "p50": round(b["p50"], 3), "p90": round(b["p90"], 3)}, "z": round(float(z), 2), "outside": bool(out),
                     "why": WHY.get(k, ""), "where": WHERE.get(k, [])[:60]})
    gaps.sort(key=lambda g: (not g["outside"], -abs(g["z"])))
    for g in gaps:  # far beyond the channel's whole range: half a band-width past either end
        c = g["channel"]; w = (c["p90"] - c["p10"]) or 1e-6
        g["extreme"] = bool(g["ours"] < c["p10"] - 0.5 * w or g["ours"] > c["p90"] + 0.5 * w)
    allowed = json.load(open(OUT)).get("allowedOutside")
    n_out = sum(g["outside"] for g in gaps)
    if as_json: print(json.dumps({"gaps": gaps, "outside": n_out, "allowedOutside": allowed}))
    else:
        for g in gaps: print(f"{'OUT' if g['outside'] else 'in '} {g['measure']:<44} ours {g['ours']:<8} channel {g['channel']['p10']}–{g['channel']['p90']} (median {g['channel']['p50']})")


if __name__ == "__main__":
    if sys.argv[1] == "build": build(int(sys.argv[sys.argv.index("--films") + 1]) if "--films" in sys.argv else 16)
    else: check(sys.argv[2], sys.argv[sys.argv.index("--words") + 1] if "--words" in sys.argv else None, "--json" in sys.argv)
