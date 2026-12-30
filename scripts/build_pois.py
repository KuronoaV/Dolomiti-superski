"""Build docs/data/pois.json: huts, food, toilets, medical help, towns, passes and peaks (OpenStreetMap, ODbL).

usage: build_pois.py OSMDIR DEMDIR SKI.json BASEMAP.pmtiles OUT.json
"""
import collections, gzip, json, math, re, sys
import mapbox_vector_tile as mvt
from pmtiles.reader import MmapSource, Reader
from shapely.geometry import LineString, Point, shape
from shapely.strtree import STRtree
from geo import Dem, dist, xy
from region import inside

OSM, DEMDIR, SKI, BASE, OUT = sys.argv[1:6]
dem = Dem(DEMDIR)
ski = json.load(open(SKI))


def line(flat):
    x = y = 0
    pts = []
    for i in range(0, len(flat), 2):
        x += flat[i]; y += flat[i + 1]
        pts.append(xy(x / 1e5, y / 1e5))
    return LineString(pts)


pistes = [line(e[7]) for e in ski["edges"] if not e[6] & 2]
ptree = STRtree(pistes)
stations = [(ski["nodes"][n], l["area"]) for l in ski["lifts"] for n in (l["a"], l["b"])]
stations = [((n[0] / 1e5, n[1] / 1e5), a) for n, a in stations]
stree = STRtree([Point(xy(*s[0])) for s in stations])
els, seen = [], set()
for f in ("service", "food", "hut", "place"):
    for e in json.load(open(f"{OSM}/{f}.json"))["elements"]:
        if (e["type"], e["id"]) in seen or not e.get("tags"):
            continue
        seen.add((e["type"], e["id"]))
        p = (e["lon"], e["lat"]) if "lon" in e else (e["center"]["lon"], e["center"]["lat"]) if "center" in e else None
        if p and inside(p, 0.01):
            els.append((p, e["tags"]))


base = Reader(MmapSource(open(BASE, "rb")))


def on_road(p, limit=140, z=14):
    """True when a real road (primary to tertiary) crosses here: many mapped passes are only footpaths."""
    n = 2 ** z
    x, y = (p[0] + 180) / 360 * n, (1 - math.asinh(math.tan(math.radians(p[1]))) / math.pi) / 2 * n
    m = 40075016.686 * math.cos(math.radians(p[1])) / n
    for tx in {int(x - limit / m), int(x + limit / m)}:
        for ty in {int(y - limit / m), int(y + limit / m)}:
            d = base.get(z, tx, ty)
            t = mvt.decode(gzip.decompress(d), default_options={"y_coord_down": True}) if d else {}
            for f in t.get("roads", {}).get("features", []):
                if f["properties"].get("kind") in ("highway", "major_road") and not f["properties"].get("is_tunnel"):
                    e = t["roads"]["extent"]
                    if shape(f["geometry"]).distance(Point((x - tx) * e, (y - ty) * e)) * m / e < limit:
                        return True
    return False


def height(t):
    try:
        return float(t["ele"].replace(",", ".").replace("m", ""))
    except (KeyError, ValueError):
        return None


# How far away the next higher summit is says how much a peak dominates the view: used to choose which names to show first.
tops = [(p, height(t) or dem(*p)) for p, t in els if t.get("natural") == "peak"]
ttree = STRtree([Point(xy(*p)) for p, _ in tops])


def isolation(p, z):
    for r in (900, 2200, 5000):
        if any(tops[i][1] > z + 1 for i in ttree.query(Point(xy(*p)).buffer(r), predicate="intersects")):
            return r
    return 99999


def kind(t):
    if any(t.get(k) == "yes" for k in ("abandoned", "disused", "construction", "demolished", "ruins")) or t.get("access") == "private":
        return None
    a, tr, em = t.get("amenity"), t.get("tourism"), t.get("emergency")
    if tr == "alpine_hut": return "hut"
    if tr == "wilderness_hut": return "bivouac"
    if em in ("first_aid", "ski_patrol") or a == "first_aid": return "firstaid"
    if em == "defibrillator": return "aed"
    if em in ("mountain_rescue", "ambulance_station", "air_rescue_service"): return "rescue"
    if a in ("clinic", "hospital"): return "clinic"
    if a == "doctors": return "doctor"
    if a == "pharmacy": return "pharmacy"
    if a in ("restaurant", "cafe", "fast_food"): return "food"
    if a in ("bar", "pub", "biergarten"): return "bar"
    if a == "toilets": return "toilets"
    if t.get("place") in ("city", "town", "village"): return "town"
    if t.get("place") in ("hamlet", "suburb"): return "hamlet"
    if t.get("mountain_pass") == "yes" or t.get("natural") == "saddle": return "pass"
    if t.get("natural") == "peak": return "peak"
    if tr in ("hotel", "guest_house"): return "hut"  # "chalet" is a private house for rent
    return None


# not what an injured skier needs, although tagged as medical or rescue
UNRELATED = re.compile(r"psych|psico|sozial|sociale|soziel|wasserrettung|school|scuola|schule", re.I)
# practices are often named after the doctor: names of people are left out, the app then says just "doctor"
PRACTICE = re.compile(r"^(ambulatorio( (medico|comunale))?|studio medico.*|studi medici.*|.*guardia medica.*|distretto.*|.*sprengel.*|gemeinschaftspraxis.*)$", re.I)
PERSON = re.compile(r"\b(dr|dott|dottor|dottoressa)\b\.?", re.I)

# names people use for a place that the map keeps elsewhere: a quarter, the municipality, the plateau, the mountain whose cable car starts there
ALSO = {("Badia - Abtei", "badia"): "Pedraces; Pedratsches", ("Compatsch", "gardena"): "Alpe di Siusi; Seiser Alm", ("San Martino di Castrozza", "sanmartino"): "Primiero",
        ("St. Magdalena - Santa Maddalena", "pusteria"): "Funes; Villnöß", ("Pecol", "civetta"): "Val di Zoldo; Zoldo Alto", ("Malga Ciapela", "arabba"): "Marmolada", ("Alba - Dèlba", "fassa"): "Alba di Canazei"}

out, dropped = [], collections.Counter()
for p, t in els:
    k = kind(t)
    if not k:
        continue
    name = (t.get("name") or t.get("name:it") or t.get("name:de") or "").strip()
    if k in ("clinic", "rescue", "doctor", "firstaid") and (UNRELATED.search(name) or k == "rescue" and PERSON.search(name)):
        dropped["unrelated"] += 1
        continue
    personal = k in ("doctor", "clinic", "pharmacy", "rescue", "firstaid") and (bool(PERSON.search(name)) or k == "doctor" and not PRACTICE.match(name))
    if personal:
        name = ""
    pt = Point(xy(*p))
    dp = ptree.geometries[ptree.nearest(pt)].distance(pt)
    st = stations[stree.nearest(pt)]
    near = min(dp, dist(p, st[0]))
    limit = {"food": 250, "bar": 250, "toilets": 400, "hut": 1200, "aed": 1500, "hamlet": 1500, "town": 9000, "peak": 6000, "pass": 4000, "doctor": 6000, "pharmacy": 6000, "clinic": 15000, "rescue": 9000, "firstaid": 1500, "bivouac": 3000}.get(k)
    if limit and near > limit or (k in ("hut", "bivouac", "food", "bar", "peak", "pass", "town", "hamlet") and not name):
        dropped[k] += 1
        continue
    z = dem(*p)
    if k == "peak":
        z = height(t) or z
        if z < 1900 or re.match(r"^(quota|punto|q\.)\s*\d*|^\d+$", name, re.I):
            dropped[k] += 1
            continue
    rec = dict(k=k, n=name, p=[round(p[0], 5), round(p[1], 5)], z=round(z), a=st[1], d=round(near))
    nm = {} if personal else {x.split(":")[1]: t[x] for x in ("name:it", "name:de", "name:lld", "name:en") if t.get(x) and t[x] != name}
    if t.get("alt_name") and not personal: nm["alt"] = t["alt_name"]
    if (name, st[1]) in ALSO and k in ("town", "hamlet"): nm["alt"] = "; ".join(x for x in (nm.get("alt"), ALSO[name, st[1]]) if x)
    if nm: rec["nm"] = nm
    if k == "toilets" and t.get("access") in ("customers", "permissive"): rec["c"] = 1
    if k == "toilets" and t.get("fee") == "yes": rec["fee"] = 1
    if k == "aed" and t.get("indoor") == "yes": rec["indoor"] = 1
    if k == "pass" and on_road(p) and name not in ("Fedaia (bis)", "Sela de Culac"): rec["road"] = 1  # those two are no passes a skier knows
    if k == "peak": rec["r"] = {99999: 1, 5000: 2, 2200: 3, 900: 4}[isolation(p, z)]
    if k == "town": rec["r"] = 1 if t["place"] in ("city", "town") else 2
    if k == "rescue": rec["s"] = t["emergency"]
    out.append(rec)
# the same place mapped as point and building, or as hut and restaurant
order = {"hut": 0, "food": 1, "bar": 2}
out.sort(key=lambda r: order.get(r["k"], 3))
keep = []
for r in out:
    dup = next((q for q in keep if q["n"] and q["n"].lower() == r["n"].lower() and dist(q["p"], r["p"]) < 120 and (q["k"] == r["k"] or {q["k"], r["k"]} <= {"hut", "food", "bar"} or {q["k"], r["k"]} <= {"town", "hamlet"})), None)
    if dup:
        dropped["duplicate"] += 1
    else:
        keep.append(r)
# a building without a name beside the one of the same service that has one, as the three of the ambulance in Cortina: the same station. Two toilets or two
# defibrillators close together are two things, and doctors have no name here because it was left out: those stay
for r in [r for r in keep if r["k"] in ("rescue", "clinic") and not r["n"]]:
    if any(q["n"] and q["k"] == r["k"] and q.get("s") == r.get("s") and dist(q["p"], r["p"]) < 60 for q in keep):
        keep.remove(r); dropped["part of a named station"] += 1
json.dump(keep, open(OUT, "w"), ensure_ascii=False, separators=(",", ":"))
print(len(keep), collections.Counter(r["k"] for r in keep), "dropped", dict(dropped))
