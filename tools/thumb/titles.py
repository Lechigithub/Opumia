"""What a title's nearest relatives really did (owner, 2026-12-03: "a bad title could still be a film nobody watches").
Facts first: 2,971 documentary titles and thumbnails of 12 channels since 2021, each scored by how far it beat the uploads around
it (data from YouTube's public lists). NOTHING tried predicts clicks well enough to choose by:
  - wording rules (how / why, figures, CAPITALS, dark / secret): the better of two titles 50 % of the time on an unseen channel;
  - a subject that did well on other channels 53 %; a thumbnail's look 51 % (MagnatesMedia's own history of thumbnails 49 %);
  - the channel's own history of titles: 62 % set up one way (p 0.02), 56 % set up another (p 0.17) — not robust, so not used.
So no title or thumbnail is ranked or failed by a prediction. This tool only SHOWS the channel's closest real titles and what each
got, for a writer to study. Real viewers decide: YouTube's own test of up to 3 titles and 3 thumbnails, by watch time.

  python tools/thumb/titles.py build <list.tsv>          id, views, upload time, seconds, title — newest first (yt-dlp --flat-playlist)
  python tools/thumb/titles.py near "title" "title" …    → JSON"""
import json, os, re, sys, time
import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "referee"))
import story_features as F

ROOT = os.getcwd(); OUT = os.path.join(ROOT, "data", "taste", "magnates-media-titles.json")


def build(f):
    v = []
    for l in open(f):
        p = l.rstrip("\n").split("\t")
        try: v.append((int(p[2]), int(p[1]), float(p[3]), p[4]))
        except ValueError: pass
    v = [x for x in v if x[2] >= 480 and x[0] >= 1609459200]; lv = np.log([x[1] + 1 for x in v]); R = []
    for i, (t, views, _, title) in enumerate(v):
        nb = [j for j in range(max(0, i - 10), min(len(v), i + 11)) if j != i]
        if time.time() - t < 35 * 86400 or len(nb) < 8: continue
        R.append({"title": title, "views": views, "times": round(float(np.exp(np.clip(lv[i] - np.median(lv[nb]), -2.5, 2.5))), 2), "at": i})
    json.dump(R, open(OUT + ".tmp", "w"), indent=1, ensure_ascii=False); os.replace(OUT + ".tmp", OUT); print(len(R), "titles with how many times the channel's usual views each got")


def near(titles):
    R = json.load(open(OUT)); E = F.meaning([r["title"] for r in R]); T = F.meaning(titles); out = []
    for i, t in enumerate(titles):
        out.append({"title": t, "near": [{"title": R[k]["title"], "times": R[k]["times"], "views": R[k]["views"]} for k in np.argsort(-(E @ T[i]))[:4]]})
    return out


if __name__ == "__main__":
    c = sys.argv[1]
    if c == "build": build(sys.argv[2])
    else: print(json.dumps(near([a for a in sys.argv[2:] if not a.startswith("--")]), ensure_ascii=False))
