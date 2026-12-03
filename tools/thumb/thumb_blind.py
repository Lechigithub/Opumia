"""Blind test for a thumbnail: ours among five of the channel's CURRENT thumbnails (refs.py), judged at the two sizes people
meet it: small in a feed, and large. Every picture goes through the same pipe (size, two encodes, rounded corners, time badge),
so only the design can give ours away. Six judges who know nothing (clean.py), each with its own packet and other neighbours.
Ours passes at a size when it is not the first pick of a majority and the median probability on it is below 50 % (chance 17 %).

  python -I tools/thumb/thumb_blind.py build <ours.jpg> <out_dir> [--seed N] [--exclude uber,kalanick]   → feed1–3, full1–3 + key
  python -I tools/thumb/thumb_blind.py score <key.json> <feed1.md> … <full3.md>      (answers named after their packet)
"""
import io, json, os, random, re, shutil, sys
from PIL import Image, ImageDraw
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "referee"))
import clean, refs

ROOT = os.getcwd()
PACKETS = [f"{s}{k}" for s in ("feed", "full") for k in (1, 2, 3)]
BRIEF = """You are judging YouTube video thumbnails. Below are 6 thumbnails, A–F, each from a different video{small}.
5 of them are from one channel. One is made by someone else imitating that channel's style.
Which is the imitation? Open every picture ({files} in this folder). Judge only what you see: the idea, the hero, the
background, the lettering, the colour, the finish, how it was made.
File names, order and times carry no information. Use nothing else — no other file, folder or search.

{ask}

End with exactly one JSON object:
{{"context": "none", "pick": "<letter>", "p": {{"A": n, "B": n, "C": n, "D": n, "E": n, "F": n}}, "tells": {{"<letter>": ["tell", "..."]}}}}
(the six percentages sum to 100; equal shares mean you cannot tell)
"""


def jpeg(im, q):
    b = io.BytesIO(); im.save(b, "JPEG", quality=q); return Image.open(b).convert("RGB")


def prep(p, size, rnd):
    """as YouTube shows it: its own encode first (the channel's files have been through one), then the size"""
    im = jpeg(Image.open(p).convert("RGB").resize((1280, 720), Image.LANCZOS), 82)
    if size == "full": return im.crop((8, 5, 1272, 715)).resize((1200, 675), Image.LANCZOS)
    im = im.resize((336, 189), Image.LANCZOS); im = im.resize((672, 378), Image.BICUBIC)
    d = ImageDraw.Draw(im); d.rounded_rectangle((596, 336, 662, 368), 8, fill=(15, 15, 15)); d.text((607, 342), f"{rnd.randint(14, 48)}:{rnd.randint(10, 59)}", fill="white", font_size=18)
    m = Image.new("L", im.size, 0); ImageDraw.Draw(m).rounded_rectangle((0, 0, im.width - 1, im.height - 1), 22, fill=255)
    return Image.composite(im, Image.new("RGB", im.size, "white"), m)


def build(ours, out, seed, exclude):
    rnd = random.Random(seed)
    # never the channel's own thumbnail of the same subject: judges then compare two Ubers and read ours as the remake
    real = [p for p in refs.current() if not any(w in p.lower() for w in exclude)]
    rnd.shuffle(real); key = {"ours": os.path.relpath(ours, ROOT), "packets": {}}
    if os.path.exists(out): shutil.rmtree(out)
    for i, name in enumerate(PACKETS):
        size = name[:4]; items = [ours] + [real[(i * 5 + k) % len(real)] for k in range(5)]; rnd.shuffle(items)
        d = os.path.join(out, name); os.makedirs(d)
        for L, p in zip("ABCDEF", items): clean.labelled(prep(p, size, rnd), L).save(os.path.join(d, f"{L}.jpg"), quality=90)
        open(os.path.join(d, "JUDGE.md"), "w").write(BRIEF.format(small=", as they appear small in a feed" if size == "feed" else "", files="A.jpg … F.jpg", ask=clean.ASK))
        key["packets"][name] = {"ours": "ABCDEF"[items.index(ours)], "set": {L: os.path.relpath(p, ROOT) for L, p in zip("ABCDEF", items)}}
    kf = out.rstrip("/") + ".key.json"; json.dump(key, open(kf, "w"), indent=1)
    print(f"{len(PACKETS)} packets in {out}, one judge each (agent type {clean.C['agent']}, told only: read JUDGE.md in its folder and follow it); key {kf}")


def verdict(js):
    """js: (picked ours?, % on ours) per judge of one size"""
    if not js: return False, 0, 0.0
    ps = sorted(p for _, p in js); hit = sum(h for h, _ in js)
    return len(js) >= 3 and hit * 2 <= len(js) and ps[len(ps) // 2] < 50, hit, ps[len(ps) // 2]


def score(kf, files):
    key = json.load(open(kf)); texts = clean.answers(files); by = {"feed": [], "full": []}; tells = []
    for f, t in zip(files, texts):
        name = next((n for n in PACKETS if n in os.path.basename(f)), None)
        if not name: raise SystemExit(f"{f}: name answers after their packet (feed1.md)")
        j = clean.last_json(t); o = key["packets"][name]["ours"]; tot = sum(max(0, float(v)) for v in j["p"].values()) or 1
        by[name[:4]].append((j["pick"].strip().upper()[:1] == o, 100 * float(j["p"].get(o, 0)) / tot)); tells += j.get("tells", {}).get(o, [])
    ok = True; nums = {}
    for s, label in (("feed", "in a feed"), ("full", "large")):
        good, hit, med = verdict(by[s]); ok = ok and good; nums[s] = {"pass": good, "picked": hit, "judges": len(by[s]), "median": round(med, 1)}
        print(f"{'passed' if good else 'FAILED'} {label}: {hit} of {len(by[s])} judges picked ours; median {med:.0f} % on it (chance 17 %)")
    import verdicts
    verdicts.record("blind", ok, {**nums, "clean": True}, file=os.path.join(ROOT, key["ours"]), tells=tells, packet=kf)
    print("BLIND PASSED (thumbnail)" if ok else "BLIND FAILED (thumbnail)")
    for t in tells: print(f"  - {t}")
    sys.exit(0 if ok else 2)


if __name__ == "__main__":
    a = sys.argv
    if a[1] == "build":
        ex = [w.strip().lower() for w in (a[a.index("--exclude") + 1] if "--exclude" in a else "").split(",") if w.strip()]
        build(os.path.abspath(a[2]), a[3], int(a[a.index("--seed") + 1]) if "--seed" in a else 7, ex)
    else: score(a[2], a[3:])
