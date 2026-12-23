"""Packs the ground textures: colour + height in a WebP, normal XY + roughness in a JPEG.

usage: python ground.py <folder with downloaded textures> <output folder>
       python ground.py --small <output folder>    only makes the half size versions for low quality
"""
import os
import sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image

LAYERS = ["forrest_ground_01", "mud_forest", "forest_ground_04", "brown_mud_02", "mossy_rock", "leafy_grass", "stony_dirt_path"]


def pack(job):
    i, name, src, out = job
    g = lambda m, mode: np.asarray(Image.open(f"{src}/{name}/{m}.jpg").convert(mode)).astype(np.float32) / 255
    col, nor, rough, ao, disp = g("Diffuse", "RGB"), g("nor_gl", "RGB"), g("Rough", "L"), g("AO", "L"), g("Displacement", "L")
    lo, hi = np.percentile(disp, (1, 99))
    height = np.clip((disp - lo) / (hi - lo), 0, 1)
    col = col * (0.45 + 0.55 * ao[..., None])
    rgba = np.dstack([col, 0.02 + 0.98 * height])
    Image.fromarray((rgba * 255 + 0.5).astype(np.uint8), "RGBA").save(f"{out}/ground{i}.webp", quality=78, method=6, exact=True)
    n = np.dstack([nor[..., 0], nor[..., 1], rough])
    Image.fromarray((n * 255 + 0.5).astype(np.uint8)).save(f"{out}/ground{i}_n.jpg", quality=78, subsampling=0)
    return name, (col.mean((0, 1)) ** 2.2).round(3), round(float(rough.mean()), 2)


def shrink(out):
    os.makedirs(f"{out}/low", exist_ok=True)
    for i in range(len(LAYERS)):
        color, normal = Image.open(f"{out}/ground{i}.webp"), Image.open(f"{out}/ground{i}_n.jpg")
        half = (color.width // 2, color.height // 2)
        color.resize(half, Image.BOX).save(f"{out}/low/ground{i}.webp", quality=84, method=6, exact=True)
        normal.resize(half, Image.BOX).save(f"{out}/low/ground{i}_n.jpg", quality=84, subsampling=0)


if __name__ == "__main__":
    if sys.argv[1] == "--small":
        shrink(sys.argv[2])
        sys.exit()
    with ProcessPoolExecutor(4) as ex:
        for r in ex.map(pack, [(i, n, sys.argv[1], sys.argv[2]) for i, n in enumerate(LAYERS)]):
            print(*r)
    shrink(sys.argv[2])
