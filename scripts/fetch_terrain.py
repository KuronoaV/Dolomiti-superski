"""Download the terrain tiles (Mapterhorn, terrarium WebP, 512 px) that cover the map area."""
import math, os, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
from region import BBOX, WIDE

OUT = sys.argv[1]
ZOOMS = range(int(sys.argv[2]), int(sys.argv[3]) + 1)


def tile(lon, lat, z):
    n = 2 ** z
    r = math.radians(lat)
    return int((lon + 180) / 360 * n), int((1 - math.asinh(math.tan(r)) / math.pi) / 2 * n)


def get(t):
    z, x, y = t
    path = f"{OUT}/{z}/{x}/{y}.webp"
    if not os.path.exists(path):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        req = urllib.request.Request(f"https://tiles.mapterhorn.com/{z}/{x}/{y}.webp", headers={"User-Agent": "ski-map-build"})
        for attempt in range(5):
            try:
                data = urllib.request.urlopen(req, timeout=40).read()
                break
            except OSError:
                time.sleep(2 * attempt + 1)
        else:
            raise SystemExit(f"no answer for {t}")
        with open(path, "wb") as f:
            f.write(data)
    return z, os.path.getsize(path)


jobs = []
for z in ZOOMS:
    w, s, e, n = WIDE if z <= 9 else BBOX
    x0, y0 = tile(w, n, z)
    x1, y1 = tile(e, s, z)
    jobs += [(z, x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]
tot = {}
with ThreadPoolExecutor(6) as ex:
    for z, s in ex.map(get, jobs):
        n, b = tot.get(z, (0, 0))
        tot[z] = (n + 1, b + s)
for z, (n, b) in sorted(tot.items()):
    print(f"z{z}: {n} tiles, {b / 1e6:.1f} MB")
