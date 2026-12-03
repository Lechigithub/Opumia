"""A thumbnail built as the channel builds them: in layers, not as one generated scene. Only the hero is generated (one image, cut out on a
transparent background, presenting one object); everything else is real pictures and light, back to front:
  wall    one real picture of the story's world, one hue, bright behind the head, dark corners
  money   photographed bundles heaped BEHIND the shoulders, higher at the outer edges
  hero    burnt highlights, a thin light edge; a flat magenta area in it (a phone's screen, a card, a sign) is replaced by a real picture
  finish  contrast, clipped whites, vignette
  python -I tools/thumb/layers.py <hero.png> <out.jpg> --wall <picture> --hue 0A46E6 --glow 3CD2FF [--screen <picture>] [--blood 1]
         [--money <bundle.png>] [--word <dark wordmark> --word-width 900 --word-y 20] [--scale 1 --dx 0 --dy 0]"""
import os, sys
import numpy as np
from scipy.ndimage import gaussian_filter as gf, binary_dilation, maximum_filter
from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter, ImageOps
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); import finish as F
W, H = 2560, 1440; rgb = lambda s: np.array([int(s[i:i + 2], 16) for i in (0, 2, 4)], np.float32)


def soft(mask, r, c, k=1.0):
    im = Image.new("RGBA", mask.size, tuple(int(v) for v in c) + (0,)); im.putalpha(mask.filter(ImageFilter.GaussianBlur(r)).point(lambda v: min(255, int(v * k)))); return im


def wall(pic, hue, glow):
    L = np.asarray(ImageOps.autocontrast(ImageOps.fit(Image.open(pic).convert("L"), (W, H), Image.LANCZOS), cutoff=1).filter(ImageFilter.GaussianBlur(2))).astype(np.float32)[..., None] / 255
    Y, X = np.mgrid[0:H, 0:W]; d = np.hypot((X - W / 2) / (W * 0.56), (Y - H * 0.44) / (H * 0.78))[..., None]; g = np.clip(1 - d, 0, 1) ** 0.9
    a = rgb(hue) * (0.25 + 0.95 * L); a = a * (1 - g * 0.85) + (rgb(glow) * (0.80 + 0.5 * L)) * g * 0.85; return Image.fromarray(np.clip(a * np.clip(1.22 - d * 0.82, 0.10, 1.1), 0, 255).astype(np.uint8)).convert("RGBA")


def money(im, bundle, hero_x=0.5):
    c = Image.open(bundle).convert("RGBA"); c = c.crop(c.getbbox()); a = np.asarray(c).astype(np.float32); l = np.clip((a[..., :3].mean(-1, keepdims=True) / 255 - 0.08) * 1.12, 0, 1)
    a[..., :3] = np.clip(np.power(l, 1.1) * np.array([0.50, 1.24, 0.30]) * 255 + np.power(l, 4) * 95, 0, 255); c = Image.fromarray(a.astype(np.uint8)); r = np.random.default_rng(11); items = []
    for side in (0, 1):
        for row in range(7):
            for i in range(6):
                out_ = i / 5; y = 0.60 + row * 0.062 + out_ * 0.10 - 0.02 * r.random(); x = out_ * 0.36 + r.normal(0, 0.012) - 0.06; items.append((row, y, x if not side else 1 - x, r.uniform(-26, 26), r.uniform(0.22, 0.27), r.random() < 0.5))
    for row, y, x, rot, s, flip in sorted(items, key=lambda t: t[1]):
        q = c.resize((int(W * s * 0.62), int(W * s * 0.62 * c.height / c.width)), Image.LANCZOS); q = q.rotate(rot, Image.BICUBIC, expand=True); q = ImageEnhance.Brightness(q).enhance(0.62 + 0.075 * row)
        pos = (int(x * W - q.width / 2), int(y * H)); lay = Image.new("RGBA", (W, H)); lay.paste(q, pos, q); im.alpha_composite(soft(lay.getchannel("A"), 12, (0, 16, 4), 0.8)); im.alpha_composite(lay)
    return im


def coeffs(dst, src):
    A, b = [], []
    for (x, y), (u, v) in zip(dst, src): A += [[x, y, 1, 0, 0, 0, -u * x, -u * y], [0, 0, 0, x, y, 1, -v * x, -v * y]]; b += [u, v]
    return np.linalg.solve(np.array(A, float), np.array(b, float))


def screen(hero, pic, blood):
    """the hero's flat magenta area becomes a real picture, in its own perspective"""
    a = np.asarray(hero).astype(np.float32); m = (a[..., 0] > 170) & (a[..., 2] > 170) & (a[..., 1] < 110) & (a[..., 3] > 200); ys, xs = np.nonzero(m)
    if len(xs) < 2000: raise SystemExit("no magenta area in the hero")
    p, q = xs + ys, xs - ys; quad = [(xs[k], ys[k]) for k in (np.argmin(p), np.argmax(q), np.argmax(p), np.argmin(q))]   # corners are rounded: push them out a little
    c = np.mean(quad, 0); quad = [tuple(c + (np.array(v) - c) * 1.045) for v in quad]; s = Image.open(pic).convert("RGB") if isinstance(pic, str) else pic
    if blood: s = drips(s)
    w, h = s.size; s = s.transform(hero.size, Image.PERSPECTIVE, coeffs(quad, [(0, 0), (w, 0), (w, h), (0, h)]), Image.BICUBIC); k = Image.fromarray((binary_dilation(m, iterations=4) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2))
    out = hero.copy(); out.paste(s, (0, 0), ImageChops.darker(k, hero.getchannel("A"))); return out


def drips(s, seed=4):
    """wet red running from the top edge: each run narrows, then ends in a drop; lit from the upper left"""
    w, h = s.size; r = np.random.default_rng(seed); m = Image.new("L", (w, h)); d = ImageDraw.Draw(m); d.rectangle((0, 0, w, int(h * 0.055)), fill=255); x = w * 0.10
    while x < w * 0.95:
        t = w * r.uniform(0.028, 0.06); l = h * r.choice([0.13, 0.19, 0.27, 0.36]) * r.uniform(0.85, 1.1); d.polygon([(x - t * 1.9, h * 0.04), (x + t * 1.9, h * 0.04), (x + t, h * 0.10), (x + t * 0.72, l), (x - t * 0.72, l), (x - t, h * 0.10)], fill=255); d.ellipse((x - t * 1.1, l - t * 1.5, x + t * 1.1, l + t * 1.3), fill=255); x += w * r.uniform(0.14, 0.22)
    k = gf(np.asarray(m).astype(np.float32) / 255, w * 0.007); k = np.clip((k - 0.42) * 9, 0, 1); z = gf(k, w * 0.011); gy, gx = np.gradient(z); lit = np.clip((-(gx + gy)) * w * -0.10, -1, 1)
    col = np.array([196, 4, 12]) * (1 - np.clip(lit, 0, 1)[..., None] * 0.65) + np.clip(-lit, 0, 1)[..., None] * np.array([90, 70, 70]); return Image.fromarray(np.clip(np.asarray(s).astype(np.float32) * (1 - k[..., None]) + col * k[..., None], 0, 255).astype(np.uint8))


def main(a):
    opt = lambda k, d: type(d)(a[a.index("--" + k) + 1]) if "--" + k in a else d
    im = wall(opt("wall", ""), opt("hue", "0A46E6"), opt("glow", "3CD2FF"))
    hero = Image.open(a[1]).convert("RGBA")
    if "--screen" in a: hero = screen(hero, opt("screen", ""), opt("blood", 0))
    k = W / hero.width * opt("scale", 1.0); hero = hero.resize((int(hero.width * k), int(hero.height * k)), Image.LANCZOS); lay = Image.new("RGBA", (W, H)); lay.paste(hero, ((W - hero.width) // 2 + int(opt("dx", 0.0) * 2), int(opt("dy", 0.0) * 2)), hero); A = lay.getchannel("A")
    if "--word" in a:
        L = ImageOps.invert(Image.open(opt("word", "")).convert("L")); L = L.crop(L.point(lambda v: 255 if v > 60 else 0).getbbox()); ww = int(opt("word-width", 900.0) * 2); L = L.resize((ww, int(L.height * ww / L.width)), Image.LANCZOS); full = Image.new("L", (W, H)); full.paste(L, ((W - ww) // 2 + int(opt("word-x", 0.0) * 2), int(opt("word-y", 20.0) * 2)))
        im.alpha_composite(soft(ImageChops.offset(full, 8, 18), 16, (0, 0, 0), 0.9)); im.paste((250, 250, 250), (0, 0), full)
    if "--money" in a: im = money(im, opt("money", ""))
    im.alpha_composite(soft(A, 46, (0, 0, 10), 0.95)); edge = ImageChops.subtract(A.filter(ImageFilter.MaxFilter(7)), A); im.alpha_composite(soft(edge, 5, (255, 255, 255), 1.0)); im.alpha_composite(lay)
    x = np.asarray(F.finish(im.convert("RGB").resize((1920, 1080), Image.LANCZOS), opt("hdr", 0.45), opt("sat", 1.2)).resize((1280, 720), Image.LANCZOS)).astype(np.float32) / 255
    x = np.clip((x - 0.015) * 1.09, 0, 1); Image.fromarray((x * 255).astype(np.uint8)).save(a[2], quality=95, subsampling=0)


if __name__ == "__main__": main(sys.argv)
