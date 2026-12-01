"""Faces on screen (MTCNN, facenet-pytorch — runs in ~/.opumia/face-venv). For every image given: how many faces, and the
tallest face's height as a share of the frame. Prints one JSON object {file: [count, tallest]}.
  ~/.opumia/face-venv/bin/python tools/referee/faces.py <img> …
"""
import json, sys
from PIL import Image
from facenet_pytorch import MTCNN

det = MTCNN(keep_all=True, min_face_size=24, post_process=False, device="cpu")
out = {}
for p in sys.argv[1:]:
    try:
        im = Image.open(p).convert("RGB")
        boxes, probs = det.detect(im)
        keep = [b for b, pr in zip(boxes if boxes is not None else [], probs if probs is not None else []) if pr is not None and pr > 0.9]
        out[p] = [len(keep), max(((b[3] - b[1]) / im.height for b in keep), default=0.0)]
    except Exception:
        out[p] = [0, 0.0]
print(json.dumps(out))
