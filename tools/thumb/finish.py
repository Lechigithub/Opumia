"""The channel's thumbnail finish on real pixels: multi-scale clarity (the crunchy "HDR" detail), saturation, a
bloom on the highlights, a light vignette. Deterministic; no generated pixels.

    finish.py <in.jpg> <out.jpg>:<hdr>:<sat> [<out2.jpg>:<hdr>:<sat> …]

hdr 0 = none … 1.2 = the channel's hottest thumbnails; sat 1 = unchanged. Each out is written atomically.
Measured on the Eiffel rebuild (2026-11-28): this finish moved the trained taste 7.3 → 7.5.
"""
import os
import sys

from PIL import Image, ImageChops, ImageEnhance, ImageFilter


def clarity(rgb, r, pct):
    return rgb.filter(ImageFilter.UnsharpMask(radius=r, percent=max(0, int(pct)), threshold=0))


def finish(src, hdr, sat):
    rgb = src
    w = rgb.width / 1280
    if hdr > 0:
        rgb = clarity(rgb, 40 * w, 70 * hdr)
        rgb = clarity(rgb, 8 * w, 80 * hdr)
        rgb = clarity(rgb, 2 * w, 60 * hdr)
        hi = rgb.convert("L").point(lambda v: max(0, v - 175) * 3)
        bloom = Image.composite(rgb, Image.new("RGB", rgb.size), hi).filter(ImageFilter.GaussianBlur(15 * w))
        rgb = Image.blend(rgb, ImageChops.screen(rgb, bloom), min(1.0, hdr))
    if sat != 1:
        rgb = ImageEnhance.Color(rgb).enhance(sat)
    vig = Image.radial_gradient("L").resize(rgb.size).point(lambda v: int(255 - max(0, v - 150) * 0.5))
    return Image.composite(rgb, Image.new("RGB", rgb.size), vig)


def main():
    src = Image.open(sys.argv[1]).convert("RGB")
    for spec in sys.argv[2:]:
        out, hdr, sat = spec.rsplit(":", 2)
        tmp = out + ".tmp.jpg"
        finish(src, float(hdr), float(sat)).save(tmp, quality=94)
        os.replace(tmp, out)


if __name__ == "__main__":
    main()
