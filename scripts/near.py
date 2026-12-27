"""Which map tiles are close enough to a piste or lift to deserve full detail."""
import json, math
from shapely.geometry import LineString, box
from shapely.ops import unary_union
from shapely.prepared import prep
from geo import xy


def tile_box(z, x, y):
    n = 2 ** z
    corner = lambda i, j: xy(i / n * 360 - 180, math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * j / n)))))
    return box(*corner(x, y + 1), *corner(x + 1, y))


class Near:
    def __init__(self, ski_json, metres):
        d = json.load(open(ski_json))
        lines = []
        for flat in [e[7] for e in d["edges"]] + [l["g"] for l in d["lifts"]]:
            x = y = 0
            pts = []
            for i in range(0, len(flat), 2):
                x += flat[i]; y += flat[i + 1]
                pts.append(xy(x / 1e5, y / 1e5))
            lines.append(LineString(pts).simplify(20))
        self.area = prep(unary_union([l.buffer(metres, 4) for l in lines]))

    def __call__(self, z, x, y):
        return self.area.intersects(tile_box(z, x, y))
