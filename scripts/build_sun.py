"""When does the sun reach a piste or a hut? docs/data/sun.gz: how high the mountains stand around every 120 metres of piste
and around every place to eat beside them, in 39 directions, worked out from the terrain of the app.

usage: build_sun.py   (after build_graph.py, build_pois.py and build_terrain.py; needs numpy and Pillow; about 15 seconds)
The phone works out where the sun stands (docs/js/sun.js) and compares. Trees and houses are not in the terrain.
"""
import gzip, json, math, pathlib, struct
import numpy as np
from PIL import Image

DATA = pathlib.Path(__file__).resolve().parent.parent / 'docs/data'
STEP, X0, Y0, N = 120, 544, 360, 4  # metres between two points; the squares of zoom 10 that the terrain covers
FROM, TURN, COUNT, UNIT = 80, 5, 39, 0.25  # directions in degrees from north: where the sun can stand while the lifts run, November to May; heights in quarters of a degree
EARTH = 6371000 / (1 - 0.13)  # light bends a little


def tile(z, x, y):
    f = DATA / f'terrain/{z}/{x}/{y}.webp'
    if not f.exists():
        return None
    a = np.asarray(Image.open(f).convert('RGB')).astype(np.float32)
    return a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768


def mosaic(z):
    k = 2 ** (z - 10)
    g = np.full((N * k * 512, N * k * 512), np.nan, np.float32)
    for i in range(N * k):
        for j in range(N * k):
            t = tile(z, X0 * k + i, Y0 * k + j)
            if t is not None:
                g[j * 512:(j + 1) * 512, i * 512:(i + 1) * 512] = t
    return g


def pixel(lon, lat, z):
    n, k, s = 2 ** z * 512, 2 ** (z - 10), np.sin(np.radians(lat))
    return (lon + 180) / 360 * n - X0 * k * 512, (0.5 - np.log((1 + s) / (1 - s)) / (4 * math.pi)) * n - Y0 * k * 512


def look(g, x, y):
    x, y = np.clip(x - 0.5, 0, g.shape[1] - 2), np.clip(y - 0.5, 0, g.shape[0] - 2)
    i, j = x.astype(int), y.astype(int)
    a, b = x - i, y - j
    return (g[j, i] * (1 - a) + g[j, i + 1] * a) * (1 - b) + (g[j + 1, i] * (1 - a) + g[j + 1, i + 1] * a) * b


class Ground:
    def __init__(self):
        far = mosaic(10)
        mid = mosaic(11)
        self.mid = np.where(np.isnan(mid), np.repeat(np.repeat(far, 2, 0), 2, 1), mid)
        self.near = mosaic(12)

    def at(self, lon, lat, close):
        h = look(self.mid, *pixel(lon, lat, 11))
        if close:
            f = look(self.near, *pixel(lon, lat, 12))
            h = np.where(np.isnan(f), h, f)
        return h


def horizon(ground, p, eye=1.5):
    lon, lat = p[:, 0], p[:, 1]
    base, kx, out = ground.at(lon, lat, True) + eye, 111320 * np.cos(np.radians(lat)), np.zeros((len(p), COUNT))
    steps = [25.0]
    while steps[-1] < 45000:
        steps.append(steps[-1] * 1.045 + 6)
    for k in range(COUNT):
        for side in (-1.25, 1.25):  # two lines of sight for every direction: a narrow gap is no open view
            r, up = math.radians(FROM + TURN * k + side), np.full(len(p), -90.0)
            for d in steps:
                h = ground.at(lon + math.sin(r) * d / kx, lat + math.cos(r) * d / 111195, d <= 1500)
                up = np.maximum(up, np.degrees(np.arctan2(h - base - d * d / (2 * EARTH), d)))
            out[:, k] += up / 2
    return out


def line_of(flat):
    return np.cumsum(np.array(flat).reshape(-1, 2), 0) / 1e5


def main():
    ski, pois = json.loads((DATA / 'ski.json').read_text()), json.loads((DATA / 'pois.json').read_text())
    points, counts = [], []
    for e in ski['edges']:
        if ski['pistes'][e[0]].get('w'):  # on foot
            counts.append(0)
            continue
        l = line_of(e[7])
        d = np.hypot(np.diff(l[:, 0]) * 76600, np.diff(l[:, 1]) * 111195)
        s = np.concatenate([[0], np.cumsum(d)])
        n = max(1, round(s[-1] / STEP))
        at = (np.arange(n) + 0.5) / n * s[-1]
        points += list(zip(np.interp(at, s, l[:, 0]), np.interp(at, s, l[:, 1])))
        counts.append(n)
    places = [i for i, o in enumerate(pois) if o['k'] in ('hut', 'food', 'bar') and o.get('n') and o.get('d', 9999) <= 300]
    points = np.array(points + [pois[i]['p'] for i in places])
    ground = Ground()
    up = np.concatenate([horizon(ground, points[i:i + 4000]) for i in range(0, len(points), 4000)])
    body = np.clip(np.round(up / UNIT), 0, 255).astype(np.uint8)
    body = np.diff(body.astype(np.int16), axis=1, prepend=0).astype(np.uint8)  # differences pack better
    head = json.dumps({'from': FROM, 'turn': TURN, 'count': COUNT, 'unit': UNIT, 'edges': counts, 'places': places}, separators=(',', ':')).encode()
    (DATA / 'sun.gz').write_bytes(gzip.compress(struct.pack('<I', len(head)) + head + body.tobytes(), 9, mtime=0))
    print(len(points), 'points,', len(places), 'of them places,', round((DATA / 'sun.gz').stat().st_size / 1e3), 'kB')


if __name__ == '__main__':
    main()
