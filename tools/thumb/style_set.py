"""The set that teaches a model the channel's FINISH and nothing else (owner, 2026-12-03: "train and master the reference style … with zero template").
Each training pair is the channel's thumbnail (after) and the same picture with its finish taken off (before: ordinary photo, even light, plain colour — made
by the untrained editor). What is in the picture and where it sits is in both, so neither can be learned; only the step from one to the other can. Eight
thumbnails, spread over the list, are never trained on: the trained model must put the finish back on their plain versions.
  python -I tools/thumb/style_set.py      → data/thumb-style/{train,held}/NN.png, set.json (git-ignored with data/)"""
import json, os, sys
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import refs
OUT = os.path.join(os.getcwd(), "data", "thumb-style"); SIZE = (1344, 768)
PLAIN = ("Turn this into the plain, unedited picture it was made from: ordinary photographs, natural skin with normal colour, soft even daylight, natural saturation, no glow, "
         "no coloured edge light, no sharpening, no painting effect. Keep every person, object, word and its exact position, pose, expression and size.")
FINISH = "Apply the finish. Keep every person, object, word and its exact position."


def main():
    R = [str(p) for p in refs.current()]; held = set(range(2, len(R), 6)); S = []
    for d in ("train", "held"): os.makedirs(os.path.join(OUT, d), exist_ok=True)
    for i, p in enumerate(R):
        k = "held" if i in held else "train"; f = os.path.join(k, f"{i:02d}.png"); Image.open(p).convert("RGB").resize(SIZE, Image.LANCZOS).save(os.path.join(OUT, f))
        S.append({"file": f, "set": k, "from": os.path.relpath(p, os.getcwd())})
    tmp = os.path.join(OUT, "set.json.tmp"); json.dump({"plain": PLAIN, "finish": FINISH, "items": S}, open(tmp, "w"), indent=1); os.replace(tmp, tmp[:-4])
    print(f"{sum(s['set'] == 'train' for s in S)} to train on, {len(held)} held back → {os.path.relpath(OUT)}")


if __name__ == "__main__": main()
