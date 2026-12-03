"""Finish a generated scene into a thumbnail, with no credits: the brand's REAL wordmark set whole behind the hero, and the story's own
picture tinted into the empty wall on the other side (the channel: PayPal's gangsters, Cane's and adidas' whole names). The scene is
generated with one plain bright wall and room for both. Hand Uber (2026-12-03): "U | ber" split round the head failed all three quality judges.

  python -I tools/thumb/assemble.py <scene> <wordmark (dark on light)> <out.jpg> [--word-width 500 --word-x 762 --word-y 25]
         [--behind <picture> --behind-crop x0,y0,x1,y1 (0–1) --behind-x -150 --behind-h 615] [--zoom 1.035] [--ink FFFFFF] [--hdr 0.3] [--sat 1.05]
Sizes are in pixels of the finished 1280×720 picture. The word must not touch the hero's outline by accident: the tool says when it does."""
import os, sys
import numpy as np
from PIL import Image, ImageChops, ImageFilter, ImageOps
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [HERE, os.path.join(HERE, "..", "referee")]
W, H = 2560, 1440


def hidden(word, hero):
    """share of the wordmark the hero covers (both 0–255 masks): 0 = whole, 0.02–0.12 = a ragged touch, more = really behind"""
    w = np.asarray(word) > 128; return float((w & (np.asarray(hero) > 128)).sum() / max(1, w.sum()))


def word_mask(path, width, x, y):
    L = ImageOps.invert(Image.open(path).convert("L")); L = L.crop(L.point(lambda v: 255 if v > 60 else 0).getbbox())
    L = L.resize((int(width * 2), int(L.height * width * 2 / L.width)), Image.LANCZOS); full = Image.new("L", (W, H)); full.paste(L, (int(x * 2), int(y * 2))); return full


def behind(A, pic, box, x, h, hero):
    """a picture tinted into the scene's wall: only where the wall is (its own colour), fading out to the right and the bottom"""
    wall = np.median(A[:140][(hero[:140, :, 0] < 0.05)], 0) if (hero[:140] < 0.05).any() else np.array([0, 80, 230.0])
    near = np.clip(1.9 - np.abs(A / (A.sum(-1, keepdims=True) + 1) - wall / (wall.sum() + 1)).sum(-1, keepdims=True) * 2.6, 0, 1)
    p = Image.open(pic).convert("L"); w0, h0 = p.size; p = ImageOps.autocontrast(p.crop((int(w0 * box[0]), int(h0 * box[1]), int(w0 * box[2]), int(h0 * box[3]))), cutoff=1)
    p = p.resize((int(p.width * h * 2 / p.height), int(h * 2)), Image.LANCZOS); lay = Image.new("L", (W, H)); lay.paste(p, (int(x * 2), 0)); on = Image.new("L", (W, H)); on.paste(255, (int(x * 2), 0, int(x * 2) + p.width, p.height))
    X, Y = np.arange(W)[None, :, None], np.arange(H)[:, None, None]
    f = 0.92 * np.clip((x * 2 + p.width - X) / 200, 0, 1) * np.clip((h * 1.72 - Y) / 260, 0, 1) * (np.asarray(on)[..., None] > 0) * near * (1 - hero)
    l = np.clip((np.asarray(lay).astype(np.float32)[..., None] / 255 - 0.12) * 1.25, 0, 1); l = l * l * (3 - 2 * l)
    pure = wall / max(1, wall.max()) * 255; return A * (1 - f) + (pure * 0.25 * (1 - l) + (pure * 0.6 + 102) * l) * f   # one hue, dark to bright


def main(a):
    import finish as F, thumb_crafts as T
    opt = lambda k, d: type(d)(a[a.index("--" + k) + 1]) if "--" + k in a else d
    src = os.path.abspath(a[1]); raw = Image.open(src).convert("RGB"); z = opt("zoom", 1.0)
    fit = lambda q: ImageOps.fit(q, (int(W * z), int(H * z)), Image.LANCZOS).crop((0, int(H * z) - H, W, int(H * z)))
    im = fit(raw); m = fit(Image.open(T.masks([src])[src]).convert("L").resize(raw.size)); A = np.asarray(im).astype(np.float32); hero = np.asarray(m).astype(np.float32)[..., None] / 255
    if "--behind" in a: A = behind(A, opt("behind", ""), [float(v) for v in opt("behind-crop", "0,0,1,1").split(",")], opt("behind-x", 0.0), opt("behind-h", 600.0), hero)
    out = Image.fromarray(np.clip(A, 0, 255).astype(np.uint8)); full = word_mask(a[2], opt("word-width", 500.0), opt("word-x", 762.0), opt("word-y", 25.0))
    hid = hidden(full, m)
    if 0.005 < hid < 0.12: print(f"the hero only touches the name ({hid:.0%} hidden): move it clear, or put it really behind")
    side = Image.new("L", (W, H))
    for k in range(1, 23): side = ImageChops.lighter(side, ImageChops.offset(full, -k // 3, k))
    out.paste((0, 8, 30), (0, 0), side.filter(ImageFilter.GaussianBlur(24)).point(lambda v: int(v * 0.75))); out.paste((10, 14, 24), (0, 0), side)
    ink = np.array([int(opt("ink", "FFFFFF")[i:i + 2], 16) for i in (0, 2, 4)], np.float32) * np.linspace(1, 0.88, H)[:, None, None]; out.paste(Image.fromarray(np.broadcast_to(ink, (H, W, 3)).astype(np.uint8)), (0, 0), full)
    out.paste(im, (0, 0), m.filter(ImageFilter.MinFilter(5)).filter(ImageFilter.GaussianBlur(1)))
    F.finish(out.resize((1920, 1080), Image.LANCZOS), opt("hdr", 0.3), opt("sat", 1.05)).resize((1280, 720), Image.LANCZOS).save(a[3], quality=95, subsampling=0)


if __name__ == "__main__": main(sys.argv)
