"""Small geometry and elevation helpers shared by the build scripts."""
import math, os
import numpy as np
from PIL import Image

LAT0 = 46.51
KX = 111320 * math.cos(math.radians(LAT0))
KY = 111195.0


def xy(lon, lat):
    """Local metric projection. Good to well under 1 % over the ~40 km map area."""
    return (lon - 11.8) * KX, (lat - LAT0) * KY


def lonlat(x, y):
    return x / KX + 11.8, y / KY + LAT0


def dist(a, b):
    (x1, y1), (x2, y2) = xy(*a), xy(*b)
    return math.hypot(x1 - x2, y1 - y2)


class Dem:
    """Bilinear elevation lookup in terrarium tiles (512 px)."""

    def __init__(self, root, z=12):
        self.root, self.z, self.cache = root, z, {}

    def tile(self, x, y):
        if (x, y) not in self.cache:
            p = f"{self.root}/{self.z}/{x}/{y}.webp"
            if not os.path.exists(p):
                raise KeyError(p)
            a = np.asarray(Image.open(p).convert("RGB")).astype(np.float64)
            self.cache[(x, y)] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
        return self.cache[(x, y)]

    def px(self, ix, iy):
        t = self.tile(ix // 512, iy // 512)
        return t[iy % 512, ix % 512]

    def __call__(self, lon, lat):
        n = 2 ** self.z * 512
        r = math.radians(lat)
        fx = (lon + 180) / 360 * n - 0.5
        fy = (1 - math.asinh(math.tan(r)) / math.pi) / 2 * n - 0.5
        x0, y0 = math.floor(fx), math.floor(fy)
        u, v = fx - x0, fy - y0
        return float((self.px(x0, y0) * (1 - u) + self.px(x0 + 1, y0) * u) * (1 - v)
                     + (self.px(x0, y0 + 1) * (1 - u) + self.px(x0 + 1, y0 + 1) * u) * v)
