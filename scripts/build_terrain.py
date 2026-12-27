"""Pack the downloaded terrain tiles for the app: smaller files, full detail only near pistes and lifts.

usage: build_terrain.py TILEDIR SKI.json OUTDIR
Heights are rounded to a step that no slope shading can show: fine on flat ground, coarser on steep ground and small scales.
"""
import glob, io, json, os, shutil, sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image
from near import Near

SRC, SKI, OUT = sys.argv[1:4]
PIXEL = 13.15  # metres per pixel at zoom 12
NEAR = 2500  # metres


def pack(job):
    src, dst, z = job
    im = np.asarray(Image.open(src).convert("RGB")).astype(np.float64)
    a = im[..., 0] * 256 + im[..., 1] + im[..., 2] / 256 - 32768
    k = 2 ** (12 - z)
    gy, gx = np.gradient(a, PIXEL * k)
    slope = np.hypot(gx, gy)
    step = np.where(slope < 0.2, 0.5, np.where(slope < 0.5, 1.0, 2.0)) * k
    v = np.round((np.round(a / step) * step + 32768) * 256).astype(np.int64)
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    rgb = np.stack([v >> 16, (v >> 8) & 255, v & 255], -1).astype(np.uint8)
    Image.fromarray(rgb).save(dst, "WEBP", lossless=True, quality=90, method=6, exact=True)
    return z, os.path.getsize(dst)


if __name__ == "__main__":
    near = Near(SKI, NEAR)
    jobs = []
    for f in sorted(glob.glob(f"{SRC}/*/*/*.webp")):
        z, x, y = (int(v) for v in f[:-5].split("/")[-3:])
        if z < 12 or near(z, x, y):
            jobs.append((f, f"{OUT}/{z}/{x}/{y}.webp", z))
    shutil.rmtree(OUT, ignore_errors=True)
    tot = {}
    with ProcessPoolExecutor(4) as ex:
        for z, s in ex.map(pack, jobs):
            n, b = tot.get(z, (0, 0))
            tot[z] = (n + 1, b + s)
    json.dump(sorted("/".join(j[1][:-5].split("/")[-3:]) for j in jobs if j[2] >= 10), open(f"{OUT}/index.json", "w"), separators=(",", ":"))
    for z, (n, b) in sorted(tot.items()):
        print(f"z{z}: {n} tiles, {b / 1e6:.2f} MB")
    print(f"total {sum(b for _, b in tot.values()) / 1e6:.1f} MB")
