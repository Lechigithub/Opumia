"""Faces in pictures (MTCNN, the detector the likeness check uses), for the thumbnail crafts. Runs in the face venv
(~/.opumia/face-venv, or OPUMIA_FACE_PY): facenet-pytorch pins torch 2.2.

  python faces.py a.jpg b.png …      → one JSON line per picture: {"file", "w", "h", "faces": [{"box": [x0,y0,x1,y1] 0–1, "p", "lm": 5 landmarks (eyes, nose, mouth corners) 0–1}]}
"""
import json, sys
from PIL import Image
from facenet_pytorch import MTCNN

mtcnn = MTCNN(keep_all=True, post_process=False)
for f in sys.argv[1:]:
    try:
        im = Image.open(f).convert("RGB"); w, h = im.size
        boxes, probs, lms = mtcnn.detect(im, landmarks=True)
        faces = [] if boxes is None else [{"box": [round(float(b[0]) / w, 4), round(float(b[1]) / h, 4), round(float(b[2]) / w, 4), round(float(b[3]) / h, 4)], "p": round(float(p), 3), "lm": [[round(float(q[0]) / w, 4), round(float(q[1]) / h, 4)] for q in l]} for b, p, l in zip(boxes, probs, lms)]
        print(json.dumps({"file": f, "w": w, "h": h, "faces": faces}), flush=True)
    except Exception as e:
        print(json.dumps({"file": f, "error": str(e)[:120], "faces": []}), flush=True)
