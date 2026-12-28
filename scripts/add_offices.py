"""Adds the ski pass sales points of ski_pass_offices.json to docs/data/pois.json (kind "tickets"). Run after fix_places.py.

usage: add_offices.py DEMDIR DATADIR

Only places next to a lift station of the network (REACH metres), as published by the operators; sources and the day of
reading are in ski_pass_offices.json. A position marked "station" is that of the lift station: the source says that the
office stands there, but not exactly where. Running it twice changes nothing.
"""
import json, os, sys
from shapely.geometry import LineString, Point
from geo import Dem, dist, xy
from region import inside

REACH = 420
dem, DATA = Dem(sys.argv[1]), sys.argv[2]
ski, pois = json.load(open(f"{DATA}/ski.json")), json.load(open(f"{DATA}/pois.json"))
src = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "ski_pass_offices.json")))


def line(flat):
    x = y = 0; out = []
    for i in range(0, len(flat), 2):
        x += flat[i]; y += flat[i + 1]; out.append((x / 1e5, y / 1e5))
    return out


lines = [LineString([xy(*p) for p in line(g)]) for g in [e[7] for e in ski["edges"]] + [l["g"] for l in ski["lifts"]]]
stations = [p for l in ski["lifts"] for p in (line(l["g"])[0], line(l["g"])[-1])]
pois, far = [o for o in pois if o["k"] != "tickets"], []
for o in src["offices"]:
    p = o["at"]
    if min(dist(p, s) for s in stations) > REACH or not inside(p):
        far.append(o["it"]); continue
    more = {k: v for k, v in (("t", o["kind"]), ("s", o.get("sells")), ("h", o.get("hours")), ("u", o["source"]), ("m", o.get("machine")), ("n", o.get("days")), ("q", o.get("once")), ("at", 1 if o.get("pos") == "station" else None)) if v}
    here = Point(*xy(*p))
    pois.append(dict(k="tickets", n=o["it"], nm=dict(it=o["it"], en=o["en"]), p=[round(p[0], 5), round(p[1], 5)], z=round(dem(*p)), a=o["area"], d=round(min(l.distance(here) for l in lines)), o=more))
json.dump(pois, open(f"{DATA}/pois.json", "w"), ensure_ascii=False, separators=(",", ":"))
print(json.dumps({"offices": sum(o["k"] == "tickets" for o in pois), "too far from a lift": far}, ensure_ascii=False))
