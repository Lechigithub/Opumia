"""The thumbnail crafts the blind judges named that the first measures could not see (owner, 2026-12-02: "covering every
single craft"). Each works on the picture at 1280×720 with the subject mask (BiRefNet, tools/thumb/masks.ts), the face
landmarks (MTCNN) and the biggest text box (OCR). None is trusted by its name: tools/thumb/craft_calibrate.py keeps a
measure in the pass/fail bands only when it separates the channel's thumbnails from ours.

  edge_halo     a bright glow hugging the subject's outline (pasted cut-out with an outer glow)
  edge_fringe   colour along the outline that belongs to neither side (purple stage-light spill, green-screen fringe)
  edge_jump     how much harder the outline is than the picture's own edges (a cut-out pasted on, not lit into it)
  light_match   warm/cool balance of the subject's edge band against the world just outside it (lit by its world)
  crop_side     share of the left, right and top frame edges the subject is cut by (a limb cut at the side)
  overlay_fire  share of the subject (face excluded) covered by fire-coloured texture laid over it
  mouth_open    dark share inside the mouth, between the mouth corners (shouting, screaming)
  text_grad     brightness spread inside the biggest text's letters (chrome, 3D, gradient vs flat fill)
  text_stroke   contrast between the letters and a thin ring around them (an outline or shadow)
  text_glow     brightness of a wider ring round the letters against the box's surround (a glow)
  face_grain    fine texture left in the flat skin of the face (AI-smooth faces have almost none)
  noise_spread  how much the fine grain differs across the frame (a collage of sources vs one generated picture)
  hue_spread    share of tiles whose main colour is not the frame's (one grade over everything reads low)
  segments      distinct colour regions of 0.5 %+ of the frame (how many things are in the picture)
"""
import numpy as np
from PIL import Image
from scipy import ndimage as nd

W, H = 1280, 720


def _lum(a): return 0.299 * a[..., 0] + 0.587 * a[..., 1] + 0.114 * a[..., 2]


def _bands(m, inner=(1, 4), near=(2, 8), far=(14, 30)):
    """rings around the subject: just inside, just outside, further out (distances in px at 1280×720)"""
    din = nd.distance_transform_edt(m); dout = nd.distance_transform_edt(~m)
    return ((din >= inner[0]) & (din <= inner[1]), (dout >= near[0]) & (dout <= near[1]), (dout >= far[0]) & (dout <= far[1]))


def subject_measures(a, mask, face_box):
    m = mask > 0.5
    out = {"edge_halo": 0.0, "edge_fringe": 0.0, "edge_jump": 1.0, "light_match": 0.0, "crop_side": 0.0, "overlay_fire": 0.0}
    cov = m.mean()
    if cov < 0.02 or cov > 0.95: return out
    L = _lum(a)
    ins, near, far = _bands(m)
    if near.sum() > 200 and far.sum() > 200:
        out["edge_halo"] = round(float(L[near].mean() - L[far].mean()), 4)
    # fringe: edge pixels whose colour is far from both the subject's and the world's colour beside them
    edge = nd.binary_dilation(m, iterations=2) & ~nd.binary_erosion(m, iterations=2)
    deep, _, wide = _bands(m, inner=(6, 14), near=(2, 8), far=(6, 14))   # references beyond the fringe itself
    if edge.sum() > 200 and deep.sum() > 200 and wide.sum() > 200:
        ci, co = a[deep].mean(0), a[wide].mean(0)
        e = a[edge]
        d = np.minimum(np.linalg.norm(e - ci, axis=1), np.linalg.norm(e - co, axis=1))
        chroma = e.max(1) - e.min(1)
        out["edge_fringe"] = round(float(np.mean((d > 0.25) & (chroma > 0.25))), 4)
    # jump: gradient on the outline against the picture's own strong edges
    gy, gx = np.gradient(L); G = np.hypot(gx, gy)
    if edge.sum() > 200:
        own = np.percentile(G[~edge], 90)
        out["edge_jump"] = round(float(np.median(G[edge]) / max(1e-4, own)), 3)
    # light: warm-minus-cool of the subject's outer skin of pixels vs the world just outside it
    if ins.sum() > 200 and near.sum() > 200:
        wc = lambda px: float((px[:, 0] - px[:, 2]).mean())
        out["light_match"] = round(abs(wc(a[ins]) - wc(a[near])), 4)
    # crop at the sides and top (the bottom edge is where a bust is normally cut)
    k = 4
    sides = np.concatenate([m[:, :k].ravel(), m[:, -k:].ravel(), m[:k, :].ravel()])
    out["crop_side"] = round(float(sides.mean()), 4)
    # fire-coloured texture over the subject, the face excluded
    hsv = np.asarray(Image.fromarray((a * 255).astype(np.uint8)).convert("HSV")).astype(np.float32) / 255
    fire = (hsv[..., 0] * 360 > 8) & (hsv[..., 0] * 360 < 48) & (hsv[..., 1] > 0.55) & (hsv[..., 2] > 0.55)
    body = m.copy()
    if face_box:
        x0, y0, x1, y1 = [int(v * s) for v, s in zip(face_box, (W, H, W, H))]
        body[max(0, y0):y1, max(0, x0):x1] = False
    if body.sum() > 500:
        out["overlay_fire"] = round(float((fire & body).sum() / body.sum()), 4)
    return out


def mouth_open(a, face):
    """dark share in the mouth: the box between the mouth corners, from the nose-to-mouth midpoint to below the corners"""
    if not face or "lm" not in face: return 0.0
    (lx, ly), (rx, ry), (nx, ny), (mlx, mly), (mrx, mry) = face["lm"]
    fh = (face["box"][3] - face["box"][1]) * H
    x0, x1 = int(min(mlx, mrx) * W), int(max(mlx, mrx) * W)
    yc = (mly + mry) / 2 * H
    y0, y1 = int((ny * H + yc) / 2), int(yc + 0.12 * fh)
    if x1 - x0 < 6 or y1 - y0 < 4: return 0.0
    L = _lum(a)
    face_px = L[int(face["box"][1] * H):int(face["box"][3] * H), int(face["box"][0] * W):int(face["box"][2] * W)]
    ref = np.median(face_px) if face_px.size else 0.5
    region = L[max(0, y0):y1, max(0, x0):x1]
    return round(float((region < ref * 0.45).mean()), 4) if region.size else 0.0


def face_grain(a, face):
    """fine texture left in the flat skin of the face (at 256 px face height): painted and sharpened faces keep grain and
    strokes, an AI-smooth face has almost none (hand Uber v8 was picked out as 'photoreal AI-smooth', 2026-12-02)"""
    if not face: return 0.0
    x0, y0, x1, y1 = [int(v * s) for v, s in zip(face["box"], (W, H, W, H))]
    L = _lum(a)[max(0, y0):y1, max(0, x0):x1]
    if L.size < 400: return 0.0
    L = np.asarray(Image.fromarray((L * 255).astype(np.uint8)).resize((max(8, int(L.shape[1] * 256 / L.shape[0])), 256), Image.LANCZOS)).astype(np.float32) / 255
    hp = L - nd.gaussian_filter(L, 1.5)
    g = nd.gaussian_magnitude(L, 3) if hasattr(nd, "gaussian_magnitude") else nd.gaussian_gradient_magnitude(L, 3)
    flat = g < np.percentile(g, 40)
    return round(float(hp[flat].std()), 5) if flat.any() else 0.0


def text_measures(a, big):
    out = {"text_grad": 0.0, "text_stroke": 0.0, "text_glow": 0.0}
    if not big: return out
    x0, y0, x1, y1 = int(big["x0"] * W), int(big["y0"] * H), int(big["x1"] * W), int(big["y1"] * H)
    if x1 - x0 < 10 or y1 - y0 < 8: return out
    L = _lum(a)
    pad = max(6, (y1 - y0) // 2)
    X0, Y0, X1, Y1 = max(0, x0 - pad), max(0, y0 - pad), min(W, x1 + pad), min(H, y1 + pad)
    crop = L[Y0:Y1, X0:X1]
    ring = np.ones_like(crop, bool); ring[pad:-pad or None, pad:-pad or None] = False
    bg = np.median(crop[ring]) if ring.any() else np.median(crop)
    box = L[y0:y1, x0:x1]
    if box.size == 0: return out
    letters = np.abs(box - bg) > 0.25
    if letters.mean() < 0.05 or letters.mean() > 0.9: return out
    out["text_grad"] = round(float(box[letters].std()), 4)
    full = np.zeros_like(L, bool); full[y0:y1, x0:x1] = letters
    r1 = nd.binary_dilation(full, iterations=3) & ~full
    r2 = nd.binary_dilation(full, iterations=12) & ~nd.binary_dilation(full, iterations=4)
    if r1.sum() > 50:
        out["text_stroke"] = round(float(abs(L[full].mean() - L[r1].mean())), 4)
    if r2.sum() > 50:
        out["text_glow"] = round(float(L[r2].mean() - bg), 4)
    return out


def source_mix(a):
    """a collage of real pictures mixes sources with different grain: the fine-noise level of 32-px tiles varies across
    the frame; one generated picture has the same texture everywhere (hand Uber d3 was picked out 3 of 3 as 'fully
    generated, no real-picture cut-outs', 2026-12-02). Returns (noise_spread, hue_spread):
      noise_spread  interquartile range of log tile noise (high = several sources)
      hue_spread    share of tiles whose dominant hue differs from the frame's (low = one grade over everything)"""
    L = _lum(a)
    hp = L - nd.gaussian_filter(L, 1.0)
    t = 32; h, w = (L.shape[0] // t) * t, (L.shape[1] // t) * t
    tiles = hp[:h, :w].reshape(h // t, t, w // t, t).transpose(0, 2, 1, 3).reshape(-1, t * t)
    mad = np.median(np.abs(tiles - np.median(tiles, 1, keepdims=True)), 1) + 1e-4
    q1, q3 = np.percentile(np.log(mad), [25, 75])
    hsv = np.asarray(Image.fromarray((a * 255).astype(np.uint8)).convert("HSV")).astype(np.float32) / 255
    hue = (hsv[..., 0] * 12).astype(int) % 12; sat = hsv[..., 1] > 0.3
    ht = np.where(sat, hue, -1)[:h, :w].reshape(h // t, t, w // t, t).transpose(0, 2, 1, 3).reshape(-1, t * t)
    dom = [np.bincount(r[r >= 0], minlength=12).argmax() if (r >= 0).sum() > t * t * 0.2 else -1 for r in ht]
    dom = np.array(dom); valid = dom >= 0
    frame = np.bincount(dom[valid], minlength=12).argmax() if valid.any() else -1
    return round(float(q3 - q1), 4), round(float((dom[valid] != frame).mean()) if valid.any() else 0.0, 4)


def segments(a):
    """distinct colour regions: the picture blurred, its colours quantised to 12, regions of ≥ 0.5 % counted"""
    im = Image.fromarray((a * 255).astype(np.uint8)).resize((320, 180)).quantize(12)
    q = np.asarray(im)
    q = nd.median_filter(q, 5)
    n = 0
    for c in np.unique(q):
        lab, k = nd.label(q == c)
        if k: n += int((np.bincount(lab.ravel())[1:] >= 0.005 * q.size).sum())
    return n


def more(im, mask, face, big):
    a = np.asarray(im.convert("RGB").resize((W, H))).astype(np.float32) / 255
    mk = np.asarray(mask.convert("L").resize((W, H))).astype(np.float32) / 255 if mask is not None else np.zeros((H, W), np.float32)
    out = subject_measures(a, mk, face["box"] if face else None)
    out["mouth_open"] = mouth_open(a, face)
    out["face_grain"] = face_grain(a, face)
    out.update(text_measures(a, big))
    out["segments"] = segments(a)
    out["noise_spread"], out["hue_spread"] = source_mix(a)
    return out
