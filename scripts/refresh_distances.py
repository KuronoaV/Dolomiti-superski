"""After a change of the network: distance of every place to the closest piste or station, written back to docs/data/pois.json.
Places to eat far from every slope (FAR in region.py) are of no ski area: "3 Guys" in the city of Bolzano is not Val di Fiemme.

usage: python3 scripts/refresh_distances.py docs/data/ski.json docs/data/pois.json
"""
import json, sys
from shapely.geometry import LineString, Point
from shapely.strtree import STRtree
from geo import dist, xy
from region import FAR

SKI, POIS = sys.argv[1:3]
ski, pois = json.load(open(SKI)), json.load(open(POIS))


def line(flat):
    x = y = 0
    out = []
    for i in range(0, len(flat), 2):
        x += flat[i]; y += flat[i + 1]
        out.append(xy(x / 1e5, y / 1e5))
    return LineString(out)


pistes = STRtree([line(e[7]) for e in ski["edges"] if not e[6] & 2])  # without freeride routes, as in build_pois.py
stations = [(ski["nodes"][n][0] / 1e5, ski["nodes"][n][1] / 1e5) for l in ski["lifts"] for n in (l["a"], l["b"])]
areas = [l["area"] for l in ski["lifts"] for _ in "ab"]
stree = STRtree([Point(xy(*p)) for p in stations])
changed, moved = [], 0
for o in pois:
    pt = Point(xy(*o["p"])); s = stree.nearest(pt)
    d = round(min(pistes.geometries[pistes.nearest(pt)].distance(pt), dist(o["p"], stations[s])))
    if abs(d - o["d"]) > 3:
        changed.append((o["n"], o["d"], d))
        o["d"] = d
    if o["k"] in ("hut", "food", "bar") and (o["a"] == "other") != (o["d"] > FAR):
        o["a"] = "other" if o["d"] > FAR else areas[s]; moved += 1
json.dump(pois, open(POIS, "w"), ensure_ascii=False, separators=(",", ":"))
print(len(changed), "places changed;", moved, "places to eat moved to or from no ski area;", "the largest:", sorted(changed, key=lambda x: -abs(x[1] - x[2]))[:12])
