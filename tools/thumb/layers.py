"""Real pixels into a generated cut-out: its flat magenta area (a phone's screen, a card, a sign, a label) becomes a real picture, in its own
perspective. How the cut-out is then laid out is each film's own (packaging agent: render_thumbnail). A fixed layout lived here for an hour
(2026-12-03) and the next film came out as a copy of the last: same_layout.py refuses that.
  python -I tools/thumb/layers.py <cutout.png> <real picture> <out.png>"""
import sys
import numpy as np
from scipy.ndimage import binary_dilation
from PIL import Image, ImageChops, ImageFilter


def coeffs(dst, src):
    A, b = [], []
    for (x, y), (u, v) in zip(dst, src): A += [[x, y, 1, 0, 0, 0, -u * x, -u * y], [0, 0, 0, x, y, 1, -v * x, -v * y]]; b += [u, v]
    return np.linalg.solve(np.array(A, float), np.array(b, float))


def screen(hero, pic):
    """the hero's flat magenta area becomes a real picture, in its own perspective"""
    a = np.asarray(hero).astype(np.float32); m = (a[..., 0] > 170) & (a[..., 2] > 170) & (a[..., 1] < 110) & (a[..., 3] > 200); ys, xs = np.nonzero(m)
    if len(xs) < 2000: raise SystemExit("no magenta area in the hero")
    p, q = xs + ys, xs - ys; quad = [(xs[k], ys[k]) for k in (np.argmin(p), np.argmax(q), np.argmax(p), np.argmin(q))]   # corners are rounded: push them out a little
    far = np.add(quad[1], quad[3]) - quad[0]; size = np.hypot(*np.subtract(quad[0], quad[2]))   # fingers hide the lower right corner: it is where the other three put it
    if np.hypot(*(far - quad[2])) > size * 0.05: quad[2] = tuple(far)
    c = np.mean(quad, 0); quad = [tuple(c + (np.array(v) - c) * 1.045) for v in quad]; s = Image.open(pic).convert("RGB") if isinstance(pic, str) else pic
    w, h = s.size; s = s.transform(hero.size, Image.PERSPECTIVE, coeffs(quad, [(0, 0), (w, 0), (w, h), (0, h)]), Image.BICUBIC); k = Image.fromarray((binary_dilation(m, iterations=4) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2))
    out = hero.copy(); out.paste(s, (0, 0), ImageChops.darker(k, hero.getchannel("A"))); return out


if __name__ == "__main__": screen(Image.open(sys.argv[1]).convert("RGBA"), sys.argv[2]).save(sys.argv[3])
