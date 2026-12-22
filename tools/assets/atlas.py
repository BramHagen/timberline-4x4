"""Builds the two foliage atlases from the card renders made by cards.py.

usage: python atlas.py <folder with card renders> <output folder> <fern_02 texture folder> [--trees]
"""
import math, random, sys
import numpy as np
from PIL import Image
from scipy import ndimage

SRC, OUT, FERN = sys.argv[1:4]


def load(name, key=False):
    im = np.asarray(Image.open(f"{SRC}/{name}.png").convert("RGBA")).astype(np.float32) / 255
    if key:  # these textures store their cut-out as black
        lum = im[..., :3].max(-1)
        im[..., 3] *= np.clip((lum - 0.10) / 0.10, 0, 1)
    im[..., :3] *= im[..., 3:]
    return im


def base_of(im):
    """Pixel where the stem starts: the lowest solid row."""
    rows = np.where((im[..., 3] > 0.5).sum(1) > 0)[0]
    y = rows.max()
    xs = np.where(im[y - 3 : y + 1, :, 3].max(0) > 0.5)[0]
    return float(xs.mean()), float(y)


def place(canvas, im, at, angle, scale, shade=1.0, flip=False):
    """Draws `im` with its stem base on `at`, turned clockwise by `angle` degrees."""
    if flip:
        im = im[:, ::-1]
    bx, by = base_of(im)
    a = math.radians(angle)
    c, s = math.cos(a) / scale, math.sin(a) / scale
    # output (row, col) -> input (row, col)
    m = np.array([[c, -s], [s, c]])
    off = np.array([by, bx]) - m @ np.array([at[1], at[0]])
    layer = np.empty_like(canvas)
    src = im if scale > 0.75 else ndimage.gaussian_filter(im, (0.35 / scale, 0.35 / scale, 0))
    for k in range(4):
        ndimage.affine_transform(src[..., k], m, off, output=layer[..., k], output_shape=canvas.shape[:2], order=1)
    layer[..., :3] *= shade
    canvas[:] = layer + canvas * (1 - layer[..., 3:])


def stem(canvas, p0, p1, w0, w1, color):
    h, w = canvas.shape[:2]
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    d = np.array(p1, float) - np.array(p0, float)
    L = np.hypot(*d)
    t = np.clip(((x - p0[0]) * d[0] + (y - p0[1]) * d[1]) / L**2, 0, 1)
    dist = np.hypot(x - p0[0] - d[0] * t, y - p0[1] - d[1] * t)
    side = ((x - p0[0]) * d[1] - (y - p0[1]) * d[0]) / L
    r = w0 + (w1 - w0) * t
    a = np.clip(r - dist + 0.5, 0, 1)
    light = 0.75 + 0.35 * np.clip(side / np.maximum(r, 1), -1, 1)
    layer = np.dstack([color[0] * light * a, color[1] * light * a, color[2] * light * a, a]).astype(np.float32)
    canvas[:] = layer + canvas * (1 - layer[..., 3:])


def bleed(im):
    """Fills the see-through pixels with nearby colour, so mipmaps get no dark halo."""
    rgb, a = im[..., :3].copy(), im[..., 3]
    out, filled = rgb.copy(), a.copy()
    for s in (2, 6, 18, 60, 200):
        b = ndimage.gaussian_filter(rgb, (s, s, 0))
        w = ndimage.gaussian_filter(a, s)
        k = np.clip(1 - filled, 0, 1)
        out += b / np.maximum(w, 1e-4)[..., None] * (k * np.clip(w * 50, 0, 1))[..., None]
        filled += k * np.clip(w * 50, 0, 1)
    out /= np.maximum(filled, 1e-3)[..., None]
    return np.dstack([out, a])


def save(im, path, q=88):
    im = (np.clip(bleed(im), 0, 1) * 255 + 0.5).astype(np.uint8)
    Image.fromarray(im, "RGBA").save(path, quality=q, method=6, exact=True, alpha_quality=90)


def cell(n=1024):
    return np.zeros((n, n, 4), np.float32)


fir = [load(f"fir_tree_01_twig_main_{k}") for k in "abc"]
pine = [load(f"pine_sapling_medium_twig_{k}_LOD0") for k in "abc"]
leaf = [load(f"tree_small_02_leaves_{k}_LOD0") for k in "ab"]


def fir_bough(seed):
    r = random.Random(seed)
    c = cell()
    base, tip = (512, 1016), (512 + r.uniform(-20, 20), 250)
    at = lambda t: (base[0] + (tip[0] - base[0]) * t, base[1] + (tip[1] - base[1]) * t)
    # A darker layer underneath gives the bough some thickness.
    for t in np.arange(0.1, 0.95, 0.15):
        for side in (-1, 1):
            place(c, r.choice(fir), at(t), side * r.uniform(48, 74), (0.98 - 0.55 * t) * r.uniform(0.85, 1.05), 0.5, r.random() < 0.5)
    stem(c, base, tip, 9, 3, (0.20, 0.15, 0.10))
    for t in np.arange(0.06, 0.97, 0.105):
        for side in (-1, 1):
            place(c, r.choice(fir), at(t + r.uniform(-0.03, 0.03)), side * r.uniform(34, 62), (0.92 - 0.5 * t) * r.uniform(0.82, 1.08), r.uniform(0.8, 1.05), r.random() < 0.5)
    place(c, fir[0], at(0.72), 0, 0.98, 1.05)
    return c


def pine_bough(seed):
    r = random.Random(seed)
    c = cell()
    base, tip = (512, 1016), (512 + r.uniform(-30, 30), 330)
    at = lambda t: (base[0] + (tip[0] - base[0]) * t, base[1] + (tip[1] - base[1]) * t)
    brown = (0.27, 0.19, 0.13)
    for t in np.arange(0.3, 0.98, 0.14):
        for side in (-1, 1):
            place(c, r.choice(pine), at(t), side * r.uniform(40, 80), r.uniform(0.62, 0.86), 0.55, r.random() < 0.5)
    stem(c, base, tip, 10, 4, brown)
    for t in np.arange(0.24, 0.97, 0.1):
        side = 1 if r.random() < 0.5 else -1
        for sd in (side, -side):
            place(c, r.choice(pine), at(t + r.uniform(-0.03, 0.03)), sd * r.uniform(25, 66), r.uniform(0.6, 0.88), r.uniform(0.85, 1.15), r.random() < 0.5)
    for a in (-24, 22, 0):
        place(c, r.choice(pine), at(0.95), a, 0.8, 1.1)
    return c


def leaf_bough(seed):
    r = random.Random(seed)
    c = cell()
    base, tip = (512, 1016), (512 + r.uniform(-40, 40), 340)
    at = lambda t: (base[0] + (tip[0] - base[0]) * t, base[1] + (tip[1] - base[1]) * t)
    for shade, n in ((0.42, 13), (0.68, 12)):
        for _ in range(n):
            place(c, r.choice(leaf), at(r.uniform(0.12, 0.95)), r.uniform(-105, 105), r.uniform(0.62, 0.86), shade * r.uniform(0.85, 1.1), r.random() < 0.5)
    stem(c, base, tip, 8, 3, (0.25, 0.2, 0.14))
    for t in np.arange(0.14, 1.0, 0.075):
        place(c, r.choice(leaf), at(t), r.choice((-1, 1)) * r.uniform(12, 82), r.uniform(0.6, 0.84), r.uniform(0.8, 1.08), r.random() < 0.5)
    return c


def undergrowth():
    names = [
        ("grass_medium_01_large_a_LOD0", True), ("grass_medium_01_mid_c_LOD0", True),
        ("grass_medium_02_d", True), ("grass_medium_02_e", True),
        ("shrub_02_a", False), ("shrub_02_c", False), ("fir_sapling_medium_c_LOD1", False),
    ]
    under = np.zeros((1024, 2048, 4), np.float32)
    for i, (n, key) in enumerate(names):
        im = load(n, key)
        ys, xs = np.where(im[..., 3] > 0.3)
        crop = im[ys.min() : ys.max() + 1, xs.min() : xs.max() + 1]
        # Fit in the cell, standing on its bottom edge.
        k = min(496 / crop.shape[0], 496 / crop.shape[1])
        big = np.stack([ndimage.zoom(crop[..., c], k, order=1) for c in range(4)], -1)
        h, w = big.shape[:2]
        ox, oy = (i % 4) * 512 + (512 - w) // 2, (i // 4) * 512 + 508 - h
        under[oy : oy + h, ox : ox + w] = big
    # The last cell holds four single fern fronds, side by side.
    col = np.asarray(Image.open(f"{FERN}/fern_02_diff_1k.jpg").convert("RGB")).astype(np.float32) / 255
    alp = np.asarray(Image.open(f"{SRC}/fern_02_Alpha.png").convert("L")).astype(np.float32) / 255
    fern = np.dstack([col * alp[..., None], alp])
    for i, (x0, y0, x1, y1) in enumerate([(88, 108, 243, 974), (318, 22, 468, 784), (732, 110, 858, 918), (522, 520, 646, 990)]):
        crop = fern[y0:y1, x0:x1]
        big = np.stack([ndimage.zoom(crop[..., c], (500 / crop.shape[0], 112 / crop.shape[1]), order=1) for c in range(4)], -1)
        under[512 + 6 : 512 + 6 + big.shape[0], 1536 + i * 128 + 8 : 1536 + i * 128 + 8 + big.shape[1]] = big
    save(under, f"{OUT}/undergrowth.webp")


def trees(ex):
    parts = [ex.submit(fir_bough, 3), ex.submit(fir_bough, 8), ex.submit(pine_bough, 5), ex.submit(leaf_bough, 2)]
    a, b, c, d = [p.result() for p in parts]
    save(np.vstack([np.hstack([a, b]), np.hstack([c, d])]), f"{OUT}/boughs.webp")


if __name__ == "__main__":
    from concurrent.futures import ProcessPoolExecutor

    with ProcessPoolExecutor(4) as ex:
        rest = ex.submit(undergrowth)
        if "--trees" in sys.argv:
            trees(ex)
        rest.result()
