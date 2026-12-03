"""Style probes for thumbnails: SigLIP 2 (the local model the picture index uses, no download) scores each picture on
pairs of opposed descriptions; each probe's value is the mean cosine on its first side minus its second (higher = more
like the first). Raw cosine differences, not a softmax: a softmax over many prompts saturated on every picture
(the first expression measure, 2026-12-02). Whether a probe means anything is decided by calibration
(tools/thumb/craft_calibrate.py), never by its name.

  python -I style_probe.py a.jpg b.jpg …   → one JSON line per picture: {"file", "<probe>": value, …}
"""
import json, sys
import numpy as np
import torch
from PIL import Image
from transformers import AutoImageProcessor, AutoModel, GemmaTokenizerFast

MODEL = "google/siglip2-so400m-patch14-384"
PROBES = {
    "painted": (["a digital painting of a person", "a painted, airbrushed illustration", "heavily retouched digital artwork with painted skin"],
                ["a photograph of a person", "a press photo from a conference", "an unedited news photo"]),
    "seamless": (["a seamless, professionally composed digital illustration", "one unified scene with consistent lighting", "a polished movie poster"],
                 ["an amateur photo collage with pasted cut-out elements", "cut-out pictures pasted on top of each other", "a crude photo composite with mismatched lighting"]),
    "ai_smooth": (["an AI-generated photorealistic image with smooth glossy skin", "a clean cinematic AI render", "a smooth, flawless computer-generated portrait"],
                  ["a hand-retouched digital painting with visible brush texture", "a gritty, heavily sharpened photo edit", "a rough painterly illustration"]),
    "collage": (["a digital collage of photo cut-outs layered together", "a photo montage of separate real photographs", "cut-out photos composited into one picture"],
                ["a single AI-generated digital painting", "one fully painted illustration", "a computer-generated artwork made in one piece"]),
    "device": (["a red arrow pointing at something", "a red circle highlighting part of the picture", "a hand-drawn red arrow"],
               ["a picture with no arrows or circles", "a clean picture with no annotations", "a plain picture"]),
    "busy": (["a busy, cluttered picture with many objects", "a crowded collage of many things"],
             ["a simple picture with one subject", "a clean, minimal composition"]),
}


def vec(x):
    return x if torch.is_tensor(x) else x.pooler_output


import os
_ML = os.path.join(os.getcwd(), "data", "referee", "magnates-media-made-like.json")
made_like = json.load(open(_ML)) if os.path.exists(_ML) else None   # tools/thumb/made_like.py
model = AutoModel.from_pretrained(MODEL, local_files_only=True).eval()
proc = AutoImageProcessor.from_pretrained(MODEL, local_files_only=True)
tok = GemmaTokenizerFast.from_pretrained(MODEL, local_files_only=True)
with torch.no_grad():
    T = {}
    for k, (a, b) in PROBES.items():
        t = vec(model.get_text_features(**tok([x.lower() for x in a + b], padding="max_length", max_length=64, return_tensors="pt")))
        T[k] = (t / t.norm(dim=-1, keepdim=True), len(a))
    for f in sys.argv[1:]:
        try:
            ie = vec(model.get_image_features(**proc(images=Image.open(f).convert("RGB"), return_tensors="pt")))
            ie = ie / ie.norm(dim=-1, keepdim=True)
            row = {"file": f}
            for k, (t, n) in T.items():
                s = (ie @ t.T)[0]
                row[k] = round(float(s[:n].mean() - s[n:].mean()), 5)
            if made_like:
                sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import made_like as _ml
                pr, near = _ml.score(ie[0].numpy(), made_like)
                row["made_like"] = round(pr, 4)
                if near: row["made_like_without"] = near
            print(json.dumps(row), flush=True)
        except Exception as e:
            print(json.dumps({"file": f, "error": str(e)[:120]}), flush=True)
