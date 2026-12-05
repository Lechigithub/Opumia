"""Is our built frame as well made as the channel frame it was built from? (owner, 2026-12-05: "combining the crafts at a pro
level just the way the channel does"). The crafts exist; what was missing was the design — our test intro was one cut-out on a
coloured ground where the channel's twin had five layers: a ground that belongs to the subject, texture, light only where he is,
the hero big and cropped, a fact in strong type. Scores are never chased: this names the crafts where ours is weaker, so the
builder fixes those, the way the thumbnail quality judge does (tools/thumb/thumb_pair.py).

  python -I tools/referee/frame_pair.py build <ours.jpg> "<YYYYMMDD> <seconds>" <out_dir> [--n 2] [--seed N]
  python -I tools/referee/frame_pair.py score <key.json> <answer1> <answer2> <answer3>

The set: ours, the beat's own twin (its plan `ref`) and the n channel built frames most like the twin, one per film (a person
in it or not, face size, words, light, colour) — anonymised, lettered, the channel's corner logo cropped away. Judges are clean (agent type Explore, one
packet each). Pass: the judges' median overall for ours is within 0.5 of the channel frames' median, and no craft of ours is
rated 2 or more under by a majority.
"""
import glob, json, os, random, subprocess, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import clean
from PIL import Image

ROOT = os.getcwd()
CRAFTS = ["ground", "depth", "light", "hero", "type", "texture", "finish", "overall"]
BRIEF = """You are a senior motion designer for documentary YouTube channels. Below are {n} single frames, {letters}, from
documentary videos. Rate how WELL MADE each frame is, as designed motion graphics, from 1 (amateur) to 10 (best in class), on each craft:
  ground   — what the frame is built on: does the background belong to the subject (its place, its documents, its brand), with texture, or is it a flat fill?
  depth    — layers in front of and behind each other, focus and scale that make it read in depth
  light    — where the light falls and where it doesn't: does it lead the eye to the subject?
  hero     — the main subject: size, crop, cut-out quality, how it sits in the frame
  type     — the words: typeface, size hierarchy, placement in the open space, treatment
  texture  — grain, smoke, paper, dust: the frame looks made, not clean-vector flat
  finish   — overall polish: glow, edges, colour, nothing cheap or unfinished
  overall  — the frame as a whole, as a piece of design
Look at each picture full size ({files} in this folder). Judge only what you see.
Then look closely again for a DEFECT: a badly cut-out edge, garbled or misspelt letters, a wrong logo, words covered by the subject,
a stretched or smeared picture. Say exactly where.
Use nothing else — no other file, folder or search.

{ask}

End with exactly one JSON object:
{{"context": "none", "defects": {{"<letter>": ["what, where", "..."]}}, "scores": {{"<letter>": {{{crafts}}}, ...}}, "notes": {{"<letter>": ["what makes it weaker or stronger", "..."]}}}}
"""


def film_of(date):
    for d in sorted(glob.glob(os.path.join(ROOT, "Reference", "MagnatesMedia", f"{date}*", ""))):
        m = [f for f in glob.glob(d + "*.mp4") if not f.endswith(".f.mp4")]
        if m: return m[0]
    raise SystemExit(f"no channel film dated {date}")


def twins(ref, n):
    """the plan's own twin shot, then the n designed shots of the same film nearest it in time"""
    date, sec = ref.split()[0], float(ref.split()[1].rstrip("s"))
    shots = [json.loads(l) for l in open(os.path.join(ROOT, "data", "reference-index", "shots.jsonl"))]
    mine = [s for s in shots if s["film"] == f"MM-{date}"]
    # frames of the same kind as the twin (a person in it or not), from all the channel's films, nearest in how they are built
    # (faces, face size, words, light, colour): a twin's neighbours in time were often an unrelated card (2026-12-05)
    tw = next((s for s in mine if s["t0"] <= sec <= s["t1"]), None) or min(mine, key=lambda s: abs((s["t0"] + s["t1"]) / 2 - sec))
    f = lambda s: [min(s["faces"], 3) / 3, s["faceH"], s["textArea"] * 4, s["luma"], s["sat"], s["contrast"]]
    pool = [s for s in shots if s["channel"] == "magnates-media" and s["picture"] == "designed" and s["t1"] - s["t0"] > 1.5 and (s["faces"] > 0) == (tw["faces"] > 0) and s["film"] != tw["film"]]
    near, used = [], set()
    for s in sorted(pool, key=lambda s: sum((a - b) ** 2 for a, b in zip(f(s), f(tw)))):
        if s["film"] in used: continue
        used.add(s["film"]); near.append(s)
        if len(near) == n: break
    return [(film_of(date), sec)] + [(film_of(s["film"][3:]), (s["t0"] + s["t1"]) / 2) for s in near]


def frame(video, t):
    """one frame, read-only from Reference, piped to memory (never written into Reference)"""
    r = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{t:.3f}", "-i", video, "-frames:v", "1", "-vf", "scale=1280:720", "-f", "image2pipe", "-vcodec", "png", "-"], capture_output=True, check=True)
    import io; return Image.open(io.BytesIO(r.stdout)).convert("RGB")


def crop(im):
    """3 % off each side and the lower-left corner (where the channel's logo sits) blurred, the same on every frame, so the logo
    never gives the channel's frames away; an 8 % crop cut the channel's own words and ours alike and the judges called it a fault"""
    from PIL import ImageFilter
    w, h = im.size; im = im.crop((int(w * .03), int(h * .03), int(w * .97), int(h * .97))).resize((1280, 720), Image.LANCZOS)
    box = (0, int(720 * .84), int(1280 * .12), 720); im.paste(im.crop(box).filter(ImageFilter.GaussianBlur(14)), box); return im


def build(ours, ref, out, n, seed):
    picks = twins(ref, n)
    items = [("ours", crop(Image.open(ours).convert("RGB")), os.path.relpath(ours, ROOT))] + [("real", crop(frame(v, t)), f"{os.path.basename(os.path.dirname(v))[:8]} {t:.1f}") for v, t in picks]
    random.Random(seed).shuffle(items)
    os.makedirs(out, exist_ok=True)
    letters = "ABCDEFG"[:len(items)]; key = {}
    for L, (kind, im, src) in zip(letters, items):
        clean.labelled(im, L).save(os.path.join(out, f"{L}.jpg"), quality=90); key[L] = {"kind": kind, "from": src}
    open(os.path.join(out, "JUDGE.md"), "w").write(BRIEF.format(ask=clean.ASK, n=len(items), letters=", ".join(letters), files=", ".join(f"{L}.jpg" for L in letters), crafts=", ".join(f'"{c}": n' for c in CRAFTS)))
    kf = out.rstrip("/") + ".key.json"
    json.dump({"ours": next(L for L, v in key.items() if v["kind"] == "ours"), "ref": ref, "set": key}, open(kf, "w"), indent=1)
    print(f"packet {out} (ours + the twin + {len(picks) - 1} of the channel's built frames most like it); key {kf}")
    print(f"ask three fresh judges (agent type {clean.C['agent']}, one each): read {out}/JUDGE.md and the pictures; save each answer to a file")


def verdict(key, texts):
    ours = key["ours"]; theirs = [L for L in key["set"] if L != ours]
    per = {c: {"ours": [], "theirs": []} for c in CRAFTS}; notes, defects, theirs_d = [], [], []
    for t in texts:
        j = clean.last_json(t); s = j["scores"]; d = j.get("defects", {})
        defects.append(d.get(ours) or []); theirs_d += [len(d.get(L) or []) for L in theirs]
        for c in CRAFTS:
            per[c]["ours"].append(float(s[ours][c])); per[c]["theirs"].append(float(np.median([s[L][c] for L in theirs])))
        notes += j.get("notes", {}).get(ours, [])
    gaps = {c: float(np.median(per[c]["theirs"]) - np.median(per[c]["ours"])) for c in CRAFTS}
    weak = [c for c in CRAFTS if sum(t - o >= 2 for o, t in zip(per[c]["ours"], per[c]["theirs"])) * 2 > len(texts)]
    broken = float(np.median([len(d) for d in defects])) > float(np.median(theirs_d)) if theirs_d else False
    return {"ok": gaps["overall"] <= 0.5 and not weak and not broken, "gaps": gaps, "weak": weak, "broken": broken, "defects": defects, "notes": notes,
            "ours": float(np.median(per["overall"]["ours"])), "theirs": float(np.median(per["overall"]["theirs"]))}


def score(kf, files):
    key = json.load(open(kf)); v = verdict(key, clean.answers(files))
    json.dump(v, open(kf.replace(".key.json", ".verdict.json"), "w"), indent=1)
    print(f"{'FRAME AS WELL MADE AS THE CHANNEL' if v['ok'] else 'FRAME BELOW THE CHANNEL'}: overall ours {v['ours']:.1f} vs the channel's {v['theirs']:.1f}")
    for c in CRAFTS: print(f"  {c:8s} gap {v['gaps'][c]:+.1f}{'  ← a majority rate ours 2+ under: rebuild this' if c in v['weak'] else ''}")
    for i, d in enumerate(v["defects"]):
        for x in d: print(f"  {'DEFECT' if v['broken'] else 'defect'} (judge {i + 1}): {x}")
    for t in v["notes"]: print(f"  - {t}")
    sys.exit(0 if v["ok"] else 2)


if __name__ == "__main__":
    a = sys.argv
    if a[1] == "build":
        import hashlib   # ours lands in a different place for every picture (three fixed seeds in a row all put it first)
        n = int(a[a.index("--n") + 1]) if "--n" in a else 2; seed = int(a[a.index("--seed") + 1]) if "--seed" in a else int(hashlib.sha1(open(a[2], "rb").read()).hexdigest()[:8], 16)
        build(os.path.abspath(a[2]), a[3], a[4], n, seed)
    else: score(a[2], a[3:])
