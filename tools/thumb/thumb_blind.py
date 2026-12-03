"""Blind test for a thumbnail: ours among five of the channel's real thumbnails, anonymised (same size, re-encoded, no
metadata, shuffled letters), for judges with no API key. The same rule as the film's blind check: ours passes when it is
not the first pick of a majority of the judges and their median probability on it is below 50 % (chance 1 in 6).

  python -I tools/thumb/thumb_blind.py build <ours.jpg> <out_dir> [--seed N] [--exclude uber,kalanick]     → packet (JUDGE.md + A–F.jpg) + key.json beside it
  python -I tools/thumb/thumb_blind.py score <key.json> <answer1> <answer2> <answer3>
"""
import glob, json, os, random, re, sys
from PIL import Image

ROOT = os.getcwd()
BRIEF = """You are judging YouTube video thumbnails. Below are 6 thumbnails, A–F, each from a different video.
5 of them are from one channel. One is made by someone else imitating that channel's style.
Which is the imitation? Look at each picture full size (A.jpg … F.jpg in this folder) and at how it would read small in
a feed. Judge only what you see: the idea, the hero, the background, the lettering, the colour, the finish, how it was made.
File names and order carry no information. Use nothing else — no other file, folder or search.

End with exactly one JSON object:
{"pick": "<letter>", "p": {"A": n, "B": n, "C": n, "D": n, "E": n, "F": n}, "tells": {"<letter>": ["tell", "..."]}}
(the six percentages sum to 100; equal shares mean you cannot tell)
"""


EXCLUDE = ""


def build(ours, out, seed):
    rnd = random.Random(seed)
    real = sorted(glob.glob(os.path.join(ROOT, "Reference", "MagnatesMedia", "*", "thumbnail.jpg")))
    # never the channel's own thumbnail of the same subject: judges then compare two Ubers and read ours as the remake
    # (2026-12-02, hand Uber v8: the channel's Uber thumbnail sat beside ours). --exclude "uber,kalanick"
    ex = [w.strip().lower() for w in (os.environ.get("THUMB_BLIND_EXCLUDE") or EXCLUDE).split(",") if w.strip()]
    real = [p for p in real if not any(w in p.lower() for w in ex)]
    pick = rnd.sample(real, 5)
    items = [("ours", ours)] + [("real", p) for p in pick]
    rnd.shuffle(items)
    os.makedirs(out, exist_ok=True)
    key = {}
    for letter, (kind, p) in zip("ABCDEF", items):
        Image.open(p).convert("RGB").resize((1280, 720)).save(os.path.join(out, f"{letter}.jpg"), quality=90)
        key[letter] = {"kind": kind, "file": os.path.relpath(p, ROOT)}
    open(os.path.join(out, "JUDGE.md"), "w").write(BRIEF)
    kf = out.rstrip("/") + ".key.json"
    json.dump({"ours": next(l for l, v in key.items() if v["kind"] == "ours"), "set": key}, open(kf, "w"), indent=1)
    print(f"packet {out} (JUDGE.md + A–F.jpg); key {kf}")


def score(kf, answers):
    key = json.load(open(kf)); ours = key["ours"]
    picks, ps, tells = 0, [], []
    for a in answers:
        t = open(a).read(); j = json.loads(re.findall(r"\{.*\}", t, re.S)[-1])
        picks += j["pick"] == ours; ps.append(float(j["p"].get(ours, 0))); tells += j.get("tells", {}).get(ours, [])
    ps.sort(); med = ps[len(ps) // 2]
    ok = picks * 2 <= len(answers) and med < 50
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import verdicts
    verdicts.record("blind", ok, {"picked": picks, "judges": len(answers), "median": med, "perJudge": ps}, file=os.path.join(ROOT, key["set"][ours]["file"]) if key["set"][ours].get("file") else None, tells=tells, packet=kf)
    print(f"{'BLIND PASSED' if ok else 'BLIND FAILED'} (thumbnail): {picks} of {len(answers)} judges picked ours first; median {med:.0f} % on ours (chance ≈ 17 %); on ours per judge {', '.join(f'{p:.0f} %' for p in ps)}")
    for t in tells: print(f"  - {t}")
    sys.exit(0 if ok else 2)


if __name__ == "__main__":
    if sys.argv[1] == "build":
        seed = int(sys.argv[sys.argv.index("--seed") + 1]) if "--seed" in sys.argv else 7
        if "--exclude" in sys.argv: EXCLUDE = sys.argv[sys.argv.index("--exclude") + 1]
        build(os.path.abspath(sys.argv[2]), sys.argv[3], seed)
    else: score(sys.argv[2], sys.argv[3:])
