"""Quality against the channel, not imitation: ours among the channel's thumbnails nearest to it, anonymised, rated by
judges craft by craft. The blind test asks "could it pass as theirs?"; a plain real photo can pass partly because it is
real (hand Uber's composite passed at 22 % while still well below the channel's craft — owner, 2026-12-02). This asks
"is it as well made as theirs?".

  python -I tools/thumb/thumb_pair.py build <ours.jpg> <out_dir> [--n 3] [--seed N]   → packet (JUDGE.md + A–D.jpg) + key
  python -I tools/thumb/thumb_pair.py score <key.json> <answer1> <answer2> <answer3>

Nearest = the channel thumbnails closest to ours on the thumbnail crafts (data/referee/magnates-media-thumb-crafts.json
measures, channel-normalised). Pass: the judges' median overall score for ours is at least the median of the channel's
thumbnails in the set minus 0.5, and no craft of ours is rated 2 or more points under theirs by a majority.
"""
import glob, json, os, random, re, sys
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "referee")); import clean
from PIL import Image

ROOT = os.getcwd()
CRAFTS = ["idea", "hero", "retouch", "lettering", "colour", "finish", "overall"]
BRIEF = """You are a YouTube packaging expert. Below are {n} video thumbnails, {letters}, from documentary videos.
Rate how WELL MADE each one is, as a thumbnail, from 1 (amateur) to 10 (best in class), on each craft:
  idea       — one clear, instantly readable idea that makes you want to click
  hero       — the main subject: size, pose, expression, how it is cut out and placed
  retouch    — how the hero and objects are retouched, painted, sharpened and lit
  lettering  — the words and logos: typeface, treatment, size, how they sit in the picture
  colour     — palette, contrast, how the colours work together
  finish     — overall polish: edges, glow, depth, nothing cheap or unfinished
  overall    — the thumbnail as a whole
Look at each picture full size ({files} in this folder) and imagine it small in a feed. Judge only what you see.
Then look closely at each one again for a DEFECT: a wrong hand, eye or mouth, garbled or misspelt letters, a wrong logo, an object
that could not exist, a smeared, blurred or badly cut-out part. Say exactly where. An exaggerated, painted or monstrous look is
a style, not a defect.
Use nothing else — no other file, folder or search.

{ask}

End with exactly one JSON object:
{{"context": "none", "defects": {{"<letter>": ["what, where", "..."]}}, "scores": {{"<letter>": {{"idea": n, "hero": n, "retouch": n, "lettering": n, "colour": n, "finish": n, "overall": n}}, ...}}, "notes": {{"<letter>": ["what makes it weaker or stronger", "..."]}}}}
"""


def nearest(ours, n):
    sys.path.insert(0, os.path.join(ROOT, "tools", "referee"))
    import thumb_crafts as T
    rep = json.load(open(T.OUT)); B = rep["band"]
    ch = T.films(T.CHANNEL)
    C = json.load(open(os.path.join(ROOT, "data", ".cache", "thumb-crafts", "measures.json")))   # thumb_crafts.py build
    M = {p: C[p] for p in ch if p in C}
    o = T.measure([ours])[ours]["m"]
    keys = [k for k in ["face_h", "face_x", "text_h", "text_area", "sat", "luma", "colourfulness", "warm_share", "faces", "words"] if k in B]
    sd = {k: max(1e-6, (B[k]["p90"] - B[k]["p10"]) / 2.56) for k in keys}
    d = sorted(((sum(((M[p][k] - o[k]) / sd[k]) ** 2 for k in keys if k in M[p]), p) for p in M))
    return [p for _, p in d[:n]]


def build(ours, out, n, seed):
    rnd = random.Random(seed)
    items = [("ours", ours)] + [("real", p) for p in nearest(ours, n)]
    rnd.shuffle(items)
    os.makedirs(out, exist_ok=True)
    letters = "ABCDEFG"[:len(items)]; key = {}
    for L, (kind, p) in zip(letters, items):
        clean.labelled(Image.open(p).convert("RGB").resize((1280, 720), Image.LANCZOS), L).save(os.path.join(out, f"{L}.jpg"), quality=90)
        key[L] = {"kind": kind, "file": os.path.relpath(p, ROOT)}
    open(os.path.join(out, "JUDGE.md"), "w").write(BRIEF.format(ask=clean.ASK, n=len(items), letters=", ".join(letters), files=", ".join(f"{L}.jpg" for L in letters)))
    kf = out.rstrip("/") + ".key.json"
    json.dump({"ours": next(L for L, v in key.items() if v["kind"] == "ours"), "set": key}, open(kf, "w"), indent=1)
    print(f"packet {out} ({len(items)} thumbnails: ours + {n} nearest of the channel's); key {kf}")


def score(kf, answers):
    key = json.load(open(kf)); ours = key["ours"]; theirs = [L for L in key["set"] if L != ours]
    per = {c: {"ours": [], "theirs": []} for c in CRAFTS}; notes = []
    defects, theirs_d = [], []
    for t in clean.answers(answers):
        j = clean.last_json(t); s = j["scores"]; d = j.get("defects", {}); defects.append(d.get(ours) or []); theirs_d += [len(d.get(L) or []) for L in theirs]
        for c in CRAFTS:
            per[c]["ours"].append(float(s[ours][c])); per[c]["theirs"].append(float(np.median([s[L][c] for L in theirs])))
        notes += j.get("notes", {}).get(ours, [])
    gaps = {c: float(np.median(per[c]["theirs"]) - np.median(per[c]["ours"])) for c in CRAFTS}
    weak = [c for c in CRAFTS if sum(t - o >= 2 for o, t in zip(per[c]["ours"], per[c]["theirs"])) * 2 > len(answers)]
    # a defect counts when most judges find one and the channel's own pictures in the set have fewer
    broken = float(np.median([len(d) for d in defects])) > float(np.median(theirs_d))
    ok = gaps["overall"] <= 0.5 and not weak and not broken
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import verdicts
    verdicts.record("quality", ok, {"clean": True, "defects": [x for d in defects for x in d], "broken": broken, "gaps": gaps, "weak": weak, "ours": float(np.median(per["overall"]["ours"])), "theirs": float(np.median(per["overall"]["theirs"]))},
                    file=os.path.join(ROOT, key["set"][ours]["file"]) if key["set"][ours].get("file") else None, tells=notes, packet=kf)
    print(f"{'QUALITY PASSED' if ok else 'QUALITY BELOW THE CHANNEL'} (thumbnail): overall ours {np.median(per['overall']['ours']):.1f} vs the channel's nearest {np.median(per['overall']['theirs']):.1f}")
    for c in CRAFTS: print(f"  {c:10s} ours {np.median(per[c]['ours']):4.1f}  channel {np.median(per[c]['theirs']):4.1f}  gap {gaps[c]:+.1f}{'  ← a majority rate ours 2+ under' if c in weak else ''}")
    for i, d in enumerate(defects):
        for x in d: print(f"  {'DEFECT' if broken else 'defect'} (judge {i + 1}): {x}")
    for t in notes: print(f"  - {t}")
    sys.exit(0 if ok else 2)


if __name__ == "__main__":
    a = sys.argv
    if a[1] == "build":
        n = int(a[a.index("--n") + 1]) if "--n" in a else 3; seed = int(a[a.index("--seed") + 1]) if "--seed" in a else 5
        build(os.path.abspath(a[2]), a[3], n, seed)
    else: score(a[2], a[3:])
