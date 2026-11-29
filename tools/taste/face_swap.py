"""Face-swap probes for the thumbnail taste: paste each face over the largest face of each target layout, so the same
thumbnail can be scored with different people in it. A plain feathered paste (no colour matching: the person's own
skin tone is what is being swapped). For measurement only; never a film or a published thumbnail.

Input (stdin): JSON {"out": dir, "targets": [{"name", "file", "box"}], "faces": [{"name", "file", "box", "w", "h"}]}
(box = [x, y, w, h] in the file's pixels). Writes <out>/<target>__<face>.jpg at 1280×720 and <target>__zzorig.jpg.
usage: python -I tools/taste/face_swap.py < spec.json
"""
import json, os, sys

from PIL import Image, ImageDraw, ImageFilter

spec = json.load(sys.stdin)
out = spec["out"]
os.makedirs(out, exist_ok=True)


def square(b, k, sx=1.0, sy=1.0):
    cx, cy = (b[0] + b[2] / 2) * sx, (b[1] + b[3] / 2) * sy
    s = max(b[2] * sx, b[3] * sy) * k
    return [int(cx - s / 2), int(cy - s / 2), int(cx + s / 2), int(cy + s / 2)]


faces = [(f["name"], Image.open(f["file"]).convert("RGB"), f["box"]) for f in spec["faces"]]
for t in spec["targets"]:
    im0 = Image.open(t["file"]).convert("RGB")
    sx, sy = 1280 / im0.width, 720 / im0.height
    im0 = im0.resize((1280, 720), Image.LANCZOS)
    box = square(t["box"], 1.35, sx, sy)
    size = box[2] - box[0]
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).ellipse([size * 0.12, size * 0.06, size * 0.88, size * 0.98], fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(size * 0.05))
    for name, src, b in faces:
        crop = src.crop(square(b, 1.35)).resize((size, size), Image.LANCZOS)
        im = im0.copy()
        im.paste(crop, (box[0], box[1]), mask)
        im.save(os.path.join(out, f"{t['name']}__{name}.jpg"), quality=92)
    im0.save(os.path.join(out, f"{t['name']}__zzorig.jpg"), quality=92)
