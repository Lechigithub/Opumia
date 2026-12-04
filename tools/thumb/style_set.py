"""The set that teaches a model the channel's FINISH and nothing else (owner, 2026-12-03: "train and master the reference style … with zero template").
Each training pair is the channel's thumbnail (after) and the same picture with its finish taken off (before: ordinary photo, even light, plain colour — made
by the untrained editor). What is in the picture and where it sits is in both, so neither can be learned; only the step from one to the other can. Eight
thumbnails, spread over the list, are never trained on: the trained model must put the finish back on their plain versions.
  python -I tools/thumb/style_set.py      → data/thumb-style/{train,held}/NN.png, set.json (git-ignored with data/)"""
import glob, json, os, sys
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import refs
OUT = os.path.join(os.getcwd(), "data", "thumb-style"); SIZE = (1344, 768)
PLAIN = ("Keep the whole picture and everything in it exactly where it is: the background scene, every object, pile, flame, spark, smoke, drip, splash, scratch, drawing, pattern, logo and word. "
         "Remove nothing, add nothing, never replace the background with a plain one. Change only how it is finished: make it look like an ordinary unedited photograph in soft even daylight, "
         "with natural skin, natural muted colours, low contrast, no glow, no coloured edge light, no sharpening and no painted look.")
# older thumbnails already in today's finish: every one scored 0.60 or more on the style measure and was looked at (2026-12-03); other channels' were not (6 of 117)
OLDER = "E9gHiJskbRI gHXaUDx7P0Y V1Ovax6Q7iU uoaB-larXeM Wj9IlThHUVw Y2g_0GuDd-o KXFwnXEk6N4 GCZxOfY3hAM 267nbIwSR-0 JeJviAFgyvE 4zFi8LuZz50 eDbge9-aqmc IbwYuT8_c00 9YAc7ohAFGg fsfoqdqyykI QPPzkDFnyX0 UXZzyKTsBMw".split()
FINISH = "Apply the finish. Keep every person, object, word and its exact position."


def main():
    R = [str(p) for p in refs.current()]; held = set(range(2, len(R), 6)); S = []
    R += [p for v in OLDER for p in glob.glob(os.path.join(os.getcwd(), 'data', 'reference-thumbs', 'MagnatesMedia', f'*{glob.escape(v)}*', 'thumbnail.jpg'))]
    for d in ("train", "held"): os.makedirs(os.path.join(OUT, d), exist_ok=True)
    for i, p in enumerate(R):
        k = "held" if i in held else "train"; f = os.path.join(k, f"{i:02d}.png"); Image.open(p).convert("RGB").resize(SIZE, Image.LANCZOS).save(os.path.join(OUT, f))
        S.append({"file": f, "set": k, "from": os.path.relpath(p, os.getcwd())})
    tmp = os.path.join(OUT, "set.json.tmp"); json.dump({"plain": PLAIN, "finish": FINISH, "items": S}, open(tmp, "w"), indent=1); os.replace(tmp, tmp[:-4])
    print(f"{sum(s['set'] == 'train' for s in S)} to train on, {len(held)} held back → {os.path.relpath(OUT)}")


def lost(sub="plain", min_tile=.30):
    """pairs whose plain version lost something (a fire, a pile, a background): training on them would teach the model to ADD it. Each of 6 × 4 tiles must keep its
    outlines: how well the two pictures' edges agree there. → set.json "drop" """
    import numpy as np; from PIL import ImageFilter
    f = os.path.join(OUT, "set.json"); d = json.load(open(f)); drop = []
    def edges(p):
        a = np.asarray(Image.open(p).convert("L").resize((336, 192), Image.LANCZOS).filter(ImageFilter.GaussianBlur(1))).astype(np.float32); g = np.hypot(*np.gradient(a)); return g
    blur = lambda a: np.asarray(Image.fromarray(np.clip(a * 3, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(2))).astype(np.float32) / 3
    for i in d["items"]:
        n = os.path.basename(i["file"]); q = os.path.join(OUT, sub, n)
        if not os.path.exists(q): continue
        A, B = blur(edges(os.path.join(OUT, i["file"]))), blur(edges(q)); gone = 0
        for y in range(4):
            for x in range(6):
                a, b = (m[y * 48:(y + 1) * 48, x * 56:(x + 1) * 56].ravel() for m in (A, B))
                if a.mean() > 2.2 and (b.mean() < a.mean() * .22 or np.corrcoef(a, b)[0, 1] < min_tile): gone += 1
        i["lost"] = gone
        if gone > 3: drop.append(n)
    d["drop"] = drop; tmp = f + ".tmp"; json.dump(d, open(tmp, "w"), indent=1); os.replace(tmp, f)
    print("tiles lost:", {os.path.basename(i["file"])[:2]: i["lost"] for i in d["items"] if "lost" in i}); print(f"{len(drop)} pairs dropped: {' '.join(drop)}")


if __name__ == "__main__": lost(*sys.argv[2:3]) if sys.argv[1:2] == ["check"] else main()
